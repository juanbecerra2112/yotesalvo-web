'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useStorage } from '@/firebase';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { generateServiceSummary } from '@/ai/flows/service-summary-generator-flow';
import { z } from 'zod';
import type { Service, ServiceStatus } from '@/lib/types';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog';
import { Camera, FileText, AlertTriangle, CheckCircle, Loader2 } from 'lucide-react';
import Image from 'next/image';

const completeWashSchema = z.object({
  washerId: z.string(),
  serviceId: z.string(),
  notes: z.string().min(1, 'Las notas son requeridas.').transform(val => val.toUpperCase()),
  photos: z.array(z.instanceof(File)).min(1, 'Se requiere al menos una foto.'),
});

type FormState = {
  success: boolean;
  message: string;
  summary?: string;
  anomaliesDetected?: boolean;
  errors?: {
    serviceId?: string[];
    notes?: string[];
    photos?: string[];
    _form?: string;
  }
}

const initialState: FormState = { success: false, message: '', errors: {} };
const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

async function fileToDataUri(file: File): Promise<string> {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    return `data:${file.type};base64,${buffer.toString('base64')}`;
}

export default function WashCompletionForm({ service }: { service: Service }) {
  const router = useRouter();
  const firestore = useFirestore();
  const storage = useStorage();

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
    setIsSubmitting(true);
    setState(initialState);

    const formData = new FormData(event.currentTarget);
    const rawFormData = {
        washerId: formData.get('washerId'),
        serviceId: formData.get('serviceId'),
        notes: formData.get('notes'),
        photos: formData.getAll('photos').filter((p): p is File => p instanceof File && p.size > 0),
    };

    const validatedFields = completeWashSchema.safeParse(rawFormData);
  
    if (!validatedFields.success) {
        setState({
            success: false,
            message: 'Por favor corrige los errores del formulario.',
            errors: validatedFields.error.flatten().fieldErrors,
        });
        setIsSubmitting(false);
        return;
    }

    const { notes, photos, serviceId } = validatedFields.data;

    try {
        // 1. Upload photos to Storage
        const photoUrls = await Promise.all(photos.map(async (file) => {
            const storageRef = ref(storage, `services/${serviceId}/washes/${Date.now()}_${file.name}`);
            await uploadBytes(storageRef, file);
            return getDownloadURL(storageRef);
        }));

        // 2. Convert photos to Data URIs for Genkit
        const photoDataUris = await Promise.all(photos.map(fileToDataUri));
        
        // 3. Call Genkit Flow
        const summaryResult = await generateServiceSummary({
            driverNotes: `Reporte de lavado para vehículo con patente ${service.vehiclePlateNumber}: ${notes}`,
            photoDataUris,
        });

        // 4. Update Firestore
        const serviceRef = doc(firestore, 'services', serviceId);
        await updateDoc(serviceRef, {
            status: 'PENDIENTE REVISION', // Move to a review state
            // You might want specific fields for wash data, here we reuse existing ones
            notes: `[LAVADO] ${notes}`,
            photos: photoUrls,
            aiSummary: `[LAVADO] ${summaryResult.summary}`,
            anomaliesDetected: summaryResult.anomaliesDetected,
            updatedAt: serverTimestamp()
        });

        // 5. Update state to show success
        setState({
            success: true,
            message: 'Reporte de lavado enviado exitosamente.',
            summary: summaryResult.summary,
            anomaliesDetected: summaryResult.anomaliesDetected,
        });
        
        router.refresh();

    } catch (error) {
        console.error('Error completing wash:', error);
        setState({
            success: false,
            message: 'Hubo un error al procesar el reporte. Inténtalo de nuevo.',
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
        <input type="hidden" name="washerId" value={service.driverId} />
        <input type="hidden" name="serviceId" value={service.id} />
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
                placeholder="Describe cualquier detalle relevante del lavado, estado del vehículo, etc."
                required
                className="min-h-[120px]"
              />
               {state.errors?.notes && <p className="text-sm font-medium text-destructive">{state.errors.notes[0]}</p>}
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
                        Enviando Reporte...
                    </>
                ) : "Finalizar Lavado y Enviar Reporte"}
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
            <p className="font-semibold">Resumen generado por IA:</p>
            <div className="p-4 rounded-md bg-muted text-sm">
                {state.summary}
            </div>
            {state.anomaliesDetected && (
                <Alert>
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Anomalías Detectadas</AlertTitle>
                    <AlertDescription>
                        Se detectaron puntos clave o anomalías en el informe.
                    </AlertDescription>
                </Alert>
            )}
             <DialogClose asChild>
                <Button className="w-full" onClick={() => router.push(`/washer/${service.driverId}`)}>Cerrar</Button>
             </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
