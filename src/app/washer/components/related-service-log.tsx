
'use client';

import React, { useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where, orderBy } from 'firebase/firestore';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import Image from 'next/image';
import { File as FileIcon, History, Download } from 'lucide-react';
import type { Service, ServiceLog } from '@/lib/types';
import { Button } from '@/components/ui/button';


interface RelatedServiceLogProps {
    expedienteId: string;
    currentServiceId: string;
}

export default function RelatedServiceLog({ expedienteId, currentServiceId }: RelatedServiceLogProps) {
    const firestore = useFirestore();

    // 1. Find the related service
    const relatedServicesQuery = useMemoFirebase(() => 
        firestore 
            ? query(collection(firestore, 'services'), where('expedienteId', '==', expedienteId))
            : null
    , [firestore, expedienteId]);

    const { data: relatedServices, isLoading: isLoadingServices } = useCollection<Service>(relatedServicesQuery);

    const receptionService = useMemo(() => {
        if (!relatedServices) return null;
        // Find the first service in the expediente that is NOT the current wash service
        return relatedServices.find(s => s.id !== currentServiceId) || null;
    }, [relatedServices, currentServiceId]);

    const receptionServiceId = receptionService?.id;

    // 2. Fetch logs for the related service
    const logsQuery = useMemoFirebase(() =>
        (firestore && receptionServiceId) 
            ? query(collection(firestore, 'services', receptionServiceId, 'logs'), orderBy('timestamp', 'desc')) 
            : null
    , [firestore, receptionServiceId]);
    const { data: logs, isLoading: isLoadingLogs } = useCollection<ServiceLog>(logsQuery);

    const isLoading = isLoadingServices || (receptionServiceId ? isLoadingLogs : false);

    if (isLoading) {
        return (
            <Card>
                <CardHeader>
                    <Skeleton className="h-6 w-3/4" />
                    <Skeleton className="h-4 w-1/2" />
                </CardHeader>
            </Card>
        );
    }
    
    if (!receptionService) {
        return null; // Don't render anything if there's no related service
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                    <History className="h-5 w-5" />
                    Bitácora del Expediente
                </CardTitle>
                <CardDescription>
                    Fotos y comentarios de servicios relacionados (Ej: Recepción del vehículo).
                </CardDescription>
            </CardHeader>
            <CardContent>
                 <Accordion type="single" collapsible>
                    <AccordionItem value="item-1">
                        <AccordionTrigger>
                            <div className="flex flex-col items-start text-left">
                                <span>Servicio de Recepción: {receptionService.serviceTypeName}</span>
                                <span className="text-xs text-muted-foreground">ID: {receptionService.id}</span>
                            </div>
                        </AccordionTrigger>
                        <AccordionContent>
                             <div className="space-y-4 pt-4">
                                {logs && logs.length > 0 ? (
                                    logs.map(log => (
                                        <div key={log.id} className="flex items-start gap-3 sm:gap-4">
                                            <Avatar className="h-8 w-8 sm:h-10 sm:w-10">
                                                <AvatarImage src={log.userAvatar || undefined} />
                                                <AvatarFallback>{log.userName?.charAt(0) || 'U'}</AvatarFallback>
                                            </Avatar>
                                            <div className="rounded-lg border bg-background p-3 flex-1">
                                                <div className="flex justify-between items-center mb-1">
                                                    <p className="font-semibold text-sm">{log.userName}</p>
                                                    <p className="text-xs text-muted-foreground">
                                                        {log.timestamp ? formatDistanceToNow(log.timestamp.toDate(), { locale: es, addSuffix: true }) : ''}
                                                    </p>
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
                                                                            <FileIcon className="h-8 w-8 text-muted-foreground" />
                                                                            <span className="text-xs text-center text-muted-foreground truncate w-full">{att.name}</span>
                                                                        </div>
                                                                    )}
                                                                </a>
                                                            ))}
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
                                    ))
                                ) : (
                                    <div className="text-center text-muted-foreground py-4">
                                        <p>No hay entradas en la bitácora de este servicio.</p>
                                    </div>
                                )}
                            </div>
                        </AccordionContent>
                    </AccordionItem>
                </Accordion>
            </CardContent>
        </Card>
    );
}
