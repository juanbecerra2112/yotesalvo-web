
'use client';

import React, { useState, FormEvent, ChangeEvent, useEffect } from 'react';
import { useFirestore, useUser, useStorage } from '@/firebase';
import { doc, writeBatch, collection, serverTimestamp, getDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { useToast } from '@/hooks/use-toast';
import { resizeImage } from '@/lib/image-utils';

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Loader2, AlertTriangle, X, Paperclip } from 'lucide-react';
import Image from 'next/image';
import type { Service } from '@/lib/types';

interface CloseServiceDialogProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  service: Service | null;
  actionType: 'FINALIZAR' | 'FALLIDO' | 'ANULADO';
  onSuccess: () => void;
}

export default function CloseServiceDialog({ isOpen, setIsOpen, service, actionType, onSuccess }: CloseServiceDialogProps) {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user } = useUser();
    const { toast } = useToast();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [reason, setReason] = useState('');
    const [files, setFiles] = useState<File[]>([]);
    const [filePreviews, setFilePreviews] = useState<string[]>([]);
    const [valor, setValor] = useState<number | string>('');

    // Pre-poblar el valor cuando se abre el diálogo o cambia el servicio
    useEffect(() => {
        if (isOpen && service) {
            setValor(service.valorColaborador !== undefined && service.valorColaborador !== null ? service.valorColaborador : '');
        }
    }, [isOpen, service]);

    const resetForm = () => {
        setReason('');
        setFiles([]);
        filePreviews.forEach(url => URL.revokeObjectURL(url));
        setFilePreviews([]);
        setError(null);
        setIsSubmitting(false);
        setValor('');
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
        if (!user || !firestore || !storage || !service) {
            setError('No autenticado o servicios de Firebase no disponibles.');
            return;
        }
        if (actionType !== 'FINALIZAR' && !reason.trim()) {
            setError('El motivo es requerido.');
            return;
        }
         if (actionType === 'FINALIZAR' && valor === '') {
            setError('El valor del servicio es requerido para finalizar.');
            return;
        }

        setIsSubmitting(true);
        setError(null);

        try {
            const batch = writeBatch(firestore);
            const uploadedAttachments: { url: string; name: string; type: string }[] = [];

            for (const file of files) {
                const resizedFile = await resizeImage(file);
                const fileRef = ref(storage, `services/${service.id}/bitacora/${Date.now()}_${file.name}`);
                await uploadBytes(fileRef, resizedFile);
                const url = await getDownloadURL(fileRef);
                uploadedAttachments.push({ url, name: file.name, type: file.type });
            }
            
            const serviceRef = doc(firestore, 'services', service.id);
            const serviceSnap = await getDoc(serviceRef);
            const serviceData = serviceSnap.data();

            const finalReason = reason || (actionType === 'FINALIZAR' ? 'Finalizado por coordinadora.' : 'Sin motivo.');
            
            const finalStatus = actionType === 'FINALIZAR' ? 'FINALIZADO' : actionType;

            const updates: any = {
                status: finalStatus,
                notes: `[${actionType}] ${finalReason}. ${serviceData?.notes || ''}`.trim(),
                actualEndTime: serverTimestamp(),
            };

            if (actionType === 'FINALIZAR') {
                updates.valorColaborador = Number(valor);
            } else if (actionType === 'FALLIDO') {
                updates.valorColaborador = Number(valor) || 0;
            } else { // ANULADO
                updates.valorColaborador = 0;
            }
            
            batch.update(serviceRef, updates);

            const logRef = doc(collection(firestore, 'services', service.id, 'logs'));
            batch.set(logRef, {
                serviceId: service.id,
                userId: user.uid,
                userName: user.displayName || user.email,
                userAvatar: user.photoURL,
                timestamp: serverTimestamp(),
                eventType: actionType,
                description: finalReason,
                attachments: uploadedAttachments,
            });

            await batch.commit();
            toast({ title: 'Acción completada', description: `El servicio ha sido actualizado a: ${finalStatus}.` });
            onSuccess();
            handleClose();
        } catch (err: any) {
            console.error('Error processing service termination:', err);
            setError(`Error al procesar: ${err.message}`);
        } finally {
            setIsSubmitting(false);
        }
    };
    
    const getTitle = () => {
        switch (actionType) {
            case 'FINALIZAR': return 'Finalizar Servicio';
            case 'FALLIDO': return 'Marcar como Fallido';
            case 'ANULADO': return 'Anular Servicio';
        }
    }
    
    return (
        <Dialog open={isOpen} onOpenChange={handleClose}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{getTitle()}</DialogTitle>
                    <DialogDescription>ID: {service?.id}</DialogDescription>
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
                        
                        {(actionType === 'FINALIZAR' || actionType === 'FALLIDO') && (
                             <div className="space-y-2">
                                <Label htmlFor="valor">Valor a Pagar al Colaborador</Label>
                                <Input id="valor" type="number" value={valor} onChange={e => setValor(e.target.value)} placeholder="0" required={actionType === 'FINALIZAR'}/>
                            </div>
                        )}
                        
                        {actionType !== 'FINALIZAR' && (
                            <div className="space-y-2">
                                <Label htmlFor="reason">Motivo</Label>
                                <Textarea id="reason" value={reason} onChange={e => setReason(e.target.value)} onPaste={handlePaste} placeholder={`Motivo por el cual el servicio es ${actionType === 'FALLIDO' ? 'Fallido' : 'Anulado'}`} required />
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
                        <Button type="submit" variant={actionType === 'ANULADO' || actionType === 'FALLIDO' ? 'destructive' : 'default'} disabled={isSubmitting}>
                            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Confirmar
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
