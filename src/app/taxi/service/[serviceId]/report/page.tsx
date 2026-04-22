

'use client';

import { useMemo, useState, useEffect } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import { useFirestore, useDoc, useMemoFirebase, useFirebaseApp } from '@/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { getStorage, ref, uploadString, getDownloadURL } from 'firebase/storage';
import { format, isValid } from 'date-fns';
import { es } from 'date-fns/locale';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import Image from 'next/image';

import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { Service, ServiceFormEntry, TaxiMovil } from '@/lib/types';
import { getImageAsDataUri } from '@/ai/flows/image-proxy-flow'; 
import { sendReportByEmail } from '@/ai/flows/send-report-flow';
import { sendReportWhatsApp } from '@/ai/flows/send-report-whatsapp-flow';

export default function TaxiServiceReportPage() {
    const params = useParams();
    const router = useRouter();
    const searchParams = useSearchParams();
    const { toast } = useToast();
    const serviceId = params.serviceId as string;

    const firestore = useFirestore();
    const firebaseApp = useFirebaseApp();

    const isFinalizing = searchParams.get('finalize') === 'true';
    const [isGenerating, setIsGenerating] = useState(isFinalizing);
    const [generationMessage, setGenerationMessage] = useState('Finalizando y generando comprobante PDF...');
    const [logoDataUri, setLogoDataUri] = useState<string | null>(null);
    const [signatureDataUri, setSignatureDataUri] = useState<string | null>(null);
    const [startMapDataUri, setStartMapDataUri] = useState<string | null>(null);
    const [endMapDataUri, setEndMapDataUri] = useState<string | null>(null);
    
    const [totalImages, setTotalImages] = useState(0);
    const [loadedImages, setLoadedImages] = useState(0);
    const allImagesLoaded = totalImages > 0 && loadedImages >= totalImages;

    // Data Fetching
    const serviceRef = useMemoFirebase(() => (firestore && serviceId) ? doc(firestore, 'services', serviceId) : null, [firestore, serviceId]);
    const { data: service, isLoading: isLoadingService } = useDoc<Service>(serviceRef);
    
    const formEntryRef = useMemoFirebase(() => (firestore && service?.serviceFormEntryId) ? doc(firestore, 'services', serviceId, 'formEntries', service.serviceFormEntryId) : null, [firestore, service?.serviceFormEntryId]);
    const { data: formEntry, isLoading: isLoadingFormEntry } = useDoc<ServiceFormEntry>(formEntryRef);
    
    const movilRef = useMemoFirebase(() => (firestore && service?.assignedMovilId) ? doc(firestore, 'taxi_moviles', service.assignedMovilId) : null, [firestore, service?.assignedMovilId]);
    const { data: movil, isLoading: isLoadingMovil } = useDoc<TaxiMovil>(movilRef);

    const isLoading = isLoadingService || isLoadingFormEntry || isLoadingMovil;

    // Redirect if report already exists and not finalizing
    useEffect(() => {
        if (!isFinalizing && service?.reportUrl) {
            window.location.replace(service.reportUrl);
        }
    }, [isFinalizing, service]);

    const handleImageLoad = () => {
        setLoadedImages(prev => prev + 1);
    };

    // Image Proxying Effect
    useEffect(() => {
        if (!formEntry) return;

        const proxyImages = async () => {
            const googleMapsApiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
            
            const startLocationUrl = (formEntry.startLocation && googleMapsApiKey) 
                ? `https://maps.googleapis.com/maps/api/staticmap?center=${formEntry.startLocation.latitude},${formEntry.startLocation.longitude}&zoom=15&size=400x300&maptype=roadmap&markers=color:green%7Clabel:I%7C${formEntry.startLocation.latitude},${formEntry.startLocation.longitude}&key=${googleMapsApiKey}`
                : null;
            
            const endLocationUrl = (formEntry.endLocation && googleMapsApiKey)
                ? `https://maps.googleapis.com/maps/api/staticmap?center=${formEntry.endLocation.latitude},${formEntry.endLocation.longitude}&zoom=15&size=400x300&maptype=roadmap&markers=color:red%7Clabel:F%7C${formEntry.endLocation.latitude},${formEntry.endLocation.longitude}&key=${googleMapsApiKey}`
                : null;

            const urlsToProxy = [
                { url: "https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31", setter: setLogoDataUri },
                { url: formEntry.signatureUri, setter: setSignatureDataUri },
                { url: startLocationUrl, setter: setStartMapDataUri },
                { url: endLocationUrl, setter: setEndMapDataUri },
            ].filter(item => item.url);
            
            setTotalImages(urlsToProxy.length);

            const proxyPromises = urlsToProxy.map(async ({ url, setter }) => {
                try {
                    const result = await getImageAsDataUri({ imageUrl: url! });
                    setter(result.dataUri);
                } catch (error) {
                    console.error(`Failed to proxy image for PDF: ${url}`, error);
                    setter(null);
                }
            });

            await Promise.all(proxyPromises);
        };

        proxyImages();
    }, [formEntry]);
    
    // PDF Generation Effect
    useEffect(() => {
        if (!isFinalizing || !service || !formEntry || !movil || !allImagesLoaded || service.reportUrl) {
            return;
        }

        const generateAndUpload = async () => {
            setGenerationMessage('Generando PDF del reporte...');
            try {
                const pdf = new jsPDF("p", "mm", "a4");
                const pdfWidth = pdf.internal.pageSize.getWidth();
                const pdfPageHeight = pdf.internal.pageSize.getHeight();
                const margin = 15;
                let yPos = margin;
    
                const addElementToPdf = async (elementId: string) => {
                    const element = document.getElementById(elementId);
                    if (!element || element.offsetHeight === 0) return;
    
                    const canvas = await html2canvas(element, { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff', width: element.offsetWidth, windowWidth: element.offsetWidth });
                    const imgData = canvas.toDataURL('image/jpeg', 0.85);
                    const imgHeight = (canvas.height * (pdfWidth - margin * 2)) / canvas.width;
    
                    if (yPos + imgHeight > pdfPageHeight - margin) {
                        pdf.addPage();
                        yPos = margin;
                    }
                    pdf.addImage(imgData, 'JPEG', margin, yPos, pdfWidth - margin * 2, imgHeight);
                    yPos += imgHeight + 5; // Gap between sections
                };
                
                const sectionIds = [
                    "pdf-header", "section-info-general", "section-info-cliente", 
                    "section-prestador", "section-detalles-servicio", "section-ubicaciones",
                    "section-cierre-firma"
                ];

                for (const id of sectionIds) {
                    await addElementToPdf(id);
                }
    
                // Add footer with driver info and page numbers
                const pageCount = pdf.internal.getNumberOfPages();
                const generationDate = format(new Date(), "d 'de' MMMM, yyyy 'a las' HH:mm", { locale: es });
                const driverInfo = `Servicio realizado por: ${movil.nombreConductor || 'N/A'} - RUT: ${movil.rutConductor || 'N/A'}`;

                for (let i = 1; i <= pageCount; i++) {
                    pdf.setPage(i);
                    pdf.setFontSize(8);
                    pdf.setTextColor(150);

                    // First line of footer (Driver Info)
                    pdf.text(driverInfo, margin, pdfPageHeight - 15);
                    
                    // Second line of footer (Generation Date)
                    pdf.text(`Fecha de Generación de Reporte: ${generationDate}`, margin, pdfPageHeight - 10);
                    
                    // Page number on the right
                    pdf.text(
                        `Página ${i} de ${pageCount}`,
                        pdfWidth - margin,
                        pdfPageHeight - 10,
                        { align: 'right' }
                    );
                }
    
                const pdfDataUri = pdf.output('datauristring');
    
                setGenerationMessage('Subiendo comprobante a la nube...');
                const storage = getStorage(firebaseApp);
                const storageRef = ref(storage, `services/${serviceId}/comprobante.pdf`);
                await uploadString(storageRef, pdfDataUri, 'data_url');
                const downloadUrl = await getDownloadURL(storageRef);
    
                setGenerationMessage('Actualizando servicio...');
                await updateDoc(doc(firestore, 'services', serviceId), { reportUrl: downloadUrl });
    
                toast({ title: "Comprobante Guardado", description: "El PDF se ha guardado en el servicio." });
    
                // Send Notifications
                if (service.clientEmail) {
                    sendReportByEmail({ serviceId, reportUrl: downloadUrl, clientEmail: service.clientEmail, clientName: service.clientName || 'Cliente', serviceTypeName: service.serviceTypeName || 'Servicio', clientId: service.clientId });
                }
    
                if (service.clientPhone) {
                    sendReportWhatsApp({ serviceId, reportUrl: downloadUrl, clientPhone: service.clientPhone, clientName: service.clientName || 'Cliente', serviceTypeName: service.serviceTypeName || 'Servicio', prestacionIdentifier: service.prestacionIdentifier, clientId: service.clientId });
                }
    
                router.push('/taxi');
    
            } catch (err: any) {
                console.error("PDF Generation error:", err);
                toast({ variant: 'destructive', title: 'Error de Generación', description: `No se pudo generar el PDF: ${err.message}` });
                setIsGenerating(false);
            }
        };
    
        const timer = setTimeout(generateAndUpload, 500);
        return () => clearTimeout(timer);
    
    }, [isFinalizing, service, formEntry, movil, allImagesLoaded, firebaseApp, router, toast, serviceId]);
    
    const safeFormat = (dateInput: any, formatString: string) => {
        try {
            if (!dateInput) return '---';
            let date: Date;
            if (dateInput.toDate) {
                date = dateInput.toDate();
            } else if (isValid(new Date(dateInput))) {
                date = new Date(dateInput);
            } else {
                return 'Fecha inválida';
            }
            return format(date, formatString, { locale: es });
        } catch {
            return 'Error de formato';
        }
    };

    if (isLoading) {
       return (
         <div className="bg-white min-h-screen p-8 flex items-center justify-center">
             <div className="flex flex-col items-center gap-4">
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
                <p className="text-muted-foreground">Cargando datos del comprobante...</p>
             </div>
         </div>
       );
    }
    
    if (!service || !formEntry || !movil) {
        return <div className="p-8 text-center bg-white text-black">Datos insuficientes para generar el comprobante.</div>
    }
    
    const ConformityStatement = () => {
        if (formEntry.conformityStatus === 'conforme') {
            return `"Declaro que el servicio de traslado ha sido ejecutado en los tiempos establecidos y de manera satisfactoria, cumpliendo con el recorrido acordado y sin incidencias que reportar."`;
        }
        if (formEntry.conformityStatus === 'observaciones') {
            return `"Servicio con observaciones"`;
        }
        return 'Estado de conformidad no registrado.';
    };

    const ReportField = ({ label, value }: { label: string, value: React.ReactNode }) => (
        <div>
            <p style={{ fontSize: '10px', color: '#666', margin: '0 0 2px 0', textTransform: 'uppercase' }}>{label}</p>
            <p style={{ fontSize: '12px', fontWeight: '500', margin: 0, borderBottom: '1px solid #eee', paddingBottom: '4px' }}>{value || '---'}</p>
        </div>
    );
    
    const SectionTitle = ({ children }: { children: React.ReactNode }) => (
        <h2 style={{ fontSize: '14px', fontWeight: 'bold', color: 'hsl(var(--primary))', borderBottom: '2px solid hsl(var(--primary))', paddingBottom: '4px', marginTop: '15px', marginBottom: '10px' }}>
            {children}
        </h2>
    );

    const kmRecorridos = (typeof formEntry.odometerEnd === 'number' && typeof formEntry.odometerStart === 'number') ? formEntry.odometerEnd - formEntry.odometerStart : 'N/A';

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
                 <div id="pdf-content-container" style={{ width: "794px", backgroundColor: "white", color: "black", fontFamily: "Arial, sans-serif" }}>
                    <div id="pdf-header" style={{ padding: "40px 40px 0 40px" }}>
                        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #333', paddingBottom: '8px', marginBottom: '15px' }}>
                            {logoDataUri ? <img src={logoDataUri} alt="Logo" style={{width: '150px'}} onLoad={handleImageLoad} crossOrigin="anonymous"/> : <div style={{height: '40px', width: '150px', backgroundColor: '#f0f0f0'}}></div>}
                            <div style={{ textAlign: 'right' }}>
                                <h1 style={{ fontSize: '16px', fontWeight: 'bold', margin: '0 0 5px 0' }}>REGISTRO PRESTACIÓN DE SERVICIO</h1>
                                <p style={{ margin: '0', fontSize: '12px' }}><strong>ID Servicio:</strong> {service.prestacionIdentifier || service.id}</p>
                            </div>
                        </header>
                    </div>

                    <div id="section-info-general" style={{ padding: "0 40px" }}>
                        <SectionTitle>INFORMACIÓN GENERAL</SectionTitle>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px 12px' }}>
                            <ReportField label="Fecha Servicio" value={safeFormat(service.scheduledStartTime, 'dd-MM-yyyy')} />
                            <ReportField label="Hora" value={safeFormat(service.scheduledStartTime, 'HH:mm')} />
                            <ReportField label="Contrato" value={service.contract} />
                            <ReportField label="Tipo Prestación" value={service.serviceTypeName} />
                        </div>
                    </div>

                    <div id="section-info-cliente" style={{ padding: "0 40px" }}>
                        <SectionTitle>INFORMACIÓN DEL CLIENTE</SectionTitle>
                         <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px 12px' }}>
                            <ReportField label="Nombre" value={service.clientName} />
                            <ReportField label="RUT/Rodera" value={service.client?.rut || 'N/A'} />
                        </div>
                    </div>

                    <div id="section-prestador" style={{ padding: "0 40px" }}>
                        <SectionTitle>PRESTADOR DEL SERVICIO</SectionTitle>
                         <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px 12px' }}>
                            <ReportField label="Patente del Móvil" value={movil.patente} />
                            <ReportField label="Nombre del Conductor" value={movil.nombreConductor} />
                        </div>
                    </div>
                    
                    <div id="section-detalles-servicio" style={{ padding: "0 40px" }}>
                        <SectionTitle>DETALLES DEL SERVICIO</SectionTitle>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px 12px' }}>
                            <ReportField label="Hora Inicio" value={safeFormat(service.actualStartTime, 'HH:mm')} />
                            <ReportField label="Hora Término" value={safeFormat(service.actualEndTime, 'HH:mm')} />
                            <ReportField label="Odómetro Inicial" value={`${formEntry.odometerStart || 0} km`} />
                            <ReportField label="Odómetro Final" value={`${formEntry.odometerEnd || 0} km`} />
                            <ReportField label="Origen" value={service.origin} />
                            <ReportField label="Destino" value={service.destination} />
                            <ReportField label="KILÓMETROS RECORRIDOS" value={`${kmRecorridos} km`} />
                        </div>
                    </div>
                    
                    <div id="section-ubicaciones" style={{ padding: "0 40px" }}>
                        <SectionTitle>UBICACIONES DEL SERVICIO</SectionTitle>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
                            <div>
                                <p style={{fontSize: '12px', fontWeight: 'bold', textAlign: 'center', marginBottom: '5px' }}>Ubicación de Inicio</p>
                                {startMapDataUri ? <img src={startMapDataUri} alt="Mapa Inicio" style={{ width: '100%', borderRadius: '4px', border: '1px solid #eee' }} onLoad={handleImageLoad} crossOrigin="anonymous"/> : <div style={{height: '240px', backgroundColor: '#f0f0f0', display:'flex', alignItems:'center', justifyContent:'center', fontSize: '12px', color: '#999'}}>Ubicación no disponible</div>}
                            </div>
                            <div>
                                <p style={{fontSize: '12px', fontWeight: 'bold', textAlign: 'center', marginBottom: '5px' }}>Ubicación de Término</p>
                                {endMapDataUri ? <img src={endMapDataUri} alt="Mapa Término" style={{ width: '100%', borderRadius: '4px', border: '1px solid #eee' }} onLoad={handleImageLoad} crossOrigin="anonymous"/> : <div style={{height: '240px', backgroundColor: '#f0f0f0', display:'flex', alignItems:'center', justifyContent:'center', fontSize: '12px', color: '#999'}}>Ubicación no disponible</div>}
                            </div>
                        </div>
                    </div>
                    
                    <div id="section-cierre-firma" style={{ padding: "40px" }}>
                        <SectionTitle>CIERRE Y FIRMA</SectionTitle>
                        <div style={{ border: '1px solid #eee', padding: '12px', borderRadius: '5px', marginTop: '20px' }}>
                            <p style={{ fontSize: '10px', fontStyle: 'italic', marginBottom: '8px', color: '#333' }}><ConformityStatement /></p>
                            {formEntry.conformityStatus === 'observaciones' && (
                                <div style={{ padding: '8px', backgroundColor: '#f8f8f8', borderRadius: '4px', marginBottom: '10px' }}>
                                    <p style={{ fontSize: '11px', margin: 0, fontWeight: 'bold' }}>Observaciones del Cliente:</p>
                                    <p style={{ fontSize: '11px', margin: '4px 0 0 0', whiteSpace: 'pre-wrap' }}>{formEntry.conformityNotes || ''}</p>
                                </div>
                            )}
                            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', paddingTop: '8px' }}>
                                <div style={{ border: '1px solid #ddd', padding: '5px', borderRadius: '4px', backgroundColor: '#fafafa', minHeight: '80px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    {signatureDataUri ? <img src={signatureDataUri} alt="Firma del cliente" style={{ maxHeight: '120px', margin: '0 auto' }} onLoad={handleImageLoad} crossOrigin="anonymous"/> : <p>Firma no disponible</p>}
                                </div>
                            </div>
                            <div style={{ borderTop: '1px solid #333', marginTop: '10px', paddingTop: '5px', width: '250px', marginLeft: 'auto', marginRight: '0', textAlign: 'center' }}>
                                <p style={{ fontSize: '12px', margin: 0 }}>Firma Cliente</p>
                            </div>
                        </div>
                    </div>
                 </div>
            </div>
        </div>
    );
}
