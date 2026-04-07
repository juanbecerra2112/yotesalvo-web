'use client';

import React, { useState, useEffect, useRef, FormEvent, ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useUser, useStorage } from '@/firebase';
import { doc, collection, writeBatch, serverTimestamp, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import type { Service, ServiceStatus } from '@/lib/types';
import SignaturePad, { SignaturePadRef } from './signature-pad';

// UI Components
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog';
import { Camera, FileText, AlertTriangle, CheckCircle, Loader2, X, Car, Droplet, User, Fingerprint, Milestone, ShipWheel } from 'lucide-react';
import Image from 'next/image';

const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'FALLIDO', 'ANULADO', 'PENDIENTE REVISION'];

export default function ServiceCompletionForm({ service }: { service: Service }) {
  const router = useRouter();
  const firestore = useFirestore();
  const storage = useStorage();
  const { user } = useUser();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Form fields state
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const [damageNotes, setDamageNotes] = useState('');
  const [odometerStart, setOdometerStart] = useState('');
  const [fuelLevel, setFuelLevel] = useState('');
  const [odometerEnd, setOdometerEnd] = useState('');
  const [clientName, setClientName] = useState(service.client?.name || service.clientName || '');
  const [clientRut, setClientRut] = useState(service.client?.rut || '');
  const signatureRef = useRef<SignaturePadRef>(null);

  const [showSuccessDialog, setShowSuccessDialog] = useState(false);

  useEffect(() => {
    // Revoke object URLs on component unmount
    return () => {
      photoPreviews.forEach(url => URL.revokeObjectURL(url));
    };
  }, [photoPreviews]);

  const handleStartService = async () => {
    if (!firestore || !service) return;
    setIsSubmitting(true);
    try {
        const serviceRef = doc(firestore, 'services', service.id);
        await updateDoc(serviceRef, {
            status: 'EN CURSO',
            actualStartTime: serverTimestamp(),
        });
        // The page will re-render due to the onSnapshot listener in the parent component
    } catch (e: any) {
        console.error(e);
        setError("No se pudo iniciar el servicio: " + e.message);
    } finally {
        setIsSubmitting(false);
    }
  };

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      const files = Array.from(event.target.files);
      const newPreviews = files.map(file => URL.createObjectURL(file));
      setPhotos(prev => [...prev, ...files]);
      setPhotoPreviews(previews => [...previews, ...newPreviews]);
      event.target.value = '';
    }
  };

  const removePhoto = (indexToRemove: number) => {
    URL.revokeObjectURL(photoPreviews[indexToRemove]);
    setPhotos(prev => prev.filter((_, index) => index !== indexToRemove));
    setPhotoPreviews(prev => prev.filter((_, index) => index !== indexToRemove));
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
        const signatureDataUrl = signatureRef.current?.getSignature();
        if (!signatureDataUrl) {
            throw new Error('La firma del cliente es requerida.');
        }

        // 1. Upload photos to Storage
        const photoUrls: string[] = [];
        for (const photo of photos) {
            const photoRef = ref(storage, `services/${service.id}/${Date.now()}_${photo.name}`);
            await uploadBytes(photoRef, photo);
            const url = await getDownloadURL(photoRef);
            photoUrls.push(url);
        }

        const batch = writeBatch(firestore);

        // 2. Create ServiceFormEntry document
        const formEntryRef = doc(collection(firestore, 'services', service.id, 'formEntries'));
        batch.set(formEntryRef, {
            serviceId: service.id,
            driverNotes: damageNotes,
            photos: photoUrls,
            odometerStart: Number(odometerStart) || 0,
            fuelLevel: fuelLevel,
            odometerEnd: Number(odometerEnd) || 0,
            clientNameAtService: clientName,
            clientRutAtService: clientRut,
            signatureUri: signatureDataUrl,
            isCompleted: true,
            submissionDateTime: serverTimestamp(),
        });
        
        // 3. Create a Log entry
        const logRef = doc(collection(firestore, 'services', service.id, 'logs'));
        batch.set(logRef, {
             serviceId: service.id,
            userId: user.uid,
            userName: user.displayName || user.email || 'Usuario del sistema',
            timestamp: serverTimestamp(),
            eventType: 'SERVICIO_COMPLETADO',
            description: `Informe de conductor completado.`,
            attachments: photoUrls.map(url => ({ url, name: 'foto_servicio', type: 'image/jpeg' })) // Basic attachment info
        });
        
        // 4. Update the main Service document
        const serviceRef = doc(firestore, 'services', service.id);
        batch.update(serviceRef, {
            status: 'PENDIENTE REVISION',
            serviceFormEntryId: formEntryRef.id,
            actualEndTime: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });

        await batch.commit();
        
        setShowSuccessDialog(true);
        router.refresh();

    } catch (e: any) {
        console.error(e);
        setError("Error al finalizar el servicio: " + e.message);
    } finally {
        setIsSubmitting(false);
    }
  };


  // View for terminal statuses
  if (terminalStatuses.includes(service.status)) {
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><CheckCircle className="text-green-500" /> Servicio Concluido</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
                <p className="text-sm text-muted-foreground">Este servicio ya ha sido concluido (Estado: {service.status}) y no puede ser modificado.</p>
            </CardContent>
        </Card>
    );
  }

  // View for 'ASIGNADO' status -> show "Start Service" button
  if (service.status === 'ASIGNADO') {
    return (
        <Card>
            <CardHeader>
                <CardTitle>Iniciar Servicio</CardTitle>
                <CardDescription>Presiona el botón para cambiar el estado del servicio a "EN CURSO" y comenzar el registro.</CardDescription>
            </CardHeader>
            <CardContent>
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
            </CardContent>
        </Card>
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
                    <div className="space-y-2">
                        <Label htmlFor="photos" className="flex items-center gap-2"><Camera className="h-4 w-4" />Set Fotográfico</Label>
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
                            <label htmlFor="photos" className="cursor-pointer flex items-center justify-center gap-2"><Camera className="h-4 w-4" />Añadir Fotos</label>
                        </Button>
                        <Input id="photos" name="photos" type="file" multiple accept="image/*" className="hidden" onChange={handlePhotoChange} />
                    </div>
                    
                    <div className="space-y-2">
                        <Label htmlFor="damageNotes" className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" />Registro de Daños</Label>
                        <Textarea id="damageNotes" value={damageNotes} onChange={(e) => setDamageNotes(e.target.value)} placeholder="Ej: Rayón en puerta delantera derecha, llanta trasera con raspón."/>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="odometerStart" className="flex items-center gap-2"><Car className="h-4 w-4" />Kilometraje Inicial</Label>
                            <Input id="odometerStart" type="number" value={odometerStart} onChange={(e) => setOdometerStart(e.target.value)} placeholder="Ej: 45123" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="fuelLevel" className="flex items-center gap-2"><Droplet className="h-4 w-4" />Combustible</Label>
                            <Input id="fuelLevel" value={fuelLevel} onChange={(e) => setFuelLevel(e.target.value)} placeholder="Ej: 1/4, 1/2, Lleno" />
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
                    <div className="space-y-2">
                         <Label htmlFor="signature" className="flex items-center gap-2"><Fingerprint className="h-4 w-4" />Firma del Cliente</Label>
                        <SignaturePad ref={signatureRef} />
                    </div>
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

         <Dialog open={showSuccessDialog} onOpenChange={setShowSuccessDialog}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2"><CheckCircle className="text-green-500"/>Servicio Completado</DialogTitle>
                    <DialogDescription>El reporte ha sido guardado exitosamente y está pendiente de revisión.</DialogDescription>
                </DialogHeader>
                <DialogClose asChild>
                    <Button className="w-full" onClick={() => router.push(`/driver/${service.driverId}`)}>Cerrar</Button>
                </DialogClose>
            </DialogContent>
        </Dialog>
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
