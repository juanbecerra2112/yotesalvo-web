'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, orderBy, doc, where } from 'firebase/firestore';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

import type { Service, ServiceStatus, Driver, ServiceType } from '@/lib/types';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Droplet } from 'lucide-react';

const statusColors: Record<ServiceStatus, string> = {
    'FINALIZADO': 'bg-green-500',
    'CERRADO': 'bg-green-700',
    'EN CURSO': 'bg-yellow-500',
    'ASIGNADO': 'bg-blue-500',
    'POR ASIGNAR': 'bg-orange-500',
    'ANULADO': 'bg-red-500',
    'FALLIDO': 'bg-red-700',
    'PENDIENTE REVISION': 'bg-gray-500',
    'SOLICITADO': 'bg-gray-500',
    'SOLICITADU': 'bg-gray-500',
};

export default function WashMonitorPage() {
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();

    // Admin role check
    const adminRoleRef = useMemoFirebase(() => (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null, [firestore, user]);
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = !!adminRole;

    // Fetch service types to find the ID for "LAVADO"
    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const washServiceTypeId = useMemo(() => {
        if (!serviceTypes) return null;
        return serviceTypes.find(st => st.name.toUpperCase() === 'LAVADO')?.id;
    }, [serviceTypes]);

    // Fetch wash services
    const washServicesQuery = useMemoFirebase(() => {
        if (!firestore || !isAdmin || washServiceTypeId === null) return null;
        if (washServiceTypeId === undefined) return null; // Still loading or not found

        return query(
            collection(firestore, 'services'),
            where('serviceTypeId', '==', washServiceTypeId),
            orderBy('scheduledStartTime', 'desc')
        );
    }, [firestore, isAdmin, washServiceTypeId]);

    const { data: washServices, isLoading: isLoadingWashServices } = useCollection<Service>(washServicesQuery);
    
    // Fetch drivers to show who is assigned
    const driversQuery = useMemoFirebase(() => firestore && isAdmin ? collection(firestore, 'drivers') : null, [firestore, isAdmin]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const driverMap = useMemo(() => new Map(drivers?.map(d => [d.id, d.name])), [drivers]);
    
    const isLoading = isAuthLoading || isLoadingRole || isLoadingServiceTypes || (washServiceTypeId !== undefined && isLoadingWashServices) || isLoadingDrivers;

    return (
        <div className="flex flex-col gap-6">
            <header>
                <h1 className="text-3xl font-bold tracking-tight flex items-center gap-3">
                    <Droplet className="h-8 w-8" />
                    Monitor de Lavados
                </h1>
                <p className="text-muted-foreground">
                    Seguimiento de todos los servicios de lavado de vehículos.
                </p>
            </header>

            <Card>
                <CardContent className="pt-6">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Fecha/Hora</TableHead>
                                <TableHead>Estado</TableHead>
                                <TableHead>Cliente</TableHead>
                                <TableHead>Vehículo</TableHead>
                                <TableHead>Asignado a</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                Array.from({ length: 10 }).map((_, i) => (
                                    <TableRow key={i}>
                                        <TableCell colSpan={5}><Skeleton className="h-6 w-full" /></TableCell>
                                    </TableRow>
                                ))
                            ) : washServices && washServices.length > 0 ? (
                                washServices.map((service) => (
                                    <TableRow key={service.id}>
                                        <TableCell>
                                            {service.scheduledStartTime ? format(parseISO(service.scheduledStartTime), 'dd-MM-yyyy HH:mm', { locale: es }) : 'N/A'}
                                        </TableCell>
                                        <TableCell>
                                            <Badge>
                                                <span className={`mr-2 h-2 w-2 rounded-full ${statusColors[service.status]}`}></span>
                                                {service.status}
                                            </Badge>
                                        </TableCell>
                                        <TableCell>{service.clientName}</TableCell>
                                        <TableCell>{service.vehiclePlateNumber}</TableCell>
                                        <TableCell>{driverMap.get(service.driverId) || 'POR ASIGNAR'}</TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={5} className="text-center h-24 text-muted-foreground">
                                        No se encontraron servicios de lavado.
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    );
}
