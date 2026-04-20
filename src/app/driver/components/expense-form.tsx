
'use client';

import React, { useState, FormEvent, ChangeEvent } from 'react';
import { useFirestore, useUser, useStorage } from '@/firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Loader2, Camera, X, AlertTriangle, Paperclip } from 'lucide-react';
import Image from 'next/image';
import type { Service } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { resizeImage } from '@/lib/image-utils';
import { Input } from '@/components/ui/input';

interface ExpenseFormDialogProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  service: Service;
}

const expenseTypes = ['ESTACIONAMIENTO', 'TAXI', 'COMBUSTIBLE', 'PEAJE', 'OTRO'];

export default function ExpenseFormDialog({ isOpen, setIsOpen, service }: ExpenseFormDialogProps) {
  const firestore = useFirestore();
  const storage = useStorage();
  const { user } = useUser();
  const { toast } = useToast();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [expenseType, setExpenseType] = useState('');
  const [amount, setAmount] = useState<number | undefined>();
  const [description, setDescription] = useState('');
  const [receipts, setReceipts] = useState<File[]>([]);
  const [receiptPreviews, setReceiptPreviews] = useState<string[]>([]);

  const resetForm = () => {
    setExpenseType('');
    setAmount(undefined);
    setDescription('');
    setReceipts([]);
    receiptPreviews.forEach(url => URL.revokeObjectURL(url));
    setReceiptPreviews([]);
    setError(null);
    setIsSubmitting(false);
  };

  const handleClose = () => {
    resetForm();
    setIsOpen(false);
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

        setReceipts(prev => [...prev, ...validFiles]);
        setReceiptPreviews(previews => [...previews, ...newPreviews]);
        event.target.value = '';
    }
  };

  const removePhoto = (indexToRemove: number) => {
    URL.revokeObjectURL(receiptPreviews[indexToRemove]);
    setReceipts(prev => prev.filter((_, index) => index !== indexToRemove));
    setReceiptPreviews(prev => prev.filter((_, index) => index !== indexToRemove));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !firestore || !storage) {
        setError('No se pudo conectar a los servicios. Inténtalo de nuevo.');
        return;
    }
    if (!expenseType || amount === undefined) {
        setError('El tipo de gasto y el monto son requeridos.');
        return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
        const uploadPromises = receipts.map(async (photo) => {
            const photoRef = ref(storage, `expenses/${service.id}/${Date.now()}_${photo.name}`);
            await uploadBytes(photoRef, photo);
            return getDownloadURL(photoRef);
        });
        const receiptUrls = await Promise.all(uploadPromises);

        const expenseData = {
            driverId: service.driverId,
            driverName: service.driverName,
            serviceId: service.id,
            serviceIdentifier: service.prestacionIdentifier || service.id,
            expenseType,
            amount: amount,
            description,
            receiptUrls,
            status: 'PENDIENTE',
            createdAt: new Date().toISOString(),
        };

        await addDoc(collection(firestore, 'expenses'), expenseData);

        toast({
            title: 'Gasto Registrado',
            description: 'La rendición de gasto ha sido enviada para su revisión.',
        });
        handleClose();

    } catch (err: any) {
        console.error('Error submitting expense:', err);
        const errorMessage = err.code?.includes('storage')
            ? 'Hubo un problema al subir las imágenes del recibo. Revisa tu conexión.'
            : `Ocurrió un error al guardar el gasto: ${err.message}`;
        setError(errorMessage);
    } finally {
        setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rendir Gasto del Servicio</DialogTitle>
          <DialogDescription>
            Añade un gasto para el servicio #{service.prestacionIdentifier || service.id}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
            <div className="py-4 space-y-4">
                {error && (
                    <Alert variant="destructive">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertTitle>Error</AlertTitle>
                        <AlertDescription>{error}</AlertDescription>
                    </Alert>
                )}
                <div className="space-y-2">
                    <Label htmlFor="expenseType">Tipo de Gasto</Label>
                    <Select value={expenseType} onValueChange={setExpenseType} required>
                        <SelectTrigger><SelectValue placeholder="Seleccionar tipo..." /></SelectTrigger>
                        <SelectContent>
                            {expenseTypes.map(type => (
                                <SelectItem key={type} value={type}>{type}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="amount">Monto</Label>
                    <Input id="amount" type="text" inputMode="numeric" pattern="[0-9]*" value={amount ?? ''} onChange={(e) => { const val = e.target.value.replace(/\D/g, ''); setAmount(val === '' ? undefined : parseInt(val, 10)); }} placeholder="5000" required />
                </div>
                 <div className="space-y-2">
                    <Label htmlFor="description">Descripción (opcional)</Label>
                    <Textarea id="description" value={description} onChange={e => setDescription(e.target.value)} placeholder="Ej: Estacionamiento Mall Costanera" />
                </div>
                <div className="space-y-2">
                    <Label>Boletas o Recibos (opcional)</Label>
                     {receiptPreviews.length > 0 && (
                        <div className="grid grid-cols-3 gap-2">
                            {receiptPreviews.map((src, index) => (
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
                        <label htmlFor="receipt-photos" className="cursor-pointer flex items-center justify-center gap-2"><Camera className="h-4 w-4" />Añadir Foto</label>
                    </Button>
                    <Input id="receipt-photos" type="file" multiple accept="image/*" capture="environment" className="hidden" onChange={handlePhotoChange} />
                </div>
            </div>
            <DialogFooter>
                <DialogClose asChild><Button type="button" variant="outline">Cancelar</Button></DialogClose>
                <Button type="submit" disabled={isSubmitting}>
                    {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Guardar Gasto
                </Button>
            </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
