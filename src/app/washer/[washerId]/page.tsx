'use client';

import Link from 'next/link';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ArrowRight, Clock, Car } from 'lucide-react';
import { ServiceStatus, Driver, Service, Client, Vehicle, VehicleModel, VehicleManufacturer, ServiceType } from '@/lib/types';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams } from 'next/navigation';
import { useState, useEffect, useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useDoc, useUser } from '@/firebase';
import { collection, query, where, orderBy, doc } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';

// Raw types to match what we get from useCollection
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string; vehicleId: string; serviceTypeId: string; };
type RawVehicle = Omit<Vehicle, 'id' | 'model'> & { id: string; modelId: string };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer'> & { id: string; manufacturerId: string };

// Fully resolved type
type FullVehicle = Vehicle & { model: VehicleModel & { manufacturer: VehicleManufacturer } };
type FullService = RawService & { client: Client; vehicle: FullVehicle; serviceType: ServiceType; };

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

export default function WasherDashboard() {
    const params = useParams();
    const washerId = params.washerId as string;
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();
    const [isClient, setIsClient] = useState(false);

    useEffect(() => {
        setIsClient(true);
    }, []);

    // Data Fetching
    const washerRef = useMemoFirebase(() => firestore && washerId ? doc(firestore, 'drivers', washerId) : null, [firestore, washerId]);
    const { data: washer, isLoading: isLoadingWasher } = useDoc<Driver>(washerRef);

    // Fetch services assigned to this washer - WAIT for user to be authenticated
    const servicesQuery = useMemoFirebase(() => 
        firestore && washerId && user
            ? query(collection(firestore, 'services'), where('driverId', '==', washerId), orderBy('scheduledStartTime', 'asc')) 
            : null, 
    [firestore, washerId, user]);
    
    const { data: services, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);

    // Fetch lookup data
    const clientsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'clients') : null, [firestore]);
    const vehiclesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicles') : null, [firestore]);
    const modelsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleModels') : null, [firestore]);
    const manufacturersQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleManufacturers') : null, [firestore]);
    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    
    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<RawVehicle>(vehiclesQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const isLoading = isAuthLoading || isLoadingWasher || isLoadingServices || isLoadingClients || isLoadingVehicles || isLoadingModels || isLoadingManufacturers || isLoadingServiceTypes;

    // Memoized maps for joining data
    const clientMap = useMemo(() => new Map(clients?.map((c) => [c.id, c])), [clients]);
    const serviceTypeMap = useMemo(() => new Map(serviceTypes?.map((st) => [st.id, st])), [serviceTypes]);
    const modelMap = useMemo(() => new Map(models?.map((m) => [m.id, m])), [models]);
    const manufacturerMap = useMemo(() => new Map(manufacturers?.map((m) => [m.id, m])), [manufacturers]);
    const resolvedVehiclesMap = useMemo(() => {
        const map = new Map<string, FullVehicle>();
        if (vehicles && models && manufacturers) {
          vehicles.forEach((vehicle) => {
            const model = modelMap.get(vehicle.modelId);
            const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;
            if (model && manufacturer) {
              map.set(vehicle.id, { ...vehicle, model: { ...model, manufacturer: manufacturer } } as FullVehicle);
            }
          });
        }
        return map;
    }, [vehicles, models, manufacturers, modelMap, manufacturerMap]);


    // Process services: join data and filter for "LAVADO"
    const washerServices = useMemo(() => {
        if (!services || !serviceTypeMap.size) return [];
        const lavadoServiceTypeIds = Array.from(serviceTypeMap.values())
            .filter(st => st.name.toUpperCase() === 'LAVADO')
            .map(st => st.id);

        const processed = services
            .filter(service => 
                lavadoServiceTypeIds.includes(service.serviceTypeId) &&
                activeServiceStatuses.includes(service.status)
            )
            .map(service => {
                const client = clientMap.get(service.clientId);
                const vehicle = resolvedVehiclesMap.get(service.vehicleId);
                const serviceType = serviceTypeMap.get(service.serviceTypeId);
                if (client && vehicle && serviceType) {
                    return { ...service, client, vehicle, serviceType } as FullService;
                }
                return null;
            })
            .filter((s): s is FullService => s !== null);
        
        // The original query sorts by scheduledStartTime asc, so we replicate that here.
        processed.sort((a,b) => new Date(a.scheduledStartTime).getTime() - new Date(b.scheduledStartTime).getTime());
        return processed;

    }, [services, serviceTypeMap, clientMap, resolvedVehiclesMap]);


    if (isLoading) {
        return (
            <main className="p-4 flex flex-col gap-6 pb-20">
                <header className="flex items-center gap-4">
                    <Skeleton className="h-16 w-16 rounded-full" />
                    <div className="space-y-2">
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

    if (!washer) {
        return <div className="p-4 text-center">Perfil de lavador no encontrado.</div>
    }

    return (
        <main className="p-4 flex flex-col gap-6 pb-20">
            <header className="flex items-center gap-4">
                <Avatar className="h-16 w-16 border-2 border-primary">
                    <AvatarImage src={washer.profilePictureUrl} alt={washer.name} />
                    <AvatarFallback>{washer.name.substring(0,2)}</AvatarFallback>
                </Avatar>
                <div>
                    <p className="text-muted-foreground">Bienvenido,</p>
                    <h1 className="text-2xl font-bold">{washer.name}</h1>
                    <p className="text-sm font-semibold text-primary">ROL: LAVADOR</p>
                </div>
            </header>

            <section>
                <h2 className="text-xl font-semibold mb-4">Mi Agenda de Lavados</h2>
                {washerServices.length > 0 ? (
                    <div className="space-y-4">
                    {washerServices.map(service => (
                        <Link href={`/washer/${washer.id}/service/${service.id}`} key={service.id} className="block group">
                            <Card className="transition-all duration-300 ease-in-out hover:border-primary">
                                <CardHeader>
                                    <div className="flex justify-between items-start">
                                        <CardTitle className="text-lg">{service.vehicle.model.manufacturer.name} {service.vehicle.model.name}</CardTitle>
                                        <Badge variant={service.status === 'EN CURSO' ? 'secondary' : 'outline'}>
                                            <span className={`mr-2 h-2 w-2 rounded-full ${statusColors[service.status]}`}></span>
                                            {service.status}
                                        </Badge>
                                    </div>
                                    <p className="text-sm text-muted-foreground">Patente: {service.vehicle.plateNumber}</p>
                                </CardHeader>
                                <CardContent className="space-y-3 text-sm">
                                    <div className="flex items-center gap-3">
                                        <Clock className="h-4 w-4 text-muted-foreground" />
                                        <span>{isClient && service.scheduledStartTime ? format(new Date(service.scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es }) : 'Cargando...'}</span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <Car className="h-4 w-4 text-muted-foreground" />
                                        <span>Cliente: {service.client.name}</span>
                                    </div>
                                </CardContent>
                                <CardFooter className="text-xs text-primary flex justify-end items-center">
                                    Registrar Lavado <ArrowRight className="h-4 w-4 ml-2 transition-transform group-hover:translate-x-1" />
                                </CardFooter>
                            </Card>
                        </Link>
                    ))}
                    </div>
                ) : (
                    <Card className="text-center p-8">
                        <p className="text-muted-foreground">No tienes lavados agendados.</p>
                    </Card>
                )}
            </section>
        </main>
    );
}
