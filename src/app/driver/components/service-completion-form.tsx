

'use client';

import React, { useState, useEffect, useRef, FormEvent, ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useUser, useStorage, useCollection, useMemoFirebase } from '@/firebase';
import { doc, collection, serverTimestamp, updateDoc, query, orderBy, addDoc, getDoc, GeoPoint, setDoc, writeBatch } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import type { Service, ServiceLog, ServiceStatus, DamageLogEntry } from '@/lib/types';
import SignaturePad, { SignaturePadRef } from './signature-pad';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { resizeImage } from '@/lib/image-utils';

// UI Components
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose, DialogFooter } from '@/components/ui/dialog';
import { Camera, FileText, AlertTriangle, CheckCircle, Loader2, X, Car, Droplet, User, Fingerprint, Milestone, ShipWheel, History, ShieldCheck, Send, Paperclip, CarFront, CarSide, Square, CircleDashed } from 'lucide-react';
import Image from 'next/image';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useToast } from '@/hooks/use-toast';
import { sendStartServiceWhatsApp } from '@/ai/flows/send-start-service-whatsapp-flow';
import DamageReportDrawer from '@/components/ui/damage-report-drawer';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';


const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'FALLIDO', 'ANULADO', 'PENDIENTE REVISION'];

const CONFORMITY_TEXTS = {
    reception: `"Declaro que entrego mi vehículo a yotesalvo.cl para la prestación del servicio acordado, en las condiciones descritas en el presente registro."`,
    accepted: `"He revisado mi vehículo y acepto la entrega conforme. Certifico que el servicio fue realizado sin inconvenientes y que el auto se entrega en perfecto estado, con todos sus componentes y pertenencias completas."`,
    rejected: `"He revisado mi vehículo y NO acepto la entrega conforme debido a los motivos detallados en este formulario."`
};

const FUEL_LEVELS = ['Vacío', '1/4', '1/2', '3/4', 'Lleno'];

const carParts = [
    {
        groupName: "Exterior Frontal",
        icon: CarFront,
        parts: [
            { id: 'front-bumper', name: 'Parachoque Delantero' },
            { id: 'hood', name: 'Capó' },
        ]
    },
    {
        groupName: "Lateral Izquierdo",
        icon: CarSide,
        parts: [
            { id: 'fender-front-left', name: 'Tapabarro Delantero Izquierdo' },
            { id: 'door-front-left', name: 'Puerta Delantera Izquierda' },
            { id: 'door-rear-left', name: 'Puerta Trasera Izquierda' },
            { id: 'fender-rear-left', name: 'Tapabarro Trasero Izquierdo' },
        ]
    },
    {
        groupName: "Lateral Derecho",
        icon: CarSide,
        parts: [
            { id: 'fender-front-right', name: 'Tapabarro Delantero Derecho' },
            { id: 'door-front-right', name: 'Puerta Delantera Derecha' },
            { id: 'door-rear-right', name: 'Puerta Trasera Derecha' },
            { id: 'fender-rear-right', name: 'Tapabarro Trasero Derecho' },
        ]
    },
     {
        groupName: "Exterior Trasero",
        icon: Car,
        parts: [
            { id: 'trunk', name: 'Maletero' },
            { id: 'rear-bumper', name: 'Parachoque Trasero' },
        ]
    },
    {
        groupName: "Cristales y Techo",
        icon: Square,
        parts: [
             { id: 'roof', name: 'Techo' },
             { id: 'windshield', name: 'Parabrisas' },
             { id: 'rear-windshield', name: 'Luneta Trasera' },
        ]
    },
    {
        groupName: "Neumáticos",
        icon: CircleDashed,
        parts: [
            { id: 'tire-front-left', name: 'Neumático Delantero Izquierdo' },
            { id: 'tire-front-right', name: 'Neumático Delantero Derecho' },
            { id: 'tire-rear-left', name: 'Neumático Trasero Izquierdo' },
            { id: 'tire-rear-right', name: 'Neumático Trasero Derecho' },
        ]
    }
];

const damageTypes = ['Rayadura', 'Abolladura', 'Trizadura', 'Impacto', 'Pintura Saltada', 'Otro'];


function ServiceLogViewer({ serviceId }: { serviceId: string }) {
    const firestore = useFirestore();
    const logsQuery = useMemoFirebase(() =>
        firestore ? query(collection(firestore, 'services', serviceId, 'logs'), orderBy('timestamp', 'desc')) : null
    , [firestore, serviceId]);
    const { data: logs, isLoading: isLoadingLogs } = useCollection<ServiceLog>(logsQuery);

    if (isLoadingLogs) {
        return (
            <div className="space-y-4">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
            </div>
        )
    }

    if (!logs || logs.length === 0) {
        return (
             <div className="text-center text-muted-foreground py-8">
                <p>La bitácora de este servicio está vacía.</p>
            </div>
        )
    }

    return (
        <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-4">
            {logs.map(log => (
                <div key={log.id} className="flex items-start gap-3 sm:gap-4">
                    <Avatar className="h-8 w-8 sm:h-10 sm:w-10">
                        <AvatarImage src={log.userAvatar || undefined} />
                        <AvatarFallback>{log.userName?.charAt(0) || 'S'}</AvatarFallback>
                    </Avatar>
                    <div className="rounded-lg border bg-background p-3 flex-1">
                        <div className="flex justify-between items-center mb-1">
                            <p className="font-semibold text-sm">{log.userName}</p>
                            <p className="text-xs text-muted-foreground">
                                {log.timestamp ? formatDistanceToNow(log.timestamp.toDate(), { locale: es, addSuffix: true }) : ''}
                            </p>
                        </div>
                        <p className="text-sm text-foreground/90 whitespace-pre-wrap">{log.description}</p>
                        {log.attachments && log.attachments.length > 0 && (
                            <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {log.attachments.map((att, index) => (
                                    <a key={index} href={att.url} target="_blank" rel="noopener noreferrer" className="group relative">
                                        {att.type.startsWith('image/') ? (
                                            <Image src={att.url} alt={att.name} width={150} height={150} className="rounded-md object-cover aspect-square border" unoptimized />
                                        ) : (
                                            <div className="flex flex-col items-center justify-center gap-2 p-2 border rounded-md aspect-square bg-muted/50">
                                                <FileText className="h-8 w-8 text-muted-foreground" />
                                                <span className="text-xs text-center text-muted-foreground truncate w-full">{att.name}</span>
                                            </div>
                                        )}
                                    </a>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
}

export default function ServiceCompletionForm({ service, driverId }: { service: Service; driverId: string }) {
  const router = useRouter();
  const firestore = useFirestore();
  const storage = useStorage();
  const { user } = useUser();
  const { toast } = useToast();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Dialog states
  const [isFailedServiceDialogOpen, setIsFailedServiceDialogOpen] = useState(false);
  const [isLogDialogOpen, setIsLogDialogOpen] = useState(false);

  // State for adding to log
  const [logMessage, setLogMessage] = useState('');
  const [logFiles, setLogFiles] = useState<File[]>([]);
  const [isSubmittingLog, setIsSubmittingLog] = useState(false);

  // Form fields state
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  
  const [odometerStart, setOdometerStart] = useState('');
  const [fuelLevel, setFuelLevel] = useState('');
  const [odometerEnd, setOdometerEnd] = useState('');
  const [clientName, setClientName] = useState(service.client?.name || service.clientName || '');
  const [clientRut, setClientRut] = useState(service.client?.rut || '');
  const signatureRef = useRef<SignaturePadRef>(null);

  // New state for conformity clause
  const [conformityStatus, setConformityStatus] = useState<'accepted' | 'rejected' | 'reception' | null>(null);
  const [nonConformityReason, setNonConformityReason] = useState('');
  const [nonConformityPhotos, setNonConformityPhotos] = useState<File[]>([]);
  const [nonConformityPhotoPreviews, setNonConformityPhotoPreviews] = useState<string[]>([]);

  // Failed Service form state
  const [failureReason, setFailureReason] = useState('');
  const [failurePhotos, setFailurePhotos] = useState<File[]>([]);
  const [failurePhotoPreviews, setFailurePhotoPreviews] = useState<string[]>([]);
  
  // Damage Map State
  const [isDamageDrawerOpen, setIsDamageDrawerOpen] = useState(false);
  const [selectedPart, setSelectedPart] = useState<{ id: string, name: string } | null>(null);
  const [selectedDamageType, setSelectedDamageType] = useState<string | null>(null);
  const [damageLog, setDamageLog] = useState<DamageLogEntry[]>([]);


  useEffect(() => {
    // Revoke object URLs on component unmount
    return () => {
      photoPreviews.forEach(url => URL.revokeObjectURL(url));
      failurePhotoPreviews.forEach(url => URL.revokeObjectURL(url));
      nonConformityPhotoPreviews.forEach(url => URL.revokeObjectURL(url));
    };
  }, [photoPreviews, failurePhotoPreviews, nonConformityPhotoPreviews]);

  const handleStartService = async () => {
    if (!user || !firestore) {
        setError('Error de autenticación o conexión. Intenta de nuevo.');
        return;
    }

    setIsSubmitting(true);
    setError(null);
    
    try {
        const batch = writeBatch(firestore);

        // --- 1. UBICACIÓN ---
        let locationUrl = '';
        try {
            const position = await new Promise<GeolocationPosition>((resolve, reject) => {
                navigator.geolocation.getCurrentPosition(resolve, reject, {
                    enableHighAccuracy: true, timeout: 10000, maximumAge: 0
                });
            });
            const { latitude, longitude } = position.coords;
            locationUrl = `https://www.google.com/maps?q=${latitude},${longitude}`;
            const locationRef = doc(firestore, 'driverLocations', service.driverId);
            batch.set(locationRef, {
                id: service.driverId,
                location: new GeoPoint(latitude, longitude),
                timestamp: serverTimestamp(),
                isActive: true,
            }, { merge: true });
        } catch (locationError) {
            console.warn('Could not get or save location', locationError);
        }

        // --- 2. ACTUALIZAR SERVICIO ---
        const serviceRef = doc(firestore, 'services', service.id);
        batch.update(serviceRef, {
            status: 'EN CURSO',
            actualStartTime: serverTimestamp(),
        });

        // --- 3. REGISTRAR EN BITÁCORA ---
        const logRef = doc(collection(firestore, 'services', service.id, 'logs'));
        batch.set(logRef, {
            serviceId: service.id,
            userId: user.uid,
            userName: user.displayName || user.email || 'Usuario del sistema',
            userAvatar: user.photoURL,
            timestamp: serverTimestamp(),
            eventType: 'STATUS_CHANGE',
            description: 'Servicio iniciado. Estado cambiado a EN CURSO.',
            location: locationUrl,
        });

        await batch.commit();

        // --- 4. ENVIAR NOTIFICACIÓN (si todo lo anterior funcionó) ---
        const vehicleInfo = [
            service.vehicleManufacturerName,
            service.vehicleModelName,
            service.vehiclePlateNumber
        ].filter(Boolean).join(' - ');

        const result = await sendStartServiceWhatsApp({
            clientName: service.clientName || 'Cliente',
            clientPhone: service.clientPhone || '',
            driverName: service.driverName || 'nuestro conductor',
            serviceTypeName: service.serviceTypeName || 'Asistencia',
            prestacionIdentifier: service.prestacionIdentifier,
            vehicleInfo: vehicleInfo,
        });
        
         if (result.success) {
            const notificationLogRef = doc(collection(firestore, 'notifications'));
            await setDoc(notificationLogRef, {
                serviceId: service.id,
                clientId: service.clientId,
                type: 'ServiceStartedWhatsApp',
                message: `Notificación de inicio de servicio enviada por WhatsApp.`,
                sentDateTime: serverTimestamp(),
                isSent: true,
                recipientPhone: service.clientPhone || '',
            });
            toast({ title: 'Cliente Notificado', description: 'Se envió un WhatsApp al cliente informando el inicio del servicio.' });
        } else {
             toast({
                variant: 'destructive',
                title: 'Error de Notificación',
                description: `No se pudo enviar el WhatsApp: ${result.message}`
            });
        }
        
        router.refresh();

    } catch (err: any) {
        console.error('Error starting service:', err);
        setError(`Error al iniciar el servicio: ${err.message}`);
        toast({
            variant: 'destructive',
            title: 'Error al Iniciar',
            description: err.message || 'Ocurrió un problema inesperado.'
        });
    } finally {
        setIsSubmitting(false);
    }
};

  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
        const files = Array.from(event.target.files);
        const resizedFiles = await Promise.all(files.map(file => resizeImage(file)));
        const newPreviews = resizedFiles.map(file => URL.createObjectURL(file));

        setPhotos(prev => [...prev, ...resizedFiles]);
        setPhotoPreviews(previews => [...previews, ...newPreviews]);
        event.target.value = '';
    }
  };

  const removePhoto = (indexToRemove: number) => {
    URL.revokeObjectURL(photoPreviews[indexToRemove]);
    setPhotos(prev => prev.filter((_, index) => index !== indexToRemove));
    setPhotoPreviews(prev => prev.filter((_, index) => index !== indexToRemove));
  };
  
    const handleNonConformityPhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
        if (event.target.files) {
            const files = Array.from(event.target.files);
            const resizedFiles = await Promise.all(files.map(file => resizeImage(file)));
            const newPreviews = resizedFiles.map(file => URL.createObjectURL(file));

            setNonConformityPhotos(prev => [...prev, ...resizedFiles]);
            setNonConformityPhotoPreviews(previews => [...previews, ...newPreviews]);
            event.target.value = '';
        }
    };

    const removeNonConformityPhoto = (indexToRemove: number) => {
        URL.revokeObjectURL(nonConformityPhotoPreviews[indexToRemove]);
        setNonConformityPhotos(prev => prev.filter((_, index) => index !== indexToRemove));
        setNonConformityPhotoPreviews(prev => prev.filter((_, index) => index !== indexToRemove));
    };

  const handleDamageReported = (damage: DamageLogEntry) => {
    setDamageLog(prev => [...prev, damage]);
  };
  
  const handleOpenDamageDrawer = (part: {id: string, name: string}, damageType: string) => {
    setSelectedPart(part);
    setSelectedDamageType(damageType);
    setIsDamageDrawerOpen(true);
  };


  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !firestore || !storage) {
        setError('Usuario no autenticado o servicios de Firebase no disponibles.');
        return;
    }
    setIsSubmitting(true);
    setError(null);

    try {
        if (!conformityStatus) {
            throw new Error('Debe seleccionar el estado de conformidad del servicio.');
        }

        if (conformityStatus === 'rejected' && !nonConformityReason.trim()) {
            throw new Error('Debe especificar el motivo de la disconformidad.');
        }
        
        const signatureDataUrl = signatureRef.current?.getSignature();
        if (!signatureDataUrl) {
            throw new Error('La firma del cliente es requerida.');
        }

        const photoUrls: string[] = [];
        for (const photo of photos) {
            const photoRef = ref(storage, `services/${service.id}/${Date.now()}_${photo.name}`);
            await uploadBytes(photoRef, photo);
            const url = await getDownloadURL(photoRef);
            photoUrls.push(url);
        }

        let nonConformityPhotoUrls: string[] = [];
        if (conformityStatus === 'rejected') {
            for (const photo of nonConformityPhotos) {
                const photoRef = ref(storage, `services/${service.id}/non-conformity/${Date.now()}_${photo.name}`);
                await uploadBytes(photoRef, photo);
                const url = await getDownloadURL(photoRef);
                nonConformityPhotoUrls.push(url);
            }
        }

        const formEntryData = {
            serviceId: service.id,
            damageLog: damageLog,
            photos: photoUrls,
            odometerStart: Number(odometerStart) || 0,
            fuelLevel: fuelLevel,
            odometerEnd: Number(odometerEnd) || 0,
            clientNameAtService: clientName,
            clientRutAtService: clientRut,
            conformityAccepted: conformityStatus === 'accepted' ? true : conformityStatus === 'rejected' ? false : null,
            nonConformityReason: conformityStatus === 'rejected' ? nonConformityReason.trim() : '',
            nonConformityPhotos: nonConformityPhotoUrls,
            signatureUri: signatureDataUrl,
            isCompleted: true,
            submissionDateTime: serverTimestamp(),
        };
        const formEntryRef = await addDoc(collection(firestore, 'services', service.id, 'formEntries'), formEntryData);
        
        const logData = {
             serviceId: service.id,
            userId: user.uid,
            userName: user.displayName || user.email || 'Usuario del sistema',
            timestamp: serverTimestamp(),
            eventType: 'SERVICIO_COMPLETADO',
            description: `Informe de conductor completado.`,
            attachments: photoUrls.map(url => ({ url, name: 'foto_servicio', type: 'image/jpeg' }))
        };
        await addDoc(collection(firestore, 'services', service.id, 'logs'), logData);
        
        const serviceRef = doc(firestore, 'services', service.id);
        await updateDoc(serviceRef, {
            status: 'PENDIENTE REVISION', // Changed from FINALIZADO to PENDIENTE REVISION
            serviceFormEntryId: formEntryRef.id,
            actualEndTime: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });
        
        router.push(`/admin/services/${service.id}/report?finalize=true&redirect=/driver/${driverId}`);

    } catch (e: any) {
        console.error(e);
        setError("Error al finalizar el servicio: " + e.message);
    } finally {
        setIsSubmitting(false);
    }
  };

  const handleFailedService = async (event: FormEvent) => {
    event.preventDefault();
    if (!user || !firestore || !storage || !failureReason.trim()) {
        setError('Debes proporcionar un motivo para el servicio fallido.');
        return;
    }
    setIsSubmitting(true);
    setError(null);

    try {
        const photoUrls: { url: string; name: string; type: string }[] = [];
        for (const photo of failurePhotos) {
            const photoRef = ref(storage, `services/${service.id}/failed/${Date.now()}_${photo.name}`);
            await uploadBytes(photoRef, photo);
            const url = await getDownloadURL(photoRef);
            photoUrls.push({ url, name: photo.name, type: photo.type });
        }

        const serviceRef = doc(firestore, 'services', service.id);
        const newNotes = `[SERVICIO FALLIDO] ${failureReason}. ${service.notes || ''}`.trim();
        await updateDoc(serviceRef, {
            status: 'FALLIDO',
            notes: newNotes,
            actualEndTime: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });

        const logData = {
            serviceId: service.id,
            userId: user.uid,
            userName: user.displayName || user.email || 'Usuario del sistema',
            userAvatar: user.photoURL,
            timestamp: serverTimestamp(),
            eventType: 'SERVICIO_FALLIDO',
            description: failureReason,
            attachments: photoUrls,
        };
        await addDoc(collection(firestore, 'services', service.id, 'logs'), logData);

        setIsFailedServiceDialogOpen(false);
        setFailureReason('');
        setFailurePhotos([]);
        setFailurePhotoPreviews([]);
        router.refresh();

    } catch (e: any) {
        console.error(e);
        setError("Error al reportar servicio fallido: " + e.message);
    } finally {
        setIsSubmitting(false);
    }
  };

  const handleFailurePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      const files = Array.from(event.target.files);
      const newPreviews = files.map(file => URL.createObjectURL(file));
      setFailurePhotos(prev => [...prev, ...files]);
      setFailurePhotoPreviews(previews => [...previews, ...newPreviews]);
      event.target.value = '';
    }
  };
  
  const removeFailurePhoto = (indexToRemove: number) => {
    URL.revokeObjectURL(failurePhotoPreviews[indexToRemove]);
    setFailurePhotos(prev => prev.filter((_, index) => index !== indexToRemove));
    setFailurePhotoPreviews(prev => prev.filter((_, index) => index !== indexToRemove));
  };
  
  const handleLogFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
        setLogFiles(prev => [...prev, ...Array.from(e.target.files!)]);
    }
  };

  const handleLogSubmit = async () => {
        if (!logMessage.trim() && logFiles.length === 0) return;
        if (!user || !firestore || !storage) {
            toast({ variant: 'destructive', title: 'Error', description: 'No estás autenticado.' });
            return;
        }

        setIsSubmittingLog(true);
        try {
            const attachmentUrls: { url: string, name: string, type: string }[] = [];
            for (const file of logFiles) {
                const storageRef = ref(storage, `services/${service.id}/logs/${Date.now()}_${file.name}`);
                await uploadBytes(storageRef, file);
                const url = await getDownloadURL(storageRef);
                attachmentUrls.push({ url, name: file.name, type: file.type });
            }
            
            const logData = {
                serviceId: service.id,
                userId: user.uid,
                userName: user.displayName || user.email || 'Anónimo',
                userAvatar: user.photoURL,
                timestamp: serverTimestamp(),
                eventType: 'COMENTARIO',
                description: logMessage,
                attachments: attachmentUrls,
            };

            await addDoc(collection(firestore, 'services', service.id, 'logs'), logData);

            setLogMessage('');
            setLogFiles([]);
            toast({ title: 'Éxito', description: 'Tu comentario ha sido añadido a la bitácora.' });

        } catch (error) {
            console.error("Error adding log:", error);
            toast({ variant: 'destructive', title: 'Error', description: 'No se pudo añadir el comentario.' });
        } finally {
            setIsSubmittingLog(false);
        }
    };


  const logDialog = (
    <Dialog open={isLogDialogOpen} onOpenChange={setIsLogDialogOpen}>
      <DialogContent className="max-w-2xl w-full">
        <DialogHeader>
          <DialogTitle>Bitácora del Servicio</DialogTitle>
          <DialogDescription>Historial de eventos y documentos. Puedes añadir nuevos comentarios o archivos.</DialogDescription>
        </DialogHeader>
        <div className="py-4 space-y-6">
            <ServiceLogViewer serviceId={service.id} />
            <div className="flex items-start gap-3 sm:gap-4 pt-6 mt-6 border-t">
                <Avatar className="h-8 w-8 sm:h-10 sm:w-10">
                    <AvatarImage src={user?.photoURL || undefined} />
                    <AvatarFallback>{(user?.displayName || user?.email || 'U').charAt(0)}</AvatarFallback>
                </Avatar>
                <div className="w-full space-y-3">
                    <Textarea
                        value={logMessage}
                        onChange={(e) => setLogMessage(e.target.value)}
                        placeholder="Escribe un comentario o pega una imagen..."
                        className="min-h-[100px]"
                    />
                    {logFiles.length > 0 && (
                         <div className="space-y-2">
                            {logFiles.map((file, index) => (
                                <div key={index} className="flex items-center justify-between text-sm p-2 rounded-md border bg-muted/50">
                                    <span className="truncate">{file.name}</span>
                                    <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setLogFiles(prev => prev.filter((_, i) => i !== index))}>
                                        <X className="h-4 w-4" />
                                    </Button>
                                </div>
                            ))}
                        </div>
                    )}
                    <div className="flex justify-between items-center">
                        <div>
                            <Button type="button" variant="ghost" size="sm" asChild>
                                <label htmlFor="log-file-upload" className="cursor-pointer flex items-center gap-2">
                                    <Paperclip className="h-4 w-4" />
                                    Adjuntar archivo
                                </label>
                            </Button>
                            <Input id="log-file-upload" type="file" multiple onChange={handleLogFileChange} className="hidden" />
                        </div>
                        <Button onClick={handleLogSubmit} disabled={isSubmittingLog || (!logMessage.trim() && logFiles.length === 0)}>
                            {isSubmittingLog ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                            Enviar
                        </Button>
                    </div>
                </div>
            </div>
        </div>
      </DialogContent>
    </Dialog>
  );

  if (terminalStatuses.includes(service.status)) {
    // Special case for failed report generation
    if (service.status === 'PENDIENTE REVISION' && !service.reportUrl) {
        return (
            <>
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2"><AlertTriangle className="text-yellow-500" /> Error en Reporte</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <p className="text-sm text-muted-foreground">
                            El formulario se guardó, pero hubo un error al generar o guardar el reporte PDF. Por favor, inténtalo de nuevo.
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                             <Button variant="outline" onClick={() => setIsLogDialogOpen(true)}>
                                <History className="mr-2 h-4 w-4" />
                                Ver Bitácora
                            </Button>
                            <Button
                                onClick={() => router.push(`/admin/services/${service.id}/report?finalize=true&redirect=/driver/${driverId}`)}
                                className="w-full"
                            >
                                <FileText className="mr-2 h-4 w-4" />
                                Regenerar Reporte
                            </Button>
                        </div>
                    </CardContent>
                </Card>
                {logDialog}
            </>
        );
    }
      
    return (
        <>
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2"><CheckCircle className="text-green-500" /> Servicio Concluido</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    <p className="text-sm text-muted-foreground">Este servicio ya ha sido concluido (Estado: {service.status}) y no puede ser modificado desde aquí.</p>
                     <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Button variant="outline" onClick={() => setIsLogDialogOpen(true)}>
                            <History className="mr-2 h-4 w-4" />
                            Ver / Añadir a Bitácora
                        </Button>
                        {service.reportUrl && (
                            <Button asChild className="w-full" variant="secondary">
                                <a href={service.reportUrl} target="_blank" rel="noopener noreferrer">
                                    <FileText className="mr-2 h-4 w-4" />
                                    Ver Reporte Generado
                                </a>
                            </Button>
                        )}
                    </div>
                    
                    <Button
                        onClick={() => router.push(`/admin/services/${service.id}/report?finalize=true&redirect=/driver/${driverId}`)}
                        className="w-full"
                        variant="outline"
                    >
                        <FileText className="mr-2 h-4 w-4" />
                        {service.reportUrl ? 'Regenerar Reporte PDF' : 'Generar Reporte PDF'}
                    </Button>
                </CardContent>
            </Card>
            {logDialog}
        </>
    );
  }

  if (service.status === 'ASIGNADO') {
    return (
        <>
            <Card>
                <CardHeader>
                    <CardTitle>Acciones del Servicio</CardTitle>
                    <CardDescription>Inicia el servicio, consulta su historial o reporta si no se puede realizar.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {error && (
                        <Alert variant="destructive" className="mb-4">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertTitle>Error</AlertTitle>
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                    )}
                    <Button onClick={handleStartService} disabled={isSubmitting} className="w-full text-lg py-6">
                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShipWheel className="mr-2 h-5 w-5" />}
                        Iniciar Servicio
                    </Button>
                    <div className="grid grid-cols-2 gap-4">
                         <Button variant="outline" onClick={() => setIsLogDialogOpen(true)}>
                            <History className="mr-2 h-4 w-4" />
                            Ver Bitácora
                        </Button>
                        <Button variant="destructive" onClick={() => setIsFailedServiceDialogOpen(true)}>
                            <AlertTriangle className="mr-2 h-4 w-4" />
                            Servicio Fallido
                        </Button>
                    </div>
                </CardContent>
            </Card>

            <Dialog open={isFailedServiceDialogOpen} onOpenChange={setIsFailedServiceDialogOpen}>
                <DialogContent>
                    <form onSubmit={handleFailedService}>
                        <DialogHeader>
                            <DialogTitle>Reportar Servicio Fallido</DialogTitle>
                            <DialogDescription>
                                Explica por qué no se pudo realizar el servicio. Esta información se guardará en la bitácora.
                            </DialogDescription>
                        </DialogHeader>
                        <div className="py-4 space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="failure-reason">Motivo</Label>
                                <Textarea id="failure-reason" value={failureReason} onChange={e => setFailureReason(e.target.value)} placeholder="Ej: El cliente no se encontraba en el domicilio..." required/>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="failure-photos">Fotografía (opcional)</Label>
                                 {failurePhotoPreviews.length > 0 && (
                                    <div className="grid grid-cols-3 gap-2">
                                        {failurePhotoPreviews.map((src, index) => (
                                            <div key={index} className="relative group">
                                                <Image src={src} alt={`Preview ${index+1}`} width={100} height={100} className="rounded-md object-cover aspect-square w-full" />
                                                <Button type="button" variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100" onClick={() => removeFailurePhoto(index)}>
                                                    <X className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                <Button type="button" variant="outline" asChild className="w-full">
                                    <label htmlFor="failure-photos" className="cursor-pointer flex items-center justify-center gap-2"><Camera className="h-4 w-4" />Añadir Foto</label>
                                </Button>
                                <Input id="failure-photos" type="file" multiple accept="image/*" className="hidden" onChange={handleFailurePhotoChange} />
                            </div>
                        </div>
                        <DialogFooter>
                            <DialogClose asChild><Button type="button" variant="outline">Cancelar</Button></DialogClose>
                            <Button type="submit" disabled={isSubmitting || !failureReason.trim()}>
                                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Enviar Reporte
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
            {logDialog}
        </>
    )
  }

  // Main form view for 'EN CURSO' status
  if (service.status === 'EN CURSO') {
    return (
      <>
        <form onSubmit={handleSubmit}>
          <div className="space-y-6">
            {/* Inicio de Servicio */}
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2"><Milestone className="h-5 w-5 text-primary" /> Inicio del Servicio</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg"><AlertTriangle className="h-5 w-5"/>Peritaje de Daños</CardTitle>
                            <CardDescription>Selecciona una zona del vehículo para añadir un registro de daño.</CardDescription>
                        </CardHeader>
                        <CardContent>
                             <Accordion type="multiple" className="w-full space-y-1">
                                {carParts.map((group) => {
                                    const groupDamages = damageLog.filter(d => group.parts.some(p => p.id === d.part)).length;
                                    return (
                                        <AccordionItem value={group.groupName} key={group.groupName}>
                                            <AccordionTrigger className="font-semibold text-base px-4 rounded-md hover:bg-muted/80">
                                                <div className="flex items-center gap-3">
                                                    <group.icon className="h-5 w-5 text-primary"/>
                                                    <span>{group.groupName}</span>
                                                    {groupDamages > 0 && <Badge variant="destructive">{groupDamages}</Badge>}
                                                </div>
                                            </AccordionTrigger>
                                            <AccordionContent className="p-2 space-y-2">
                                                {group.parts.map(part => {
                                                    const partDamages = damageLog.filter(d => d.part === part.id).length;
                                                    return(
                                                        <Card key={part.id} className="overflow-hidden">
                                                            <div className="p-3 flex justify-between items-center">
                                                                <span className="font-medium text-sm">{part.name}</span>
                                                                {partDamages > 0 && <Badge>{partDamages} daño(s)</Badge>}
                                                            </div>
                                                            <div className="bg-muted/50 p-2 grid grid-cols-3 gap-2">
                                                                {damageTypes.map(type => (
                                                                    <Button key={type} type="button" variant="secondary" size="sm" onClick={() => handleOpenDamageDrawer(part, type)}>{type}</Button>
                                                                ))}
                                                            </div>
                                                        </Card>
                                                    )
                                                })}
                                            </AccordionContent>
                                        </AccordionItem>
                                    )
                                })}
                            </Accordion>
                        </CardContent>
                    </Card>
                    
                    <div className="space-y-2">
                        <Label htmlFor="photos" className="flex items-center gap-2"><Camera className="h-4 w-4" />Set Fotográfico General (Opcional)</Label>
                        {photoPreviews.length > 0 && (
                            <div className="grid grid-cols-3 gap-2">
                                {photoPreviews.map((src, index) => (
                                    <div key={index} className="relative group">
                                        <Image src={src} alt={`Preview ${index+1}`} width={100} height={100} className="rounded-md object-cover aspect-square w-full" />
                                        <Button type="button" variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100" onClick={() => removePhoto(index)}>
                                            <X className="h-4 w-4" />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        )}
                        <Button type="button" variant="outline" asChild className="w-full">
                            <label htmlFor="photos" className="cursor-pointer flex items-center justify-center gap-2"><Camera className="h-4 w-4" />Añadir Fotos Generales</label>
                        </Button>
                        <Input id="photos" name="photos" type="file" multiple accept="image/*" className="hidden" onChange={handlePhotoChange} />
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="odometerStart" className="flex items-center gap-2"><Car className="h-4 w-4" />Kilometraje Inicial</Label>
                            <Input id="odometerStart" type="number" value={odometerStart} onChange={(e) => setOdometerStart(e.target.value)} placeholder="Ej: 45123" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="fuelLevel" className="flex items-center gap-2"><Droplet className="h-4 w-4" />Combustible</Label>
                            <RadioGroup
                                value={fuelLevel}
                                onValueChange={setFuelLevel}
                                className="grid grid-cols-5 gap-2 pt-2"
                            >
                                {FUEL_LEVELS.map(level => (
                                    <div key={level} className="flex flex-col items-center space-y-1">
                                        <RadioGroupItem value={level} id={`fuel-${level}`} className="peer sr-only" />
                                        <Label
                                            htmlFor={`fuel-${level}`}
                                            className="w-full text-center cursor-pointer rounded-md border-2 border-muted bg-popover p-2 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-destructive peer-data-[state=checked]:bg-destructive peer-data-[state=checked]:text-destructive-foreground [&:has([data-state=checked])]:border-destructive"
                                        >
                                            {level}
                                        </Label>
                                    </div>
                                ))}
                            </RadioGroup>
                        </div>
                    </div>
                </CardContent>
            </Card>
            
            {/* Termino del Servicio */}
             <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-primary" /> Término del Servicio</CardTitle>
                </CardHeader>
                 <CardContent className="space-y-6">
                    <div className="space-y-2">
                        <Label htmlFor="odometerEnd" className="flex items-center gap-2"><Car className="h-4 w-4" />Kilometraje de Término</Label>
                        <Input id="odometerEnd" type="number" value={odometerEnd} onChange={(e) => setOdometerEnd(e.target.value)} placeholder={odometerStart || "Ej: 45200"}/>
                    </div>
                     <div className="space-y-4 p-4 border rounded-md">
                        <h4 className="font-medium flex items-center gap-2"><User className="h-4 w-4" />Datos de Quien Recibe</h4>
                        <div className="grid grid-cols-2 gap-4">
                           <div className="space-y-2 col-span-2">
                                <Label htmlFor="clientName">Nombre Completo</Label>
                                <Input id="clientName" value={clientName} onChange={(e) => setClientName(e.target.value)} />
                            </div>
                             <div className="space-y-2 col-span-2">
                                <Label htmlFor="clientRut">RUT</Label>
                                <Input id="clientRut" value={clientRut} onChange={(e) => setClientRut(e.target.value)} />
                            </div>
                        </div>
                    </div>
                    
                     <div className="space-y-4 p-4 border rounded-md">
                        <h4 className="font-medium flex items-center gap-2">
                            <ShieldCheck className="h-4 w-4 text-primary" />
                            Declaración del Cliente
                        </h4>
                        <RadioGroup
                            value={conformityStatus || ''}
                            onValueChange={(value) => setConformityStatus(value as 'accepted' | 'rejected' | 'reception')}
                            className="flex flex-col sm:flex-row gap-4 sm:gap-6 pt-2"
                        >
                            <div className="flex items-center space-x-2">
                                <RadioGroupItem value="reception" id="conformity-reception" />
                                <Label htmlFor="conformity-reception" className="font-normal text-base">Recepción de Vehículo</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                                <RadioGroupItem value="accepted" id="conformity-accepted" />
                                <Label htmlFor="conformity-accepted" className="font-normal text-base">Acepto Conforme</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                                <RadioGroupItem value="rejected" id="conformity-rejected" />
                                <Label htmlFor="conformity-rejected" className="font-normal text-base">No Acepto Conforme</Label>
                            </div>
                        </RadioGroup>

                        {conformityStatus && (
                             <div className="p-3 bg-muted/50 rounded-md text-sm text-muted-foreground italic animate-in fade-in-50">
                                {conformityStatus === 'reception' && CONFORMITY_TEXTS.reception}
                                {conformityStatus === 'accepted' && CONFORMITY_TEXTS.accepted}
                                {conformityStatus === 'rejected' && CONFORMITY_TEXTS.rejected}
                            </div>
                        )}

                        {conformityStatus === 'rejected' && (
                            <div className="space-y-2 pt-2 animate-in fade-in-50">
                                <Label htmlFor="nonConformityReason">Motivo de disconformidad:</Label>
                                <Textarea 
                                    id="nonConformityReason" 
                                    value={nonConformityReason}
                                    onChange={(e) => setNonConformityReason(e.target.value)}
                                    placeholder="Por favor, detalle el motivo..."
                                    required
                                />
                                <div className="space-y-2 pt-4">
                                    <Label htmlFor="non-conformity-photos" className="flex items-center gap-2 font-medium"><Camera className="h-4 w-4" />Fotos de No Conformidad</Label>
                                    {nonConformityPhotoPreviews.length > 0 && (
                                        <div className="grid grid-cols-3 gap-2">
                                            {nonConformityPhotoPreviews.map((src, index) => (
                                                <div key={index} className="relative group">
                                                    <Image src={src} alt={`Preview ${index+1}`} width={100} height={100} className="rounded-md object-cover aspect-square w-full" />
                                                    <Button type="button" variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100" onClick={() => removeNonConformityPhoto(index)}>
                                                        <X className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    <Button type="button" variant="outline" asChild className="w-full">
                                        <label htmlFor="non-conformity-photos" className="cursor-pointer flex items-center justify-center gap-2"><Camera className="h-4 w-4" />Añadir Foto</label>
                                    </Button>
                                    <Input id="non-conformity-photos" type="file" multiple accept="image/*" className="hidden" onChange={handleNonConformityPhotoChange} />
                                </div>
                            </div>
                        )}
                    </div>
                    
                    {conformityStatus !== null && (
                        <div className="space-y-2 animate-in fade-in-50">
                            <Label htmlFor="signature" className="flex items-center gap-2"><Fingerprint className="h-4 w-4" />Firma del Cliente</Label>
                            <SignaturePad ref={signatureRef} />
                        </div>
                    )}
                 </CardContent>
            </Card>

            {error && (
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Error</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}

            <Button type="submit" disabled={isSubmitting} className="w-full text-lg py-6">
                {isSubmitting ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Finalizando...</>
                ) : "Finalizar y Generar Informe"}
            </Button>
          </div>
        </form>
         <DamageReportDrawer 
            isOpen={isDamageDrawerOpen}
            onOpenChange={setIsDamageDrawerOpen}
            serviceId={service.id}
            part={selectedPart}
            damageType={selectedDamageType}
            onDamageReported={handleDamageReported}
        />
      </>
    );
  }

  // Fallback for any other status (should not happen with current logic)
  return (
    <Card>
        <CardHeader><CardTitle>Estado Inesperado</CardTitle></CardHeader>
        <CardContent>
            <p>El servicio se encuentra en un estado no manejado por este formulario: {service.status}</p>
        </CardContent>
    </Card>
  )
}
