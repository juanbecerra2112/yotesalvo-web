'use client';

import React, { useState, FormEvent, ChangeEvent } from 'react';
import { useFirestore, useUser, useStorage } from '@/firebase';
import { doc, writeBatch, collection, serverTimestamp, getDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { useToast } from '@/hooks/use-toast';

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Loader2, AlertTriangle, X, Paperclip } from 'lucide-react';
import Image from 'next/image';
import { RadioGroup, RadioGroupItem } from './radio-group';

interface AnularServicioDialogProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  serviceIds: string[];
  onSuccess: () => void;
}

export default function AnularServicioDialog({ isOpen, setIsOpen, serviceIds, onSuccess }: AnularServicioDialogProps) {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user } = useUser();
    const { toast } = useToast();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [reason, setReason] = useState('');
    const [files, setFiles] = useState<File[]>([]);
    const [filePreviews, setFilePreviews] = useState<string[]>([]);
    const [terminationType, setTerminationType] = useState<'ANULADO' | 'FALLIDO'>('ANULADO');
    const [failedValue, setFailedValue] = useState('');


    const resetForm = () => {
        setReason('');
        setFiles([]);
        filePreviews.forEach(url => URL.revokeObjectURL(url));
        setFilePreviews([]);
        setError(null);
        setIsSubmitting(false);
        setTerminationType('ANULADO');
        setFailedValue('');
    };

    const handleClose = () => {
        resetForm();
        setIsOpen(false);
    };

    const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
        if (event.target.files) {
            const newFiles = Array.from(event.target.files);
            const newPreviews = newFiles.map(file => URL.createObjectURL(file));
            setFiles(prev => [...prev, ...newFiles]);
            setFilePreviews(previews => [...previews, ...newPreviews]);
            event.target.value = '';
        }
    };
    
    const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
        const items = e.clipboardData.items;
        for (let i = 0; i < items.length; i++) {
            if (items[i].type.indexOf('image') !== -1) {
                const blob = items[i].getAsFile();
                if (blob) {
                    const file = new File([blob], `pasted-image-${Date.now()}.${blob.type.split('/')[1] || 'png'}`, { type: blob.type });
                    setFiles(prev => [...prev, file]);
                    const newPreview = URL.createObjectURL(file);
                    setFilePreviews(previews => [...previews, newPreview]);
                    e.preventDefault();
                    return;
                }
            }
        }
    };

    const removeFile = (indexToRemove: number) => {
        URL.revokeObjectURL(filePreviews[indexToRemove]);
        setFiles(prev => prev.filter((_, index) => index !== indexToRemove));
        setFilePreviews(prev => prev.filter((_, index) => index !== indexToRemove));
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (!user || !firestore || !storage) {
            setError('No autenticado o servicios de Firebase no disponibles.');
            return;
        }
        if (!reason.trim()) {
            setError('El motivo es requerido.');
            return;
        }
        if (serviceIds.length === 0) {
            setError('No se ha seleccionado ningún servicio.');
            return;
        }

        setIsSubmitting(true);
        setError(null);

        try {
            const batch = writeBatch(firestore);
            const uploadedAttachments: { url: string; name: string; type: string }[] = [];

            for (const file of files) {
                const fileRef = ref(storage, `anulaciones/${serviceIds[0]}/${Date.now()}_${file.name}`);
                await uploadBytes(fileRef, file);
                const url = await getDownloadURL(fileRef);
                uploadedAttachments.push({ url, name: file.name, type: file.type });
            }

            for (const serviceId of serviceIds) {
                const serviceRef = doc(firestore, 'services', serviceId);
                const serviceSnap = await getDoc(serviceRef);
                const serviceData = serviceSnap.data();
                
                 const updates: { status: 'ANULADO' | 'FALLIDO'; notes: string; valorColaborador?: number } = {
                    status: terminationType,
                    notes: `[${terminationType}] ${reason}. ${serviceData?.notes || ''}`.trim(),
                };

                if (terminationType === 'FALLIDO') {
                    updates.valorColaborador = Number(failedValue) || 0;
                } else {
                    updates.valorColaborador = 0; // Explicitly set to 0 when annulled
                }

                batch.update(serviceRef, updates);

                const logRef = doc(collection(firestore, 'services', serviceId, 'logs'));
                batch.set(logRef, {
                    serviceId,
                    userId: user.uid,
                    userName: user.displayName || user.email,
                    userAvatar: user.photoURL,
                    timestamp: serverTimestamp(),
                    eventType: terminationType,
                    description: `Servicio cambiado a ${terminationType}. Motivo: ${reason}`,
                    attachments: uploadedAttachments,
                });
            }

            await batch.commit();
            toast({ title: 'Acción completada', description: `${serviceIds.length} servicio(s) ha(n) sido actualizado(s).` });
            onSuccess();
            handleClose();
        } catch (err: any) {
            console.error('Error processing service termination:', err);
            setError(`Error al procesar: ${err.message}`);
        } finally {
            setIsSubmitting(false);
        }
    };
    
    const descriptionText = serviceIds.length > 1 
        ? `Estás a punto de modificar ${serviceIds.length} servicios. Esta acción no se puede deshacer fácilmente.`
        : `Estás a punto de modificar el estado del servicio. Esta acción no se puede deshacer fácilmente.`;


    return (
        <Dialog open={isOpen} onOpenChange={handleClose}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Terminar Servicio Anticipadamente</DialogTitle>
                    <DialogDescription>{descriptionText}</DialogDescription>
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
                            <Label>Tipo de Terminación</Label>
                            <RadioGroup value={terminationType} onValueChange={(value: 'ANULADO' | 'FALLIDO') => setTerminationType(value)} className="flex gap-4">
                                <div className="flex items-center space-x-2">
                                    <RadioGroupItem value="ANULADO" id="anulado" />
                                    <Label htmlFor="anulado">Anular Servicio</Label>
                                </div>
                                <div className="flex items-center space-x-2">
                                    <RadioGroupItem value="FALLIDO" id="fallido" />
                                    <Label htmlFor="fallido">Servicio Fallido</Label>
                                </div>
                            </RadioGroup>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="reason">Motivo</Label>
                            <Textarea id="reason" value={reason} onChange={e => setReason(e.target.value)} onPaste={handlePaste} placeholder="Ej: Solicitud del cliente, error de agenda..." required />
                        </div>
                        
                        {terminationType === 'FALLIDO' && (
                             <div className="space-y-2">
                                <Label htmlFor="failedValue">Valor a Pagar al Colaborador (si aplica)</Label>
                                <Input id="failedValue" type="number" value={failedValue} onChange={e => setFailedValue(e.target.value)} placeholder="0" />
                            </div>
                        )}

                        <div className="space-y-2">
                            <Label>Adjuntar evidencia (opcional)</Label>
                            {filePreviews.length > 0 && (
                                <div className="grid grid-cols-3 gap-2">
                                    {filePreviews.map((src, index) => (
                                        <div key={index} className="relative group">
                                            <Image src={src} alt={`Preview ${index+1}`} width={100} height={100} className="rounded-md object-cover aspect-square w-full" />
                                            <Button type="button" variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100" onClick={() => removeFile(index)}>
                                                <X className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    ))}
                                </div>
                            )}
                            <Button type="button" variant="outline" asChild className="w-full">
                                <label className="cursor-pointer flex items-center justify-center gap-2">
                                    <Paperclip className="h-4 w-4" />
                                    Adjuntar Archivo o Imagen
                                    <Input type="file" multiple className="hidden" onChange={handleFileChange} />
                                </label>
                            </Button>
                        </div>
                    </div>
                    <DialogFooter>
                        <DialogClose asChild><Button type="button" variant="outline">Cancelar</Button></DialogClose>
                        <Button type="submit" variant="destructive" disabled={isSubmitting || !reason.trim()}>
                            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Confirmar
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
