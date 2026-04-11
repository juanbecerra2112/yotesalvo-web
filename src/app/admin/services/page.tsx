'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, orderBy, doc, where } from 'firebase/firestore';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

import type { Service, Client, Vehicle, VehicleModel, VehicleManufacturer, ServiceStatus, Driver } from '@/lib/types';

import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
    driverId: string;
    vehicleId: string;
    companyName?: string;
    expedienteId?: string;
    prestacionIdentifier?: string;
    contract?: string;
    status: ServiceStatus;
    createdAt?: string; // Ensure this is here for ordering
};
type RawVehicle = Omit<Vehicle, 'id' | 'model'> & { id: string, modelId: string, plateNumber: string };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer'> & { id: string, manufacturerId: string };

// Combined "full" type for display
type FullService = RawService & {
    client: Client;
    driver?: Driver;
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

type ExpedienteStatus = 'PENDIENTE REALIZAR' | 'EN EJECUCION' | 'FINALIZADO';

type Expediente = {
    id: string;
    mainService: FullService;
    services: FullService[];
    prestacionesCount: number;
    latestDate: string;
    expedienteStatus: ExpedienteStatus;
};

const expedienteStatusVariant: Record<ExpedienteStatus, 'default' | 'secondary' | 'outline'> = {
    'FINALIZADO': 'default',
    'EN EJECUCION': 'secondary',
    'PENDIENTE REALIZAR': 'outline',
};

export default function ServicesPage() {
    const router = useRouter();
    const firestore = useFirestore();
    const { user, isUserLoading } = useUser();
    const [searchTerm, setSearchTerm] = useState('');

    const adminRoleRef = useMemoFirebase(
      () => (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null,
      [firestore, user]
    );
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = !!adminRole;

    // Data fetching
    const servicesQuery = useMemoFirebase(() => {
      if (!firestore || !user || isLoadingRole) {
        return null;
      }
  
      if (isAdmin) {
        return query(collection(firestore, 'services'), orderBy('createdAt', 'desc'));
      }
  
      // Fallback for non-admins to prevent crash
      return query(
        collection(firestore, 'services'),
        where('driverId', '==', user.uid),
        orderBy('createdAt', 'desc')
      );
    }, [firestore, user, isLoadingRole, isAdmin]);
    const clientsQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'clients') : null, [firestore, user]);
    const driversQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'drivers') : null, [firestore, user]);
    const vehiclesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicles') : null, [firestore, user]);
    const modelsQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleModels') : null, [firestore, user]);
    const manufacturersQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, user]);

    const { data: services, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);
    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<RawVehicle>(vehiclesQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);

    const isLoading = isUserLoading || isLoadingRole || isLoadingServices || isLoadingClients || isLoadingDrivers || isLoadingVehicles || isLoadingModels || isLoadingManufacturers;

    // Data processing
    const expedientes = useMemo(() => {
        if (!services || !clients || !drivers || !vehicles || !models || !manufacturers) {
            return [];
        }

        const clientMap = new Map(clients.map(c => [c.id, c]));
        const driverMap = new Map(drivers.map(d => [d.id, d]));
        const vehicleMap = new Map(vehicles.map(v => [v.id, v]));
        const modelMap = new Map(models.map(m => [m.id, m]));
        const manufacturerMap = new Map(manufacturers.map(m => [m.id, m]));

        const fullServices = services.map(service => {
            const client = clientMap.get(service.clientId);
            const driver = driverMap.get(service.driverId);
            const vehicle = vehicleMap.get(service.vehicleId);
            const model = vehicle ? modelMap.get(vehicle.modelId) : undefined;
            const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;

            if (client && vehicle && model && manufacturer) {
                return {
                    ...service,
                    client,
                    driver,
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

        const expedientesMap = new Map<string, FullService[]>();

        for (const service of fullServices) {
            const expedienteId = service.expedienteId || service.id;
            if (!expedientesMap.has(expedienteId)) {
                expedientesMap.set(expedienteId, []);
            }
            expedientesMap.get(expedienteId)!.push(service);
        }

        const allExpedientes = Array.from(expedientesMap.entries()).map(([id, services]) => {
            const mainService = services[0]; // Already sorted by createdAt desc
            
            const terminalPrestacionStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];
            const totalPrestaciones = services.length;
            const finalizadasCount = services.filter(s => terminalPrestacionStatuses.includes(s.status)).length;
            
            let expedienteStatus: ExpedienteStatus;
            if (finalizadasCount === totalPrestaciones) {
                expedienteStatus = 'FINALIZADO';
            } else if (finalizadasCount > 0) {
                expedienteStatus = 'EN EJECUCION';
            } else {
                expedienteStatus = 'PENDIENTE REALIZAR';
            }

            return {
                id,
                mainService,
                services,
                prestacionesCount: services.length,
                latestDate: mainService.createdAt ? format(new Date(mainService.createdAt), "dd-MM-yyyy HH:mm", { locale: es }) : 'N/A',
                expedienteStatus,
            } as Expediente;
        });

        if (!searchTerm.trim()) {
            return allExpedientes;
        }
    
        const lowerCaseSearch = searchTerm.toLowerCase();
    
        return allExpedientes.filter(expediente => {
            // Check main expediente ID first
            if (expediente.id.toLowerCase().includes(lowerCaseSearch)) {
                return true;
            }
    
            // Check across all services within the expediente
            return expediente.services.some(service => {
                const checks = [
                    service.client?.name,
                    service.client?.rut,
                    service.vehicle?.plateNumber,
                    service.prestacionIdentifier,
                    service.contract,
                    service.driver?.name,
                    service.driver?.lastName1,
                    service.driver?.rut,
                ];
                return checks.some(field => field && field.toLowerCase().includes(lowerCaseSearch));
            });
        });

    }, [services, clients, drivers, vehicles, models, manufacturers, searchTerm]);

    return (
        <div className="flex flex-col gap-6">
            <header className="flex items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Expedientes de Servicio</h1>
                    <p className="text-muted-foreground">
                        Gestiona todos los expedientes de la plataforma.
                    </p>
                </div>
                <div className="flex items-center gap-4">
                    <Input
                        placeholder="Buscar por patente, RUT, cliente..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full max-w-xs"
                    />
                    <Button asChild>
                        <Link href="/admin/services/new">
                            <PlusCircle className="mr-2 h-4 w-4" />
                            Añadir Expediente
                        </Link>
                    </Button>
                </div>
            </header>
            
            <Card>
                <CardContent className="pt-6">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>ID Expediente</TableHead>
                                <TableHead>Cliente</TableHead>
                                <TableHead>Patente</TableHead>
                                <TableHead>Prestaciones</TableHead>
                                <TableHead>Estado</TableHead>
                                <TableHead>Última Actualización</TableHead>
                                <TableHead><span className="sr-only">Acciones</span></TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                Array.from({ length: 10 }).map((_, i) => (
                                    <TableRow key={i}>
                                        <TableCell colSpan={7}><Skeleton className="h-5 w-full" /></TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                expedientes.map((expediente) => (
                                    <TableRow key={expediente.id} className="cursor-pointer hover:bg-muted/50" onClick={() => router.push(`/admin/services/${expediente.mainService.id}`)}>
                                        <TableCell className="font-mono text-xs">{expediente.id.substring(0, 7)}</TableCell>
                                        <TableCell>{expediente.mainService.client.name}</TableCell>
                                        <TableCell>{expediente.mainService.vehicle.plateNumber}</TableCell>
                                        <TableCell>{expediente.prestacionesCount}</TableCell>
                                        <TableCell>
                                            <Badge variant={expedienteStatusVariant[expediente.expedienteStatus]}>
                                                {expediente.expedienteStatus}
                                            </Badge>
                                        </TableCell>
                                        <TableCell>{expediente.latestDate}</TableCell>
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
                                                    <DropdownMenuItem onSelect={() => router.push(`/admin/services/${expediente.mainService.id}`)}>
                                                        Ver/Editar
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem disabled>Cancelar</DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </TableCell>
                                    </TableRow>
                                ))
                            )}
                            {!isLoading && expedientes.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={7} className="h-24 text-center">
                                        No se encontraron expedientes.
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
