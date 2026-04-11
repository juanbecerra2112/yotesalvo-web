
'use client';

import { useMemo, useState, useEffect, useRef } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser, useFirebaseApp } from '@/firebase';
import { doc, collection, query, where, updateDoc } from 'firebase/firestore';
import { getStorage, ref, uploadString, getDownloadURL } from 'firebase/storage';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import Image from 'next/image';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { Loader2 } from 'lucide-react';
import { getImageAsDataUri } from '@/ai/flows/image-proxy-flow';
import { useToast } from '@/hooks/use-toast';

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
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string; vehicleId: string; serviceTypeId: string; serviceFormEntryId?: string; reportUrl?: string; };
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
    
    const [isProxyingImages, setIsProxyingImages] = useState(true);
    const [totalImages, setTotalImages] = useState(0);
    const [loadedImages, setLoadedImages] = useState(0);
    const allImagesLoaded = totalImages > 0 && loadedImages >= totalImages;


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
                const logoPromise = getImageAsDataUri({ imageUrl: logoUrl });

                const photoUrls = fullServiceData.formEntry?.photos || [];
                const photoPromises = photoUrls.map(url =>
                    getImageAsDataUri({ imageUrl: url }).catch(e => { console.warn(`Failed to proxy image: ${url}`, e); return null; })
                );
                
                const signatureUri = fullServiceData.formEntry?.signatureUri;
                const signaturePromise = signatureUri ? Promise.resolve({dataUri: signatureUri}) : Promise.resolve(null);
                
                setTotalImages(1 + photoUrls.length + (signatureUri ? 1 : 0));
                
                const [logoResult, signatureResult, ...photoResults] = await Promise.all([logoPromise, signaturePromise, ...photoPromises]);
                
                if (logoResult) setLogoDataUri(logoResult.dataUri);
                if (signatureResult) setSignatureDataUri(signatureResult.dataUri);
                setPhotoDataUris(photoResults.map(p => p ? p.dataUri : null));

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
            const reportContainer = document.getElementById('report-container');
            if (!reportContainer) return;

            try {
                setGenerationMessage('Generando PDF del reporte...');
                
                const canvas = await html2canvas(reportContainer, { 
                    scale: 2, 
                    useCORS: true, 
                    allowTaint: true, 
                    logging: false, // Set to true for debugging
                    windowWidth: reportContainer.scrollWidth,
                    windowHeight: reportContainer.scrollHeight,
                });
                
                const imgData = canvas.toDataURL('image/jpeg', 0.95);
                const imgWidth = canvas.width;
                const imgHeight = canvas.height;

                const pdf = new jsPDF('l', 'mm', 'a4'); // 'l' for landscape
                const pdfWidth = pdf.internal.pageSize.getWidth();
                const pdfHeight = pdf.internal.pageSize.getHeight();
                
                const ratio = imgWidth / pdfWidth;
                const imgHeightInPdf = imgHeight / ratio;

                let heightLeft = imgHeightInPdf;
                let position = 0;

                pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeightInPdf);
                heightLeft -= pdfHeight;

                while (heightLeft > 0) {
                    position = - (imgHeightInPdf - heightLeft); // Recalculate position as negative offset
                    pdf.addPage();
                    pdf.addImage(imgData, 'JPEG', 0, position, pdfWidth, imgHeightInPdf);
                    heightLeft -= pdfHeight;
                }

                const pdfDataUri = pdf.output('datauristring');
                
                setGenerationMessage('Guardando reporte en la nube...');
                const storage = getStorage(firebaseApp);
                const storageRef = ref(storage, `reports/${serviceId}/${Date.now()}.pdf`);
                await uploadString(storageRef, pdfDataUri, 'data_url');
                const downloadUrl = await getDownloadURL(storageRef);

                setGenerationMessage('Actualizando servicio...');
                const serviceDocRef = doc(firestore, 'services', serviceId);
                await updateDoc(serviceDocRef, { reportUrl: downloadUrl });

                toast({ title: "Reporte Guardado", description: "El PDF se ha guardado y el servicio está finalizado." });
                if (redirectPath) {
                    router.push(redirectPath);
                }
            } catch (err: any) {
                console.error("Finalization error:", err);
                toast({ variant: 'destructive', title: 'Error de Finalización', description: `No se pudo generar el reporte: ${err.message}`});
                setIsGenerating(false);
            }
        };

        generateAndUpload();

    }, [isFinalizing, fullServiceData, allImagesLoaded, redirectPath, firebaseApp, firestore, serviceId, router, toast]);

    if (isLoadingCoreData || isProxyingImages) {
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

    if (!fullServiceData.reportUrl && !isFinalizing) {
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
    const { odometerStart, odometerEnd, fuelLevel, driverNotes, clientNameAtService, clientRutAtService, photos } = fullServiceData.formEntry || {};

    const totalKms = (odometerEnd && odometerStart) ? odometerEnd - odometerStart : 'N/A';
    const hasDamage = driverNotes && driverNotes.length > 0;

    const safeFormat = (date: any, formatString: string) => {
        if (!date) return '...';
        const dateObj = date.toDate ? date.toDate() : new Date(date);
        if (isNaN(dateObj.getTime())) return '...';
        return format(dateObj, formatString, { locale: es });
    };

    return (
        <div className="bg-white min-h-screen text-gray-900 font-sans">
             {isGenerating && (
                <div className="fixed inset-0 bg-white/80 backdrop-blur-sm z-50 flex items-center justify-center">
                    <div className="flex flex-col items-center gap-4">
                        <Loader2 className="h-12 w-12 animate-spin text-primary" />
                        <p className="text-muted-foreground font-medium">{generationMessage}</p>
                    </div>
                </div>
            )}
            <div id="report-container" className="max-w-4xl mx-auto p-2 sm:p-4 md:p-6 space-y-4">
                <header className="flex justify-between items-center mb-4">
                    <div className="w-48">
                        {logoDataUri ? (
                            <Image
                                src={logoDataUri}
                                alt="YOTESALVO.CL Logo"
                                width={200}
                                height={53}
                                priority
                                onLoad={handleImageLoad}
                                crossOrigin="anonymous"
                            />
                        ) : <Skeleton className="h-[53px] w-[200px]" />}
                    </div>
                    <div className="border-2 border-dashed border-gray-600 px-4 py-2">
                        <h1 className="text-lg font-bold tracking-wider">REGISTRO PRESTACIÓN DE SERVICIO</h1>
                    </div>
                </header>

                <div className="grid grid-cols-4 gap-px bg-gray-600 border border-gray-600">
                    <ReportField label="Fecha" value={safeFormat(scheduledStartTime, 'dd-MM-yyyy')} />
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
                    <ReportField label="Hora Inicio" value={safeFormat(actualStartTime, 'dd-MM-yyyy HH:mm')} />
                    <ReportField label="Hora de Término" value={safeFormat(actualEndTime, 'dd-MM-yyyy HH:mm')} />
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
                    {(photoDataUris && photoDataUris.length > 0) ? (
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                            {photoDataUris.map((url, index) => (
                                <div key={index} className="border p-1">
                                    {url ? <Image src={url} alt={`Foto del servicio ${index + 1}`} width={400} height={300} className="object-cover w-full" unoptimized onLoad={handleImageLoad} crossOrigin="anonymous" /> : <Skeleton className="w-full aspect-[4/3]" />}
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
                                <Image src={signatureDataUri} alt="Firma del cliente" width={300} height={150} onLoad={handleImageLoad} crossOrigin="anonymous" />
                            </div>
                        ) : <p className="text-center text-gray-500">No se registró firma.</p>}
                    </div>
                </div>

                <Separator className="my-6" />

                <div className="text-center text-xs text-gray-500">
                    <p>Conductor: {driver.name} {driver.lastName1 || ''} - RUT: {driver.rut || 'N/A'}</p>
                    <p>Fecha de Generación de Reporte: {format(new Date(), "d 'de' MMMM, yyyy 'a las' HH:mm", { locale: es })}</p>
                </div>
            </div>
        </div>
    );
}

