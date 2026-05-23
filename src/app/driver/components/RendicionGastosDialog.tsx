'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useUser, useStorage, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where, addDoc, serverTimestamp, orderBy } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { startOfMonth, endOfMonth, format, parseISO, subDays } from 'date-fns';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Camera, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { resizeImage } from '@/lib/image-utils';
import Image from 'next/image';
import type { Service } from '@/lib/types';

interface RendicionGastosDialogProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  driverId: string;
}

export default function RendicionGastosDialog({ isOpen, setIsOpen, driverId }: RendicionGastosDialogProps) {
  const firestore = useFirestore();
  const storage = useStorage();
  const { user } = useUser();
  const { toast } = useToast();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [tipoGasto, setTipoGasto] = useState('');
  const [monto, setMonto] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  // Consulta de servicios de los últimos 30 días (Finalizados o Fallidos)
  const servicesQuery = useMemoFirebase(() => {
    if (!firestore || !driverId) return null;
    
    // Hace exactamente 30 días desde el momento actual
    const start = subDays(new Date(), 30).toISOString();

    return query(
      collection(firestore, 'services'),
      where('driverId', '==', driverId),
      where('status', 'in', ['FINALIZADO', 'FALLIDO']),
      where('scheduledStartTime', '>=', start)
    );
  }, [firestore, driverId]);

  const { data: rawServices, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

  // Ordenamiento descendente en frontend (más reciente primero)
  const services = useMemo(() => {
    if (!rawServices) return null;
    return [...rawServices].sort((a, b) => 
      parseISO(b.scheduledStartTime).getTime() - parseISO(a.scheduledStartTime).getTime()
    );
  }, [rawServices]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      try {
        const resized = await resizeImage(selectedFile);
        setFile(resized);
        setPreview(URL.createObjectURL(resized));
      } catch (err) {
        toast({ variant: 'destructive', title: 'Error', description: 'No se pudo procesar la imagen.' });
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !storage || !user || !selectedServiceId || !tipoGasto || !monto || !file) {
      toast({ variant: 'destructive', title: 'Campos Incompletos', description: 'Por favor rellena todos los campos obligatorios y sube la boleta.' });
      return;
    }

    setIsSubmitting(true);
    try {
      // 1. Obtener la etiqueta del servicio para persistencia
      const selectedService = services?.find(s => s.id === selectedServiceId);
      const label = selectedService 
        ? `${format(parseISO(selectedService.scheduledStartTime), 'dd/MM HH:mm')} - ${selectedService.serviceTypeName} (${selectedService.vehiclePlateNumber})`
        : 'Servicio Desconocido';

      // 2. Subida a Storage
      const fileName = `${Date.now()}_${file.name}`;
      const storagePath = `gastos_boletas/${driverId}/${fileName}`;
      const fileRef = ref(storage, storagePath);
      await uploadBytes(fileRef, file);
      const fotoUrl = await getDownloadURL(fileRef);

      // 3. Creación del documento en 'gastos'
      await addDoc(collection(firestore, 'gastos'), {
        conductorUid: driverId,
        servicioId: selectedServiceId,
        servicioEtiqueta: label, // Refuerzo de metadata para el historial
        tipoGasto,
        monto: Number(monto),
        descripcion: descripcion.toUpperCase(),
        fotoUrl,
        fechaRegistro: serverTimestamp(),
        estadoPago: 'pendiente'
      });

      toast({ title: 'Gasto Rendido', description: 'La rendición ha sido enviada exitosamente.' });
      setIsOpen(false);
      resetForm();
    } catch (error: any) {
      console.error("Error al rendir gasto:", error);
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setSelectedServiceId('');
    setTipoGasto('');
    setMonto('');
    setDescripcion('');
    setFile(null);
    setPreview(null);
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent className="max-w-md sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">Rendición de Gastos</DialogTitle>
          <DialogDescription>
            Registra los gastos asociados a tus servicios. Se muestran servicios de los últimos 30 días.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>Servicio Asociado</Label>
            <Select value={selectedServiceId} onValueChange={setSelectedServiceId} disabled={isLoadingServices}>
              <SelectTrigger>
                <SelectValue placeholder={isLoadingServices ? "Cargando servicios..." : "Selecciona un servicio"} />
              </SelectTrigger>
              <SelectContent>
                {services?.map(s => (
                  <SelectItem key={s.id} value={s.id}>
                    {format(parseISO(s.scheduledStartTime), 'dd/MM HH:mm')} - {s.serviceTypeName} ({s.vehiclePlateNumber})
                  </SelectItem>
                ))}
                {services?.length === 0 && <SelectItem value="none" disabled>No hay servicios disponibles</SelectItem>}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Tipo de Gasto</Label>
              <Select value={tipoGasto} onValueChange={setTipoGasto}>
                <SelectTrigger>
                  <SelectValue placeholder="Tipo..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Estacionamiento">Estacionamiento</SelectItem>
                  <SelectItem value="Combustible">Combustible</SelectItem>
                  <SelectItem value="Transporte">Transporte</SelectItem>
                  <SelectItem value="Otros">Otros</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Monto ($)</Label>
              <Input type="number" value={monto} onChange={e => setMonto(e.target.value)} placeholder="0" />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Descripción / Observación</Label>
            <Textarea 
              value={descripcion} 
              onChange={e => setDescripcion(e.target.value)} 
              placeholder="Detalle del gasto..."
              className="resize-none"
            />
          </div>

          <div className="space-y-2">
            <Label>Fotografía de la Boleta</Label>
            <div className="flex flex-col gap-3">
              {preview ? (
                <div className="relative aspect-video w-full rounded-lg border overflow-hidden bg-muted">
                  <Image src={preview} alt="Vista previa boleta" fill className="object-contain" />
                  <Button 
                    type="button" 
                    variant="destructive" 
                    size="icon" 
                    className="absolute top-2 right-2 h-7 w-7"
                    onClick={() => { setFile(null); setPreview(null); }}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-lg cursor-pointer bg-muted/30 hover:bg-muted/50 transition-colors border-muted-foreground/20">
                  <Camera className="h-8 w-8 text-muted-foreground mb-2" />
                  <span className="text-xs font-medium text-muted-foreground">Subir o Capturar Boleta</span>
                  <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileChange} />
                </label>
              )}
            </div>
          </div>

          <DialogFooter className="pt-4">
            <DialogClose asChild>
              <Button type="button" variant="ghost">Cancelar</Button>
            </DialogClose>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Procesando...</>
              ) : (
                <><CheckCircle2 className="mr-2 h-4 w-4" /> Enviar Rendición</>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}