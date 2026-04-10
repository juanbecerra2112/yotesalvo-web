'use client';

import { useMemo, useState, useEffect, useRef } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser, useFirebaseApp } from '@/firebase';
import { doc, collection, query, where } from 'firebase/firestore';
import { ref, uploadString, getDownloadURL, getStorage } from 'firebase/storage';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import Image from 'next/image';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { Loader2, MailCheck, AlertTriangle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { sendReportByEmail } from '@/ai/flows/send-report-flow';
import { getImageAsDataUri } from '@/ai/flows/image-proxy-flow';

import type { Service, Client, Driver, Vehicle, VehicleModel, VehicleManufacturer, ServiceType } from '@/lib/types';

interface ServiceFormEntry {
    id: string;
    driverNotes?: string;
    photos?: string[];
    odometerStart?: number;
    fuelLevel?: string;
    odometerEnd?: number;
    clientNameAtService?: string;
    clientRutAtService?: string;
    signatureUri?: string;
    submissionDateTime?: any;
}

// Raw types for client-side join
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string; vehicleId: string; serviceTypeId: string; serviceFormEntryId?: string; };
type RawVehicle = Omit<Vehicle, 'id' | 'model' | 'plateNumber'> & { id: string, modelId: string, plateNumber: string };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer' > & { id: string; manufacturerId: string; };

type FullServiceWithEntry = Service & { formEntry?: ServiceFormEntry };

const ReportField = ({ label, value }: { label: string, value: React.ReactNode }) => (
    <div className="bg-white flex flex-col px-2 py-1">
        <span className="text-xs font-bold text-gray-800">{label}</span>
        <span className="text-sm uppercase font-medium">{value || '---'}</span>
    </div>
);

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
    <div className="bg-primary text-primary-foreground text-center py-1 text-sm font-bold tracking-wider">
        {children}
    </div>
);

export default function ServiceReportPage() {
    const params = useParams();
    const searchParams = useSearchParams();
    const { toast } = useToast();
    const firebaseApp = useFirebaseApp();

    const serviceId = params.serviceId as string;
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();
    const [isClient, setIsClient] = useState(false);

    const reportRef = useRef<HTMLDivElement>(null);
    const [status, setStatus] = useState<'idle' | 'generating' | 'uploading' | 'sending' | 'sent' | 'error'>('idle');
    const [statusMessage, setStatusMessage] = useState('');
    
    // State for proxied image URIs
    const [logoDataUri, setLogoDataUri] = useState<string | null>(null);
    const [photoDataUris, setPhotoDataUris] = useState<(string | null)[]>([]);
    const [signatureDataUri, setSignatureDataUri] = useState<string | null>(null);
    const [isProxyingImages, setIsProxyingImages] = useState(true);

    useEffect(() => {
        setIsClient(true);
    }, []);

    // Fetch the single service document
    const serviceRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'services', serviceId) : null, [firestore, user, serviceId]);
    const { data: service, isLoading: isLoadingService } = useDoc<RawService>(serviceRef);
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
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<RawVehicle>(vehiclesQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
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

    useEffect(() => {
        if (!fullServiceData) return;

        const proxyImages = async () => {
            setIsProxyingImages(true);
            try {
                // Logo
                const logoUrl = "https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31";
                const logoPromise = getImageAsDataUri({ imageUrl: logoUrl });

                // Photos
                const photoUrls = fullServiceData.formEntry?.photos || [];
                const photoPromises = photoUrls.map(url =>
                    getImageAsDataUri({ imageUrl: url })
                );
                
                // Wait for logo and photos
                const [logoResult, ...photoResults] = await Promise.all([logoPromise, ...photoPromises]);
                
                setLogoDataUri(logoResult.dataUri);
                setPhotoDataUris(photoResults.map(p => p.dataUri));
                
                // Signature is already a data URI, handle directly
                const signatureUri = fullServiceData.formEntry?.signatureUri;
                if (signatureUri) {
                    setSignatureDataUri(signatureUri);
                }


            } catch (error: any) {
                console.error("Error proxying images:", error);
                if (error.message && error.message.includes('Failed to fetch image from storage')) {
                     toast({
                        variant: 'destructive',
                        title: 'Error al cargar imagen',
                        description: 'Una o más imágenes no se pudieron cargar. Revisa la consola.',
                    });
                } else {
                     toast({
                        variant: 'destructive',
                        title: 'Error inesperado',
                        description: 'Ocurrió un error al preparar el reporte.',
                    });
                }
            } finally {
                setIsProxyingImages(false);
            }
        };

        proxyImages();
    }, [fullServiceData, toast]);

    useEffect(() => {
        const shouldSendEmail = searchParams.get('email') === 'true';
        if (shouldSendEmail && fullServiceData && status === 'idle' && reportRef.current && !isProxyingImages) {
            
            const generateAndSend = async () => {
                if (!reportRef.current) {
                    setStatus('error');
                    setStatusMessage('No se pudo encontrar el contenido del reporte.');
                    return;
                }
                
                setStatus('generating');
                setStatusMessage('Generando PDF...');

                try {
                    const canvas = await html2canvas(reportRef.current, {
                        scale: 2,
                        useCORS: true,
                        allowTaint: false,
                        logging: false,
                        onclone: (document) => {
                            const overlay = document.getElementById('status-overlay');
                            if (overlay) overlay.style.display = 'none';
                        }
                    });
                    
                    const pdf = new jsPDF({ orientation: 'p', unit: 'px', format: 'a4' });
                    
                    const pdfWidth = pdf.internal.pageSize.getWidth();
                    const pdfHeight = pdf.internal.pageSize.getHeight();
                    const imgRatio = canvas.width / canvas.height;
                    
                    let finalWidth = pdfWidth;
                    let finalHeight = pdfWidth / imgRatio;

                    if (finalHeight > pdfHeight) {
                        finalHeight = pdfHeight;
                        finalWidth = pdfHeight * imgRatio;
                    }
                    
                    pdf.addImage(canvas, 'JPEG', 0, 0, finalWidth, finalHeight, undefined, 'FAST');
                    const pdfDataUri = pdf.output('datauristring');
                    
                    // UPLOAD to Storage from client
                    setStatus('uploading');
                    setStatusMessage('Subiendo reporte a almacenamiento...');
                    const storage = getStorage(firebaseApp);
                    const reportFileRef = ref(storage, `reports/${fullServiceData.id}/report-${Date.now()}.pdf`);
                    await uploadString(reportFileRef, pdfDataUri, 'data_url');
                    const pdfUrl = await getDownloadURL(reportFileRef);


                    // SEND URL to server action
                    setStatus('sending');
                    setStatusMessage('Enviando correo...');
                    
                    const result = await sendReportByEmail({
                        serviceId: fullServiceData.id,
                        clientEmail: fullServiceData.client.email || '',
                        clientName: fullServiceData.client.name,
                        pdfUrl: pdfUrl
                    });

                    if (result.success) {
                        setStatus('sent');
                        setStatusMessage('¡Reporte enviado con éxito!');
                        toast({
                            title: 'Correo Enviado',
                            description: `El reporte ha sido enviado a ${fullServiceData.client.email}.`,
                        });
                         setTimeout(() => {
                            window.close();
                        }, 3000);
                    } else {
                        throw new Error(result.message || 'Error desconocido del flujo de envío.');
                    }
                } catch (err: any) {
                    setStatus('error');
                    setStatusMessage(err.message || 'Ocurrió un error inesperado.');
                    toast({
                        variant: 'destructive',
                        title: 'Error de Envío',
                        description: err.message,
                    });
                }
            };

            setTimeout(generateAndSend, 500); // Short delay to ensure images render from data URI
        }

    }, [searchParams, fullServiceData, status, toast, isProxyingImages, firebaseApp]);


    if (isLoadingCoreData || isProxyingImages) {
       return (
         <div className="bg-white min-h-screen p-8">
             <div className="max-w-4xl mx-auto space-y-4">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-32 w-full" />
                <Skeleton className="h-32 w-full" />
                <Skeleton className="h-64 w-full" />
             </div>
         </div>
       )
    }

    if (!fullServiceData) {
        return <div className="p-8 text-center bg-white text-black">Reporte no encontrado o datos incompletos.</div>
    }

    const { vehicle, client, serviceType, scheduledStartTime, actualStartTime, actualEndTime, origin, destination, contract, prestacionIdentifier, driver } = fullServiceData;
    const { odometerStart, odometerEnd, fuelLevel, driverNotes, clientNameAtService, clientRutAtService, signatureUri, photos } = fullServiceData.formEntry || {};

    const totalKms = (odometerEnd && odometerStart) ? odometerEnd - odometerStart : 'N/A';
    const hasDamage = driverNotes && driverNotes.length > 0;

    const safeFormat = (date: any, formatString: string) => {
        if (!date) return '...';
        const dateObj = date.toDate ? date.toDate() : new Date(date);
        if (isNaN(dateObj.getTime())) return '...';
        return format(dateObj, formatString, { locale: es });
    };

    return (
        <>
            {status !== 'idle' && (
                <div id="status-overlay" className="fixed inset-0 bg-gray-900 bg-opacity-80 flex flex-col items-center justify-center z-50 text-white p-4">
                    {['generating', 'sending', 'uploading'].includes(status) && <Loader2 className="h-12 w-12 animate-spin mb-4" />}
                    {status === 'sent' && <MailCheck className="h-12 w-12 text-green-400 mb-4" />}
                    {status === 'error' && <AlertTriangle className="h-12 w-12 text-red-400 mb-4" />}
                    
                    <p className="text-xl font-semibold">{statusMessage}</p>

                    {status === 'sent' && <p className="text-sm mt-2 text-gray-300">Esta ventana se cerrará automáticamente.</p>}
                    
                    {status === 'error' && (
                        <Button onClick={() => window.location.reload()} className="mt-6">
                            Reintentar
                        </Button>
                    )}
                </div>
            )}
            <div ref={reportRef} className="bg-white min-h-screen text-gray-900 font-sans">
                <div className="max-w-4xl mx-auto p-2 sm:p-4 md:p-6 space-y-4">
                    <header className="flex justify-between items-center mb-4">
                        <div className="w-48">
                            {logoDataUri ? (
                                <Image
                                    src={logoDataUri}
                                    alt="YOTESALVO.CL Logo"
                                    width={200}
                                    height={53}
                                    priority
                                    crossOrigin="anonymous"
                                />
                            ) : <Skeleton className="h-[53px] w-[200px]" />}
                        </div>
                        <div className="border-2 border-dashed border-gray-600 px-4 py-2">
                            <h1 className="text-lg font-bold tracking-wider">REGISTRO PRESTACIÓN DE SERVICIO</h1>
                        </div>
                    </header>

                    <div className="grid grid-cols-4 gap-px bg-gray-600 border border-gray-600">
                        <ReportField label="Fecha" value={isClient ? safeFormat(scheduledStartTime, 'dd-MM-yyyy') : '...'} />
                        <ReportField label="Nº Prestación" value={prestacionIdentifier || serviceId} />
                        <ReportField label="Contrato" value={contract} />
                        <ReportField label="Tipo de Prestación" value={serviceType?.name} />
                    </div>
                    
                    <SectionTitle>INFORMACIÓN DEL CLIENTE</SectionTitle>
                    <div className="grid grid-cols-3 gap-px bg-gray-600 border border-gray-600">
                        <ReportField label="Nombre" value={clientNameAtService || client.name} />
                        <ReportField label="RUT" value={clientRutAtService || client.rut} />
                        <ReportField label="Teléfono" value={client.phone} />
                    </div>

                    <SectionTitle>INFORMACIÓN DEL VEHÍCULO</SectionTitle>
                    <div className="grid grid-cols-3 gap-px bg-gray-600 border border-gray-600">
                        <ReportField label="Patente" value={vehicle?.plateNumber} />
                        <ReportField label="Marca" value={vehicle?.model.manufacturer.name} />
                        <ReportField label="Modelo" value={vehicle?.model.name} />
                        <ReportField label="Color" value={vehicle?.color} />
                        <ReportField label="Kilometraje" value={odometerStart?.toLocaleString('es-CL')} />
                        <ReportField label="Nivel Combustible" value={fuelLevel} />
                    </div>

                    <SectionTitle>INFORMACIÓN DEL SERVICIO</SectionTitle>
                    <div className="grid grid-cols-4 gap-px bg-gray-600 border border-gray-600">
                        <ReportField label="Hora Inicio" value={isClient ? safeFormat(actualStartTime, 'dd-MM-yyyy HH:mm') : '...'} />
                        <ReportField label="Hora de Término" value={isClient ? safeFormat(actualEndTime, 'dd-MM-yyyy HH:mm') : '...'} />
                        <ReportField label="KM de Término" value={odometerEnd?.toLocaleString('es-CL')} />
                        <ReportField label="KM Recorridos" value={totalKms} />
                        <ReportField label="Dirección Origen" value={origin} />
                        <ReportField label="Referencia Origen" value={''} />
                        <ReportField label="Dirección Destino" value={destination} />
                        <ReportField label="Referencia Destino" value={''} />
                    </div>
                    
                    <SectionTitle>ESTADO DEL VEHÍCULO AL INICIO DEL SERVICIO</SectionTitle>
                    <div className="grid grid-cols-4 gap-px bg-gray-600 border border-gray-600">
                        <ReportField label="¿Tiene Daños?" value={hasDamage ? 'SI' : 'NO'} />
                        <div className="col-span-3 bg-white px-2 py-1">
                            <p className="text-sm uppercase font-medium h-20 overflow-y-auto whitespace-pre-wrap">{driverNotes || 'Sin observaciones.'}</p>
                        </div>
                    </div>

                    <div className="pt-6">
                        <h3 className="font-bold text-center mb-4">SET FOTOGRÁFICO</h3>
                        {photoDataUris && photoDataUris.length > 0 ? (
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                                {photoDataUris.map((url, index) => (
                                    <div key={index} className="border p-1">
                                        {url ? <Image src={url} alt={`Foto del servicio ${index + 1}`} width={400} height={300} className="object-cover w-full" unoptimized crossOrigin="anonymous" /> : <Skeleton className="w-full aspect-[4/3]" />}
                                    </div>
                                ))}
                            </div>
                        ) : <p className="text-center text-gray-500">No se adjuntaron fotografías.</p>}
                    </div>
                    
                    <div className="pt-6">
                        <h3 className="font-bold text-center mb-4">FIRMA DEL CLIENTE</h3>
                        <div className="flex justify-center items-center">
                            {signatureDataUri ? (
                                <div className="border p-2 bg-gray-50">
                                    <Image src={signatureDataUri} alt="Firma del cliente" width={300} height={150} crossOrigin="anonymous" />
                                </div>
                            ) : <p className="text-center text-gray-500">No se registró firma.</p>}
                        </div>
                    </div>

                    <Separator className="my-6" />

                    <div className="text-center text-xs text-gray-500">
                        <p>Conductor: {driver.name} {driver.lastName1 || ''} - RUT: {driver.rut || 'N/A'}</p>
                        <p>Fecha de Generación de Reporte: {isClient ? format(new Date(), "d 'de' MMMM, yyyy 'a las' HH:mm", { locale: es }) : '...'}</p>
                    </div>
                </div>
            </div>
        </>
    );
}
