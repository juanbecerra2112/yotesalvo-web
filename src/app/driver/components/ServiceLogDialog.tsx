'use client';

import React, { useState, ChangeEvent } from 'react';
import { useFirestore, useUser, useStorage, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, addDoc, serverTimestamp, collectionGroup, where } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, Send, Paperclip, X, MapPin, FileText } from 'lucide-react';
import { format } from 'date-fns';
import Image from 'next/image';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import type { ServiceLog } from '@/lib/types';
import { cn } from '@/lib/utils';

export interface ServiceLogDialogProps {
  isOpen?: boolean;
  setIsOpen?: (open: boolean) => void;
  serviceId?: string | null;
  serviceIds?: string[];
  inline?: boolean;
  className?: string;
}

const LogContent = ({ serviceIds }: { serviceIds: string[] }) => {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user } = useUser();
    const { toast } = useToast();

    const [logMessage, setLogMessage] = useState('');
    const [logFiles, setLogFiles] = useState<File[]>([]);
    const [logFilePreviews, setLogFilePreviews] = useState<string[]>([]);
    const [isSubmittingLog, setIsSubmittingLog] = useState(false);

    // Consulta Global
    const logsQuery = useMemoFirebase(() => {
        if (!firestore || !serviceIds || serviceIds.length === 0) return null;
        return query(
            collectionGroup(firestore, 'logs'),
            where('serviceId', 'in', serviceIds),
            orderBy('timestamp', 'desc')
        );
    }, [firestore, JSON.stringify(serviceIds)]);

    const { data: logs, isLoading: isLoadingLogs } = useCollection<ServiceLog>(logsQuery);
    
    const handleLogFileChange = (e: ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            const files = Array.from(e.target.files);
            setLogFiles(prev => [...prev, ...files]);
            const newPreviews = files.map(file => URL.createObjectURL(file));
            setLogFilePreviews(previews => [...previews, ...newPreviews]);
        }
    };

    const removeFile = (index: number) => {
        setLogFiles(prev => prev.filter((_, i) => i !== index));
        setLogFilePreviews(prev => prev.filter((_, i) => i !== index));
    };

    const handleLogSubmit = async (e: React.FormEvent | React.MouseEvent) => {
        e.preventDefault();
        if (!logMessage.trim() && logFiles.length === 0) return;
        if (!firestore || !user || !serviceIds || serviceIds.length === 0) return;

        setIsSubmittingLog(true);
        try {
            const primaryServiceId = serviceIds[0]; 
            const urls: string[] = [];
            
            if (logFiles.length > 0 && storage) {
                for (const file of logFiles) {
                    const fileRef = ref(storage, `services/${primaryServiceId}/logs/${Date.now()}_${file.name}`);
                    await uploadBytes(fileRef, file);
                    const url = await getDownloadURL(fileRef);
                    urls.push(url);
                }
            }

            await addDoc(collection(firestore, 'services', primaryServiceId, 'logs'), {
                serviceId: primaryServiceId,
                userId: user.uid,
                userName: user.displayName || user.email || 'Usuario',
                description: logMessage,
                attachedFiles: urls,
                eventType: 'COMENTARIO',
                timestamp: serverTimestamp(),
            });

            setLogMessage('');
            setLogFiles([]);
            setLogFilePreviews([]);
            toast({ title: "Comentario añadido correctamente" });
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error", description: error.message });
        } finally {
            setIsSubmittingLog(false);
        }
    };

    if (isLoadingLogs) return <div className="space-y-4 p-4"><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /></div>;

    return (
        <div className="flex flex-col space-y-4">
            {/* HISTORIAL DE EVENTOS */}
            <div className="flex flex-col gap-4 max-h-[400px] overflow-y-auto p-2">
                {logs?.length === 0 && <p className="text-sm text-center text-muted-foreground my-8">No hay entradas en la bitácora.</p>}
                
                {logs?.map(log => {
                    // --- MOTOR DE EXTRACCIÓN UNIVERSAL (SOLUCIÓN AL ERROR DE RENDERIZADO) ---
                    // Buscamos en todas las llaves posibles de archivos y las fusionamos en una sola lista.
                    // Esto evita que un arreglo vacío en 'attachments' bloquee los datos en 'photos' o 'attachedFiles'.
                    const sourceKeys = ['attachments', 'attachedFiles', 'photos', 'images', 'evidencia'];
                    const rawFiles: any[] = [];
                    
                    sourceKeys.forEach(key => {
                        const val = (log as any)[key];
                        if (val) {
                            if (Array.isArray(val)) {
                                if (val.length > 0) rawFiles.push(...val);
                            } else {
                                rawFiles.push(val);
                            }
                        }
                    });
                    
                    const processedFiles = rawFiles.map(item => {
                        let url = '';
                        let name = 'Documento';
                        let isImage = false;

                        if (typeof item === 'string') {
                            url = item;
                            isImage = !!url.match(/\.(jpeg|jpg|gif|png|webp)/i) || (url.includes('firebasestorage') && !url.includes('.pdf') && !url.includes('%2Fpdf'));
                        } 
                        else if (item && typeof item === 'object') {
                            url = item.url || item.downloadURL || item.fileUrl || item.src;
                            if (item.name) name = item.name;
                            
                            const isPdf = item.type === 'application/pdf' || url.toLowerCase().includes('.pdf') || url.toLowerCase().includes('%2fpdf');
                            if (item.type?.startsWith('image/')) {
                                isImage = true;
                            } else if (!isPdf && (url.match(/\.(jpeg|jpg|gif|png|webp)/i) || url.includes('firebasestorage'))) {
                                isImage = true;
                            }
                        }
                        
                        return url ? { url, name, isImage } : null;
                    }).filter(Boolean) as { url: string, name: string, isImage: boolean }[];

                    const formData = (log as any).formData || (log as any).data || (log as any).formulario || (log as any).checklist;

                    return (
                        <div key={log.id} className="flex gap-4 border rounded-lg p-4 bg-muted/20">
                            <Avatar className="h-8 w-8 mt-1">
                                <AvatarFallback>{log.userName?.charAt(0).toUpperCase() || 'U'}</AvatarFallback>
                            </Avatar>
                            <div className="flex-1 space-y-1 min-w-0">
                                <div className="flex justify-between items-start">
                                    <p className="text-sm font-medium">{log.userName}</p>
                                    {log.timestamp && (
                                        <p className="text-xs text-muted-foreground whitespace-nowrap ml-2">
                                            {format(log.timestamp instanceof Date ? log.timestamp : (log.timestamp as any).toDate(), "dd-MM-yyyy HH:mm:ss")}
                                        </p>
                                    )}
                                </div>
                                
                                {log.description && (
                                    <p className="text-sm whitespace-pre-wrap break-words text-foreground mt-1">{log.description}</p>
                                )}
                                
                                {formData && typeof formData === 'object' && !Array.isArray(formData) && (
                                    <div className="mt-3 bg-background border rounded-md p-3 text-xs shadow-sm">
                                        <p className="font-semibold text-muted-foreground mb-2 border-b pb-1">Datos Registrados:</p>
                                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
                                            {Object.entries(formData).map(([key, value]) => {
                                                if (value === null || value === undefined || value === '') return null;
                                                const formattedKey = key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
                                                return (
                                                    <li key={key} className="break-words">
                                                        <span className="font-medium text-foreground">{formattedKey}:</span> <span className="text-muted-foreground">{String(value)}</span>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    </div>
                                )}

                                {((log as any).location || (log as any).latitude || (log as any).lat) && (
                                    <div className="mt-2">
                                        <a
                                            href={`https://www.google.com/maps/search/?api=1&query=${(log as any).latitude || (log as any).location?.lat || (log as any).lat},${(log as any).longitude || (log as any).location?.lng || (log as any).lng}`}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center text-xs text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-1 rounded border border-blue-100 transition-colors"
                                        >
                                            <MapPin className="h-3 w-3 mr-1" />
                                            Ver ubicación GPS
                                        </a>
                                    </div>
                                )}

                                {processedFiles.length > 0 && (
                                    <div className="flex flex-wrap gap-2 mt-3">
                                        {processedFiles.map((file, i) => {
                                            return file.isImage ? (
                                                <a key={i} href={file.url} target="_blank" rel="noreferrer" className="relative h-20 w-20 border rounded overflow-hidden hover:opacity-80 transition-opacity bg-muted flex-shrink-0">
                                                    <img src={file.url} alt={`Evidencia ${i+1}`} className="object-cover w-full h-full" />
                                                </a>
                                            ) : (
                                                <a key={i} href={file.url} target="_blank" rel="noreferrer" className="text-blue-500 hover:text-blue-700 flex items-center text-xs border border-blue-200 p-2 rounded bg-blue-50 shadow-sm flex-shrink-0 transition-colors">
                                                    <FileText className="h-4 w-4 mr-2" /> 
                                                    {file.name}
                                                </a>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* FORMULARIO DE ENVÍO DE MENSAJES */}
            <div className="flex flex-col gap-2 pt-4 border-t">
                {logFilePreviews.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-2">
                        {logFilePreviews.map((src, i) => (
                            <div key={i} className="relative h-16 w-16 border rounded bg-muted">
                                <Image src={src} alt="preview" fill className="object-cover rounded" />
                                <button type="button" onClick={() => removeFile(i)} className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-0.5 shadow">
                                    <X className="h-3 w-3" />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
                <div className="flex gap-2 items-start">
                    <Avatar className="h-8 w-8 mt-1">
                        <AvatarFallback>{user?.email?.charAt(0).toUpperCase() || 'U'}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 border rounded-lg overflow-hidden focus-within:ring-1 focus-within:ring-ring">
                        <Textarea 
                            value={logMessage} 
                            onChange={(e) => setLogMessage(e.target.value)} 
                            placeholder="Escribe un comentario..." 
                            className="min-h-[80px] border-0 focus-visible:ring-0 resize-none shadow-none" 
                            disabled={isSubmittingLog}
                        />
                        <div className="flex justify-between items-center p-2 bg-muted/10 border-t">
                            <div>
                                <Input 
                                    type="file" 
                                    id="file-upload" 
                                    className="hidden" 
                                    multiple 
                                    onChange={handleLogFileChange} 
                                    disabled={isSubmittingLog}
                                />
                                <label htmlFor="file-upload" className="cursor-pointer flex items-center text-xs text-muted-foreground hover:text-foreground">
                                    <Paperclip className="h-4 w-4 mr-1" /> Adjuntar
                                </label>
                            </div>
                            <Button 
                                type="button" 
                                onClick={handleLogSubmit} 
                                size="sm" 
                                disabled={isSubmittingLog || (!logMessage.trim() && logFiles.length === 0)}
                            >
                                {isSubmittingLog ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Send className="h-4 w-4 mr-2" /> Enviar</>}
                            </Button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default function ServiceLogDialog({ isOpen, setIsOpen, serviceId, serviceIds, inline = false, className }: ServiceLogDialogProps) {
    const idsToFetch = serviceIds && serviceIds.length > 0 ? serviceIds : (serviceId ? [serviceId] : []);

    const handleClose = () => {
        if (setIsOpen) setIsOpen(false);
    }
    
    if (inline) {
        return (
            <Card id="log" className={cn(className)}>
                <CardHeader>
                    <CardTitle>Bitácora del Servicio</CardTitle>
                    <CardDescription>Historial global de eventos y documentos de la prestación.</CardDescription>
                </CardHeader>
                <CardContent>
                    <LogContent serviceIds={idsToFetch} />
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
                    <DialogDescription>Comentarios y eventos del servicio.</DialogDescription>
                </DialogHeader>
                <div className="py-4">
                    <LogContent serviceIds={idsToFetch} />
                </div>
                 <DialogFooter>
                    <p className="text-xs text-muted-foreground mr-auto">Este servicio cuenta con registro de actividad auditado para garantizar la seguridad de todas las partes.</p>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}