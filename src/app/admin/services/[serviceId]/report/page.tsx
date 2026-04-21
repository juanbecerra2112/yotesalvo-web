
'use client';

import { useMemo, useState, useEffect } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser, useFirebaseApp } from '@/firebase';
import { doc, collection, query, where, updateDoc } from 'firebase/firestore';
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
    { id: 'door-front-right', name: 'Puerta Delantera Derecha' },
    { id: 'door-rear-right', name: 'Puerta Trasera Derecha' },
    { id: 'fender-rear-right', name: 'Tapabarro Trasero Derecho' },
    { id: 'tire-front-left', name: 'Neumático Delantero Izquierdo' },
    { id: 'tire-front-right', name: 'Neumático Delantero Derecho' },
    { id: 'tire-rear-left', name: 'Neumático Trasero Izquierdo' },
    { id: 'tire-rear-right', name: 'Neumático Trasero Derecho' },
];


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


    // Fetch the single service document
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

    // Fetch all related collections for joining
    const clientsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'clients') : null, [firestore]);
    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const vehiclesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicles') : null, [firestore]);
    const modelsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleModels') : null, [firestore]);
    const manufacturersQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleManufacturers') : null, [firestore]);
    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);

    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<Vehicle & {modelId: string}>(vehiclesQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<VehicleModel & {manufacturerId: string}>(modelsQuery);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const isLoadingCoreData = isLoadingService || isLoadingFormEntry || isLoadingClients || isLoadingDrivers || isLoadingVehicles || isLoadingModels || isLoadingManufacturers || isLoadingServiceTypes;

    // --- Client-side Join ---
    const fullServiceData = useMemo(() => {
        if (!service || !clients || !drivers || !vehicles || !models || !manufacturers || !serviceTypes) return null;

        const clientMap = new Map(clients.map(c => [c.id, c]));
        const driverMap = new Map(drivers.map(d => [d.id, d]));
        const modelMap = new Map(models.map(m => [m.id, m]));
        const manufacturerMap = new Map(manufacturers.map(m => [m.id, m]));
        const serviceTypeMap = new Map(serviceTypes.map(st => [st.id, st]));
        
        const vehicleMap = new Map();
        vehicles.forEach(v => {
            const model = modelMap.get(v.modelId);
            const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;
            if (model && manufacturer) {
                vehicleMap.set(v.id, { ...v, model: { ...model, manufacturer } });
            }
        });

        const client = clientMap.get(service.clientId);
        const driver = driverMap.get(service.driverId);
        const vehicle = vehicleMap.get(service.vehicleId);
        const serviceType = serviceTypeMap.get(service.serviceTypeId);

        if (!client || !driver || !vehicle || !serviceType) return null;

        return { ...service, client, driver, vehicle, serviceType, formEntry } as FullServiceWithEntry;

    }, [service, formEntry, clients, drivers, vehicles, models, manufacturers, serviceTypes]);
    
    // Effect for non-finalizing viewers
    useEffect(() => {
        if (!isFinalizing && fullServiceData?.reportUrl) {
            window.location.replace(fullServiceData.reportUrl);
        }
    }, [isFinalizing, fullServiceData]);

    const handleImageLoad = () => {
        setLoadedImages(prev => prev + 1);
    };

    // Effect for image proxying
    useEffect(() => {
        if (!fullServiceData) return;

        const proxyImages = async () => {
            setIsProxyingImages(true);
            setLoadedImages(0);
            try {
                const logoUrl = "https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31";
                const photoUrls = fullServiceData.formEntry?.photos || [];
                const signatureUri = fullServiceData.formEntry?.signatureUri;
                const nonConformityPhotoUrls = fullServiceData.formEntry?.nonConformityPhotos || [];
                const damageLog = fullServiceData.formEntry?.damageLog || [];
                const damagePhotoUrls = damageLog.filter(d => d.photoUrl).map(d => ({id: d.part, url: d.photoUrl!}));

                setTotalImages(1 + photoUrls.length + (signatureUri ? 1 : 0) + nonConformityPhotoUrls.length + damagePhotoUrls.length);
                
                const logoPromise = getImageAsDataUri({ imageUrl: logoUrl });
                const photoPromises = photoUrls.map(url => getImageAsDataUri({ imageUrl: url }).catch(e => { console.warn(`Failed to proxy image: ${url}`, e); return null; }));
                const nonConformityPromises = nonConformityPhotoUrls.map(url => getImageAsDataUri({ imageUrl: url }).catch(e => { console.warn(`Failed to proxy non-conformity image: ${url}`, e); return null; }));
                const damageLogPromises = damagePhotoUrls.map(d => getImageAsDataUri({ imageUrl: d.url }).then(res => ({id: d.id, dataUri: res.dataUri})).catch(e => { console.warn(`Failed to proxy damage image: ${d.url}`, e); return null; }));

                const [logoResult, photoResults, nonConformityResults, damageLogResults] = await Promise.all([
                    logoPromise,
                    Promise.all(photoPromises),
                    Promise.all(nonConformityPromises),
                    Promise.all(damageLogPromises)
                ]);
                
                if (logoResult) setLogoDataUri(logoResult.dataUri);
                if (signatureUri) setSignatureDataUri(signatureUri);
                setPhotoDataUris(photoResults.map(p => p ? p.dataUri : null));
                setNonConformityDataUris(nonConformityResults.map(p => p ? p.dataUri : null));
                setDamageLogPhotoUris(damageLogResults.reduce((acc, res) => {
                    if (res) acc[res.id] = res.dataUri;
                    return acc;
                }, {} as Record<string, string>));


            } catch (error: any) {
                console.error("Error proxying images:", error);
                toast({ variant: 'destructive', title: 'Error al cargar imagen', description: 'Una o más imágenes no se pudieron cargar. Revisa la consola.', });
            } finally {
                setIsProxyingImages(false);
            }
        };

        proxyImages();
    }, [fullServiceData, toast]);

    // Effect for finalization and upload
     useEffect(() => {
        if (!isFinalizing || !fullServiceData || !allImagesLoaded || fullServiceData.reportUrl) {
            return;
        }

        const generateAndUpload = async () => {
            setGenerationMessage('Generando PDF del reporte...');
            
            try {
                const pdf = new jsPDF("p", "mm", "a4");
                const pdfWidth = pdf.internal.pageSize.getWidth();
                const pageIds = ["pdf-page-1", "pdf-page-2"];

                for (let i = 0; i < pageIds.length; i++) {
                    const element = document.getElementById(pageIds[i]);
                    if (element) {
                        const canvas = await html2canvas(element, {
                            scale: 2,
                            useCORS: true,
                            logging: false,
                            backgroundColor: "#ffffff",
                            windowWidth: 794,
                            width: 794
                        });

                        const imgData = canvas.toDataURL('image/jpeg', 0.8);
                        const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
                        
                        if (i > 0) {
                            pdf.addPage();
                        }
                        pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
                    }
                }
                
                const pageCount = pdf.internal.getNumberOfPages();
                for (let i = 1; i <= pageCount; i++) {
                    pdf.setPage(i);
                    pdf.setFontSize(8);
                    pdf.setTextColor(150);
                    pdf.text(
                        `Hoja ${i} de ${pageCount}`,
                        pdf.internal.pageSize.getWidth() - 10,
                        pdf.internal.pageSize.getHeight() - 10,
                        { align: 'right' }
                    );
                }
                
                const pdfDataUri = pdf.output('datauristring');
                
                setGenerationMessage('Guardando reporte en la nube...');
                const storage = getStorage(firebaseApp);
                const storageRef = ref(storage, `reports/${serviceId}/${Date.now()}.pdf`);
                await uploadString(storageRef, pdfDataUri, 'data_url');
                const downloadUrl = await getDownloadURL(storageRef);

                setGenerationMessage('Actualizando servicio...');
                const serviceDocRef = doc(firestore, 'services', serviceId);
                await updateDoc(serviceDocRef, { reportUrl: downloadUrl, status: 'FINALIZADO' });

                toast({ title: "Reporte Guardado", description: "El PDF se ha guardado y el servicio está finalizado." });

                
                // Send Email notification
                if (fullServiceData.clientEmail) {
                    sendReportByEmail({ 
                        serviceId,
                        reportUrl: downloadUrl,
                        clientEmail: fullServiceData.clientEmail,
                        clientName: fullServiceData.clientName || 'Cliente',
                        serviceTypeName: fullServiceData.serviceTypeName || 'Servicio',
                        clientId: fullServiceData.clientId,
                    }).then(result => {
                        if (result.success) {
                            toast({ title: 'Email Enviado', description: 'Se ha notificado al cliente con el reporte por correo.' });
                        } else {
                             toast({ variant: 'destructive', title: 'Error de Email', description: result.message });
                        }
                    });
                } else {
                     toast({ variant: 'destructive', title: 'Error de Email', description: 'No se pudo enviar correo: Email no registrado.' });
                }

                // Send WhatsApp notification
                if (fullServiceData.clientPhone) {
                    sendReportWhatsApp({
                        serviceId,
                        reportUrl: downloadUrl,
                        clientPhone: fullServiceData.clientPhone,
                        clientName: fullServiceData.clientName || 'Cliente',
                        serviceTypeName: fullServiceData.serviceTypeName || 'Servicio',
                        prestacionIdentifier: fullServiceData.prestacionIdentifier,
                        clientId: fullServiceData.clientId,
                    }).then(result => {
                        if (result.success) {
                            toast({ title: 'WhatsApp Enviado', description: 'Se ha notificado al cliente con el reporte.' });
                        } else {
                            toast({ variant: 'destructive', title: 'Error de WhatsApp', description: result.message });
                        }
                    });
                } else {
                     toast({ variant: 'destructive', title: 'Error de WhatsApp', description: 'No se pudo enviar mensaje: Teléfono no registrado.' });
                }
                

                if (redirectPath) {
                    router.push(redirectPath);
                }

            } catch (err: any) {
                console.error("Finalization error:", err);
                toast({ variant: 'destructive', title: 'Error de Generación', description: `No se pudo generar el PDF: ${err.message}`});
                setIsGenerating(false);
            }
        };

        // Delay generation slightly to ensure all images are rendered
        const timer = setTimeout(generateAndUpload, 500);
        return () => clearTimeout(timer);

    }, [isFinalizing, fullServiceData, allImagesLoaded, redirectPath, firebaseApp, firestore, serviceId, router, toast]);

    const isLoading = isLoadingCoreData || isProxyingImages;

    if (isLoading) {
       return (
         <div className="bg-white min-h-screen p-8 flex items-center justify-center">
             <div className="flex flex-col items-center gap-4">
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
                <p className="text-muted-foreground">Cargando datos del reporte...</p>
             </div>
         </div>
       )
    }

    if (!fullServiceData) {
        return <div className="p-8 text-center bg-white text-black">Reporte no encontrado o datos incompletos.</div>
    }

    if (fullServiceData.reportUrl && !isFinalizing) {
        return (
            <div className="bg-white min-h-screen p-8 flex items-center justify-center">
                <p className="text-muted-foreground">Redirigiendo al reporte guardado...</p>
            </div>
        );
    }

    if (!fullServiceData.formEntry && !isFinalizing) {
        return (
            <div className="bg-white min-h-screen p-8 flex items-center justify-center">
                <div className="text-center space-y-2">
                    <h2 className="text-xl font-bold">Reporte No Generado</h2>
                    <p className="text-muted-foreground">El conductor aún no ha finalizado este servicio para generar el reporte.</p>
                </div>
            </div>
        )
    }

    const { vehicle, client, serviceType, scheduledStartTime, actualStartTime, actualEndTime, origin, destination, contract, prestacionIdentifier, driver } = fullServiceData;
    const { odometerStart, odometerEnd, fuelLevel, photos, conformityAccepted, nonConformityReason, signatureUri, nonConformityPhotos, damageLog } = fullServiceData.formEntry || {};

    const totalKms = (odometerEnd && odometerStart) ? odometerEnd - odometerStart : 'N/A';
    
    const safeFormat = (date: any, formatString: string) => {
        if (!date) return '---';
        const dateObj = date.toDate ? date.toDate() : new Date(date);
        if (isNaN(dateObj.getTime())) return '---';
        return format(dateObj, formatString, { locale: es });
    };
    
    const ReportField = ({ label, value, colSpan = 1 }: { label: string, value: React.ReactNode, colSpan?: number }) => (
        <div style={{ gridColumn: `span ${colSpan}` }}>
            <p style={{ fontSize: '10px', color: '#666', margin: '0 0 2px 0', textTransform: 'uppercase' }}>{label}</p>
            <p style={{ fontSize: '12px', fontWeight: '500', margin: 0, borderBottom: '1px solid #eee', paddingBottom: '4px' }}>{value || '---'}</p>
        </div>
    );
    
    const SectionTitle = ({ children }: { children: React.ReactNode }) => (
        <h2 style={{ fontSize: '14px', fontWeight: 'bold', color: 'hsl(var(--primary))', borderBottom: '2px solid hsl(var(--primary))', paddingBottom: '4px', marginTop: '15px', marginBottom: '10px' }}>
            {children}
        </h2>
    );
    
    const ConformityBlock = () => {
        if (conformityAccepted === false) {
            return (
                <div style={{ border: '1px solid #eee', padding: '12px', borderRadius: '5px' }}>
                    <p style={{ fontSize: '11px', margin: '0 0 4px 0', fontWeight: 'bold' }}>Observaciones del Cliente:</p>
                    <p style={{ fontSize: '11px', margin: 0, fontStyle: 'italic', color: '#333', whiteSpace: 'pre-wrap' }}>
                        {nonConformityReason || 'Sin observaciones detalladas.'}
                    </p>
                </div>
            );
        }
        return (
            <div style={{ border: '1px solid #eee', padding: '12px', borderRadius: '5px' }}>
                <p style={{ fontSize: '10px', fontStyle: 'italic', color: '#333' }}>
                    {CONFORMITY_TEXTS.accepted || 'Servicio realizado conforme y sin observaciones.'}
                </p>
            </div>
        );
    };

    return (
        <div className="bg-white text-gray-900 font-sans">
             {isGenerating && (
                <div className="fixed inset-0 bg-white/80 backdrop-blur-sm z-50 flex items-center justify-center">
                    <div className="flex flex-col items-center gap-4">
                        <Loader2 className="h-12 w-12 animate-spin text-primary" />
                        <p className="text-muted-foreground font-medium">{generationMessage}</p>
                    </div>
                </div>
            )}
             <div style={{ overflow: "hidden", height: 0, width: 0 }}>
                 <div id="pdf-page-1" style={{ width: "794px", minHeight: "1123px", padding: "40px", backgroundColor: "white", color: "black", fontFamily: "Arial, sans-serif", boxSizing: "border-box", display: "flex", flexDirection: "column" }}>
                    <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #333', paddingBottom: '8px', marginBottom: '15px' }}>
                        <div style={{ width: '150px' }}>
                            {logoDataUri ? <img src={logoDataUri} alt="Logo" style={{width: '150px', height: 'auto'}} onLoad={handleImageLoad} crossOrigin="anonymous" /> : <div style={{height: '40px', width: '150px', backgroundColor: '#f0f0f0'}}></div>}
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <h1 style={{ fontSize: '16px', fontWeight: 'bold', margin: '0 0 5px 0' }}>REGISTRO PRESTACIÓN DE SERVICIO</h1>
                            <p style={{ margin: '0', fontSize: '12px' }}><strong>ID Servicio:</strong> {prestacionIdentifier || serviceId}</p>
                        </div>
                    </header>

                    <div style={{ breakInside: 'avoid' }}>
                        <SectionTitle>INFORMACIÓN GENERAL</SectionTitle>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px 12px' }}>
                            <ReportField label="Fecha Servicio" value={safeFormat(scheduledStartTime, 'dd-MM-yyyy')} />
                            <ReportField label="Hora" value={safeFormat(scheduledStartTime, 'HH:mm')} />
                            <ReportField label="Contrato" value={contract} />
                            <ReportField label="Tipo Prestación" value={serviceType?.name} />
                        </div>
                    </div>

                    <div style={{ breakInside: 'avoid' }}>
                        <SectionTitle>INFORMACIÓN DEL CLIENTE</SectionTitle>
                         <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px 12px' }}>
                            <ReportField label="Nombre" value={fullServiceData.formEntry?.clientNameAtService || client.name} colSpan={2}/>
                            <ReportField label="RUT" value={fullServiceData.formEntry?.clientRutAtService || client.rut} />
                        </div>
                    </div>

                    <div style={{ breakInside: 'avoid' }}>
                        <SectionTitle>INFORMACIÓN DEL VEHÍCULO</SectionTitle>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px 12px' }}>
                            <ReportField label="Patente" value={vehicle?.plateNumber} />
                            <ReportField label="Marca" value={vehicle?.model.manufacturer.name} />
                            <ReportField label="Modelo" value={vehicle?.model.name} />
                            <ReportField label="Color" value={vehicle?.color} />
                            <ReportField label="KM Inicio" value={odometerStart?.toLocaleString('es-CL')} />
                            <ReportField label="KM Término" value={odometerEnd?.toLocaleString('es-CL')} />
                            <ReportField label="KM Recorridos" value={totalKms} />
                            <ReportField label="Nivel Combustible" value={fuelLevel} />
                        </div>
                    </div>

                    <div style={{ breakInside: 'avoid' }}>
                        <SectionTitle>DETALLES DEL SERVICIO</SectionTitle>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px 12px' }}>
                            <ReportField label="Hora Inicio" value={safeFormat(actualStartTime, 'HH:mm')} />
                            <ReportField label="Hora Término" value={safeFormat(actualEndTime, 'HH:mm')} />
                            <ReportField label="Origen" value={origin} colSpan={2}/>
                            <ReportField label="Destino" value={destination} colSpan={2}/>
                        </div>
                    </div>
                    
                    <footer style={{ borderTop: '2px solid #333', paddingTop: '8px', marginTop: 'auto', fontSize: '9px', color: '#666', textAlign: 'center' }}>
                        <p style={{ margin: 0 }}>Servicio realizado por: {driver.name} {driver.lastName1 || ''} - RUT: {driver.rut || 'N/A'}</p>
                        <p style={{ margin: 0 }}>Fecha de Generación de Reporte: {format(new Date(), "d 'de' MMMM, yyyy 'a las' HH:mm", { locale: es })}</p>
                    </footer>
                 </div>
                 <div id="pdf-page-2" style={{ width: "794px", minHeight: "1123px", padding: "40px", backgroundColor: "white", color: "black", fontFamily: "Arial, sans-serif", boxSizing: "border-box", display: "flex", flexDirection: "column" }}>
                    
                    <div style={{ breakInside: 'avoid' }}>
                        <SectionTitle>DAÑOS PREEXISTENTES</SectionTitle>
                        <div style={{ fontSize: '12px' }}>
                            {damageLog && damageLog.length > 0 ? (
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px' }}>
                                    {damageLog.map((log, index) => {
                                        const partName = carParts.find(p => p.id === log.part)?.name || log.part;
                                        const photoUri = log.photoUrl ? damageLogPhotoUris[log.part] : null; // Use the flawed map for now
                                        
                                        return (
                                            <div key={index} style={{ borderBottom: index < damageLog.length - 1 ? '1px solid #eee' : 'none', paddingBottom: '10px', display: 'flex', gap: '10px', alignItems: 'center' }}>
                                                <div style={{ flex: 1 }}>
                                                    <p style={{ margin: 0, fontWeight: 'bold' }}>{partName}:</p>
                                                    <p style={{ margin: '2px 0 0 0' }}>{log.type}</p>
                                                </div>
                                                {photoUri ? (
                                                    <img src={photoUri} alt={`Daño en ${partName}`} style={{ width: '120px', height: 'auto', borderRadius: '4px', border: '1px solid #ddd' }} onLoad={handleImageLoad} crossOrigin="anonymous" />
                                                ) : null}
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                 <p style={{ margin: 0, color: '#666', border: '1px solid #eee', padding: '12px', borderRadius: '5px' }}>Vehículo recepcionado sin daños registrados en la inspección visual.</p>
                            )}
                        </div>
                    </div>

                    <div style={{ breakInside: 'avoid' }}>
                        <SectionTitle>SET FOTOGRÁFICO GENERAL</SectionTitle>
                        {(photoDataUris && photoDataUris.length > 0) ? (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                                {photoDataUris.map((url, index) => (
                                    <div key={index} style={{ border: '1px solid #ddd', padding: '2px', borderRadius: '4px' }}>
                                        {url ? <img src={url} alt={`Foto ${index + 1}`} style={{ objectFit: 'cover', width: '100%', aspectRatio: '1 / 1' }} onLoad={handleImageLoad} crossOrigin="anonymous" /> : <div style={{ height: '180px', width: '100%', backgroundColor: '#f0f0f0' }}></div>}
                                    </div>
                                ))}
                            </div>
                        ) : <p style={{ fontSize: '12px', color: '#666' }}>No se adjuntaron fotografías generales.</p>}
                    </div>
                    
                    {nonConformityDataUris && nonConformityDataUris.length > 0 && (
                        <div style={{ breakInside: 'avoid' }}>
                            <SectionTitle>FOTOGRAFÍAS DE NO CONFORMIDAD</SectionTitle>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                                {nonConformityDataUris.map((url, index) => (
                                    <div key={`nc-${index}`} style={{ border: '1px solid #ddd', padding: '2px', borderRadius: '4px' }}>
                                        {url ? <img src={url} alt={`Foto No Conformidad ${index + 1}`} style={{ objectFit: 'cover', width: '100%', aspectRatio: '1 / 1' }} onLoad={handleImageLoad} crossOrigin="anonymous" /> : <div style={{ height: '180px', width: '100%', backgroundColor: '#f0f0f0' }}></div>}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <div style={{ marginTop: 'auto', breakInside: 'avoid' }}>
                        <SectionTitle>CONFORMIDAD Y FIRMA</SectionTitle>
                        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '20px', alignItems: 'flex-end' }}>
                            <ConformityBlock />
                            <div>
                                <div style={{ border: '1px solid #ddd', padding: '5px', borderRadius: '4px', backgroundColor: '#fafafa', minHeight: '80px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    {signatureDataUri ? <img src={signatureDataUri} alt="Firma" style={{maxWidth: '200px', maxHeight: '100px'}} onLoad={handleImageLoad} crossOrigin="anonymous" /> : <p style={{fontSize: '10px', color: '#999'}}>Sin firma</p>}
                                </div>
                                <div style={{ borderTop: '1px solid #333', marginTop: '10px', paddingTop: '5px', textAlign: 'center' }}>
                                    <p style={{ fontSize: '12px', margin: 0 }}>Firma Cliente</p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <footer style={{ borderTop: '2px solid #333', paddingTop: '8px', marginTop: '20px', fontSize: '9px', color: '#666', textAlign: 'center' }}>
                        <p style={{ margin: 0 }}>Servicio realizado por: {driver.name} {driver.lastName1 || ''} - RUT: {driver.rut || 'N/A'}</p>
                        <p style={{ margin: 0 }}>Fecha de Generación de Reporte: {format(new Date(), "d 'de' MMMM, yyyy 'a las' HH:mm", { locale: es })}</p>
                    </footer>
                 </div>
            </div>
        </div>
    );
}
