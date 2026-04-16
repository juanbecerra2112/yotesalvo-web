
'use client';

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, FileText } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import type { Service, TaxiMovil } from '@/lib/types';
import { Combobox } from '@/components/ui/combobox';
import { Separator } from '@/components/ui/separator';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

interface ServiceSummaryDialogProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  service: Service | null;
  moviles: TaxiMovil[];
}

export default function ServiceSummaryDialog({ isOpen, setIsOpen, service, moviles }: ServiceSummaryDialogProps) {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [assignedMovilId, setAssignedMovilId] = useState('');
  const [valorColaborador, setValorColaborador] = useState<number | undefined>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (service) {
      setPhone(service.clientPhone || '');
      setEmail(service.clientEmail || '');
      setAssignedMovilId(service.assignedMovilId || '');
      setValorColaborador(service.valorColaborador || 0);
    } else {
        // Reset form when dialog is closed or service is null
        setPhone('');
        setEmail('');
        setAssignedMovilId('');
        setValorColaborador(0);
    }
  }, [service]);

  const handleSave = async () => {
    if (!firestore || !service) return;
    setIsSubmitting(true);
    
    try {
      const serviceRef = doc(firestore, 'services', service.id);
      const updates: any = {};
      
      if (phone !== (service.clientPhone || '')) updates.clientPhone = phone;
      if (email !== (service.clientEmail || '')) updates.clientEmail = email;
      if (valorColaborador !== (service.valorColaborador || 0)) updates.valorColaborador = Number(valorColaborador) || 0;
      
      const movilChanged = assignedMovilId !== (service.assignedMovilId || '');
      if (movilChanged) {
         updates.assignedMovilId = assignedMovilId || null;
         if (assignedMovilId) {
            updates.movilStatus = 'PENDIENTE';
         } else {
            updates.movilStatus = null;
         }
      }

      if (Object.keys(updates).length > 0) {
        await updateDoc(serviceRef, updates);
        toast({ title: "Servicio Actualizado", description: "Los cambios han sido guardados." });
      } else {
        toast({ title: "Sin cambios", description: "No se detectaron modificaciones." });
      }
      
      setIsOpen(false);
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: `No se pudo actualizar el servicio: ${error.message}` });
    } finally {
      setIsSubmitting(false);
    }
  };
  
  const handleClose = () => {
      setIsOpen(false);
  }

  if (!service) return null;
  
  const movilOptions = moviles.map(m => ({ value: m.id, label: `${m.nombreMovil} - ${m.patente}` }));
  const isCompleted = service.status === 'FINALIZADO' || service.status === 'CERRADO';

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Resumen del Servicio</DialogTitle>
          <DialogDescription>ID: {service.prestacionIdentifier || service.id.substring(0, 7)}</DialogDescription>
        </DialogHeader>
        <div className="py-4 space-y-4 max-h-[70vh] overflow-y-auto pr-2">
            <div className="space-y-2 text-sm">
                <p><strong>Cliente:</strong> {service.clientName}</p>
                <p><strong>Origen:</strong> {service.origin}</p>
                <p><strong>Destino:</strong> {service.destination}</p>
                <p><strong>Fecha:</strong> {format(parseISO(service.scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es })}</p>
            </div>
            
            <Separator />

            <h4 className="font-semibold pt-2">Datos Editables</h4>
            
            <div className="space-y-4">
              <div className="space-y-2">
                  <Label htmlFor="phone">Teléfono Cliente</Label>
                  <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="space-y-2">
                  <Label htmlFor="email">Email Cliente</Label>
                  <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="lowercase" />
              </div>
               <div className="space-y-2">
                    <Label htmlFor="valorColaborador">Valor del servicio</Label>
                    <Input id="valorColaborador" type="text" inputMode="numeric" pattern="[0-9]*" value={valorColaborador ?? ''} onChange={(e) => { const val = e.target.value.replace(/\D/g, ''); setValorColaborador(val === '' ? 0 : parseInt(val, 10)); }} />
                </div>
              <div className="space-y-2">
                  <Label htmlFor="movil">Móvil Asignado</Label>
                  <Combobox
                      options={movilOptions}
                      value={assignedMovilId}
                      onChange={setAssignedMovilId}
                      placeholder="-- Sin Asignar --"
                      searchPlaceholder="Buscar móvil..."
                  />
              </div>
            </div>

            {isCompleted && service.reportUrl && (
              <>
                <Separator className="my-6"/>
                <Button asChild className="w-full">
                    <a href={service.reportUrl} target="_blank" rel="noopener noreferrer">
                        <FileText className="mr-2 h-4 w-4" /> Ver Comprobante PDF
                    </a>
                </Button>
              </>
            )}
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
          <Button onClick={handleSave} disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Guardar Cambios
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
