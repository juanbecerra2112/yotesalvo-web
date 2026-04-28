'use client';

import React from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { FileText, MapPin } from 'lucide-react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import Image from 'next/image';
import type { ServiceLog } from '@/lib/types';

interface BitacoraDialogProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  serviceId: string | null;
}

export default function BitacoraDialog({ isOpen, setIsOpen, serviceId }: BitacoraDialogProps) {
    const firestore = useFirestore();

    const logsQuery = useMemoFirebase(() =>
        (firestore && serviceId) ? query(collection(firestore, 'services', serviceId, 'logs'), orderBy('timestamp', 'desc')) : null,
        [firestore, serviceId]
    );
    const { data: logs, isLoading: isLoadingLogs } = useCollection<ServiceLog>(logsQuery);

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent className="max-w-2xl">
                 <DialogHeader>
                    <DialogTitle>Bitácora del Servicio</DialogTitle>
                    <DialogDescription>ID del Servicio: {serviceId}</DialogDescription>
                </DialogHeader>
                <div className="py-4 max-h-[60vh] overflow-y-auto pr-4">
                    <div className="space-y-4">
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
                                                    {log.timestamp ? format(log.timestamp.toDate(), 'dd-MM-yyyy HH:mm', { locale: es }) : ''}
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
                                                    {log.attachments.map((att, index) => (
                                                        <a key={index} href={att.url} target="_blank" rel="noopener noreferrer" className="group relative">
                                                            {att.type.startsWith('image/') ? (
                                                                <Image src={att.url} alt={att.name} width={150} height={150} className="rounded-md object-cover aspect-square border" unoptimized />
                                                            ) : (
                                                                <div className="flex flex-col items-center justify-center gap-2 p-2 border rounded-md aspect-square bg-muted/50">
                                                                    <FileText className="h-8 w-8 text-muted-foreground" />
                                                                    <span className="text-xs text-center text-muted-foreground truncate w-full">{att.name}</span>
                                                                </div>
                                                            )}
                                                        </a>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )) : <p className="text-sm text-muted-foreground text-center py-4">No hay entradas en la bitácora.</p>
                        }
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    )
}
