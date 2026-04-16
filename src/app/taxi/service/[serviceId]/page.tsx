
'use client';

import Link from 'next/link';
import { useMemo, useState, useEffect, useRef, FormEvent, ChangeEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Image from 'next/image';

import { useFirestore, useDoc, useMemoFirebase, useUser, useStorage, useFirebaseApp } from '@/firebase';
import { doc, collection, addDoc, updateDoc, writeBatch, serverTimestamp } from 'firebase/firestore';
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
import { User, Phone, Mail, MapPin, Flag, Car, Clock, Loader2, Camera, ArrowLeft, CheckCircle, Fingerprint, Save, FileText, Shield } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { StatusBar } from '@/components/ui/status-bar';
import ServiceMap from '@/app/driver/components/service-map';
import SignaturePad, { type SignaturePadRef } from '@/app/driver/components/signature-pad';
import { useTaxiAuth } from '../../layout';
import { Input } from '@/components/ui/input';
import { sendStartServiceWhatsApp } from '@/ai/flows/send-start-service-whatsapp-flow';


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
    const [startPhoto, setStartPhoto] = useState<File | null>(null);
    const [startPhotoPreview, setStartPhotoPreview] = useState<string | null>(null);
    const [endPhoto, setEndPhoto] = useState<File | null>(null);
    const [endPhotoPreview, setEndPhotoPreview] = useState<string | null>(null);
    const signatureRef = useRef<SignaturePadRef>(null);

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
            setStartPhotoPreview(formEntry.odometerStartPhotoUrl || null);
        }
    }, [formEntry]);
    
     useEffect(() => {
        if (odometerStart !== undefined) {
            setOdometerEnd(odometerStart);
        }
    }, [odometerStart]);

    const handlePhotoChange = (setter: React.Dispatch<React.SetStateAction<File | null>>, previewSetter: React.Dispatch<React.SetStateAction<string | null>>) => async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            try {
                const resized = await resizeImage(file);
                setter(resized);
                previewSetter(URL.createObjectURL(resized));
            } catch (err) {
                toast({ variant: 'destructive', title: 'Error', description: 'No se pudo procesar la imagen.' });
            }
        }
    };
    
    const handleStartService = async () => {
        if (!user || !firestore || !storage || !service || odometerStart === undefined || !startPhoto) {
            setError('Debes ingresar el odómetro inicial y adjuntar la foto del tablero.');
            return;
        }

        setIsSubmitting(true);
        setError(null);
        
        try {
            const batch = writeBatch(firestore);
            
            // Upload start photo
            const startPhotoRef = ref(storage, `services/${serviceId}/km_inicio.jpg`);
            await uploadBytes(startPhotoRef, startPhoto);
            const startPhotoUrl = await getDownloadURL(startPhotoRef);

            // Create form entry
            const formEntryData = {
                serviceId: service.id,
                odometerStart: odometerStart || 0,
                odometerStartPhotoUrl: startPhotoUrl,
            };
            const newFormEntryRef = doc(collection(firestore, 'services', serviceId, 'formEntries'));
            batch.set(newFormEntryRef, formEntryData);
            
            // Update service status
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
        if (!user || !firestore || !storage || !service || !formEntry || !endPhoto) {
            setError('Debes adjuntar la foto del tablero para finalizar.');
            return;
        }
        
        const signatureDataUrl = signatureRef.current?.getSignature();
        if (!signatureDataUrl) {
            setError('La firma del cliente es requerida para finalizar.');
            return;
        }

        setIsSubmitting(true);
        setError(null);

        try {
            // --- START OF FIX ---
            const startKmNum = Number(formEntry.odometerStart) || 0;
            let endKmNum = Number(odometerEnd);

            if (isNaN(endKmNum) || endKmNum <= 0 || endKmNum < startKmNum) {
                if (endKmNum < startKmNum && endKmNum > 0) {
                     toast({ variant: 'destructive', title: 'Odómetro Final Inválido', description: 'El valor final no puede ser menor al inicial. Se guardará el valor de inicio.' });
                }
                endKmNum = startKmNum;
            }
            // --- END OF FIX ---

            const batch = writeBatch(firestore);

            // Upload end photo and signature
            const endPhotoRef = ref(storage, `services/${serviceId}/km_fin.jpg`);
            await uploadBytes(endPhotoRef, endPhoto);
            const endPhotoUrl = await getDownloadURL(endPhotoRef);

            const signatureRefStorage = ref(storage, `services/${serviceId}/signature.png`);
            await uploadString(signatureRefStorage, signatureDataUrl, 'data_url');
            const signatureUrl = await getDownloadURL(signatureRefStorage);
            
            // Update form entry
            const formEntryDocRef = doc(firestore, 'services', serviceId, 'formEntries', formEntry.id);
            const formUpdateData: any = {
                odometerEnd: endKmNum, // Use the validated and corrected numeric value
                odometerEndPhotoUrl: endPhotoUrl,
                signatureUri: signatureUrl,
                submissionDateTime: serverTimestamp(),
            };
            batch.update(formEntryDocRef, formUpdateData);
            
            // Update service status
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
            if (!dateInput) return '---';
            const date = dateInput.toDate ? dateInput.toDate() : new Date(dateInput);
            if (!isValid(date)) {
                return 'Fecha Inválida';
            }
            return format(date, formatString, { locale: es });
        } catch (e) {
            console.error("Date formatting error:", e);
            return 'Fecha Inválida';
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
                        <PhotoUpload id="start-photo" label="Foto del Tablero (Inicio)" photoFile={startPhoto} photoPreview={startPhotoPreview} onPhotoChange={handlePhotoChange(setStartPhoto, setStartPhotoPreview)} />
                        <div className="space-y-2">
                            <Label htmlFor="odometerStart">Odómetro Inicial</Label>
                            <Input
                                id="odometerStart"
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={odometerStart ?? ''}
                                onChange={(e) => {
                                    const val = e.target.value.replace(/\D/g, '');
                                    const numVal = val === '' ? undefined : parseInt(val, 10);
                                    setOdometerStart(numVal);
                                    setOdometerEnd(numVal); // Mirror to end odometer
                                }}
                                placeholder="12345"
                            />
                        </div>
                        <Button onClick={handleStartService} disabled={isSubmitting || odometerStart === undefined || !startPhoto} className="w-full h-12 text-lg">
                            {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Car className="mr-2 h-5 w-5"/>}
                            Comenzar Viaje
                        </Button>
                    </div>
                </PhaseCard>
            )}

            {isStarted && (
                <PhaseCard title="Registro de Inicio" defaultOpen={!isStarted}>
                    <InfoRow label="Odómetro Inicial" value={formEntry?.odometerStart?.toLocaleString('es-CL') + ' km'} icon={Car} />
                    {formEntry?.odometerStartPhotoUrl && <Image src={formEntry.odometerStartPhotoUrl} alt="Foto Odómetro Inicial" width={400} height={300} className="rounded-md mt-2" />}
                </PhaseCard>
            )}

            {status === 'EN CURSO' && (
                 <PhaseCard title="Finalizar Servicio">
                    <form onSubmit={handleEndService} className="space-y-4">
                         <PhotoUpload id="end-photo" label="Foto del Tablero (Final)" photoFile={endPhoto} photoPreview={endPhotoPreview} onPhotoChange={handlePhotoChange(setEndPhoto, setEndPhotoPreview)} />
                        <div className="space-y-2">
                            <Label htmlFor="odometerEnd">Odómetro Final</Label>
                            <Input
                                id="odometerEnd"
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={odometerEnd ?? ''}
                                onChange={(e) => {
                                    const val = e.target.value.replace(/\D/g, '');
                                    setOdometerEnd(val === '' ? undefined : parseInt(val, 10));
                                }}
                                placeholder={String(odometerStart || "")}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>Firma del Cliente</Label>
                            <SignaturePad ref={signatureRef} />
                        </div>
                        <Button type="submit" disabled={isSubmitting || !endPhoto} className="w-full h-12 text-lg">
                            {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle className="mr-2 h-5 w-5"/>}
                           Completar y Firmar
                        </Button>
                    </form>
                </PhaseCard>
            )}
            
            {isCompleted && formEntry && !service.reportUrl && (
                 <PhaseCard title="Registro de Finalización">
                    <InfoRow label="Odómetro Final" value={formEntry.odometerEnd?.toLocaleString('es-CL') + ' km'} icon={Car} />
                    {formEntry.odometerEndPhotoUrl && <Image src={formEntry.odometerEndPhotoUrl} alt="Foto Odómetro Final" width={400} height={300} className="rounded-md mt-2" />}
                    <Separator className="my-4" />
                    <InfoRow label="Firma" value={<Image src={formEntry.signatureUri!} alt="Firma Cliente" width={300} height={150} className="rounded-md mt-2 border" />} icon={Fingerprint} />
                </PhaseCard>
            )}
            
             {error && (
                <Alert variant="destructive">
                    <AlertTitle>Error</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}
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
        <CardHeader>
            <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent>
            {children}
        </CardContent>
    </Card>
);

const PhotoUpload = ({ id, label, photoFile, photoPreview, onPhotoChange }: { id: string, label: string, photoFile: File | null, photoPreview: string | null, onPhotoChange: (e: ChangeEvent<HTMLInputElement>) => void }) => (
    <div className="space-y-2">
        <Label htmlFor={id}>{label}</Label>
        {photoPreview && (
            <div className="relative w-full max-w-sm mx-auto">
                <Image src={photoPreview} alt={`Preview ${label}`} width={400} height={300} className="rounded-md object-contain border" />
            </div>
        )}
        <Button asChild variant="outline" className="w-full">
            <label>
                <Camera className="mr-2 h-4 w-4" />
                {photoFile ? 'Cambiar Foto' : 'Tomar Foto'}
                <Input id={id} type="file" accept="image/*" capture className="hidden" onChange={onPhotoChange} />
            </label>
        </Button>
    </div>
);
