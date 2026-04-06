'use client';

import Link from 'next/link';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ArrowRight, Clock, MapPin } from 'lucide-react';
import type { ServiceStatus, Driver, Service, ServiceType, Client, Vehicle, VehicleModel, VehicleManufacturer } from '@/lib/types';
import { format, startOfDay, isBefore } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams } from 'next/navigation';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, orderBy, doc }from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { useEffect, useState, useMemo } from 'react';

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

const activeServiceStatuses: ServiceStatus[] = ['POR ASIGNAR', 'ASIGNADO', 'EN CURSO', 'PENDIENTE REVISION'];
const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

// Full types for client-side join
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & {
    id: string;
    clientId: string;
    driverId: string;
    vehicleId: string;
    serviceTypeId: string;
};
type RawVehicle = Omit<Vehicle, 'id' | 'model' | 'plateNumber'> & { id: string, modelId: string, plateNumber: string };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer' > & { id: string; manufacturerId: string; };
type FullVehicle = Vehicle & { model: VehicleModel & { manufacturer: VehicleManufacturer }};
type FullService = RawService & {
    client: Client;
    driver: Driver | undefined;
    vehicle: FullVehicle;
    serviceType: ServiceType;
    isOverdue: boolean;
};

export default function DriverDashboard() {
    const params = useParams();
    const driverId = params.driverId as string;
    const firestore = useFirestore();
    const { user, isUserLoading: isUserLoadingAuth } = useUser();
    const [isClient, setIsClient] = useState(false);

    useEffect(() => {
        setIsClient(true);
    }, []);

    const driverRef = useMemoFirebase(() => 
        firestore && driverId ? doc(firestore, 'drivers', driverId) : null,
        [firestore, driverId]
    );
    const { data: driver, isLoading: isLoadingDriver } = useDoc<Driver>(driverRef);

    // Fetch user profile to check for admin role by email
    const adminProfileQuery = useMemoFirebase(() =>
        (firestore && user?.email) ? query(collection(firestore, 'drivers'), where('email', '==', user.email)) : null,
        [firestore, user]
    );
    const { data: adminProfiles, isLoading: isLoadingRole } = useCollection<Driver>(adminProfileQuery);
    const isAdmin = useMemo(() => adminProfiles?.[0]?.collaboratorType === 'ADMINISTRADOR', [adminProfiles]);

    // Fetch all data for client-side join
    const servicesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'services'), orderBy('scheduledStartTime', 'asc')) : null, [firestore]);
    const { data: allServices, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);
    
    const clientsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'clients') : null, [firestore]);
    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    
    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const vehiclesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicles') : null, [firestore]);
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<RawVehicle>(vehiclesQuery);
    
    const modelsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleModels') : null, [firestore]);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    
    const manufacturersQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleManufacturers') : null, [firestore]);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);

    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const isLoading = isLoadingDriver || isLoadingServices || isUserLoadingAuth || isLoadingRole || isLoadingClients || isLoadingDrivers || isLoadingVehicles || isLoadingModels || isLoadingManufacturers || isLoadingServiceTypes;

    // Memoized maps for joining
    const clientMap = useMemo(() => new Map(clients?.map((c) => [c.id, c])), [clients]);
    const driverMap = useMemo(() => new Map(drivers?.map((d) => [d.id, d])), [drivers]);
    const serviceTypeMap = useMemo(() => new Map(serviceTypes?.map((st) => [st.id, st])), [serviceTypes]);
    const modelMap = useMemo(() => new Map(models?.map((m) => [m.id, m])), [models]);
    const manufacturerMap = useMemo(() => new Map(manufacturers?.map((m) => [m.id, m])), [manufacturers]);
    
    const resolvedVehiclesMap = useMemo(() => {
        const map = new Map<string, FullVehicle>();
        if (vehicles && modelMap.size > 0 && manufacturerMap.size > 0) {
            vehicles.forEach((vehicle) => {
                const model = modelMap.get(vehicle.modelId);
                const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;
                if (model && manufacturer) {
                    map.set(vehicle.id, { ...vehicle, model: { ...model, manufacturer } } as FullVehicle);
                }
            });
        }
        return map;
    }, [vehicles, modelMap, manufacturerMap]);

    const washServiceTypeId = useMemo(() => {
        if (!serviceTypes) return null;
        return serviceTypes.find(st => st.name.trim().toUpperCase() === 'LAVADO')?.id || null;
    }, [serviceTypes]);

    const processedServices = useMemo(() => {
        if (!allServices || !clientMap.size || !driverMap.size || !resolvedVehiclesMap.size || !serviceTypeMap.size) return [];

        const today = startOfDay(new Date());
        
        return allServices
            .filter(s => s.serviceTypeId !== washServiceTypeId) // Exclude wash services
            .map(service => {
                const client = clientMap.get(service.clientId);
                const driver = driverMap.get(service.driverId);
                const vehicle = resolvedVehiclesMap.get(service.vehicleId);
                const serviceType = serviceTypeMap.get(service.serviceTypeId);
                
                if (!client || !vehicle || !serviceType) return null;

                const serviceDate = new Date(service.scheduledStartTime);
                const isOverdue = isBefore(serviceDate, today) && !terminalStatuses.includes(service.status);
                
                return { ...service, client, driver, vehicle, serviceType, isOverdue };
            })
            .filter((s): s is FullService => s !== null);

    }, [allServices, washServiceTypeId, clientMap, driverMap, resolvedVehiclesMap, serviceTypeMap]);
    
    const driverServices = useMemo(() => {
        if (!processedServices) return [];

        if (isAdmin) {
             // Admin sees all services for the driverId in the URL that are not terminal.
            return processedServices.filter(s => s.driverId === driverId && !terminalStatuses.includes(s.status));
        } else {
            // Regular driver sees only their own active services
            return processedServices.filter(s => s.driverId === driverId && activeServiceStatuses.includes(s.status));
        }

    }, [processedServices, isAdmin, driverId]);
    
    if (isLoading && isClient) {
        return (
            <main className="p-4 flex flex-col gap-6 pb-20">
                <header className="flex items-center gap-4">
                    <Skeleton className="h-16 w-16 rounded-full" />
                    <div className='space-y-2'>
                        <Skeleton className="h-4 w-24" />
                        <Skeleton className="h-6 w-32" />
                    </div>
                </header>
    
                <section>
                    <Skeleton className="h-6 w-48 mb-4" />
                    <div className="space-y-4">
                        <Skeleton className="h-48 w-full rounded-lg" />
                        <Skeleton className="h-48 w-full rounded-lg" />
                    </div>
                </section>
            </main>
        )
    }

    if (!driver && !isLoading) {
        return <div className="p-4 text-center">Conductor no encontrado.</div>
    }

    const portalTitle = isAdmin ? `Agenda de ${driver?.name} (Vista Admin)` : 'Mis Servicios Asignados';

    return (
        <main className="p-4 flex flex-col gap-6 pb-20">
            <header className="flex items-center gap-4">
                <Avatar className="h-16 w-16 border-2 border-primary">
                    <AvatarImage src={driver?.profilePictureUrl} alt={driver?.name} />
                    <AvatarFallback>{driver?.name?.substring(0,2) || 'C'}</AvatarFallback>
                </Avatar>
                <div>
                    <p className="text-muted-foreground">Bienvenido,</p>
                    <h1 className="text-2xl font-bold">{driver?.name} {driver?.lastName1}</h1>
                </div>
            </header>

            <section>
                <h2 className="text-xl font-semibold mb-4">{portalTitle}</h2>
                {driverServices && driverServices.length > 0 ? (
                    <div className="space-y-4">
                    {driverServices.map(service => (
                        <Link href={`/driver/${driverId}/service/${service.id}`} key={service.id} className="block group">
                            <Card className="transition-all duration-300 ease-in-out hover:border-primary">
                                <CardHeader>
                                    <div className="flex justify-between items-start">
                                        <CardTitle className="text-lg">{service.serviceTypeName}</CardTitle>
                                        <Badge variant={service.status === 'EN CURSO' ? 'secondary' : 'outline'}>
                                            <span className={`mr-2 h-2 w-2 rounded-full ${statusColors[service.status]}`}></span>
                                            {service.status}
                                        </Badge>
                                    </div>
                                    <p className="text-sm text-muted-foreground">{service.clientName}</p>
                                </CardHeader>
                                <CardContent className="space-y-3 text-sm">
                                    <div className="flex items-center gap-3">
                                        <Clock className="h-4 w-4 text-muted-foreground" />
                                        <span>{isClient && service.scheduledStartTime ? format(new Date(service.scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es }) : "..."}</span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <MapPin className="h-4 w-4 text-muted-foreground" />
                                        <span>Desde: {service.origin}</span>
                                    </div>
                                </CardContent>
                                <CardFooter className="text-xs text-primary flex justify-end items-center">
                                    Ver detalles <ArrowRight className="h-4 w-4 ml-2 transition-transform group-hover:translate-x-1" />
                                </CardFooter>
                            </Card>
                        </Link>
                    ))}
                    </div>
                ) : (
                    <Card className="text-center p-8">
                        <p className="text-muted-foreground">No se encontraron servicios asignados.</p>
                    </Card>
                )}
            </section>
        </main>
    );
}
