'use client';

import Link from 'next/link';
import { useMemo, useState, useEffect, useRef, FormEvent, ChangeEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';

import { useFirestore, useDoc, useMemoFirebase, useUser, useStorage, useFirebaseApp } from '@/firebase';
import { doc, collection, addDoc, updateDoc, writeBatch, serverTimestamp, GeoPoint, getDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, uploadString, type FirebaseStorage } from 'firebase/storage';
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
import SignaturePad, { type SignaturePadRef } from '@/app/driver/components/signature-pad';
import { useTaxiAuth } from '../../layout';
import { Input } from '@/components/ui/input';
import { sendStartServiceWhatsApp } from '@/ai/flows/send-start-service-whatsapp-flow';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { ImageUpload } from '@/components/ui/image-upload';
import type { User as FirebaseAuthUser } from 'firebase/auth';


export default function TaxiServiceDetailPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const firestore = useFirestore();
    const storage = useStorage();
    const { user } = useUser();
    const { toast } = useToast();
    const router = useRouter();
    const { movilId } = useTaxiAuth();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [odometerStart, setOdometerStart] = useState<number | undefined>();
    const [odometerEnd, setOdometerEnd] = useState<number | undefined>();
    const signatureRef = useRef<SignaturePadRef>(null);

    const [conformityStatus, setConformityStatus] = useState<'conforme' | 'observaciones' | null>(null);
    const [conformityNotes, setConformityNotes] = useState('');
    
    const [odometerStartPhoto, setOdometerStartPhoto] = useState<File | null>(null);
    const [odometerStartPreview, setOdometerStartPreview] = useState<string | null>(null);
    const [odometerEndPhoto, setOdometerEndPhoto] = useState<File | null>(null);
    const [odometerEndPreview, setOdometerEndPreview] = useState<string | null>(null);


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
            if (formEntry.odometerStartPhotoUrl) {
                setOdometerStartPreview(formEntry.odometerStartPhotoUrl);
            }
        }
    }, [formEntry]);
    
     useEffect(() => {
        if (odometerStart !== undefined && odometerEnd === undefined) {
            setOdometerEnd(odometerStart);
        }
    }, [odometerStart]);

    const handleStartService = async () => {
        if (!user || !firestore || !storage || !service) {
            setError('Error de autenticación o conexión. Intenta de nuevo.');
            return;
        }
        if (odometerStart === undefined || !odometerStartPhoto) {
            setError('El odómetro inicial y su foto son requeridos para comenzar.');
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
            }

            const startPhotoUrl = await uploadFileWithRetry(storage, `services/${service.id}/odometer_start.jpg`, odometerStartPhoto, user, toast);

            const formEntryData: Partial<ServiceFormEntry> = {
                serviceId: service.id,
                odometerStart: Number(odometerStart) || 0,
                odometerStartPhotoUrl: startPhotoUrl,
            };
            if (startLocation) {
                formEntryData.startLocation = startLocation;
            }

            const newFormEntryRef = doc(collection(firestore, 'services', serviceId, 'formEntries'));
            batch.set(newFormEntryRef, formEntryData);
            
            const logRef = doc(collection(firestore, 'services', serviceId, 'logs'));
            batch.set(logRef, {
                serviceId: serviceId,
                userId: user.uid,
                userName: user.displayName || user.email || 'Usuario',
                timestamp: serverTimestamp(),
                eventType: 'START_SERVICE',
                description: `Servicio de taxi iniciado.`,
                location: startLocation ? `https://www.google.com/maps?q=${startLocation.latitude},${startLocation.longitude}` : '',
            });

            const serviceRef = doc(firestore, 'services', serviceId);
            batch.update(serviceRef, { 
                status: 'EN CURSO', 
                serviceFormEntryId: newFormEntryRef.id, 
                actualStartTime: serverTimestamp(),
                odometerStart: Number(odometerStart) || 0,
                fuelLevelStart: 'N/A'
            });
            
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
        
        if (!odometerEndPhoto) {
            setError('La foto del odómetro final es requerida.');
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

        setIsSubmitting(true);
        setError(null);

        try {
            const startKmNum = Number(formEntry.odometerStart) || 0;
            let endKmNum = Number(odometerEnd);

            if (isNaN(endKmNum) || endKmNum <= 0 || endKmNum < startKmNum) {
                endKmNum = startKmNum;
            }

            let endLocation: GeoPoint | null = null;
            try {
                const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true }));
                endLocation = new GeoPoint(position.coords.latitude, position.coords.longitude);
            } catch (locError) {
                console.warn("Could not get end location", locError);
            }
            
            const endPhotoUrl = await uploadFileWithRetry(storage, `services/${serviceId}/odometer_end.jpg`, odometerEndPhoto, user, toast);

            const batch = writeBatch(firestore);
            const signatureUrl = await uploadStringWithRetry(storage, `services/${serviceId}/signature.png`, signatureDataUrl, user, toast);
            
            const formEntryDocRef = doc(firestore, 'services', serviceId, 'formEntries', formEntry.id);
            const formUpdateData: Partial<ServiceFormEntry> = {
                odometerEnd: Number(endKmNum),
                odometerEndPhotoUrl: endPhotoUrl,
                signatureUri: signatureUrl,
                submissionDateTime: serverTimestamp(),
                conformityStatus: conformityStatus,
                conformityNotes: conformityStatus === 'observaciones' ? conformityNotes.trim() : '',
            };
            if (endLocation) {
                formUpdateData.endLocation = endLocation;
            }

            batch.update(formEntryDocRef, formUpdateData);
            
            const logRef = doc(collection(firestore, 'services', serviceId, 'logs'));
            batch.set(logRef, {
                serviceId: serviceId,
                userId: user.uid,
                userName: user.displayName || user.email,
                timestamp: serverTimestamp(),
                eventType: 'FINISH_SERVICE',
                description: `Servicio de taxi finalizado por el móvil. Sincronizando datos con la nube... El reporte será enviado al cliente automáticamente.`,
            });

            const serviceRef = doc(firestore, 'services', serviceId);
            batch.update(serviceRef, { 
                status: 'PENDIENTE REVISION TAXI', 
                actualEndTime: serverTimestamp(),
                odometerEnd: Number(endKmNum),
                signatureUri: signatureUrl,
                observations: conformityNotes || 'CONFORME',
                clientAcceptance: conformityStatus === 'conforme'
            });
            
            await batch.commit();
            
            toast({ title: "Sincronización Exitosa", description: "Viaje sincronizado con la central. El comprobante será enviado automáticamente." });
            router.push('/taxi');

        } catch (err: any) {
             setError(`Error al finalizar el servicio: ${err.message}`);
        } finally {
            setIsSubmitting(false);
        }
    };
    
    const safeFormat = (dateInput: any, formatString: string) => {
        try {
            if (!dateInput) return '---';
            let date: Date;
            if (dateInput && typeof dateInput.toDate === 'function') date = dateInput.toDate();
            else if (dateInput instanceof Date) date = dateInput;
            else date = new Date(dateInput);
            if (!isValid(date)) return '---';
            return format(date, formatString, { locale: es });
        } catch (e) {
            return '---';
        }
    };
    
    const uploadFileWithRetry = async (storage: FirebaseStorage, path: string, file: File, user: FirebaseAuthUser, toast: any): Promise<string> => {
        const fileRef = ref(storage, path);
        try {
            await uploadBytes(fileRef, file);
            return await getDownloadURL(fileRef);
        } catch (err: any) {
             if (err.code === 'storage/unauthorized' || err.code === 'storage/unauthenticated') {
                toast({ title: "Error de Sesión", description: "Reintentando subida...", variant: "destructive" });
                await new Promise(resolve => setTimeout(resolve, 2000));
                await uploadBytes(fileRef, file);
                return await getDownloadURL(fileRef);
            } else {
                throw err;
            }
        }
    };

    const uploadStringWithRetry = async (storage: FirebaseStorage, path: string, dataUrl: string, user: FirebaseAuthUser, toast: any): Promise<string> => {
        const fileRef = ref(storage, path);
        try {
            await uploadString(fileRef, dataUrl, 'data_url');
            return await getDownloadURL(fileRef);
        } catch (err: any) {
            if (err.code === 'storage/unauthorized' || err.code === 'storage/unauthenticated') {
                toast({ title: "Error de Sesión", description: "Reintentando subida...", variant: "destructive" });
                await new Promise(resolve => setTimeout(resolve, 2000));
                await uploadString(fileRef, dataUrl, 'data_url');
                return await getDownloadURL(fileRef);
            } else {
                throw err;
            }
        }
    };


    if (isLoading) return <div className="p-4"><Skeleton className="h-screen w-full" /></div>;
    if (!service) return <div className="p-4 text-center">Servicio no encontrado.</div>;

    if (movilId && movilId !== service.assignedMovilId) {
        return (
             <div className="flex flex-col items-center justify-center text-center h-[80vh]">
                <Shield className="h-16 w-16 text-destructive mb-4" />
                <h1 className="text-2xl font-bold">Acceso Denegado</h1>
                <p className="text-muted-foreground mt-2">Este servicio está asignado a otro móvil.</p>
                <Button asChild className="mt-6"><Link href="/taxi">Volver a Mi Agenda</Link></Button>
            </div>
        );
    }

    const { status, clientName, clientPhone, clientEmail, origin, destination, serviceTypeName, scheduledStartTime } = service;
    const isStarted = status === 'EN CURSO' || status === 'FINALIZADO' || status === 'CERRADO' || status === 'PENDIENTE REVISION' || status === 'PENDIENTE REVISION TAXI';
    const isCompleted = status === 'FINALIZADO' || status === 'CERRADO' || status === 'PENDIENTE REVISION' || status === 'PENDIENTE REVISION TAXI';
    
    return (
        <div className="space-y-6 p-4">
             <header className="flex justify-between items-center">
                <Button asChild variant="outline" size="sm"><Link href="/taxi"><ArrowLeft className="mr-2 h-4 w-4" />Volver</Link></Button>
                <StatusBar />
            </header>

            {isCompleted && service.reportUrl && (
                <Card>
                    <CardHeader><CardTitle className="flex items-center gap-2"><CheckCircle className="text-green-500" /> Servicio Completado</CardTitle></CardHeader>
                    <CardContent><Button asChild className="w-full"><a href={service.reportUrl} target="_blank" rel="noopener noreferrer"><FileText className="mr-2 h-4 w-4" /> Ver Comprobante</a></Button></CardContent>
                </Card>
            )}

            <Card>
                <CardHeader>
                    <CardTitle className="flex justify-between items-center"><span>{serviceTypeName}</span><Badge>{status}</Badge></CardTitle>
                    <CardDescription>{safeFormat(scheduledStartTime, "EEEE, d 'de' MMMM, HH:mm 'hrs.'")}</CardDescription>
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

            {status === 'ASIGNADO' && (
                <Card>
                    <CardHeader><CardTitle>Iniciar Servicio</CardTitle></CardHeader>
                    <CardContent className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="odometerStart">Odómetro Inicial</Label>
                            <Input id="odometerStart" type="text" inputMode="numeric" pattern="[0-9]*" value={odometerStart ?? ''} onChange={(e) => { const val = e.target.value.replace(/\D/g, ''); const numVal = val === '' ? undefined : parseInt(val, 10); setOdometerStart(numVal); }} placeholder="12345" />
                        </div>
                        <div className="space-y-2">
                            <Label>Foto Odómetro Inicial</Label>
                            <ImageUpload onFileChange={setOdometerStartPhoto} preview={odometerStartPreview} setPreview={setOdometerStartPreview} setFile={setOdometerStartPhoto} />
                        </div>
                        <Button onClick={handleStartService} disabled={isSubmitting || odometerStart === undefined || !odometerStartPhoto} className="w-full h-12 text-lg">
                            {isSubmitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sincronizando viaje con la central...</> : <><Car className="mr-2 h-5 w-5"/>Comenzar Viaje</>}
                        </Button>
                    </CardContent>
                </Card>
            )}

            {isStarted && (
                <Card>
                    <CardHeader><CardTitle>Registro de Inicio</CardTitle></CardHeader>
                    <CardContent className="space-y-4">
                        <InfoRow label="Odómetro Inicial" value={`${formEntry?.odometerStart?.toLocaleString('es-CL') || 'N/A'} km`} icon={Car} />
                        {formEntry?.odometerStartPhotoUrl && (
                           <div className="mt-2"><Label>Foto Odómetro Inicial</Label><Image src={formEntry.odometerStartPhotoUrl} alt="Odómetro Inicial" width={200} height={150} className="rounded-md mt-1 border" /></div>
                        )}
                    </CardContent>
                </Card>
            )}

            {status === 'EN CURSO' && (
                 <Card>
                    <CardHeader><CardTitle>Finalizar Servicio</CardTitle></CardHeader>
                    <CardContent>
                        <form onSubmit={handleEndService} className="space-y-6">
                            <div className="space-y-2">
                                <Label htmlFor="odometerEnd">Odómetro Final</Label>
                                <Input id="odometerEnd" type="text" inputMode="numeric" pattern="[0-9]*" value={odometerEnd ?? ''} onChange={(e) => { const val = e.target.value.replace(/\D/g, ''); setOdometerEnd(val === '' ? undefined : parseInt(val, 10)); }} placeholder={String(odometerStart || "")} />
                            </div>
                            <div className="space-y-2">
                                <Label>Foto Odómetro Final</Label>
                                <ImageUpload onFileChange={setOdometerEndPhoto} preview={odometerEndPreview} setPreview={setOdometerEndPreview} setFile={setOdometerEndPhoto} />
                            </div>
                            <div className="space-y-4 p-4 border rounded-md">
                                <h4 className="font-medium flex items-center gap-2"><MessageCircle className="h-4 w-4" />Conformidad del Cliente</h4>
                                 <RadioGroup value={conformityStatus || ''} onValueChange={(value) => setConformityStatus(value as 'conforme' | 'observaciones')} className="flex flex-col gap-4 pt-2">
                                    <div className="flex items-center space-x-3"><RadioGroupItem value="conforme" id="conformity-conforme" /><Label htmlFor="conformity-conforme" className="font-normal text-sm leading-snug">"Declaro que el servicio de traslado ha sido ejecutado satisfactoriamente."</Label></div>
                                    <div className="flex items-center space-x-3"><RadioGroupItem value="observaciones" id="conformity-observaciones" /><Label htmlFor="conformity-observaciones" className="font-normal text-sm leading-snug">"Servicio con observaciones"</Label></div>
                                </RadioGroup>
                                {conformityStatus === 'observaciones' && (<div className="space-y-2 pt-2 animate-in fade-in-50"><Label htmlFor="conformity-notes">Detalle:</Label><Textarea id="conformity-notes" value={conformityNotes} onChange={(e) => setConformityNotes(e.target.value)} placeholder="..." required /></div>)}
                            </div>
                            <div className="space-y-2"><Label>Firma del Cliente</Label><SignaturePad ref={signatureRef} /></div>
                            <Button type="submit" disabled={isSubmitting} className="w-full h-12 text-lg">
                                {isSubmitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Sincronizando viaje con la central...</> : <><CheckCircle className="mr-2 h-5 w-5"/>Completar y Firmar</>}
                            </Button>
                        </form>
                    </CardContent>
                </Card>
            )}
            
             {error && (<Alert variant="destructive"><AlertTitle>Error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>)}
        </div>
    );
}

const InfoRow = ({ icon: Icon, label, value, isLink }: { icon: any, label: string, value: any, isLink?: string }) => (
    <div className="flex items-start gap-4 text-sm">
        {Icon && <Icon className="h-5 w-5 text-muted-foreground mt-0.5 flex-shrink-0" />}
        <div className="flex flex-col">
            <span className="text-muted-foreground text-xs">{label}</span>
            {isLink ? <a href={isLink} className="font-medium text-primary hover:underline">{value}</a> : <span className="font-semibold">{value || 'N/A'}</span>}
        </div>
    </div>
);
