'use client';

import { useState, useEffect, FormEvent, ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useStorage, useUser } from '@/firebase';
import { doc, collection, addDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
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
import { Progress } from '@/components/ui/progress';

const completeServiceSchema = z.object({
  serviceId: z.string(),
  driverNotes: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  photos: z.array(z.instanceof(File)),
});

type FormState = {
  success: boolean;
  message: string;
  errors?: {
    driverNotes?: string[];
    photos?: string[];
    _form?: string;
  }
}

const initialState: FormState = { success: false, message: '', errors: {} };
const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'FALLIDO', 'ANULADO'];

export default function ServiceCompletionForm({ service }: { service: Service }) {
  const router = useRouter();
  const firestore = useFirestore();
  const storage = useStorage();
  const { user } = useUser();

  const [state, setState] = useState<FormState>(initialState);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const [photos, setPhotos] = useState<File[]>([]);
  const [driverNotes, setDriverNotes] = useState('');
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadingFileName, setUploadingFileName] = useState('');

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
     if (!user || !storage) {
        setState({ success: false, message: 'Usuario no autenticado o servicio de storage no disponible.', errors: { _form: 'Por favor, espera a que tu sesión se cargue o inicia sesión de nuevo.' } });
        return;
    }
    setIsSubmitting(true);
    setUploadProgress(0);
    setUploadingFileName('');
    setState(initialState);

    const validatedFields = completeServiceSchema.safeParse({
        serviceId: service.id,
        driverNotes: driverNotes,
        photos: photos,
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

    const { driverNotes: validatedNotes, photos: validatedPhotos, serviceId } = validatedFields.data;

    try {
        const photoUrls: { url: string; name: string; type: string }[] = [];
        
        for (let i = 0; i < validatedPhotos.length; i++) {
            const file = validatedPhotos[i];
            setUploadingFileName(`Subiendo ${i + 1}/${validatedPhotos.length}: ${file.name}`);
            const storageRef = ref(storage, `services/${serviceId}/completion/${Date.now()}_${file.name}`);
            
            const uploadTask = uploadBytesResumable(storageRef, file);

            await new Promise<void>((resolve, reject) => {
                uploadTask.on(
                    'state_changed',
                    (snapshot) => {
                        const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                        setUploadProgress(progress);
                    },
                    (error) => {
                        console.error('Upload error:', error);
                        reject(error);
                    },
                    async () => {
                        const url = await getDownloadURL(uploadTask.snapshot.ref);
                        photoUrls.push({ url, name: file.name, type: file.type });
                        resolve();
                    }
                );
            });
        }
        
        setUploadingFileName('Guardando información...');
        setUploadProgress(100);

        if (!firestore) throw new Error("Firestore is not available.");

        const formEntryData = {
            serviceId,
            driverNotes: validatedNotes,
            photos: photoUrls.map(p => p.url),
            isCompleted: true,
            submissionDateTime: serverTimestamp(),
            pickupAddress: service.origin,
            dropoffAddress: service.destination,
            clientNameAtService: service.clientName,
        };
        const formEntryRef = await addDoc(collection(firestore, 'services', serviceId, 'formEntries'), formEntryData);


        const logData = {
            serviceId: serviceId,
            userId: user.uid,
            userName: user.displayName || user.email || 'Usuario del sistema',
            userAvatar: user.photoURL || null,
            timestamp: serverTimestamp(),
            eventType: 'SERVICIO_COMPLETADO',
            description: `Servicio completado. Notas: ${validatedNotes}`,
            attachments: photoUrls,
        };
        await addDoc(collection(firestore, 'services', serviceId, 'logs'), logData);

        const serviceRef = doc(firestore, 'services', serviceId);
        await updateDoc(serviceRef, {
            status: 'FINALIZADO',
            serviceFormEntryId: formEntryRef.id,
            actualEndTime: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });
        
        setState({
            success: true,
            message: 'Servicio completado exitosamente.',
        });
        
        router.refresh();

    } catch (error: any) {
        console.error('Error completing service:', error);
        let errorMessage = 'Hubo un error al procesar el servicio. Inténtalo de nuevo.';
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
        setUploadProgress(0);
        setUploadingFileName('');
    }
  };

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

  return (
    <>
      <form onSubmit={handleSubmit}>
        <input type="hidden" name="serviceId" value={service.id} />
        <Card>
          <CardHeader>
            <CardTitle>Finalizar Servicio</CardTitle>
            <CardDescription>
              Completa la información para generar el informe final.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="driverNotes" className="flex items-center gap-2"><FileText className="h-4 w-4" />Notas del Conductor</Label>
              <Textarea
                id="driverNotes"
                name="driverNotes"
                value={driverNotes}
                onChange={(e) => setDriverNotes(e.target.value)}
                onPaste={handlePaste}
                placeholder="Describe cualquier detalle relevante del servicio, estado del vehículo, etc."
                className="min-h-[120px]"
              />
               {state.errors?.driverNotes && <p className="text-sm font-medium text-destructive">{state.errors.driverNotes[0]}</p>}
            </div>

            <div className="space-y-4">
                <Label htmlFor="photos" className="flex items-center gap-2"><Camera className="h-4 w-4" />Fotografías</Label>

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

            {isSubmitting && (
                <div className="space-y-2">
                    <Label>{uploadingFileName}</Label>
                    <Progress value={uploadProgress} />
                </div>
            )}

            {state.errors?._form && (
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Error</AlertTitle>
                    <AlertDescription>{state.errors._form}</AlertDescription>
                </Alert>
            )}

            <Button type="submit" disabled={isSubmitting} className="w-full">
                {isSubmitting ? (
                    <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Finalizando...
                    </>
                ) : "Finalizar Servicio"}
            </Button>
          </CardContent>
        </Card>
      </form>

      <Dialog open={showSuccessDialog} onOpenChange={setShowSuccessDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
                <CheckCircle className="text-green-500"/>Servicio Completado
            </DialogTitle>
            <DialogDescription>
              El reporte ha sido guardado exitosamente.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 space-y-4">
             <DialogClose asChild>
                <Button className="w-full" onClick={() => router.push(`/driver/${service.driverId}`)}>Cerrar</Button>
             </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
