'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFirestore, useDoc, useCollection, useMemoFirebase } from '@/firebase';
import { doc, collection } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Clock, Car, Wrench, User, FileText } from 'lucide-react';
import WashCompletionForm from '@/app/washer/components/wash-completion-form';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import type { Service, Client, Driver, Vehicle, VehicleModel, VehicleManufacturer, ServiceType } from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';


type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string; vehicleId: string; serviceTypeId: string; };
type RawVehicle = Omit<Vehicle, 'id' | 'model'> & { id: string; modelId: string };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer'> & { id: string; manufacturerId: string };

type FullVehicle = Omit<Vehicle, 'model'> & { model: VehicleModel & { manufacturer: VehicleManufacturer } };

type FullService = Omit<RawService, 'vehicle' | 'client' | 'serviceType' | 'driver'> & {
    vehicle: FullVehicle;
    client: Client;
    serviceType: ServiceType;
    driver: Driver;
};

export default function WashServiceDetailPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const washerId = params.washerId as string;
    const firestore = useFirestore();

    // Memoize references
    const serviceRef = useMemoFirebase(() => (firestore && serviceId) ? doc(firestore, 'services', serviceId) : null, [firestore, serviceId]);
    
    // Fetch data
    const { data: service, isLoading: isLoadingService } = useDoc<RawService>(serviceRef);
    
    const clientsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'clients') : null, [firestore]);
    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const vehiclesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicles') : null, [firestore]);
    const modelsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleModels') : null, [firestore]);
    const manufacturersQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleManufacturers') : null, [firestore]);
    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);

    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<RawVehicle>(vehiclesQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const isLoading = isLoadingService || isLoadingClients || isLoadingDrivers || isLoadingVehicles || isLoadingModels || isLoadingManufacturers || isLoadingServiceTypes;

    // Create lookup maps
    const clientMap = useMemo(() => new Map(clients?.map(c => [c.id, c])), [clients]);
    const driverMap = useMemo(() => new Map(drivers?.map(d => [d.id, d])), [drivers]);
    const vehicleMap = useMemo(() => new Map(vehicles?.map(v => [v.id, v])), [vehicles]);
    const modelMap = useMemo(() => new Map(models?.map(m => [m.id, m])), [models]);
    const manufacturerMap = useMemo(() => new Map(manufacturers?.map(m => [m.id, m])), [manufacturers]);
    const serviceTypeMap = useMemo(() => new Map(serviceTypes?.map(st => [st.id, st])), [serviceTypes]);

    // Combine data
    const fullService = useMemo(() => {
        if (!service || !clientMap.size || !driverMap.size || !vehicleMap.size || !modelMap.size || !manufacturerMap.size || !serviceTypeMap.size) return null;

        const client = clientMap.get(service.clientId);
        const driver = driverMap.get(service.driverId);
        const vehicleRaw = vehicleMap.get(service.vehicleId);
        const modelRaw = vehicleRaw ? modelMap.get(vehicleRaw.modelId) : undefined;
        const manufacturer = modelRaw ? manufacturerMap.get(modelRaw.manufacturerId) : undefined;
        const serviceType = serviceTypeMap.get(service.serviceTypeId);
        
        let vehicle: FullVehicle | undefined;
        if (vehicleRaw && modelRaw && manufacturer) {
            const model: VehicleModel = { ...modelRaw, manufacturer } as VehicleModel;
            vehicle = { ...vehicleRaw, model } as FullVehicle;
        }
        
        if (client && driver && vehicle && serviceType) {
            return { ...service, client, driver, vehicle, serviceType } as FullService;
        }
        return null;

    }, [service, clientMap, driverMap, vehicleMap, modelMap, manufacturerMap, serviceTypeMap]);

    if (isLoading) {
       return (
         <main className="p-4 pb-20">
             <header className="mb-6">
                <Skeleton className="h-5 w-48 mb-2" />
                <Skeleton className="h-9 w-64" />
                <Skeleton className="h-4 w-40 mt-1" />
            </header>
            <div className="space-y-6">
                <Card>
                    <CardHeader><Skeleton className="h-6 w-40" /></CardHeader>
                    <CardContent className="space-y-4">
                        <Skeleton className="h-10 w-full" />
                        <Skeleton className="h-10 w-full" />
                        <Skeleton className="h-10 w-full" />
                    </CardContent>
                </Card>
            </div>
        </main>
       )
    }

    if (!fullService || fullService.driver.id !== washerId) {
        return <div className="p-4 text-center">Servicio de lavado no encontrado.</div>
    }

    const infoItems = [
        { icon: Clock, label: 'Hora Agendada', value: format(new Date(fullService.scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es }) },
        { icon: Car, label: 'Vehículo', value: `${fullService.vehicle.model.manufacturer.name} ${fullService.vehicle.model.name}` },
        { icon: FileText, label: 'Patente', value: fullService.vehicle.plateNumber },
        { icon: User, label: 'Cliente', value: fullService.client.name },
        { icon: Wrench, label: 'Servicio', value: fullService.serviceType.name },
    ];

    return (
        <main className="p-4 pb-20">
             <header className="mb-6">
                <Link href={`/washer/${washerId}`} className="text-sm text-primary hover:underline mb-2 block">&larr; Volver a mi agenda</Link>
                <h1 className="text-3xl font-bold tracking-tight">Detalle del Lavado</h1>
                <p className="text-muted-foreground">ID Servicio: #{fullService.id}</p>
            </header>

            <div className="space-y-6">
                <Card>
                    <CardHeader>
                        <CardTitle>Información del Servicio</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {infoItems.map((item, index) => (
                            <div key={index} className="flex items-start gap-4 text-sm">
                                <item.icon className="h-5 w-5 text-muted-foreground mt-0.5 flex-shrink-0" />
                                <div className="flex flex-col">
                                    <span className="text-muted-foreground">{item.label}</span>
                                    <span className="font-medium">{item.value}</span>
                                </div>
                            </div>
                        ))}
                    </CardContent>
                </Card>
                
                <WashCompletionForm service={fullService} />
            </div>
        </main>
    );
}
