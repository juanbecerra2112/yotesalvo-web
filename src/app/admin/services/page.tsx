'use client';

import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';

import type { Service, Client, Vehicle, VehicleModel, VehicleManufacturer, ServiceStatus } from '@/lib/types';

import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { MoreHorizontal, PlusCircle } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import Link from 'next/link';

// Raw types to match Firestore structure to avoid breaking changes in lib/types.ts
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & {
    id: string;
    clientId: string;
    vehicleId: string;
    companyName?: string;
    expedienteId?: string;
    prestacionIdentifier?: string;
    contract?: string;
    status: ServiceStatus;
};
type RawVehicle = Omit<Vehicle, 'id' | 'model'> & { id: string, modelId: string, plateNumber: string };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer'> & { id: string, manufacturerId: string };

// Combined "full" type for display
type FullService = RawService & {
    client: Client;
    vehicle: {
        id: string;
        plateNumber: string;
        model: {
            id: string;
            name: string;
            manufacturer: {
                id: string;
                name: string;
            }
        }
    }
};

const statusVariant: Record<ServiceStatus, 'default' | 'secondary' | 'outline' | 'destructive'> = {
    'FINALIZADO': 'default',
    'CERRADO': 'default',
    'EN CURSO': 'secondary',
    'ASIGNADO': 'secondary',
    'POR ASIGNAR': 'outline',
    'ANULADO': 'destructive',
    'FALLIDO': 'destructive',
    'PENDIENTE REVISION': 'outline',
    'SOLICITADO': 'outline',
    'SOLICITADU': 'outline',
};

export default function ServicesPage() {
    const router = useRouter();
    const firestore = useFirestore();
    const { user, isUserLoading } = useUser();

    // Data fetching
    const servicesQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'services'), orderBy('createdAt', 'desc')) : null, [firestore, user]);
    const clientsQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'clients') : null, [firestore, user]);
    const vehiclesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicles') : null, [firestore, user]);
    const modelsQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleModels') : null, [firestore, user]);
    const manufacturersQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, user]);

    const { data: services, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);
    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<RawVehicle>(vehiclesQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);

    const isLoading = isUserLoading || isLoadingServices || isLoadingClients || isLoadingVehicles || isLoadingModels || isLoadingManufacturers;

    // Data processing
    const clientMap = useMemo(() => new Map(clients?.map(c => [c.id, c])), [clients]);
    const vehicleMap = useMemo(() => new Map(vehicles?.map(v => [v.id, v])), [vehicles]);
    const modelMap = useMemo(() => new Map(models?.map(m => [m.id, m])), [models]);
    const manufacturerMap = useMemo(() => new Map(manufacturers?.map(m => [m.id, m])), [manufacturers]);

    const fullServices = useMemo(() => {
        if (!services || clientMap.size === 0 || vehicleMap.size === 0 || modelMap.size === 0 || manufacturerMap.size === 0) {
            return [];
        }

        return services.map(service => {
            const client = clientMap.get(service.clientId);
            const vehicle = vehicleMap.get(service.vehicleId);
            const model = vehicle ? modelMap.get(vehicle.modelId) : undefined;
            const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;

            if (client && vehicle && model && manufacturer) {
                return {
                    ...service,
                    client,
                    vehicle: {
                        ...vehicle,
                        model: {
                            ...model,
                            manufacturer
                        }
                    }
                } as FullService;
            }
            return null;
        }).filter((s): s is FullService => s !== null);

    }, [services, clientMap, vehicleMap, modelMap, manufacturerMap]);

    return (
        <div className="flex flex-col gap-6">
            <header className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Servicios</h1>
                    <p className="text-muted-foreground">
                        Gestiona todos los servicios de la plataforma.
                    </p>
                </div>
                <Button asChild>
                    <Link href="/admin/services/new">
                        <PlusCircle className="mr-2 h-4 w-4" />
                        Añadir Servicio
                    </Link>
                </Button>
            </header>
            
            <Card>
                <CardContent className="pt-6">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>ID</TableHead>
                                <TableHead>Estado</TableHead>
                                <TableHead>Empresa</TableHead>
                                <TableHead># Orden Empresa</TableHead>
                                <TableHead># Servicio Empresa</TableHead>
                                <TableHead>Nombre Cliente</TableHead>
                                <TableHead>Teléfono</TableHead>
                                <TableHead>Contrato</TableHead>
                                <TableHead>Patente</TableHead>
                                <TableHead>Marca</TableHead>
                                <TableHead>Modelo</TableHead>
                                <TableHead><span className="sr-only">Acciones</span></TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                Array.from({ length: 10 }).map((_, i) => (
                                    <TableRow key={i}>
                                        <TableCell colSpan={12}><Skeleton className="h-5 w-full" /></TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                fullServices.map((service) => (
                                    <TableRow key={service.id} className="cursor-pointer hover:bg-muted/50" onClick={() => router.push(`/admin/services/${service.id}`)}>
                                        <TableCell className="font-mono text-xs">{service.id.substring(0, 7)}</TableCell>
                                        <TableCell><Badge variant={statusVariant[service.status]}>{service.status}</Badge></TableCell>
                                        <TableCell>{service.companyName || service.client.company || 'N/A'}</TableCell>
                                        <TableCell>{service.expedienteId}</TableCell>
                                        <TableCell>{service.prestacionIdentifier}</TableCell>
                                        <TableCell>{service.client.name}</TableCell>
                                        <TableCell>{service.client.phone}</TableCell>
                                        <TableCell>{service.contract}</TableCell>
                                        <TableCell>{service.vehicle.plateNumber}</TableCell>
                                        <TableCell>{service.vehicle.model.manufacturer.name}</TableCell>
                                        <TableCell>{service.vehicle.model.name}</TableCell>
                                        <TableCell onClick={(e) => e.stopPropagation()}>
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button aria-haspopup="true" size="icon" variant="ghost" className="float-right">
                                                        <MoreHorizontal className="h-4 w-4" />
                                                        <span className="sr-only">Toggle menu</span>
                                                    </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                    <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                                                    <DropdownMenuItem onSelect={() => router.push(`/admin/services/${service.id}`)}>
                                                        Ver/Editar
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem disabled>Cancelar</DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                            {!isLoading && fullServices.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={12} className="h-24 text-center">
                                        No se encontraron servicios.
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
