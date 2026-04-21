

'use client';

import Link from 'next/link';
import { useMemo, useState, useEffect, useRef, FormEvent, ChangeEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';

import { useFirestore, useDoc, useMemoFirebase, useUser, useStorage, useFirebaseApp } from '@/firebase';
import { doc, collection, addDoc, updateDoc, writeBatch, serverTimestamp, GeoPoint } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, uploadString } from 'firebase/storage';
import { format, parseISO, isValid } from 'date-fns';
import { es } from 'date-fns/locale';

import type { Service, ServiceFormEntry, TaxiMovil } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { resizeImage } from '@/lib/image-utils';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { User, Phone, Mail, MapPin, Flag, Car, Clock, Loader2, Camera, ArrowLeft, CheckCircle, Fingerprint, Save, FileText, Shield, MessageCircle, X } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { StatusBar } from '@/components/ui/status-bar';
import ServiceMap from '@/app/driver/components/service-map';
import SignaturePad, { type SignaturePadRef } from '@/app/driver/components/signature-pad';
import { useTaxiAuth } from '../../layout';
import { Input } from '@/components/ui/input';
import { sendStartServiceWhatsApp } from '@/ai/flows/send-start-service-whatsapp-flow';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';


export default function TaxiServiceDetailPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const firestore = useFirestore();
    const storage = useStorage();
    const { user } = useUser();
    const { toast } = useToast();
    const router = useRouter();
    const firebaseApp = useFirebaseApp();
    const { movilId } = useTaxiAuth();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [odometerStart, setOdometerStart] = useState<number | undefined>();
    const [odometerEnd, setOdometerEnd] = useState<number | undefined>();
    const signatureRef = useRef<SignaturePadRef>(null);

    // Photo states
    const [odometerStartPhoto, setOdometerStartPhoto] = useState<File | null>(null);
    const [odometerStartPhotoPreview, setOdometerStartPhotoPreview] = useState<string | null>(null);
    const [odometerEndPhoto, setOdometerEndPhoto] = useState<File | null>(null);
    const [odometerEndPhotoPreview, setOdometerEndPhotoPreview] = useState<string | null>(null);

    // New state for conformity
    const [conformityStatus, setConformityStatus] = useState<'conforme' | 'observaciones' | null>(null);
    const [conformityNotes, setConformityNotes] = useState('');

    const serviceRef = useMemoFirebase(() => (firestore && serviceId) ? doc(firestore, 'services', serviceId) : null, [firestore, serviceId]);
    const { data: service, isLoading: isLoadingService } = useDoc<Service>(serviceRef);
    
    const formEntryRef = useMemoFirebase(() => (firestore && service?.serviceFormEntryId) ? doc(firestore, 'services', serviceId, 'formEntries', service.serviceFormEntryId) : null, [firestore, service?.serviceFormEntryId]);
    const { data: formEntry, isLoading: isLoadingFormEntry } = useDoc<ServiceFormEntry>(formEntryRef);
    
    const movilRef = useMemoFirebase(() => (firestore && service?.assignedMovilId) ? doc(firestore, 'taxi_moviles', service.assignedMovilId) : null, [firestore, service?.assignedMovilId]);
    const { data: movil, isLoading: isLoadingMovil } = useDoc<TaxiMovil>(movilRef);

    const isLoading = isLoadingService || isLoadingFormEntry || isLoadingMovil;

    useEffect(() => {
        if (formEntry) {
            setOdometerStart(formEntry.odometerStart);
        }
    }, [formEntry]);
    
     useEffect(() => {
        if (odometerStart !== undefined) {
            setOdometerEnd(odometerStart);
        }
    }, [odometerStart]);
     
    const handlePhotoChange = (setter: (file: File | null) => void, previewSetter: (url: string | null) => void) => async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            if (file.name.toLowerCase().endsWith('.heic')) {
                toast({
                    variant: 'destructive',
                    title: 'Formato no soportado',
                    description: "Por favor, desactive 'Alta Eficiencia' en su cámara o suba un JPEG/PNG.",
                });
                return;
            }
            try {
                const resized = await resizeImage(file);
                setter(resized);
                previewSetter(URL.createObjectURL(resized));
            } catch (error) {
                toast({ variant: 'destructive', title: 'Error', description: 'No se pudo procesar la imagen.' });
            }
        }
    };
    
    const removePhoto = (setter: (file: File | null) => void, previewSetter: (url: string | null) => void, previewUrl: string | null) => () => {
        setter(null);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewSetter(null);
    };

    const handleStartService = async () => {
        if (!user || !firestore || !storage || !service || odometerStart === undefined) {
            setError('Debes ingresar el odómetro inicial para comenzar.');
            return;
        }

        setIsSubmitting(true);
        setError(null);
        
        try {
            const batch = writeBatch(firestore);
            
            let startLocation: GeoPoint | null = null;
            try {
                const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true }));
                startLocation = new GeoPoint(position.coords.latitude, position.coords.longitude);
            } catch (locError) {
                console.warn("Could not get start location", locError);
                toast({ variant: 'destructive', title: 'Advertencia de Ubicación', description: 'No se pudo obtener la ubicación de inicio. El servicio comenzará sin ella.'});
            }

            const formEntryData: Partial<ServiceFormEntry> = {
                serviceId: service.id,
                odometerStart: odometerStart || 0,
            };
            if (startLocation) {
                formEntryData.startLocation = startLocation;
            }

            if (odometerStartPhoto) {
                const photoRef = ref(storage, `services/${serviceId}/odometer_start.jpg`);
                await uploadBytes(photoRef, odometerStartPhoto);
                formEntryData.odometerStartPhotoUrl = await getDownloadURL(photoRef);
            }

            const newFormEntryRef = doc(collection(firestore, 'services', serviceId, 'formEntries'));
            batch.set(newFormEntryRef, formEntryData);
            
            const serviceRef = doc(firestore, 'services', serviceId);
            batch.update(serviceRef, { status: 'EN CURSO', serviceFormEntryId: newFormEntryRef.id, actualStartTime: serverTimestamp() });
            
            await batch.commit();

            if (movil && service.clientPhone) {
                const vehicleInfo = `${movil.marca} ${movil.modelo} (${movil.patente})`;
                sendStartServiceWhatsApp({
                    clientName: service.clientName || 'Cliente',
                    clientPhone: service.clientPhone,
                    driverName: movil.nombreConductor,
                    serviceTypeName: service.serviceTypeName || 'Asistencia',
                    prestacionIdentifier: service.prestacionIdentifier,
                    vehicleInfo: vehicleInfo,
                }).then(result => {
                    if (result.success) toast({ title: 'Cliente Notificado', description: 'Se envió un WhatsApp al cliente informando el inicio del servicio.' });
                    else toast({ variant: 'destructive', title: 'Error de Notificación', description: `No se pudo enviar el WhatsApp: ${result.message}` });
                });
            }

            toast({ title: "Servicio Iniciado", description: "El viaje ha comenzado." });
            router.refresh();

        } catch (err: any) {
            setError(`Error al iniciar el servicio: ${err.message}`);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleEndService = async (e: FormEvent) => {
        e.preventDefault();
        if (!user || !firestore || !storage || !service || !formEntry) {
            setError('Faltan datos del formulario. No se puede finalizar.');
            return;
        }
        
        const signatureDataUrl = signatureRef.current?.getSignature();
        if (!signatureDataUrl) {
            setError('La firma del cliente es requerida para finalizar.');
            return;
        }

        if (!conformityStatus) {
            setError('Debe seleccionar el estado de conformidad del servicio.');
            return;
        }
        if (conformityStatus === 'observaciones' && !conformityNotes.trim()) {
            setError('Debe especificar las observaciones para la disconformidad.');
            return;
        }

        setIsSubmitting(true);
        setError(null);

        try {
            const startKmNum = Number(formEntry.odometerStart) || 0;
            let endKmNum = Number(odometerEnd);

            if (isNaN(endKmNum) || endKmNum <= 0 || endKmNum < startKmNum) {
                if (endKmNum > 0 && endKmNum < startKmNum) {
                     toast({ variant: 'destructive', title: 'Odómetro Final Inválido', description: 'El valor final no puede ser menor al inicial. Se guardará el valor de inicio.' });
                }
                endKmNum = startKmNum;
            }

            let endLocation: GeoPoint | null = null;
            try {
                const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true }));
                endLocation = new GeoPoint(position.coords.latitude, position.coords.longitude);
            } catch (locError) {
                console.warn("Could not get end location", locError);
            }

            const batch = writeBatch(firestore);

            const signatureRefStorage = ref(storage, `services/${serviceId}/signature.png`);
            await uploadString(signatureRefStorage, signatureDataUrl, 'data_url');
            const signatureUrl = await getDownloadURL(signatureRefStorage);
            
            const formEntryDocRef = doc(firestore, 'services', serviceId, 'formEntries', formEntry.id);
            const formUpdateData: Partial<ServiceFormEntry> = {
                odometerEnd: endKmNum,
                signatureUri: signatureUrl,
                submissionDateTime: serverTimestamp(),
                conformityStatus: conformityStatus,
                conformityNotes: conformityStatus === 'observaciones' ? conformityNotes.trim() : '',
            };
            if (endLocation) {
                formUpdateData.endLocation = endLocation;
            }

            if (odometerEndPhoto) {
                const photoRef = ref(storage, `services/${serviceId}/odometer_end.jpg`);
                await uploadBytes(photoRef, odometerEndPhoto);
                formUpdateData.odometerEndPhotoUrl = await getDownloadURL(photoRef);
            }

            batch.update(formEntryDocRef, formUpdateData);
            
            const serviceRef = doc(firestore, 'services', serviceId);
            batch.update(serviceRef, { status: 'FINALIZADO', actualEndTime: serverTimestamp() });
            
            await batch.commit();
            
            router.push(`/taxi/service/${serviceId}/report?finalize=true`);

        } catch (err: any) {
             setError(`Error al finalizar el servicio: ${err.message}`);
        } finally {
            setIsSubmitting(false);
        }
    };
    
    const safeFormat = (dateInput: any, formatString: string) => {
        try {
            if (!dateInput) {
                return '---';
            }

            let date: Date;

            if (dateInput && typeof dateInput.toDate === 'function') {
                date = dateInput.toDate();
            }
            else if (dateInput instanceof Date) {
                date = dateInput;
            }
            else if (typeof dateInput === 'string') {
                date = new Date(dateInput);
            }
            else if (typeof dateInput === 'object') {
                 console.warn("safeFormat received an invalid object:", dateInput);
                 return 'Fecha Inválida (Objeto)';
            }
            else {
                date = new Date(dateInput);
            }
            
            if (!isValid(date)) {
                console.warn("safeFormat resulted in an invalid date for input:", dateInput);
                return 'Fecha Inválida';
            }
    
            return format(date, formatString, { locale: es });
        } catch (e) {
            console.error("A critical error occurred in safeFormat:", e, "with input:", dateInput);
            return 'Error de Fecha';
        }
    };

    if (isLoading) {
        return <div className="p-4"><Skeleton className="h-screen w-full" /></div>
    }

    if (!service) {
        return <div className="p-4 text-center">Servicio no encontrado.</div>
    }

    if (movilId && movilId !== service.assignedMovilId) {
        return (
             <div className="flex flex-col items-center justify-center text-center h-[80vh]">
                <Shield className="h-16 w-16 text-destructive mb-4" />
                <h1 className="text-2xl font-bold">Acceso Denegado</h1>
                <p className="text-muted-foreground mt-2">Este servicio está asignado a otro móvil.</p>
                <Button asChild className="mt-6">
                    <Link href="/taxi">Volver a Mi Agenda</Link>
                </Button>
            </div>
        );
    }

    const { status, clientName, clientPhone, clientEmail, origin, destination, serviceTypeName, scheduledStartTime } = service;
    const isStarted = status === 'EN CURSO' || status === 'FINALIZADO' || status === 'CERRADO';
    const isCompleted = status === 'FINALIZADO' || status === 'CERRADO';
    
    return (
        <div className="space-y-6">
             <header className="flex justify-between items-center">
                <Button asChild variant="outline" size="sm">
                    <Link href="/taxi">
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        Volver a Mi Agenda
                    </Link>
                </Button>
                <StatusBar />
            </header>

            {isCompleted && service.reportUrl && (
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2"><CheckCircle className="text-green-500" /> Servicio Completado</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <Button asChild className="w-full">
                            <a href={service.reportUrl} target="_blank" rel="noopener noreferrer">
                                <FileText className="mr-2 h-4 w-4" /> Ver Comprobante
                            </a>
                        </Button>
                    </CardContent>
                </Card>
            )}

            <Card>
                <CardHeader>
                    <CardTitle className="flex justify-between items-center">
                        <span>{serviceTypeName}</span>
                        <Badge>{status}</Badge>
                    </CardTitle>
                    <CardDescription>
                        {safeFormat(scheduledStartTime, "EEEE, d 'de' MMMM, HH:mm 'hrs.'")}
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <InfoRow icon={User} label="Cliente" value={clientName} />
                    <InfoRow icon={Phone} label="Teléfono" value={clientPhone} isLink={`tel:${clientPhone}`} />
                    <InfoRow icon={Mail} label="Email" value={clientEmail} isLink={`mailto:${clientEmail}`} />
                    <Separator />
                    <InfoRow icon={MapPin} label="Origen" value={origin} />
                    <InfoRow icon={Flag} label="Destino" value={destination} />
                </CardContent>
            </Card>

            <ServiceMap origin={origin} destination={destination} />

            {status === 'ASIGNADO' && (
                <PhaseCard title="Iniciar Servicio">
                    <div className="space-y-4">
                         <div className="space-y-2">
                            <Label htmlFor="odometerStart">Odómetro Inicial</Label>
                            <Input id="odometerStart" type="text" inputMode="numeric" pattern="[0-9]*" value={odometerStart ?? ''} onChange={(e) => { const val = e.target.value.replace(/\D/g, ''); const numVal = val === '' ? undefined : parseInt(val, 10); setOdometerStart(numVal); setOdometerEnd(numVal); }} placeholder="12345" />
                        </div>
                        <div className="space-y-2">
                             <Label>Fotografía del Tablero (Inicio)</Label>
                            {odometerStartPhotoPreview ? (
                                <div className="relative group w-full"><Image src={odometerStartPhotoPreview} alt="Odómetro inicio" width={400} height={200} className="rounded-md object-contain w-full max-h-64 border bg-muted" /><Button type="button" variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6" onClick={removePhoto(setOdometerStartPhoto, setOdometerStartPhotoPreview, odometerStartPhotoPreview)}><X className="h-4 w-4" /></Button></div>
                            ) : null}
                            <Button type="button" variant="outline" asChild className="w-full"><label htmlFor="odometerStartPhoto" className="cursor-pointer flex items-center justify-center gap-2"><Camera className="h-4 w-4" />Añadir Foto</label></Button>
                            <Input id="odometerStartPhoto" type="file" accept="image/*" className="hidden" onChange={handlePhotoChange(setOdometerStartPhoto, setOdometerStartPhotoPreview)} />
                        </div>
                        <Button onClick={handleStartService} disabled={isSubmitting || odometerStart === undefined} className="w-full h-12 text-lg">
                            {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Car className="mr-2 h-5 w-5"/>}
                            Comenzar Viaje
                        </Button>
                    </div>
                </PhaseCard>
            )}

            {isStarted && (
                <PhaseCard title="Registro de Inicio" defaultOpen={!isStarted}>
                    <div className="space-y-4">
                        <InfoRow label="Odómetro Inicial" value={`${formEntry?.odometerStart?.toLocaleString('es-CL') || 'N/A'} km`} icon={Car} />
                        {formEntry?.odometerStartPhotoUrl && (
                             <div><Label>Foto Tablero (Inicio)</Label><Image src={formEntry.odometerStartPhotoUrl} alt="Odómetro inicio guardado" width={400} height={200} className="rounded-md object-contain w-full max-h-64 mt-2 border" /></div>
                        )}
                    </div>
                </PhaseCard>
            )}

            {status === 'EN CURSO' && (
                 <PhaseCard title="Finalizar Servicio">
                    <form onSubmit={handleEndService} className="space-y-6">
                        <div className="space-y-2">
                            <Label htmlFor="odometerEnd">Odómetro Final</Label>
                            <Input id="odometerEnd" type="text" inputMode="numeric" pattern="[0-9]*" value={odometerEnd ?? ''} onChange={(e) => { const val = e.target.value.replace(/\D/g, ''); setOdometerEnd(val === '' ? undefined : parseInt(val, 10)); }} placeholder={String(odometerStart || "")} />
                        </div>
                        <div className="space-y-2">
                             <Label>Fotografía del Tablero (Término)</Label>
                            {odometerEndPhotoPreview ? (
                                <div className="relative group w-full"><Image src={odometerEndPhotoPreview} alt="Odómetro término" width={400} height={200} className="rounded-md object-contain w-full max-h-64 border bg-muted" /><Button type="button" variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6" onClick={removePhoto(setOdometerEndPhoto, setOdometerEndPhotoPreview, odometerEndPhotoPreview)}><X className="h-4 w-4" /></Button></div>
                            ) : null}
                            <Button type="button" variant="outline" asChild className="w-full"><label htmlFor="odometerEndPhoto" className="cursor-pointer flex items-center justify-center gap-2"><Camera className="h-4 w-4" />Añadir Foto</label></Button>
                            <Input id="odometerEndPhoto" type="file" accept="image/*" className="hidden" onChange={handlePhotoChange(setOdometerEndPhoto, setOdometerEndPhotoPreview)} />
                        </div>
                        <div className="space-y-4 p-4 border rounded-md">
                            <h4 className="font-medium flex items-center gap-2"><MessageCircle className="h-4 w-4" />Conformidad del Cliente</h4>
                             <RadioGroup value={conformityStatus || ''} onValueChange={(value) => setConformityStatus(value as 'conforme' | 'observaciones')} className="flex flex-col gap-4 pt-2">
                                <div className="flex items-center space-x-3"><RadioGroupItem value="conforme" id="conformity-conforme" /><Label htmlFor="conformity-conforme" className="font-normal text-sm leading-snug">"Declaro que el servicio de traslado ha sido ejecutado en los tiempos establecidos y de manera satisfactoria, cumpliendo con el recorrido acordado y sin incidencias que reportar."</Label></div>
                                <div className="flex items-center space-x-3"><RadioGroupItem value="observaciones" id="conformity-observaciones" /><Label htmlFor="conformity-observaciones" className="font-normal text-sm leading-snug">"Servicio con observaciones"</Label></div>
                            </RadioGroup>
                            {conformityStatus === 'observaciones' && (<div className="space-y-2 pt-2 animate-in fade-in-50"><Label htmlFor="conformity-notes">Detalle de las observaciones:</Label><Textarea id="conformity-notes" value={conformityNotes} onChange={(e) => setConformityNotes(e.target.value)} placeholder="Ej: El conductor tomó una ruta más larga..." required /></div>)}
                        </div>
                        <div className="space-y-2"><Label>Firma del Cliente</Label><SignaturePad ref={signatureRef} /></div>
                        <Button type="submit" disabled={isSubmitting} className="w-full h-12 text-lg"><CheckCircle className="mr-2 h-5 w-5"/>Completar y Firmar</Button>
                    </form>
                </PhaseCard>
            )}
            
             {isCompleted && formEntry && !service.reportUrl && (
                 <PhaseCard title="Registro de Finalización">
                    <div className="space-y-4">
                        <InfoRow label="Odómetro Final" value={`${formEntry.odometerEnd?.toLocaleString('es-CL') || 'N/A'} km`} icon={Car} />
                        {formEntry.odometerEndPhotoUrl && (
                             <div><Label>Foto Tablero (Término)</Label><Image src={formEntry.odometerEndPhotoUrl} alt="Odómetro término guardado" width={400} height={200} className="rounded-md object-contain w-full max-h-64 mt-2 border" /></div>
                        )}
                        <Separator className="my-4" />
                        <InfoRow label="Firma" value={<Image src={formEntry.signatureUri!} alt="Firma Cliente" width={300} height={150} className="rounded-md mt-2 border" />} icon={Fingerprint} />
                    </div>
                </PhaseCard>
            )}
            
             {error && (<Alert variant="destructive"><AlertTitle>Error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>)}
        </div>
    );
}

const InfoRow = ({ icon: Icon, label, value, isLink }: { icon: React.ElementType, label: string, value: string | React.ReactNode, isLink?: string }) => (
    <div className="flex items-start gap-4 text-sm">
        <Icon className="h-5 w-5 text-muted-foreground mt-0.5 flex-shrink-0" />
        <div className="flex flex-col">
            <span className="text-muted-foreground">{label}</span>
            {isLink ? (
                <a href={isLink} className="font-medium text-primary hover:underline">{value}</a>
            ) : (
                 <span className="font-semibold">{value || 'N/A'}</span>
            )}
        </div>
    </div>
);

const PhaseCard = ({ title, children, defaultOpen = true }: { title: string, children: React.ReactNode, defaultOpen?: boolean }) => (
    <Card>
        <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
        <CardContent>{children}</CardContent>
    </Card>
);

    
