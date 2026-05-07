'use client';

import React, { useState, useEffect, useRef, FormEvent, ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useUser, useStorage, useDoc, useMemoFirebase } from '@/firebase';
import { doc, collection, serverTimestamp, updateDoc, query, orderBy, addDoc, getDoc, GeoPoint, setDoc, writeBatch } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, uploadString, type FirebaseStorage } from 'firebase/storage';
import type { Service, ServiceFormEntry, ServiceStatus, DamageLogEntry } from '@/lib/types';
import SignaturePad, { SignaturePadRef } from './signature-pad';
import { resizeImage } from '@/lib/image-utils';
import type { User } from 'firebase/auth';

// UI Components
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose, DialogFooter } from '@/components/ui/dialog';
import { Camera, FileText, AlertTriangle, CheckCircle, Loader2, X, Car, Droplet, User as UserIcon, Fingerprint, Milestone, ShipWheel, History, ShieldCheck, Send, Paperclip, CarFront, Square, CircleDashed, Save, AlertOctagon } from 'lucide-react';
import Image from 'next/image';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useToast, type Toast } from '@/hooks/use-toast';
import { sendStartServiceWhatsApp } from '@/ai/flows/send-start-service-whatsapp-flow';
import DamageReportDrawer from '@/components/ui/damage-report-drawer';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';

async function uploadFileWithRetry(storage: FirebaseStorage, path: string, file: File, user: User, toast: (props: Omit<Toast, "id">) => void) {
    const fileRef = ref(storage, path);
    
    console.log(`[Uploader] Attempting upload for user UID: ${user.uid}`);
    console.log(`[Uploader] Destination path: ${fileRef.fullPath}`);

    try {
        await uploadBytes(fileRef, file);
        return await getDownloadURL(fileRef);
    } catch (err: any) {
        if (err.code === 'storage/unauthorized' || err.code === 'storage/unauthenticated') {
            console.warn("Upload failed due to auth error (403). Retrying once after 2 seconds.", err);
            toast({
                title: "Error de Sesión",
                description: "Reintentando subida de archivo...",
                variant: "destructive"
            });
            await new Promise(resolve => setTimeout(resolve, 2000));
            // Second attempt
            await uploadBytes(fileRef, file);
            return await getDownloadURL(fileRef);
        } else {
            // Re-throw other errors
            throw err;
        }
    }
}

async function uploadStringWithRetry(storage: FirebaseStorage, path: string, dataUrl: string, user: User, toast: (props: Omit<Toast, "id">) => void) {
    const fileRef = ref(storage, path);

    console.log(`[Uploader] Attempting string upload for user UID: ${user.uid}`);
    console.log(`[Uploader] Destination path: ${fileRef.fullPath}`);
    
    try {
        await uploadString(fileRef, dataUrl, 'data_url');
        return await getDownloadURL(fileRef);
    } catch (err: any) {
        if (err.code === 'storage/unauthorized' || err.code === 'storage/unauthenticated') {
            console.warn("Upload string failed due to auth error (403). Retrying once after 2 seconds.", err);
            toast({
                title: "Error de Sesión",
                description: "Reintentando subida de firma...",
                variant: "destructive"
            });
            await new Promise(resolve => setTimeout(resolve, 2000));
            // Second attempt
            await uploadString(fileRef, dataUrl, 'data_url');
            return await getDownloadURL(fileRef);
        } else {
            // Re-throw other errors
            throw err;
        }
    }
}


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
        icon: Car,
        parts: [
            { id: 'fender-front-left', name: 'Tapabarro Delantero Izquierdo' },
            { id: 'door-front-left', name: 'Puerta Delantera Izquierda' },
            { id: 'door-rear-left', name: 'Puerta Trasera Izquierda' },
            { id: 'fender-rear-left', name: 'Tapabarro Trasero Izquierdo' },
        ]
    },
    {
        groupName: "Lateral Derecho",
        icon: Car,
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

export default function ServiceCompletionForm({ service, driverId }: { service: Service; driverId: string }) {
  const router = useRouter();
  const firestore = useFirestore();
  const storage = useStorage();
  const { user } = useUser();
  const { toast } = useToast();

  const [isStarting, setIsStarting] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Dialog states
  const [isFailedServiceDialogOpen, setIsFailedServiceDialogOpen] = useState(false);

  // Form fields state
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  
  const [odometerStart, setOdometerStart] = useState<number | undefined>();
  const [fuelLevel, setFuelLevel] = useState('');
  const [odometerEnd, setOdometerEnd] = useState<number | undefined>();
  const [clientName, setClientName] = useState('');
  const [clientRut, setClientRut] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const signatureRef = useRef<SignaturePadRef>(null);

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

  // Fetch existing form entry if service is already started
  const formEntryRef = useMemoFirebase(() => (firestore && service.serviceFormEntryId) ? doc(firestore, 'services', service.id, 'formEntries', service.serviceFormEntryId) : null, [firestore, service.serviceFormEntryId]);
  const { data: existingFormEntry, isLoading: isLoadingFormEntry } = useDoc<ServiceFormEntry>(formEntryRef);

  // Effect to pre-populate form if data already exists
  useEffect(() => {
    if (existingFormEntry) {
      setOdometerStart(existingFormEntry.odometerStart);
      setFuelLevel(existingFormEntry.fuelLevel || '');
      setDamageLog(existingFormEntry.damageLog || []);
      setClientName(existingFormEntry.clientNameAtService || service.client?.name || service.clientName || '');
      setClientRut(existingFormEntry.clientRutAtService || service.client?.rut || '');
      setClientEmail(existingFormEntry.clientEmailAtService || service.client?.email || service.clientEmail || '');
    } else {
      setClientName(service.client?.name || service.clientName || '');
      setClientRut(service.client?.rut || '');
      setClientEmail(service.client?.email || service.clientEmail || '');
    }
  }, [existingFormEntry, service.client, service.clientName, service.clientEmail, service.clientRut]);

  // Revoke object URLs on component unmount
  useEffect(() => {
    return () => {
      photoPreviews.forEach(url => URL.revokeObjectURL(url));
      failurePhotoPreviews.forEach(url => URL.revokeObjectURL(url));
      nonConformityPhotoPreviews.forEach(url => URL.revokeObjectURL(url));
    };
  }, [photoPreviews, failurePhotoPreviews, nonConformityPhotoPreviews]);

  const handleSaveReceptionAndStart = async () => {
    if (!user || !firestore || !storage) {
      setError('Error de autenticación o conexión. Intenta de nuevo.');
      return;
    }
    
    if (odometerStart === undefined || !fuelLevel) {
        setError('El kilometraje inicial y el nivel de combustible son requeridos para iniciar.');
        return;
    }

    setIsStarting(true);
    setError(null);
    
    try {
        const batch = writeBatch(firestore);

        // Upload photos and wait for all URLs
        const uploadPromises = photos.map(async (photo) => {
            const path = `services/${service.id}/${Date.now()}_${photo.name}`;
            return uploadFileWithRetry(storage, path, photo, user, toast);
        });
        const photoUrls = await Promise.all(uploadPromises);
        
        const finalOdometerStart = odometerStart || 0;

        // Data for the new form entry
        const formEntryData = {
            serviceId: service.id,
            damageLog: damageLog.map(d => ({ ...d })), // Clone log
            photos: photoUrls.filter(url => typeof url === 'string'),
            odometerStart: finalOdometerStart,
            fuelLevel: fuelLevel || '',
            submissionDateTime: serverTimestamp(),
            isCompleted: false,
            odometerEnd: finalOdometerStart,
            conformityAccepted: null,
        };

        const formEntryRef = doc(collection(firestore, 'services', service.id, 'formEntries'));
        batch.set(formEntryRef, formEntryData);
        
        let locationUrl = '';
        try {
            const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject));
            locationUrl = `https://www.google.com/maps?q=${position.coords.latitude},${position.coords.longitude}`;
        } catch (locError) {
            console.warn("Could not get location on service start", locError);
        }
        
        const logRef = doc(collection(firestore, 'services', service.id, 'logs'));
        batch.set(logRef, {
            serviceId: service.id,
            userId: user.uid,
            userName: user.displayName || user.email || 'Usuario',
            timestamp: serverTimestamp(),
            eventType: 'STATUS_CHANGE',
            description: `Servicio iniciado. Estado: EN CURSO. Datos de recepción guardados.`,
            location: locationUrl,
        });

        const serviceRef = doc(firestore, 'services', service.id);
        batch.update(serviceRef, {
            status: 'EN CURSO',
            actualStartTime: serverTimestamp(),
            serviceFormEntryId: formEntryRef.id,
            photos: photoUrls.filter(url => typeof url === 'string'), // Redundancy for report lookup
        });
        
        await batch.commit();

        const vehicleInfo = [service.vehicleManufacturerName, service.vehicleModelName, service.vehiclePlateNumber].filter(Boolean).join(' - ');
        sendStartServiceWhatsApp({
            clientName: service.clientName || 'Cliente', clientPhone: service.clientPhone || '', driverName: service.driverName || 'nuestro conductor', serviceTypeName: service.serviceTypeName || 'Asistencia', prestacionIdentifier: service.prestacionIdentifier, vehicleInfo: vehicleInfo,
        }).then(result => {
             if (result.success) toast({ title: 'Cliente Notificado', description: 'Se envió un WhatsApp al cliente informando el inicio del servicio.' });
             else toast({ variant: 'destructive', title: 'Error de Notificación', description: `No se pudo enviar el WhatsApp: ${result.message}` });
        });

        toast({ title: "Servicio Iniciado", description: "Los datos de recepción han sido guardados." });
        router.refresh();

    } catch (err: any) {
        console.error('Error starting service:', err);
        const errorMessage = err.code?.includes('storage') 
            ? 'Hubo un problema al subir las imágenes. Revisa tu conexión e inténtalo de nuevo.'
            : `Error al iniciar el servicio: ${err.message}`;
        setError(errorMessage);
        toast({ variant: 'destructive', title: 'Error al Iniciar', description: errorMessage });
    } finally {
        setIsStarting(false);
    }
  };


  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
        const files = Array.from(event.target.files);
        const validFiles: File[] = [];
        const newPreviews: string[] = [];
        
        for (const file of files) {
            if (file.name.toLowerCase().endsWith('.heic')) {
                toast({
                    variant: 'destructive',
                    title: 'Formato no soportado',
                    description: "Por favor, desactive 'Alta Eficiencia' en su cámara o suba un JPEG/PNG.",
                });
                continue;
            }
            try {
                const resizedFile = await resizeImage(file);
                validFiles.push(resizedFile);
                newPreviews.push(URL.createObjectURL(resizedFile));
            } catch (error) {
                 toast({
                    variant: 'destructive',
                    title: 'Error de Imagen',
                    description: `No se pudo procesar el archivo ${file.name}.`,
                });
            }
        }
        setPhotos(prev => [...prev, ...validFiles]);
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
            const validFiles: File[] = [];
            const newPreviews: string[] = [];

            for (const file of files) {
                if (file.name.toLowerCase().endsWith('.heic')) {
                    toast({
                        variant: 'destructive',
                        title: 'Formato no soportado',
                        description: "Por favor, desactive 'Alta Eficiencia' en su cámara o suba un JPEG/PNG.",
                    });
                    continue;
                }
                try {
                    const resizedFile = await resizeImage(file);
                    validFiles.push(resizedFile);
                    newPreviews.push(URL.createObjectURL(resizedFile));
                } catch (error) {
                     toast({
                        variant: 'destructive',
                        title: 'Error de Imagen',
                        description: `No se pudo procesar el archivo ${file.name}.`,
                    });
                }
            }
            setNonConformityPhotos(prev => [...prev, ...validFiles]);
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

  const handleFinalizeService = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !firestore || !storage || !service.serviceFormEntryId) {
        setError('Faltan datos del servicio o del formulario. No se puede finalizar.');
        return;
    }
    setIsCompleting(true);
    setError(null);

    try {
        if (!clientEmail.trim() || !/\S+@\S+\.\S+/.test(clientEmail)) {
            throw new Error('El correo del cliente es inválido y es requerido para enviar el reporte.');
        }
        if (!conformityStatus) throw new Error('Debe seleccionar el estado de conformidad del servicio.');
        if (conformityStatus === 'rejected' && !nonConformityReason.trim()) throw new Error('Debe especificar el motivo de la disconformidad.');
        
        const signatureDataUrl = signatureRef.current?.getSignature();
        if (!signatureDataUrl) throw new Error('La firma del cliente es requerida.');

        let finalOdometerEnd = odometerEnd;
        if (finalOdometerEnd === undefined || finalOdometerEnd < (odometerStart || 0)) {
            finalOdometerEnd = odometerStart || 0;
            if (odometerEnd !== undefined) {
                 toast({ variant: 'destructive', title: 'Odómetro Final Inválido', description: 'El valor final no puede ser menor al inicial. Se guardará el valor inicial.' });
            }
        }

        // Upload non-conformity photos if any
        let nonConformityPhotoUrls: string[] = [];
        if (conformityStatus === 'rejected' && nonConformityPhotos.length > 0) {
            const uploadPromises = nonConformityPhotos.map(async (photo) => {
                const path = `services/${service.id}/non-conformity/${Date.now()}_${photo.name}`;
                return uploadFileWithRetry(storage, path, photo, user, toast);
            });
            nonConformityPhotoUrls = await Promise.all(uploadPromises);
        }
        
        const formEntryRef = doc(firestore, 'services', service.id, 'formEntries', service.serviceFormEntryId);

        // Upload signature
        const signatureUrl = await uploadStringWithRetry(storage, `services/${service.id}/signature.png`, signatureDataUrl, user, toast);

        const formUpdateData: any = {
            odometerEnd: finalOdometerEnd,
            clientNameAtService: clientName || '',
            clientRutAtService: clientRut || '',
            clientEmailAtService: clientEmail || '',
            conformityAccepted: conformityStatus === 'accepted' ? true : conformityStatus === 'rejected' ? false : null,
            nonConformityReason: conformityStatus === 'rejected' ? nonConformityReason.trim() : '',
            nonConformityPhotos: nonConformityPhotoUrls.filter(url => typeof url === 'string'),
            signatureUri: signatureUrl,
            isCompleted: true,
            finalSubmissionDateTime: serverTimestamp(),
        };

        // Remove undefined keys
        Object.keys(formUpdateData).forEach(key => formUpdateData[key] === undefined && delete formUpdateData[key]);

        const batch = writeBatch(firestore);
        batch.update(formEntryRef, formUpdateData);

        const serviceRef = doc(firestore, 'services', service.id);
        const serviceUpdates: { [key: string]: any } = {
            status: 'PENDIENTE REVISION',
            actualEndTime: serverTimestamp(),
            updatedAt: serverTimestamp(),
            nonConformityPhotos: nonConformityPhotoUrls.filter(url => typeof url === 'string'), // Duplicate for indexing
        };

        if (clientEmail !== (service.clientEmail || '')) {
            serviceUpdates.clientEmail = clientEmail;
            if (service.clientId) {
                const clientRef = doc(firestore, 'clients', service.clientId);
                batch.update(clientRef, { email: clientEmail });
            }
        }
        
        batch.update(serviceRef, serviceUpdates);
        
        // --- Audit Log with photographic evidence ---
        const allPhotoUrlsForLog = [
            ...(existingFormEntry?.photos || []), // Photos from reception
            ...nonConformityPhotoUrls.filter(url => typeof url === 'string') // Photos from non-conformity
        ];

        if (allPhotoUrlsForLog.length > 0) {
            const logRef = doc(collection(firestore, 'services', service.id, 'logs'));
            batch.set(logRef, {
                serviceId: service.id,
                userId: user.uid,
                userName: user.displayName || user.email,
                userAvatar: user.photoURL,
                timestamp: serverTimestamp(),
                eventType: 'EVIDENCIA_FOTOGRAFICA',
                description: `Carga de ${allPhotoUrlsForLog.length} foto(s) de la prestación: ${service.serviceTypeName}`,
                attachments: allPhotoUrlsForLog.map(url => ({ url, name: 'Evidencia', type: 'image/jpeg' })),
            });
        }

        await batch.commit();
        
        router.push(`/admin/services/${service.id}/report?finalize=true&redirect=/driver/${driverId}`);

    } catch (e: any) {
        console.error(e);
        const errorMessage = e.code?.includes('storage')
            ? 'Hubo un problema al subir las imágenes de no conformidad. Revisa tu conexión.'
            : `Error al finalizar el servicio: ${e.message}`;
        setError(errorMessage);
    } finally {
        setIsCompleting(false);
    }
  };

  const handleFailedService = async (event: FormEvent) => {
    event.preventDefault();
    if (!user || !firestore || !storage || !failureReason.trim()) {
        setError('Debes proporcionar un motivo para el servicio fallido.');
        return;
    }
    setIsCompleting(true);
    setError(null);

    try {
        const uploadPromises = failurePhotos.map(async (photo) => {
            const path = `evidence/failed_services/${service.id}/${Date.now()}_${photo.name}`;
            const url = await uploadFileWithRetry(storage, path, photo, user, toast);
            return url;
        });
        const photoUrls = await Promise.all(uploadPromises);

        const serviceRef = doc(firestore, 'services', service.id);
        
        // Pago al 50%
        const currentValor = service.valorColaborador || 0;
        const newValor = currentValor / 2;

        await updateDoc(serviceRef, {
            status: 'FALLIDO',
            failedServiceNotes: failureReason,
            evidencePhotos: photoUrls.filter(u => typeof u === 'string'),
            valorColaborador: newValor,
            updatedAt: serverTimestamp(),
        });

        const logData = { 
            serviceId: service.id, 
            userId: user.uid, 
            userName: user.displayName || user.email || 'Usuario', 
            userAvatar: user.photoURL, 
            timestamp: serverTimestamp(), 
            eventType: 'SERVICIO_FALLIDO', 
            description: `Servicio reportado como FALLIDO. Motivo: ${failureReason}. Pago ajustado al 50%: ${newValor}`, 
            attachments: photoUrls.map(url => ({ url, name: 'Evidencia Fallo', type: 'image/jpeg' })), 
        };
        await addDoc(collection(firestore, 'services', service.id, 'logs'), logData);

        toast({ title: 'Servicio Fallido Registrado', description: `El servicio ha sido marcado como fallido y el pago se ajustó al 50%.` });
        setIsFailedServiceDialogOpen(false);
        setFailureReason('');
        setFailurePhotos([]);
        setFailurePhotoPreviews([]);
        router.refresh();

    } catch (e: any) {
        console.error(e);
         const errorMessage = e.code?.includes('storage')
            ? 'Hubo un problema al subir las imágenes de evidencia. Revisa tu conexión.'
            : `Error al reportar servicio fallido: ${e.message}`;
        setError(errorMessage);
    } finally {
        setIsCompleting(false);
    }
  };

  const handleFailurePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      const files = Array.from(event.target.files);
      const validFiles: File[] = [];
      const newPreviews: string[] = [];

      for (const file of files) {
          if (file.name.toLowerCase().endsWith('.heic')) {
              toast({
                  variant: 'destructive',
                  title: 'Formato no soportado',
                  description: "Por favor, desactive 'Alta Eficiencia' en su cámara o suba un JPEG/PNG.",
              });
              continue;
          }
          try {
              const resizedFile = await resizeImage(file);
              validFiles.push(resizedFile);
              newPreviews.push(URL.createObjectURL(resizedFile));
          } catch (error) {
               toast({
                  variant: 'destructive',
                  title: 'Error de Imagen',
                  description: `No se pudo procesar el archivo ${file.name}.`,
              });
          }
      }

      setFailurePhotos(prev => [...prev, ...validFiles]);
      setFailurePhotoPreviews(previews => [...previews, ...newPreviews]);
      event.target.value = '';
    }
  };
  
  const removeFailurePhoto = (indexToRemove: number) => {
    URL.revokeObjectURL(failurePhotoPreviews[indexToRemove]);
    setFailurePhotos(prev => prev.filter((_, index) => index !== indexToRemove));
    setFailurePhotoPreviews(prev => prev.filter((_, index) => index !== indexToRemove));
  };
  
  if (terminalStatuses.includes(service.status)) {
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><CheckCircle className="text-green-500" /> Servicio Concluido</CardTitle>
            </CardHeader>
            <CardContent>
                <p className="text-sm text-muted-foreground">Este servicio ya ha sido concluido (Estado: {service.status}) y no puede ser modificado desde aquí.</p>
                 {service.reportUrl && (
                    <Button asChild className="w-full mt-4" variant="secondary">
                        <a href={service.reportUrl} target="_blank" rel="noopener noreferrer">
                            <FileText className="mr-2 h-4 w-4" /> Ver Reporte Generado
                        </a>
                    </Button>
                )}
            </CardContent>
        </Card>
    );
  }

  const isReadOnly = service.status !== 'ASIGNADO';

  return (
    <>
      <form onSubmit={handleFinalizeService}>
          <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2"><Milestone className="h-5 w-5 text-primary" /> Inicio del Servicio</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg"><AlertTriangle className="h-5 w-5"/>Daños Preexistentes</CardTitle>
                            <CardDescription>Toca sobre una parte del vehículo para añadir un registro de daño.</CardDescription>
                        </CardHeader>
                        <CardContent>
                             <Accordion type="multiple" className="w-full space-y-1">
                                {carParts.map((group) => {
                                    const groupDamages = damageLog.filter(d => group.parts.some(p => p.id === d.part)).length;
                                    return (
                                        <AccordionItem value={group.groupName} key={group.groupName}>
                                            <AccordionTrigger className="font-semibold text-base px-4 rounded-md hover:bg-muted/80" disabled={isReadOnly}>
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
                        {(photoPreviews.length > 0 || (existingFormEntry?.photos && existingFormEntry.photos.length > 0)) && (
                            <div className="grid grid-cols-3 gap-2">
                                {existingFormEntry?.photos?.map(url => <Image key={url} src={url} alt="Foto guardada" width={100} height={100} className="rounded-md object-cover aspect-square w-full" />)}
                                {photoPreviews.map((src, index) => (
                                    <div key={index} className="relative group">
                                        <Image src={src} alt={`Preview ${index+1}`} width={100} height={100} className="rounded-md object-cover aspect-square w-full" />
                                        <Button type="button" variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100" onClick={() => removePhoto(index)}><X className="h-4 w-4" /></Button>
                                    </div>
                                ))}
                            </div>
                        )}
                        <Button type="button" variant="outline" asChild className="w-full h-12" disabled={isReadOnly}>
                            <label htmlFor="photos" className="cursor-pointer flex items-center justify-center gap-2"><Camera className="h-4 w-4" />Añadir Fotos Generales</label>
                        </Button>
                        <Input id="photos" name="photos" type="file" multiple accept="image/*" className="hidden" onChange={handlePhotoChange} disabled={isReadOnly} />
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="odometerStart" className="flex items-center gap-2"><Car className="h-4 w-4" />Kilometraje Inicial</Label>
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
                                disabled={isReadOnly}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="fuelLevel" className="flex items-center gap-2"><Droplet className="h-4 w-4" />Combustible</Label>
                            <RadioGroup value={fuelLevel} onValueChange={setFuelLevel} className="grid grid-cols-5 gap-2 pt-2" disabled={isReadOnly}>
                                {FUEL_LEVELS.map(level => (
                                    <div key={level} className="flex flex-col items-center space-y-1">
                                        <RadioGroupItem value={level} id={`fuel-${level}`} className="peer sr-only" />
                                        <Label htmlFor={`fuel-${level}`} className="w-full text-center cursor-pointer rounded-md border-2 border-muted bg-popover p-2 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-destructive peer-data-[state=checked]:bg-destructive peer-data-[state=checked]:text-destructive-foreground [&:has([data-state=checked])]:border-destructive"><span className="text-xs sm:text-sm">{level}</span></Label>
                                    </div>
                                ))}
                            </RadioGroup>
                        </div>
                    </div>
                     {!isReadOnly && (
                        <div className="space-y-4">
                            <Button onClick={handleSaveReceptionAndStart} disabled={isStarting} className="w-full text-lg py-6">
                                {isStarting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-5 w-5" />}
                                Guardar Recepción e Iniciar Servicio
                            </Button>
                            
                            <Button type="button" variant="outline" className="w-full border-orange-400 text-orange-600 hover:bg-orange-50 h-12" onClick={() => setIsFailedServiceDialogOpen(true)}>
                                <AlertOctagon className="mr-2 h-5 w-5" />
                                Reportar Servicio Fallido (Pago 50%)
                            </Button>
                        </div>
                     )}
                </CardContent>
            </Card>
            
            {service.status === 'EN CURSO' && (
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2"><CheckCircle className="h-5 w-5 text-primary" /> Término del Servicio</CardTitle>
                </CardHeader>
                 <CardContent className="space-y-6">
                    <div className="space-y-2">
                        <Label htmlFor="odometerEnd" className="flex items-center gap-2"><Car className="h-4 w-4" />Kilometraje de Término</Label>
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
                            placeholder={String(odometerStart) || "12380"}
                        />
                    </div>
                     <div className="space-y-4 p-4 border rounded-md">
                        <h4 className="font-medium flex items-center gap-2"><UserIcon className="h-4 w-4" />Datos de Quien Recibe</h4>
                        <div className="grid grid-cols-2 gap-4">
                           <div className="space-y-2 col-span-2">
                                <Label htmlFor="clientName">Nombre Completo</Label>
                                <Input id="clientName" value={clientName} onChange={(e) => setClientName(e.target.value)} />
                            </div>
                             <div className="space-y-2">
                                <Label htmlFor="clientRut">RUT</Label>
                                <Input id="clientRut" value={clientRut} onChange={(e) => setClientRut(e.target.value)} />
                            </div>
                             <div className="space-y-2">
                                <Label htmlFor="clientEmail">Email (para reporte)</Label>
                                <Input id="clientEmail" type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} required />
                            </div>
                        </div>
                    </div>
                    
                     <div className="space-y-4 p-4 border rounded-md">
                        <h4 className="font-medium flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" />Declaración del Cliente</h4>
                        <RadioGroup value={conformityStatus || ''} onValueChange={(value) => setConformityStatus(value as 'accepted' | 'rejected' | 'reception')} className="flex flex-col sm:flex-row gap-4 sm:gap-6 pt-2">
                            <div className="flex items-center space-x-2"><RadioGroupItem value="reception" id="conformity-reception" /><Label htmlFor="conformity-reception" className="font-normal text-base">Recepción de Vehículo</Label></div>
                            <div className="flex items-center space-x-2"><RadioGroupItem value="accepted" id="conformity-accepted" /><Label htmlFor="conformity-accepted" className="font-normal text-base">Acepto Conforme</Label></div>
                            <div className="flex items-center space-x-2"><RadioGroupItem value="rejected" id="conformity-rejected" /><Label htmlFor="conformity-rejected" className="font-normal text-base">No Acepto Conforme</Label></div>
                        </RadioGroup>

                        {conformityStatus && (<div className="p-3 bg-muted/50 rounded-md text-sm text-muted-foreground italic animate-in fade-in-50">{conformityStatus === 'reception' ? CONFORMITY_TEXTS.reception : conformityStatus === 'accepted' ? CONFORMITY_TEXTS.accepted : CONFORMITY_TEXTS.rejected}</div>)}

                        {conformityStatus === 'rejected' && (
                            <div className="space-y-2 pt-2 animate-in fade-in-50">
                                <Label htmlFor="nonConformityReason">Motivo de disconformidad:</Label>
                                <Textarea id="nonConformityReason" value={nonConformityReason} onChange={(e) => setNonConformityReason(e.target.value)} placeholder="Por favor, detalle el motivo..." required />
                                <div className="space-y-2 pt-4">
                                    <Label htmlFor="non-conformity-photos" className="flex items-center gap-2 font-medium"><Camera className="h-4 w-4" />Fotos de No Conformidad</Label>
                                    {nonConformityPhotoPreviews.length > 0 && (<div className="grid grid-cols-3 gap-2">{nonConformityPhotoPreviews.map((src, index) => (<div key={index} className="relative group"><Image src={src} alt={`Preview ${index+1}`} width={100} height={100} className="rounded-md object-cover aspect-square w-full" /><Button type="button" variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100" onClick={() => removeNonConformityPhoto(index)}><X className="h-4 w-4" /></Button></div>))}</div>)}
                                    <Button type="button" variant="outline" asChild className="w-full h-12"><label htmlFor="non-conformity-photos" className="cursor-pointer flex items-center justify-center gap-2"><Camera className="h-4 w-4" />Añadir Foto</label></Button>
                                    <Input id="non-conformity-photos" type="file" multiple accept="image/*" className="hidden" onChange={handleNonConformityPhotoChange} />
                                </div>
                            </div>
                        )}
                    </div>
                    
                    {conformityStatus !== null && (<div className="space-y-2 animate-in fade-in-50"><Label htmlFor="signature" className="flex items-center gap-2"><Fingerprint className="h-4 w-4" />Firma del Cliente</Label><SignaturePad ref={signatureRef} /></div>)}

                    <Button type="button" variant="outline" className="w-full border-orange-400 text-orange-600 hover:bg-orange-50 h-12" onClick={() => setIsFailedServiceDialogOpen(true)}>
                        <AlertOctagon className="mr-2 h-5 w-5" />
                        Reportar Servicio Fallido (Pago 50%)
                    </Button>
                 </CardContent>
            </Card>
            )}

            {error && (<Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>)}

            {service.status === 'EN CURSO' && (
                <Button type="submit" disabled={isCompleting} className="w-full text-lg py-6">
                    {isCompleting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Finalizando...</> : <><CheckCircle className="mr-2 h-5 w-5" />Finalizar y Generar Informe</>}
                </Button>
            )}
          </div>
        </form>
         <DamageReportDrawer isOpen={isDamageDrawerOpen} onOpenChange={setIsDamageDrawerOpen} serviceId={service.id} part={selectedPart} damageType={selectedDamageType} onDamageReported={handleDamageReported} />
         
         <Dialog open={isFailedServiceDialogOpen} onOpenChange={setIsFailedServiceDialogOpen}>
            <form onSubmit={handleFailedService}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle className="text-orange-600 flex items-center gap-2">
                            <AlertOctagon className="h-6 w-6" />
                            Reportar Servicio Fallido
                        </DialogTitle>
                        <DialogDescription>
                            Explica por qué no se pudo realizar el servicio. El pago se ajustará automáticamente al 50%.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4 space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="failure-reason">Motivo (Requerido)</Label>
                            <Textarea id="failure-reason" value={failureReason} onChange={e => setFailureReason(e.target.value)} placeholder="Ej: El cliente no se encontraba en el domicilio..." required/>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="failure-photos">Fotografías de Evidencia (Requerido)</Label>
                             {failurePhotoPreviews.length > 0 && (
                                <div className="grid grid-cols-3 gap-2">
                                    {failurePhotoPreviews.map((src, index) => (
                                        <div key={index} className="relative group">
                                            <Image src={src} alt={`Preview ${index+1}`} width={100} height={100} className="rounded-md object-cover aspect-square w-full" />
                                            <Button type="button" variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100" onClick={() => removeFailurePhoto(index)}><X className="h-4 w-4" /></Button>
                                        </div>
                                    ))}
                                </div>
                             )}
                            <Button type="button" variant="outline" asChild className="w-full">
                                <label htmlFor="failure-photos" className="cursor-pointer flex items-center justify-center gap-2">
                                    <Camera className="h-4 w-4" />
                                    Subir Evidencia
                                </label>
                            </Button>
                            <Input id="failure-photos" type="file" multiple accept="image/*" className="hidden" onChange={handleFailurePhotoChange} />
                        </div>
                        <Alert className="bg-orange-50 border-orange-200 text-orange-800">
                            <Milestone className="h-4 w-4 text-orange-600" />
                            <AlertTitle className="text-sm font-bold">Aviso de Liquidación</AlertTitle>
                            <AlertDescription className="text-xs">
                                Al marcar como fallido, el valor a pagar de este servicio será de: <strong>${((service.valorColaborador || 0) / 2).toLocaleString('es-CL')}</strong>
                            </AlertDescription>
                        </Alert>
                    </div>
                    <DialogFooter>
                        <DialogClose asChild><Button type="button" variant="outline">Cancelar</Button></DialogClose>
                        <Button type="submit" disabled={isCompleting || !failureReason.trim() || failurePhotos.length === 0} className="bg-orange-600 hover:bg-orange-700">
                            {isCompleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                            Reportar y Finalizar
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </form>
        </Dialog>
    </>
  );
}