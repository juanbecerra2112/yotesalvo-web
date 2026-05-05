'use client';

import { useMemo, useState, useEffect } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser, useFirebaseApp } from '@/firebase';
import { doc, collection, query, where, updateDoc, writeBatch, addDoc, serverTimestamp, getDoc } from 'firebase/firestore';
import { getStorage, ref, uploadString, getDownloadURL } from 'firebase/storage';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

import { Loader2 } from 'lucide-react';
import { getImageAsDataUri } from '@/ai/flows/image-proxy-flow';
import { useToast } from '@/hooks/use-toast';
import { sendReportByEmail } from '@/ai/flows/send-report-flow';
import { sendReportWhatsApp } from '@/ai/flows/send-report-whatsapp-flow';
import { sendEmail } from '@/services/email';
import VehicleDamageMap from '@/components/ui/vehicle-damage-map';


import type { Service, Client, Driver, Vehicle, VehicleModel, VehicleManufacturer, ServiceType, ServiceFormEntry } from '@/lib/types';

type FullServiceWithEntry = Service & { formEntry?: ServiceFormEntry };

const CONFORMITY_TEXTS = {
    reception: `"Declaro que entrego mi vehículo a yotesalvo.cl para la prestación del servicio acordado, en las condiciones descritas en el presente registro."`,
    accepted: `"He revisado mi vehículo y acepto la entrega conforme. Certifico que el servicio fue realizado sin inconvenientes y que el auto se entrega en perfecto estado, con todos sus componentes y pertenencias completas."`,
    rejected: `"He revisado mi vehículo y NO acepto la entrega conforme debido a los motivos detallados en este formulario."`
};

const carParts = [
    { id: 'front-bumper', name: 'Parachoque Delantero' },
    { id: 'hood', name: 'Capó' },
    { id: 'windshield', name: 'Parabrisas' },
    { id: 'roof', name: 'Techo' },
    { id: 'rear-windshield', name: 'Luneta Trasera' },
    { id: 'trunk', name: 'Maletero' },
    { id: 'rear-bumper', name: 'Parachoque Trasero' },
    { id: 'fender-front-left', name: 'Tapabarro Delantero Izquierdo' },
    { id: 'door-front-left', name: 'Puerta Delantera Izquierda' },
    { id: 'door-rear-left', name: 'Puerta Trasera Izquierda' },
    { id: 'fender-rear-left', name: 'Tapabarro Trasero Izquierdo' },
    { id: 'fender-front-right', name: 'Tapabarro Delantero Derecho' },
    { id: 'door-front-right', name: 'Puerta Delantera Derecho' },
    { id: 'door-rear-right', name: 'Puerta Trasera Derecho' },
    { id: 'fender-rear-right', name: 'Tapabarro Trasero Derecho' },
    { id: 'tire-front-left', name: 'Neumático Delantero Izquierdo' },
    { id: 'tire-front-right', name: 'Neumático Delantero Derecho' },
    { id: 'tire-rear-left', name: 'Neumático Trasero Izquierdo' },
    { id: 'tire-rear-right', name: 'Neumático Trasero Derecho' },
];

/**
 * DECOUPLED: Original Driver Notification (Intact)
 */
async function notifyFinalization(
    firestore: any,
    service: FullServiceWithEntry,
    driver: Driver,
    user: any
) {
    const settings = driver.notificationSettings;
    if (!settings?.preferencias?.finalizacion?.email) return;

    try {
        const templateRef = doc(firestore, 'plantillas_notificaciones', 'finalizacion');
        const templateSnap = await getDoc(templateRef);
        if (!templateSnap.exists()) return;

        const template = templateSnap.data();
        let subject = template.asunto || "Servicio Finalizado";
        let body = template.cuerpo || "";

        const replacements: Record<string, string> = {
            '{{conductor_nombre}}': driver.name || 'Colaborador',
            '{{prestacion}}': service.serviceTypeName || 'N/A',
            '{{vehiculo_patente}}': service.vehiclePlateNumber || 'N/A',
            '{{cliente_nombre}}': service.clientName || 'N/A',
            '{{cliente_id}}': service.prestacionIdentifier || service.id || 'N/A',
            '{{driver_id}}': driver.id,
        };

        for (const [key, value] of Object.entries(replacements)) {
            const regex = new RegExp(key.replace(/([\{\}])/g, '\\$1'), 'g');
            subject = subject.replace(regex, value);
            body = body.replace(regex, value);
        }

        const recipientEmail = settings.emailOperativo || driver.email;
        if (!recipientEmail) return;

        await sendEmail({ to: recipientEmail, subject, html: body.replace(/\n/g, '<br>') });
        
        await addDoc(collection(firestore, 'services', service.id, 'logs'), {
            serviceId: service.id,
            userId: user?.uid || 'SYSTEM',
            userName: user?.displayName || 'Sistema',
            timestamp: serverTimestamp(),
            eventType: 'NOTIFICACION_FINALIZACION',
            description: `Se envió correo de finalización a ${recipientEmail}.`,
        });
    } catch (e) { console.error("Error notifying finalization:", e); }
}

export default function ServiceReportPage() {
    const params = useParams();
    const router = useRouter();
    const searchParams = useSearchParams();
    const { toast } = useToast();

    const serviceId = params.serviceId as string;
    const firestore = useFirestore();
    const firebaseApp = useFirebaseApp();
    const { user } = useUser();
    
    const isFinalizing = searchParams.get('finalize') === 'true';
    const redirectPath = searchParams.get('redirect');

    const [isGenerating, setIsGenerating] = useState(isFinalizing);
    const [generationMessage, setGenerationMessage] = useState('Finalizando y generando reporte PDF...');
    
    const [logoDataUri, setLogoDataUri] = useState<string | null>(null);
    const [photoDataUris, setPhotoDataUris] = useState<(string | null)[]>([]);
    const [signatureDataUri, setSignatureDataUri] = useState<string | null>(null);
    const [nonConformityDataUris, setNonConformityDataUris] = useState<(string | null)[]>([]);
    const [damageLogPhotoUris, setDamageLogPhotoUris] = useState<Record<string, string>>({});
    
    const [isProxyingImages, setIsProxyingImages] = useState(true);
    const [totalImages, setTotalImages] = useState(0);
    const [loadedImages, setLoadedImages] = useState(0);
    const allImagesLoaded = totalImages > 0 && loadedImages >= totalImages;


    const serviceRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'services', serviceId) : null, [firestore, user, serviceId]);
    const { data: service, isLoading: isLoadingService } = useDoc<Service>(serviceRef);
    const serviceFormEntryId = service?.serviceFormEntryId;

    const formEntryQuery = useMemoFirebase(
        () => (firestore && user && serviceId && serviceFormEntryId)
            ? query(collection(firestore, `services/${serviceId}/formEntries`), where('__name__', '==', serviceFormEntryId))
            : null,
        [firestore, user, serviceId, serviceFormEntryId]
    );
    const { data: formEntries, isLoading: isLoadingFormEntry } = useCollection<ServiceFormEntry>(formEntryQuery);
    const formEntry = useMemo(() => formEntries?.[0], [formEntries]);

    const clientsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'clients') : null, [firestore]);
    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const vehiclesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicles') : null, [firestore]);
    const modelsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleModels') : null, [firestore]);
    const manufacturersQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleManufacturers') : null, [firestore]);
    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);

    const { data: clients } = useCollection<Client>(clientsQuery);
    const { data: drivers } = useCollection<Driver>(driversQuery);
    const { data: vehicles } = useCollection<Vehicle & {modelId: string}>(vehiclesQuery);
    const { data: models } = useCollection<VehicleModel & {manufacturerId: string}>(modelsQuery);
    const { data: manufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
    const { data: serviceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const fullServiceData = useMemo(() => {
        if (!service || !clients || !drivers || !vehicles || !models || !manufacturers || !serviceTypes) return null;
        const client = clients.find(c => c.id === service.clientId);
        const driver = drivers.find(d => d.id === service.driverId);
        const st = serviceTypes.find(t => t.id === service.serviceTypeId);
        if (!client || !driver || !st) return null;
        return { ...service, client, driver, serviceType: st, formEntry } as FullServiceWithEntry;
    }, [service, formEntry, clients, drivers, vehicles, models, manufacturers, serviceTypes]);
    
    useEffect(() => { if (!isFinalizing && fullServiceData?.reportUrl) window.location.replace(fullServiceData.reportUrl); }, [isFinalizing, fullServiceData]);

    const handleImageLoad = () => setLoadedImages(prev => prev + 1);

    useEffect(() => {
        if (!fullServiceData) return;

        const proxyImages = async () => {
            setIsProxyingImages(true);
            setLoadedImages(0);

            try {
                // FIX: Extractor robusto que busca URLs tanto en textos simples como en objetos
                // y revisa tanto el servicio raíz como el formulario de cierre.
                const extractUrls = (arr: any[]) => arr.map(item => {
                    if (typeof item === 'string') return item;
                    return item?.url || item?.downloadUrl || item?.fileUrl;
                }).filter(Boolean);

                const logoUrl = "https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31";
                const photoUrls = extractUrls(fullServiceData.photos || fullServiceData.formEntry?.photos || []);
                const signatureUri = fullServiceData.signatureUri || fullServiceData.formEntry?.signatureUri;
                const nonConformityPhotoUrls = extractUrls(fullServiceData.nonConformityPhotos || fullServiceData.formEntry?.nonConformityPhotos || []);
                
                const damageLog = fullServiceData.formEntry?.damageLog || [];
                const damagePhotoUrls = damageLog.filter(d => d.photoUrl).map(d => ({id: d.part, url: d.photoUrl!}));

                // 1. Promesas protegidas
                const logoPromise = getImageAsDataUri({ imageUrl: logoUrl }).catch(() => null);
                const signaturePromise = signatureUri ? getImageAsDataUri({ imageUrl: signatureUri }).catch(() => null) : Promise.resolve(null);
                const photoPromises = photoUrls.map(url => getImageAsDataUri({ imageUrl: url }).catch(() => null));
                const nonConformityPromises = nonConformityPhotoUrls.map(url => getImageAsDataUri({ imageUrl: url }).catch(() => null));
                const damageLogPromises = damagePhotoUrls.map(d => getImageAsDataUri({ imageUrl: d.url }).then(res => ({id: d.id, dataUri: res.dataUri})).catch(() => null));

                // 2. Ejecutar todas a la vez
                const [logoResult, signatureResult, photoResults, nonConformityResults, damageLogResults] = await Promise.all([
                    logoPromise,
                    signaturePromise,
                    Promise.all(photoPromises),
                    Promise.all(nonConformityPromises),
                    Promise.all(damageLogPromises)
                ]);

                // 3. Asignación y conteo manual a prueba de fallos
                let validCount = 0;

                if (logoResult && logoResult.dataUri) {
                    setLogoDataUri(logoResult.dataUri);
                    validCount++;
                }

                if (signatureResult && signatureResult.dataUri) {
                    setSignatureDataUri(signatureResult.dataUri);
                    validCount++;
                }

                const validPhotos: (string | null)[] = [];
                for (let i = 0; i < photoResults.length; i++) {
                    if (photoResults[i] && photoResults[i]?.dataUri) {
                        validPhotos.push(photoResults[i]!.dataUri);
                        validCount++;
                    } else {
                        validPhotos.push(null);
                    }
                }
                setPhotoDataUris(validPhotos);

                const validNonConf: (string | null)[] = [];
                for (let i = 0; i < nonConformityResults.length; i++) {
                    if (nonConformityResults[i] && nonConformityResults[i]?.dataUri) {
                        validNonConf.push(nonConformityResults[i]!.dataUri);
                        validCount++;
                    } else {
                        validNonConf.push(null);
                    }
                }
                setNonConformityDataUris(validNonConf);

                const validDamages: Record<string, string> = {};
                for (let i = 0; i < damageLogResults.length; i++) {
                    const res = damageLogResults[i];
                    if (res && res.dataUri) {
                        validDamages[res.id] = res.dataUri;
                        validCount++;
                    }
                }
                setDamageLogPhotoUris(validDamages);

                // 4. Conteo seguro
                setTotalImages(validCount);

                if (validCount === 0) {
                    setTotalImages(0);
                    setLoadedImages(0);
                }

            } catch (error: any) { 
                console.error("Error proxying images:", error); 
                setTotalImages(0);
                setLoadedImages(0);
            } finally { 
                setIsProxyingImages(false); 
            }
        };

        proxyImages();
    }, [fullServiceData]);
    
    useEffect(() => {
        if (!isFinalizing || !fullServiceData || !allImagesLoaded || fullServiceData.reportUrl) return;
        const generateAndUpload = async () => {
            setGenerationMessage('Generando PDF del reporte...');
            try {
                const pdf = new jsPDF("p", "mm", "a4");
                const pdfWidth = pdf.internal.pageSize.getWidth();
                const pdfPageHeight = pdf.internal.pageSize.getHeight();
                const margin = 15; let yPos = margin;
                const addElementToPdf = async (elementId: string) => {
                    const element = document.getElementById(elementId); if (!element || element.offsetHeight === 0) return;
                    const canvas = await html2canvas(element, { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff', width: element.offsetWidth, windowWidth: element.offsetWidth });
                    const imgData = canvas.toDataURL('image/jpeg', 0.85);
                    const imgHeight = (canvas.height * (pdfWidth - margin * 2)) / canvas.width;
                    if (yPos + imgHeight > pdfPageHeight - margin) { pdf.addPage(); yPos = margin; }
                    pdf.addImage(imgData, 'JPEG', margin, yPos, pdfWidth - margin * 2, imgHeight); yPos += imgHeight + 5;
                };
                const sectionIds = ["pdf-header", "section-info-general", "section-info-cliente", "section-info-vehiculo", "section-detalles-servicio", "section-danos-preexistentes", "section-set-fotografico", "section-fotos-no-conformidad", "section-cierre-firma"];
                for (const id of sectionIds) await addElementToPdf(id);
                const pageCount = pdf.internal.getNumberOfPages();
                const generationDate = format(new Date(), "d 'de' MMMM, yyyy 'a las' HH:mm", { locale: es });
                const driverFullName = [fullServiceData.driver.name, fullServiceData.driver.lastName1].filter(Boolean).join(' ');
                const driverInfo = `Realizado por: ${driverFullName} - RUT: ${fullServiceData.driver.rut || 'N/A'}`;
                for (let i = 1; i <= pageCount; i++) { pdf.setPage(i); pdf.setFontSize(8); pdf.setTextColor(150); pdf.text(driverInfo, margin, pdfPageHeight - 15); pdf.text(`Fecha: ${generationDate}`, margin, pdfPageHeight - 10); pdf.text(`Página ${i} de ${pageCount}`, pdfWidth - margin, pdfPageHeight - 10, { align: 'right' }); }
                const pdfDataUri = pdf.output('datauristring');
                setGenerationMessage('Guardando reporte...');
                const storage = getStorage(firebaseApp);
                const storageRef = ref(storage, `reports/${serviceId}/${Date.now()}.pdf`);
                await uploadString(storageRef, pdfDataUri, 'data_url');
                const downloadUrl = await getDownloadURL(storageRef);
                setGenerationMessage('Finalizando...');
                const batch = writeBatch(firestore);
                batch.update(doc(firestore, 'services', serviceId), { reportUrl: downloadUrl, status: 'FINALIZADO' });
                batch.set(doc(collection(firestore, 'services', serviceId, 'logs')), { serviceId, userId: user?.uid || 'system', userName: user?.displayName || 'Sistema', timestamp: serverTimestamp(), eventType: 'FINALIZACION', description: `Reporte generado.`, attachments: [{ url: downloadUrl, name: `Reporte.pdf`, type: 'application/pdf' }] });
                await batch.commit();

                /**
                 * RESTORED: Automatic Client Finalization Notifications
                 */
                (async () => {
                    try {
                        await notifyFinalization(firestore, fullServiceData, fullServiceData.driver, user);

                        const clientEmail = fullServiceData.client?.email || fullServiceData.clientEmail;
                        const clientPhone = fullServiceData.client?.phone || fullServiceData.clientPhone;
                        const clientName = fullServiceData.client?.name || fullServiceData.clientName || 'Cliente';

                        if (clientEmail) {
                            await sendReportByEmail({ 
                                serviceId, 
                                reportUrl: downloadUrl, 
                                clientEmail: clientEmail, 
                                clientName: clientName, 
                                serviceTypeName: fullServiceData.serviceType.name, 
                                clientId: fullServiceData.clientId 
                            });
                        }
                        
                        if (clientPhone) {
                            await sendReportWhatsApp({ 
                                serviceId, 
                                reportUrl: downloadUrl, 
                                clientPhone: clientPhone, 
                                clientName: clientName, 
                                serviceTypeName: fullServiceData.serviceType.name, 
                                prestacionIdentifier: fullServiceData.prestacionIdentifier, 
                                clientId: fullServiceData.clientId 
                            });
                        }
                    } catch (notificationError) {
                        console.error("Error sending client notifications on finalize:", notificationError);
                    }
                })();

                toast({ title: "Reporte Guardado y Notificado" });
                if (redirectPath) router.push(redirectPath);
            } catch (err: any) { console.error(err); setIsGenerating(false); }
        };
        const timer = setTimeout(generateAndUpload, 500); return () => clearTimeout(timer);
    }, [isFinalizing, fullServiceData, allImagesLoaded, firebaseApp, firestore, serviceId, router, toast, user]);

    if (isLoadingService || isLoadingFormEntry || isProxyingImages) return <div className="min-h-screen flex items-center justify-center bg-white"><Loader2 className="animate-spin" /></div>;
    if (!fullServiceData) return <div className="p-8 text-center bg-white">Datos incompletos.</div>;
    if (fullServiceData.reportUrl && !isFinalizing) return <div className="p-8 text-center bg-white">Redirigiendo...</div>;

    const { vehicle, client, serviceType, scheduledStartTime, actualStartTime, actualEndTime, origin, destination, contract, prestacionIdentifier } = fullServiceData;
    const { odometerStart, odometerEnd, fuelLevel, photos, conformityAccepted, nonConformityReason, damageLog } = fullServiceData.formEntry || {};
    const totalKms = (odometerEnd && odometerStart) ? odometerEnd - odometerStart : 'N/A';
    const safeFormat = (date: any, formatString: string) => { try { const d = date.toDate ? date.toDate() : new Date(date); return format(d, formatString, { locale: es }); } catch { return '---'; } };
    const ReportField = ({ label, value, colSpan = 1 }: { label: string, value: any, colSpan?: number }) => ( <div style={{ gridColumn: `span ${colSpan}` }}><p style={{ fontSize: '10px', color: '#666', margin: '0 0 2px 0', textTransform: 'uppercase' }}>{label}</p><p style={{ fontSize: '12px', fontWeight: '500', margin: 0, borderBottom: '1px solid #eee', paddingBottom: '4px' }}>{value || '---'}</p></div> );
    const SectionTitle = ({ children }: { children: React.ReactNode }) => ( <h2 style={{ fontSize: '14px', fontWeight: 'bold', color: '#1a237e', borderBottom: '2px solid #1a237e', paddingBottom: '4px', marginTop: '15px', marginBottom: '10px' }}>{children}</h2> );

    return (
        <div className="bg-white text-gray-900 font-sans">
             {isGenerating && <div className="fixed inset-0 bg-white/80 backdrop-blur-sm z-50 flex items-center justify-center flex-col gap-4"><Loader2 className="h-12 w-12 animate-spin text-primary" /><p>{generationMessage}</p></div>}
             <div style={{ overflow: "hidden", height: 0, width: 0 }}>
                 <div id="pdf-content-container" style={{ width: "794px", backgroundColor: "white", padding: "40px" }}>
                    <div id="pdf-header" style={{ borderBottom: '2px solid #333', paddingBottom: '8px', marginBottom: '15px', display: 'flex', justifyContent: 'space-between' }}>
                        {logoDataUri ? <img src={logoDataUri} alt="Logo" style={{width: '150px'}} onLoad={handleImageLoad} onError={handleImageLoad} crossOrigin="anonymous" /> : <div style={{width: '150px', height: '40px', background: '#eee'}}></div>}
                        <div style={{ textAlign: 'right' }}><h1 style={{ fontSize: '16px', fontWeight: 'bold' }}>REGISTRO PRESTACIÓN DE SERVICIO</h1><p style={{ fontSize: '12px' }}>ID: {prestacionIdentifier || serviceId}</p></div>
                    </div>
                    <div id="section-info-general"><SectionTitle>INFORMACIÓN GENERAL</SectionTitle><div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}><ReportField label="Fecha" value={safeFormat(scheduledStartTime, 'dd-MM-yyyy')} /><ReportField label="Hora" value={safeFormat(scheduledStartTime, 'HH:mm')} /><ReportField label="Contrato" value={contract} /><ReportField label="Prestación" value={serviceType?.name} /></div></div>
                    <div id="section-info-cliente"><SectionTitle>CLIENTE</SectionTitle><div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}><ReportField label="Nombre" value={fullServiceData.formEntry?.clientNameAtService || client.name} colSpan={2}/><ReportField label="RUT" value={fullServiceData.formEntry?.clientRutAtService || client.rut} /></div></div>
                    <div id="section-info-vehiculo"><SectionTitle>VEHÍCULO</SectionTitle><div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}><ReportField label="Patente" value={service.vehiclePlateNumber} /><ReportField label="Marca" value={service.vehicleManufacturerName} /><ReportField label="Modelo" value={service.vehicleModelName} /><ReportField label="Color" value={vehicle?.color} /><ReportField label="KM Inicio" value={odometerStart} /><ReportField label="KM Término" value={odometerEnd} /><ReportField label="KM Recorridos" value={totalKms} /><ReportField label="Combustible" value={fuelLevel} /></div></div>
                    <div id="section-detalles-servicio"><SectionTitle>DETALLES DEL SERVICIO</SectionTitle><div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}><ReportField label="Inicio Real" value={safeFormat(actualStartTime, 'HH:mm')} /><ReportField label="Término Real" value={safeFormat(actualEndTime, 'HH:mm')} /><ReportField label="Origen" value={origin} colSpan={2}/><ReportField label="Destino" value={destination} colSpan={2}/></div></div>
                    <div id="section-danos-preexistentes"><SectionTitle>DAÑOS PREEXISTENTES</SectionTitle><div style={{ fontSize: '12px' }}>{damageLog?.length ? damageLog.map((log, i) => ( <div key={i} style={{ borderBottom: '1px solid #eee', padding: '5px 0', display: 'flex', justifyContent: 'space-between' }}><span>{carParts.find(p => p.id === log.part)?.name || log.part}: <strong>{log.type}</strong></span>{log.photoUrl && damageLogPhotoUris[log.part] && <img src={damageLogPhotoUris[log.part]} style={{width: '100px'}} crossOrigin="anonymous" onLoad={handleImageLoad} onError={handleImageLoad} />}</div> )) : <p>Sin daños registrados.</p>}</div></div>
                    <div id="section-set-fotografico"><SectionTitle>FOTOS</SectionTitle><div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>{photoDataUris.map((url, i) => url && <img key={i} src={url} style={{ width: '100%', aspectRatio: '1/1', objectFit: 'cover' }} crossOrigin="anonymous" onLoad={handleImageLoad} onError={handleImageLoad} />)}</div></div>
                    <div id="section-fotos-no-conformidad"><SectionTitle>FOTOS NO CONFORMIDAD</SectionTitle><div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>{nonConformityDataUris.map((url, i) => url && <img key={i} src={url} style={{ width: '100%', aspectRatio: '1/1', objectFit: 'cover' }} crossOrigin="anonymous" onLoad={handleImageLoad} onError={handleImageLoad} />)}</div></div>
                    <div id="section-cierre-firma"><SectionTitle>CONFORMIDAD</SectionTitle><div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '20px', alignItems: 'flex-end' }}><div style={{ border: '1px solid #eee', padding: '10px', borderRadius: '4px' }}><p style={{ fontSize: '10px', fontStyle: 'italic' }}>{conformityAccepted === false ? (nonConformityReason || CONFORMITY_TEXTS.rejected) : CONFORMITY_TEXTS.accepted}</p></div><div style={{ textAlign: 'center' }}>{signatureDataUri && <img src={signatureDataUri} style={{ maxHeight: '80px' }} crossOrigin="anonymous" onLoad={handleImageLoad} onError={handleImageLoad} />}<div style={{ borderTop: '1px solid #333', marginTop: '5px' }}><p style={{ fontSize: '10px' }}>Firma Cliente</p></div></div></div></div>
                 </div>
            </div>
        </div>
    );
}