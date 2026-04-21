
'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where, orderBy } from 'firebase/firestore';
import { format, parseISO, isBefore, startOfDay } from 'date-fns';
import { es } from 'date-fns/locale';
import type { Service, Driver, ServiceStatus } from '@/lib/types';
import CloseServiceDialog from '../../components/CloseServiceDialog';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Check, AlertTriangle, XCircle, Ban } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export default function PendingServicesPage() {
    const params = useParams();
    const coordinatorId = params.driverId as string;
    const firestore = useFirestore();

    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [selectedService, setSelectedService] = useState<Service | null>(null);
    const [actionType, setActionType] = useState<'FINALIZAR' | 'FALLIDO' | 'ANULADO'>('FINALIZAR');

    const servicesQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        // The query is simplified to use only one range filter on 'scheduledStartTime'.
        // The status filtering will be done on the client side.
        return query(
            collection(firestore, 'services'),
            where('scheduledStartTime', '<', new Date().toISOString())
        );
    }, [firestore]);

    const { data: allServices, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const driverMap = useMemo(() => new Map(drivers?.map(d => [d.id, d])), [drivers]);
    const isLoading = isLoadingServices || isLoadingDrivers;

    const pendingServices = useMemo(() => {
        if (!allServices) return [];

        const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'FALLIDO', 'ANULADO'];
        
        // Client-side filtering for status and assigned driver.
        return allServices
            ?.filter(s => 
                !!s.driverId && // b) Tengan un conductor asignado
                !terminalStatuses.includes(s.status) // a) Estén en estado distinto a...
            ) 
            .sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
    }, [allServices]);

    const handleActionClick = (service: Service, type: 'FINALIZAR' | 'FALLIDO' | 'ANULADO') => {
        setSelectedService(service);
        setActionType(type);
        setIsDialogOpen(true);
    };

    return (
        <>
            <main className="flex flex-col gap-6">
                <header className="flex items-center gap-4">
                    <Button asChild variant="outline" size="icon" className="h-9 w-9">
                        <Link href={`/driver/${coordinatorId}`}>
                            <ArrowLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-2xl font-bold">Servicios Pendientes de Finalizar</h1>
                        <p className="text-muted-foreground">Gestiona y cierra servicios antiguos que quedaron abiertos.</p>
                    </div>
                </header>

                <Card>
                    <CardHeader>
                        <CardTitle>Servicios Atrasados</CardTitle>
                        <CardDescription>{pendingServices?.length || 0} servicios encontrados.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Fecha</TableHead>
                                    <TableHead>Cliente</TableHead>
                                    <TableHead>Patente</TableHead>
                                    <TableHead>Prestación</TableHead>
                                    <TableHead>Colaborador</TableHead>
                                    <TableHead>Estado Actual</TableHead>
                                    <TableHead className="text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoading ? (
                                    Array.from({ length: 5 }).map((_, i) => (
                                        <TableRow key={i}>
                                            <TableCell colSpan={7}><Skeleton className="h-6 w-full" /></TableCell>
                                        </TableRow>
                                    ))
                                ) : pendingServices?.length ? (
                                    pendingServices.map(service => (
                                        <TableRow key={service.id}>
                                            <TableCell>{format(parseISO(service.scheduledStartTime), 'dd-MM-yyyy HH:mm')}</TableCell>
                                            <TableCell>{service.clientName}</TableCell>
                                            <TableCell>{service.vehiclePlateNumber}</TableCell>
                                            <TableCell>{service.serviceTypeName}</TableCell>
                                            <TableCell>{driverMap.get(service.driverId)?.name || 'Desconocido'}</TableCell>
                                            <TableCell><Badge variant="outline">{service.status}</Badge></TableCell>
                                            <TableCell className="text-right space-x-2">
                                                <Button variant="outline" size="sm" onClick={() => handleActionClick(service, 'FINALIZAR')}><Check className="mr-2 h-4 w-4" /> Finalizar</Button>
                                                <Button variant="outline" size="sm" onClick={() => handleActionClick(service, 'FALLIDO')}><XCircle className="mr-2 h-4 w-4" /> Fallido</Button>
                                                <Button variant="destructive" size="sm" onClick={() => handleActionClick(service, 'ANULADO')}><Ban className="mr-2 h-4 w-4" /> Anular</Button>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                ) : (
                                    <TableRow>
                                        <TableCell colSpan={7} className="text-center h-24">No hay servicios pendientes que cumplan los criterios.</TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            </main>
            <CloseServiceDialog 
                isOpen={isDialogOpen}
                setIsOpen={setIsDialogOpen}
                service={selectedService}
                actionType={actionType}
                onSuccess={() => {
                    // This could trigger a re-fetch or filter out the service locally
                    // For now, closing the dialog is enough as the list will re-render
                }}
            />
        </>
    );
}

