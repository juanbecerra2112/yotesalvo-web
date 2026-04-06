'use client';

import { useState, useEffect, FormEvent, ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useStorage, useUser } from '@/firebase';
import { doc, updateDoc, serverTimestamp, addDoc, collection } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { z } from 'zod';
import type { Service, ServiceStatus } from '@/lib/types';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog';
import { Camera, FileText, AlertTriangle, CheckCircle, Loader2, X } from 'lucide-react';
import Image from 'next/image';

const completeWashSchema = z.object({
  serviceId: z.string(),
  notes: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  photos: z.array(z.instanceof(File)),
});

type FormState = {
  success: boolean;
  message: string;
  errors?: {
    notes?: string[];
    photos?: string[];
    _form?: string;
  }
}

const initialState: FormState = { success: false, message: '', errors: {} };
const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

export default function WashCompletionForm({ service }: { service: Service }) {
  const router = useRouter();
  const firestore = useFirestore();
  const storage = useStorage();
  const { user } = useUser();

  const [state, setState] = useState<FormState>(initialState);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);

  useEffect(() => {
    if (state.success) {
      setShowSuccessDialog(true);
    }
  }, [state.success]);
  
  useEffect(() => {
    return () => {
      photoPreviews.forEach(url => URL.revokeObjectURL(url));
    };
  }, [photoPreviews]);

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      const newFiles = Array.from(event.target.files);
      const newPreviews = newFiles.map(file => URL.createObjectURL(file));
      setPhotos(prevPhotos => [...prevPhotos, ...newFiles]);
      setPhotoPreviews(prevPreviews => [...prevPreviews, ...newPreviews]);
      event.target.value = '';
    }
  };
  
  const removePhoto = (indexToRemove: number) => {
    URL.revokeObjectURL(photoPreviews[indexToRemove]);
    setPhotos(prev => prev.filter((_, index) => index !== indexToRemove));
    setPhotoPreviews(prev => prev.filter((_, index) => index !== indexToRemove));
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData.items;
    const imageFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
            const blob = items[i].getAsFile();
            if (blob) {
                const file = new File([blob], `pasted-image-${Date.now()}.${blob.type.split('/')[1] || 'png'}`, { type: blob.type });
                imageFiles.push(file);
            }
        }
    }
    if (imageFiles.length > 0) {
        setPhotos(prev => [...prev, ...imageFiles]);
        const newPreviews = imageFiles.map(file => URL.createObjectURL(file));
        setPhotoPreviews(previews => [...previews, ...newPreviews]);
        e.preventDefault();
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user || !storage || !firestore) {
        setState({ success: false, message: 'Usuario no autenticado o servicios de Firebase no disponibles.', errors: { _form: 'Por favor, espera a que tu sesión se cargue o inicia sesión de nuevo.' } });
        return;
    }
    setIsSubmitting(true);
    setState(initialState);

    const validatedFields = completeWashSchema.safeParse({
        serviceId: service.id,
        notes,
        photos,
    });
  
    if (!validatedFields.success) {
        setState({
            success: false,
            message: 'Por favor corrige los errores del formulario.',
            errors: validatedFields.error.flatten().fieldErrors,
        });
        setIsSubmitting(false);
        return;
    }

    const { notes: validatedNotes, photos: validatedPhotos, serviceId } = validatedFields.data;

    try {
        const uploadPromises = validatedPhotos.map(async (file) => {
          const storageRef = ref(storage, `services/${serviceId}/washes/${Date.now()}_${file.name}`);
          const snapshot = await uploadBytes(storageRef, file);
          const url = await getDownloadURL(snapshot.ref);
          return { url, name: file.name, type: file.type };
        });

        const photoUrls = await Promise.all(uploadPromises);

        const logData = {
            serviceId: serviceId,
            userId: user.uid,
            userName: user.displayName || user.email || 'Usuario del sistema',
            userAvatar: user.photoURL || null,
            timestamp: serverTimestamp(),
            eventType: 'LAVADO_COMPLETADO',
            description: `Lavado completado. Observaciones: ${validatedNotes || 'Sin observaciones.'}`,
            attachments: photoUrls,
        };
        await addDoc(collection(firestore, 'services', serviceId, 'logs'), logData);

        const serviceRef = doc(firestore, 'services', serviceId);
        await updateDoc(serviceRef, {
            status: 'FINALIZADO',
            notes: `[LAVADO] ${validatedNotes}`,
            actualEndTime: serverTimestamp(),
            updatedAt: serverTimestamp()
        });

        setState({
            success: true,
            message: 'Reporte de lavado enviado exitosamente.',
        });
        
        router.refresh();

    } catch (error: any) {
        console.error('Error completing wash:', error);
        let errorMessage = 'Hubo un error al procesar el reporte. Inténtalo de nuevo.';
        if (error.code && typeof error.code === 'string' && error.code.startsWith('storage/')) {
            errorMessage = `Error de Firebase Storage: ${error.message}. Asegúrate de que Storage esté habilitado y las reglas de seguridad estén configuradas correctamente.`;
        }
        setState({
            success: false,
            message: errorMessage,
            errors: { _form: errorMessage }
        });
    } finally {
        setIsSubmitting(false);
    }
  };
  
  if (terminalStatuses.includes(service.status)) {
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><CheckCircle className="text-green-500" /> Lavado Concluido</CardTitle>
            </CardHeader>
            <CardContent>
                <p className="text-sm text-muted-foreground">Este servicio de lavado ya ha sido concluido (Estado: {service.status}) y no puede ser modificado.</p>
            </CardContent>
        </Card>
    );
  }

  return (
    <>
      <form onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>Reporte de Lavado</CardTitle>
            <CardDescription>
              Completa la información para registrar el lavado del vehículo <strong className="font-mono">{service.vehiclePlateNumber}</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="notes" className="flex items-center gap-2"><FileText className="h-4 w-4" />Observaciones</Label>
              <Textarea
                id="notes"
                name="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                onPaste={handlePaste}
                placeholder="Describe cualquier detalle relevante del lavado, estado del vehículo, etc."
                className="min-h-[120px]"
              />
               {state.errors?.notes && <p className="text-sm font-medium text-destructive">{state.errors.notes[0]}</p>}
            </div>

            <div className="space-y-4">
                <Label className="flex items-center gap-2"><Camera className="h-4 w-4" />Fotografías</Label>

                {photoPreviews.length > 0 && (
                    <div className="grid grid-cols-2 gap-4">
                        {photoPreviews.map((src, index) => (
                            <div key={index} className="relative group">
                                <Image src={src} alt={`Vista previa ${index+1}`} width={200} height={200} className="rounded-md object-cover aspect-square w-full" />
                                <Button
                                    type="button"
                                    variant="destructive"
                                    size="icon"
                                    className="absolute top-1 right-1 h-7 w-7 opacity-0 transition-opacity group-hover:opacity-100"
                                    onClick={() => removePhoto(index)}
                                    aria-label="Eliminar foto"
                                >
                                    <X className="h-4 w-4" />
                                </Button>
                            </div>
                        ))}
                    </div>
                )}
                 
                <Button type="button" variant="outline" asChild className="w-full">
                    <label htmlFor="photos" className="cursor-pointer flex items-center justify-center gap-2">
                         <Camera className="h-4 w-4" />
                         Añadir Fotos
                    </label>
                </Button>
                <Input id="photos" name="photos" type="file" multiple accept="image/*" className="hidden" onChange={handlePhotoChange} />
                
                 {state.errors?.photos && <p className="text-sm font-medium text-destructive">{state.errors.photos[0]}</p>}
            </div>

            {state.errors?._form && (
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Error</AlertTitle>
                    <AlertDescription>{state.errors._form}</AlertDescription>
                </Alert>
            )}

            <Button type="submit" disabled={isSubmitting} className="w-full text-lg py-6">
                {isSubmitting ? (
                    <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Enviando Reporte...
                    </>
                ) : "Finalizar Lavado"}
            </Button>
          </CardContent>
        </Card>
      </form>

      <Dialog open={showSuccessDialog} onOpenChange={setShowSuccessDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
                <CheckCircle className="text-green-500"/>Reporte Enviado
            </DialogTitle>
            <DialogDescription>
              El reporte del lavado ha sido registrado exitosamente.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 space-y-4">
             <DialogClose asChild>
                <Button className="w-full" onClick={() => router.push(`/washer/${service.driverId}`)}>Cerrar</Button>
             </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
