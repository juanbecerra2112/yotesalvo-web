'use client';

import { useState, useEffect } from 'react';
import { useActionState } from 'react';
import { completeWash } from '@/app/washer/actions';
import type { Service, ServiceStatus } from '@/lib/types';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog';
import { Camera, FileText, Car, AlertTriangle, CheckCircle, Loader2 } from 'lucide-react';
import Image from 'next/image';

const initialState = { success: false, message: '', errors: {} };
const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

function SubmitButton() {
    // This is a workaround to get form status inside a form that uses useFormState
    const [status, setStatus] = useState<{pending: boolean}>({pending: false});

    useEffect(() => {
        const form = document.querySelector('form');
        if (form) {
            const handleFormSubmit = () => {
                if (form.checkValidity()){
                     setStatus({ pending: true });
                }
            };
            form.addEventListener('submit', handleFormSubmit);
            return () => form.removeEventListener('submit', handleFormSubmit);
        }
    }, []);

    return (
        <Button type="submit" disabled={status.pending} className="w-full">
            {status.pending ? (
                <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Enviando Reporte...
                </>
            ) : "Finalizar Lavado y Enviar Reporte"}
        </Button>
    )
}

export default function WashCompletionForm({ service }: { service: Service }) {
  const [state, formAction] = useActionState(completeWash, initialState);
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
      setPhotoPreviews(newPreviews);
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
      <form action={formAction}>
        <input type="hidden" name="washerId" value={service.driver.id} />
        <input type="hidden" name="serviceId" value={service.id} />
        <Card>
          <CardHeader>
            <CardTitle>Reporte de Lavado</CardTitle>
            <CardDescription>
              Completa la información para registrar el lavado del vehículo <strong className="font-mono">{service.vehicle.plateNumber}</strong>.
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

            <SubmitButton />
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
                <Button className="w-full">Cerrar</Button>
             </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
