'use client';

import { useState, useEffect } from 'react';
import { useFormState } from 'react-dom';
import { completeService } from '@/app/driver/actions';
import type { Service, ServiceStatus } from '@/lib/types';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Camera, FileText, PenLine, AlertTriangle, CheckCircle, X, Loader2 } from 'lucide-react';
import Image from 'next/image';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, useFormField } from '@/components/ui/form';

const initialState = { success: false, message: '', errors: {} };
const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'FALLIDO', 'ANULADO'];


function SubmitButton() {
    // This is a workaround to get form status inside a form that uses useFormState
    const [status, setStatus] = useState<{pending: boolean}>({pending: false});

    useEffect(() => {
        const form = document.querySelector('form');
        if (form) {
            const handleFormSubmit = () => {
                // This is a hacky way, in React 19 useFormStatus would be the way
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
                    Completando...
                </>
            ) : "Completar Servicio y Generar Informe"}
        </Button>
    )
}


export default function ServiceCompletionForm({ service }: { service: Service }) {
  const [state, formAction] = useFormState(completeService, initialState);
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
                <CardTitle className="flex items-center gap-2"><CheckCircle className="text-green-500" /> Servicio Concluido</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
                <p className="text-sm text-muted-foreground">Este servicio ya ha sido concluido (Estado: {service.status}) y no puede ser modificado.</p>
                {service.aiSummary && (
                     <Alert>
                        <AlertTriangle className="h-4 w-4" />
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
      <form action={formAction}>
        <input type="hidden" name="serviceId" value={service.id} />
        <input type="hidden" name="driverId" value={service.driver.id} />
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
              <Checkbox id="clientSignature" name="clientSignature" required />
              <Label htmlFor="clientSignature" className="flex items-center gap-2 text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                <PenLine className="h-4 w-4" />Confirmación de firma del cliente
              </Label>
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
             <Button onClick={() => setShowSuccessDialog(false)} className="w-full">Cerrar</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
