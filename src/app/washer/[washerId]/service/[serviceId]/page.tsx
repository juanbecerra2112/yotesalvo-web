'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { doc, collection } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Clock, Car, Wrench, User, FileText } from 'lucide-react';
import WashCompletionForm from '@/app/washer/components/wash-completion-form';
import RelatedServiceLog from '@/app/washer/components/related-service-log';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import type { Service, Client, Driver, Vehicle, VehicleModel, VehicleManufacturer, ServiceType } from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';

// Raw types for client-side join
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string; vehicleId: string; serviceTypeId: string; expedienteId?: string; };
type RawVehicle = Omit<Vehicle, 'id' | 'model' | 'plateNumber'> & { id: string, modelId: string, plateNumber: string };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer' > & { id: string; manufacturerId: string; };
type FullVehicle = Vehicle & { model: VehicleModel & { manufacturer: VehicleManufacturer }};
type FullService = RawService & { client: Client; driver?: Driver; vehicle: FullVehicle; serviceType: ServiceType; };


export default function WashServiceDetailPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const washerId = params.washerId as string;
    const firestore = useFirestore();

    const { user, isUserLoading: isAuthLoading } = useUser();
    const adminRoleRef = useMemoFirebase(
        () => (firestore && user) ? doc(firestore, 'roles_admin', user.uid) : null,
        [firestore, user]
    );
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = !!adminRole;

    // Fetch the single service document
    const serviceRef = useMemoFirebase(() => (firestore && serviceId) ? doc(firestore, 'services', serviceId) : null, [firestore, serviceId]);
    const { data: service, isLoading: isLoadingService } = useDoc<RawService>(serviceRef);
    
    // Fetch all related collections for joining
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

    const isLoading = isLoadingService || isAuthLoading || isLoadingRole || isLoadingClients || isLoadingDrivers || isLoadingVehicles || isLoadingModels || isLoadingManufacturers || isLoadingServiceTypes;

    // --- Client-side Join ---
    const fullServiceData = useMemo(() => {
        if (!service || !clients || !drivers || !vehicles || !models || !manufacturers || !serviceTypes) return null;

        const clientMap = new Map(clients.map(c => [c.id, c]));
        const driverMap = new Map(drivers.map(d => [d.id, d]));
        const modelMap = new Map(models.map(m => [m.id, m]));
        const manufacturerMap = new Map(manufacturers.map(m => [m.id, m]));
        const serviceTypeMap = new Map(serviceTypes.map(st => [st.id, st]));
        
        const vehicleMap = new Map<string, FullVehicle>();
        vehicles.forEach(v => {
            const model = modelMap.get(v.modelId);
            const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;
            if (model && manufacturer) {
                vehicleMap.set(v.id, { ...v, model: { ...model, manufacturer } } as FullVehicle);
            }
        });

        const client = clientMap.get(service.clientId);
        const driver = driverMap.get(service.driverId);
        const vehicle = vehicleMap.get(service.vehicleId);
        const serviceType = serviceTypeMap.get(service.serviceTypeId);

        if (!client || !vehicle || !serviceType) return null;

        return { ...service, client, driver, vehicle, serviceType } as FullService;

    }, [service, clients, drivers, vehicles, models, manufacturers, serviceTypes]);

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
                 <Card>
                    <CardHeader><Skeleton className="h-6 w-40" /></CardHeader>
                    <CardContent className="space-y-4">
                        <Skeleton className="h-24 w-full" />
                         <Skeleton className="h-24 w-full" />
                        <Skeleton className="h-10 w-full" />
                    </CardContent>
                </Card>
            </div>
        </main>
       )
    }

    if (!fullServiceData || (!isAdmin && fullServiceData.driverId !== washerId)) {
        return <div className="p-4 text-center">Servicio de lavado no encontrado o no tienes permiso para verlo.</div>
    }

    const { vehicle, client, serviceType: fullServiceType, scheduledStartTime, expedienteId } = fullServiceData;

    const infoItems = [
        { icon: Clock, label: 'Hora Agendada', value: format(new Date(scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es }) },
        { icon: Car, label: 'Vehículo', value: `${vehicle.model.manufacturer.name} ${vehicle.model.name}` },
        { icon: FileText, label: 'Patente', value: vehicle.plateNumber },
        { icon: User, label: 'Cliente', value: client.name },
        { icon: Wrench, label: 'Servicio', value: fullServiceType.name },
    ];

    return (
        <main className="p-4 pb-20">
             <header className="mb-6">
                <Link href={`/washer/${washerId}`} className="text-sm text-primary hover:underline mb-2 block">&larr; Volver a mi agenda</Link>
                <h1 className="text-3xl font-bold tracking-tight">Detalle del Lavado</h1>
                <p className="text-muted-foreground">ID Servicio: #{serviceId}</p>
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
                                    <span className="font-medium">{item.value || 'N/A'}</span>
                                </div>
                            </div>
                        ))}
                    </CardContent>
                </Card>
                
                {expedienteId && (
                    <RelatedServiceLog expedienteId={expedienteId} currentServiceId={serviceId} />
                )}
                
                <WashCompletionForm service={fullServiceData} />
            </div>
        </main>
    );
}
