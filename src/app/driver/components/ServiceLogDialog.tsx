
'use client';

import React, { useState, FormEvent, ChangeEvent, useMemo } from 'react';
import { useFirestore, useUser, useStorage, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, addDoc, serverTimestamp } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, Send, Paperclip, X, FileText, Download, MapPin } from 'lucide-react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import Image from 'next/image';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import type { ServiceLog } from '@/lib/types';
import { cn } from '@/lib/utils';


interface ServiceLogDialogProps {
  isOpen?: boolean;
  setIsOpen?: (open: boolean) => void;
  serviceId: string | null;
  inline?: boolean;
  className?: string;
}

const LogContent = ({ serviceId }: { serviceId: string | null }) => {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user } = useUser();
    const { toast } = useToast();

    const [logMessage, setLogMessage] = useState('');
    const [logFiles, setLogFiles] = useState<File[]>([]);
    const [logFilePreviews, setLogFilePreviews] = useState<string[]>([]);
    const [isSubmittingLog, setIsSubmittingLog] = useState(false);

    const logsQuery = useMemoFirebase(() =>
        (firestore && serviceId) ? query(collection(firestore, 'services', serviceId, 'logs'), orderBy('timestamp', 'desc')) : null,
        [firestore, serviceId]
    );
    const { data: logs, isLoading: isLoadingLogs } = useCollection<ServiceLog>(logsQuery);
    
    const handleLogFileChange = (e: ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            const files = Array.from(e.target.files);
            setLogFiles(prev => [...prev, ...files]);
            const newPreviews = files.map(file => URL.createObjectURL(file));
            setLogFilePreviews(previews => [...previews, ...newPreviews]);
        }
    };
    
    const removeFile = (indexToRemove: number) => {
        URL.revokeObjectURL(logFilePreviews[indexToRemove]);
        setLogFiles(prev => prev.filter((_, index) => index !== indexToRemove));
        setLogFilePreviews(prev => prev.filter((_, index) => index !== indexToRemove));
    };


    const handleAddLog = async () => {
        if (!logMessage.trim() && logFiles.length === 0) return;
        if (!user || !firestore || !storage || !serviceId) {
            toast({ variant: 'destructive', title: 'Error', description: 'No estás autenticado o falta información del servicio.' });
            return;
        }
        setIsSubmittingLog(true);
        try {
            const attachmentUrls: { url: string; name: string; type: string }[] = [];
            for (const file of logFiles) {
                const storageRef = ref(storage, `services/${serviceId}/logs/${Date.now()}_${file.name}`);
                const snapshot = await uploadBytes(storageRef, file);
                const url = await getDownloadURL(snapshot.ref);
                attachmentUrls.push({ url, name: file.name, type: file.type });
            }
            
            const logData = {
                serviceId: serviceId,
                userId: user.uid,
                userName: user.displayName || user.email || 'Coordinador',
                userAvatar: user.photoURL,
                timestamp: serverTimestamp(),
                eventType: 'COMENTARIO',
                description: logMessage,
                attachments: attachmentUrls,
            };
            await addDoc(collection(firestore, 'services', serviceId, 'logs'), logData);
            setLogMessage('');
            setLogFiles([]);
            setLogFilePreviews([]);
            toast({ title: 'Éxito', description: 'Tu comentario ha sido añadido a la bitácora.' });
        } catch (error) {
            console.error("Error adding log:", error);
            toast({ variant: 'destructive', title: 'Error', description: 'No se pudo añadir el comentario.' });
        } finally {
            setIsSubmittingLog(false);
        }
    };

    return (
        <>
            <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-4">
                {isLoadingLogs ? <Skeleton className="h-24 w-full" /> : 
                    logs && logs.length > 0 ? logs.map(log => (
                        <div key={log.id} className="flex items-start gap-3 sm:gap-4">
                             <Avatar className="h-8 w-8 sm:h-10 sm:w-10">
                                <AvatarImage src={log.userAvatar || undefined} />
                                <AvatarFallback>{log.userName?.charAt(0) || 'S'}</AvatarFallback>
                            </Avatar>
                            <div className="rounded-lg border bg-background p-3 flex-1">
                                 <div className="flex justify-between items-center mb-1">
                                    <p className="font-semibold text-sm">{log.userName}</p>
                                    <div className="text-right flex flex-col items-end gap-1">
                                        <p className="text-xs text-muted-foreground">
                                            {log.timestamp ? format(log.timestamp.toDate(), 'dd-MM-yyyy HH:mm:ss', { locale: es }) : ''}
                                        </p>
                                         {log.location && (
                                            <a href={log.location} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                                                <MapPin className="h-3 w-3" />
                                                <span>Ver Ubicación</span>
                                            </a>
                                        )}
                                    </div>
                                </div>
                                <p className="text-sm text-foreground/90 whitespace-pre-wrap">{log.description}</p>
                                {log.attachments && log.attachments.length > 0 && (
                                    <div className="mt-3 space-y-3">
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                            {log.attachments.map((att, index) => {
                                                if (att.type === 'application/pdf') {
                                                    return (
                                                         <a key={index} href={att.url} target="_blank" rel="noopener noreferrer" className="col-span-full sm:col-span-1">
                                                            <Button variant="outline" className="w-full">
                                                                <FileText className="mr-2 h-4 w-4" />
                                                                {att.name || 'Abrir PDF'}
                                                            </Button>
                                                        </a>
                                                    );
                                                }
                                                if (att.type.startsWith('image/')) {
                                                    return (
                                                        <a key={index} href={att.url} target="_blank" rel="noopener noreferrer" className="group relative">
                                                            <Image src={att.url} alt={att.name} width={150} height={150} className="rounded-md object-cover aspect-square border" unoptimized />
                                                        </a>
                                                    );
                                                }
                                                return (
                                                    <a key={index} href={att.url} target="_blank" rel="noopener noreferrer" className="group col-span-full sm:col-span-1">
                                                        <div className="flex items-center justify-center gap-2 p-2 border rounded-md bg-muted/50 h-full">
                                                            <FileText className="h-8 w-8 text-muted-foreground" />
                                                            <span className="text-xs text-center text-muted-foreground truncate w-full">{att.name}</span>
                                                        </div>
                                                    </a>
                                                );
                                            })}
                                        </div>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => {
                                                log.attachments?.forEach(att => {
                                                    if (att.type.startsWith('image/')) {
                                                        window.open(att.url, '_blank');
                                                    }
                                                });
                                            }}
                                        >
                                            <Download className="mr-2 h-4 w-4"/>
                                            Descargar Todas las Fotos
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )) : <p className="text-sm text-muted-foreground text-center py-4">No hay entradas en la bitácora.</p>
                }
            </div>
             <div className="flex items-start gap-3 sm:gap-4 pt-6 mt-6 border-t">
                <Avatar className="h-8 w-8 sm:h-10 sm:w-10">
                    <AvatarImage src={user?.photoURL || undefined} />
                    <AvatarFallback>{user?.displayName?.charAt(0) || 'C'}</AvatarFallback>
                </Avatar>
                <div className="w-full space-y-3">
                    <Textarea
                        value={logMessage}
                        onChange={(e) => setLogMessage(e.target.value)}
                        placeholder="Escribe un comentario..."
                    />
                    {logFilePreviews.length > 0 && (
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                            {logFilePreviews.map((src, index) => (
                                <div key={index} className="relative group">
                                    <Image src={src} alt={`Preview ${index+1}`} width={100} height={100} className="rounded-md object-cover aspect-square w-full" />
                                    <Button type="button" variant="destructive" size="icon" className="absolute top-1 right-1 h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100" onClick={() => removeFile(index)}>
                                        <X className="h-4 w-4" />
                                    </Button>
                                </div>
                            ))}
                        </div>
                    )}
                    <div className="flex justify-between items-center">
                         <Button type="button" variant="ghost" size="sm" asChild>
                            <label className="cursor-pointer flex items-center gap-2">
                                <Paperclip className="h-4 w-4" /> Adjuntar
                                <Input type="file" multiple onChange={handleLogFileChange} className="hidden" />
                            </label>
                        </Button>
                        <Button onClick={handleAddLog} disabled={isSubmittingLog || (!logMessage.trim() && logFiles.length === 0)}>
                            {isSubmittingLog ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                            Enviar
                        </Button>
                    </div>
                </div>
            </div>
        </>
    );
};


export default function ServiceLogDialog({ isOpen, setIsOpen, serviceId, inline = false, className }: ServiceLogDialogProps) {

    const handleClose = () => {
        if (setIsOpen) setIsOpen(false);
    }
    
    if (inline) {
        return (
            <Card id="log" className={cn(className)}>
                <CardHeader>
                    <CardTitle>Bitácora del Servicio</CardTitle>
                    <CardDescription>Historial de eventos y documentos de la prestación (ID: {serviceId}).</CardDescription>
                </CardHeader>
                <CardContent>
                    <LogContent serviceId={serviceId} />
                </CardContent>
                <CardFooter>
                    <p className="text-xs text-muted-foreground">Este servicio cuenta con registro de actividad auditado para garantizar la seguridad de todas las partes.</p>
                </CardFooter>
            </Card>
        )
    }

    return (
        <Dialog open={isOpen} onOpenChange={handleClose}>
            <DialogContent className="max-w-3xl">
                 <DialogHeader>
                    <DialogTitle>Bitácora del Servicio</DialogTitle>
                    <DialogDescription>Comentarios y eventos del servicio #{serviceId?.substring(0,7)}...</DialogDescription>
                </DialogHeader>
                <div className="py-4">
                    <LogContent serviceId={serviceId} />
                </div>
                 <DialogFooter>
                    <p className="text-xs text-muted-foreground mr-auto">Este servicio cuenta con registro de actividad auditado para garantizar la seguridad de todas las partes.</p>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
