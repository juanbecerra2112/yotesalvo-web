'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useStorage, useUser } from '@/firebase';
import { doc, collection, addDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { generateServiceSummary } from '@/ai/flows/service-summary-generator-flow';
import { z } from 'zod';
import type { Service, ServiceStatus } from '@/lib/types';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog';
import { Camera, FileText, PenLine, AlertTriangle, CheckCircle, Loader2 } from 'lucide-react';
import Image from 'next/image';

const completeServiceSchema = z.object({
  serviceId: z.string(),
  driverId: z.string(),
  driverNotes: z.string().min(1, 'Las notas del conductor son requeridas.').transform(val => val.toUpperCase()),
  photos: z.array(z.instanceof(File)).min(1, 'Se requiere al menos una foto.'),
  clientSignature: z.literal('on', { errorMap: () => ({ message: 'Se requiere la confirmación de firma del cliente.' })}),
});

type FormState = {
  success: boolean;
  message: string;
  summary?: string;
  anomaliesDetected?: boolean;
  errors?: {
    driverNotes?: string[];
    photos?: string[];
    clientSignature?: string[];
    _form?: string;
  }
}

const initialState: FormState = { success: false, message: '', errors: {} };
const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'FALLIDO', 'ANULADO'];

function fileToDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('FileReader result is not a string'));
      }
    };
    reader.onerror = (error) => reject(error);
    reader.readAsDataURL(file);
  });
}

export default function ServiceCompletionForm({ service }: { service: Service }) {
  const router = useRouter();
  const firestore = useFirestore();
  const storage = useStorage();
  const { user } = useUser();

  const [state, setState] = useState<FormState>(initialState);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);

  useEffect(() => {
    if (state.success) {
      setShowSuccessDialog(true);
    }
  }, [state.success]);

  const handlePhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      const files = Array.from(event.target.files);
      const newPreviews = files.map(file => URL.createObjectURL(file));
      setPhotoPreviews(previews => [...previews, ...newPreviews]);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
     if (!user) {
        setState({ success: false, message: 'Usuario no autenticado.', errors: { _form: 'Por favor, espera a que tu sesión se cargue o inicia sesión de nuevo.' } });
        return;
    }
    setIsSubmitting(true);
    setState(initialState);

    const formData = new FormData(event.currentTarget);
    const rawFormData = {
        serviceId: formData.get('serviceId'),
        driverId: formData.get('driverId'),
        driverNotes: formData.get('driverNotes'),
        photos: formData.getAll('photos').filter((p): p is File => p instanceof File && p.size > 0),
        clientSignature: formData.get('clientSignature'),
    };

    const validatedFields = completeServiceSchema.safeParse(rawFormData);
  
    if (!validatedFields.success) {
        setState({
            success: false,
            message: 'Por favor corrige los errores del formulario.',
            errors: validatedFields.error.flatten().fieldErrors,
        });
        setIsSubmitting(false);
        return;
    }

    const { driverNotes, photos, serviceId } = validatedFields.data;

    try {
        // 1. Upload photos to Storage
        const photoUrls = await Promise.all(photos.map(async (file) => {
            const storageRef = ref(storage, `services/${serviceId}/completion/${Date.now()}_${file.name}`);
            await uploadBytes(storageRef, file);
            return getDownloadURL(storageRef);
        }));

        // 2. Convert photos to Data URIs for Genkit
        const photoDataUris = await Promise.all(photos.map(fileToDataUri));
        
        // 3. Call Genkit Flow
        const summaryResult = await generateServiceSummary({
            driverNotes,
            photoDataUris,
        });

        // 4. Create ServiceFormEntry document
        const formEntryRef = await addDoc(collection(firestore, 'services', serviceId, 'formEntries'), {
            serviceId,
            driverNotes,
            photos: photoUrls,
            generatedSummary: summaryResult.summary,
            isCompleted: true,
            submissionDateTime: serverTimestamp(),
            pickupAddress: service.origin,
            dropoffAddress: service.destination,
            clientNameAtService: service.clientName,
        });

        // 5. Create log entry
        const logData = {
            serviceId: serviceId,
            userId: user.uid,
            userName: user.displayName || user.email || 'Usuario del sistema',
            userAvatar: user.photoURL || null,
            timestamp: serverTimestamp(),
            eventType: 'SERVICIO_COMPLETADO',
            description: `Servicio completado. Notas: ${driverNotes}`,
            attachments: photoUrls.map((url, index) => ({
                url,
                name: photos[index].name,
                type: photos[index].type,
            })),
        };
        await addDoc(collection(firestore, 'services', serviceId, 'logs'), logData);

        // 6. Update main service document
        const serviceRef = doc(firestore, 'services', serviceId);
        await updateDoc(serviceRef, {
            status: 'PENDIENTE REVISION',
            aiSummary: summaryResult.summary,
            anomaliesDetected: summaryResult.anomaliesDetected,
            serviceFormEntryId: formEntryRef.id,
            actualEndTime: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });
        
        // 7. Update state to show success
        setState({
            success: true,
            message: 'Servicio completado exitosamente.',
            summary: summaryResult.summary,
            anomaliesDetected: summaryResult.anomaliesDetected,
        });
        
        router.refresh();

    } catch (error) {
        console.error('Error completing service:', error);
        setState({
            success: false,
            message: 'Hubo un error al procesar el servicio. Inténtalo de nuevo.',
            errors: { _form: 'Error del servidor al procesar la solicitud.' }
        });
    } finally {
        setIsSubmitting(false);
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
                {service.aiSummary && (
                     <Alert>
                        <AlertTitle>Resumen del Informe</AlertTitle>
                        <AlertDescription>{service.aiSummary}</AlertDescription>
                    </Alert>
                )}
            </CardContent>
        </Card>
    );
  }

  return (
    <>
      <form onSubmit={handleSubmit}>
        <input type="hidden" name="serviceId" value={service.id} />
        <input type="hidden" name="driverId" value={service.driverId} />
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
                placeholder="Describe cualquier detalle relevante del servicio, estado del vehículo, etc."
                required
                className="min-h-[120px]"
              />
               {state.errors?.driverNotes && <p className="text-sm font-medium text-destructive">{state.errors.driverNotes[0]}</p>}
            </div>

            <div className="space-y-2">
                <Label htmlFor="photos" className="flex items-center gap-2"><Camera className="h-4 w-4" />Fotografías (mín. 1)</Label>
                <Input id="photos" name="photos" type="file" multiple accept="image/*" required onChange={handlePhotoChange} />
                {photoPreviews.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 mt-2">
                        {photoPreviews.map((src, index) => (
                            <Image key={index} src={src} alt={`Vista previa ${index+1}`} width={100} height={100} className="rounded-md object-cover aspect-square" />
                        ))}
                    </div>
                )}
                 {state.errors?.photos && <p className="text-sm font-medium text-destructive">{state.errors.photos[0]}</p>}
            </div>

            <div className="flex items-center space-x-2">
              <Checkbox id="clientSignature" name="clientSignature" />
              <Label htmlFor="clientSignature" className="flex items-center gap-2 text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                <PenLine className="h-4 w-4" />Confirmación de firma del cliente
              </Label>
            </div>
             {state.errors?.clientSignature && <p className="text-sm font-medium text-destructive">{state.errors.clientSignature[0]}</p>}

            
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
                        Completando...
                    </>
                ) : "Completar Servicio y Generar Informe"}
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
              El informe ha sido generado y será enviado al cliente.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 space-y-4">
            <p className="font-semibold">Resumen generado por IA:</p>
            <div className="p-4 rounded-md bg-muted text-sm">
                {state.summary}
            </div>
            {state.anomaliesDetected && (
                <Alert>
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Anomalías Detectadas</AlertTitle>
                    <AlertDescription>
                        Se detectaron puntos clave o anomalías en el informe. Revísalo con atención.
                    </AlertDescription>
                </Alert>
            )}
             <DialogClose asChild>
                <Button className="w-full" onClick={() => router.push(`/driver/${service.driverId}`)}>Cerrar</Button>
             </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
