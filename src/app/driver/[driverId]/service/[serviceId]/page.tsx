'use client';

import Link from 'next/link';
import { useMemo, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { doc, collection } from 'firebase/firestore';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Clock, MapPin, User, Car, Wrench, Phone, DollarSign, Briefcase, FileText } from 'lucide-react';
import ServiceCompletionForm from '@/app/driver/components/service-completion-form';
import ServiceMap from '@/app/driver/components/service-map';
import { Skeleton } from '@/components/ui/skeleton';

import type { Service, Client, Driver, Vehicle, VehicleModel, VehicleManufacturer, ServiceType } from '@/lib/types';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import ExpenseFormDialog from '@/app/driver/components/expense-form';
import { Button } from '@/components/ui/button';

// Raw types for client-side join
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string; vehicleId: string; serviceTypeId: string; };
type RawVehicle = Omit<Vehicle, 'id' | 'model' | 'plateNumber'> & { id: string, modelId: string, plateNumber: string };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer' > & { id: string; manufacturerId: string; };
type FullVehicle = Vehicle & { model: VehicleModel & { manufacturer: VehicleManufacturer }};
type FullService = RawService & { client: Client; driver: Driver; vehicle: FullVehicle; serviceType: ServiceType; };

export default function ServiceDetailPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const driverId = params.driverId as string;
    const firestore = useFirestore();
    const { user } = useUser();
    const [isClient, setIsClient] = useState(false);
    const [isExpenseDialogOpen, setIsExpenseDialogOpen] = useState(false);


    useEffect(() => {
        setIsClient(true);
    }, []);

    // Fetch the single service document
    const serviceRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'services', serviceId) : null, [firestore, user, serviceId]);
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

    const isLoading = isLoadingService || isLoadingClients || isLoadingDrivers || isLoadingVehicles || isLoadingModels || isLoadingManufacturers || isLoadingServiceTypes;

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

        if (!client || !driver || !vehicle || !serviceType) return null;

        return { ...service, client, driver, vehicle, serviceType } as FullService;

    }, [service, clients, drivers, vehicles, models, manufacturers, serviceTypes]);


    if (isLoading && isClient) {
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
                 <Separator />
                 <Card>
                    <CardHeader><Skeleton className="h-6 w-40" /></CardHeader>
                    <CardContent><Skeleton className="h-48 w-full" /></CardContent>
                </Card>
            </div>
        </main>
       )
    }

    if (!fullServiceData && !isLoading) {
        return <div className="p-4 text-center">Servicio no encontrado.</div>
    }
    
    // This check is to avoid rendering before fullServiceData is available
    if (!fullServiceData) {
        return null; // Or a minimal loader
    }
    
    const { vehicle, client, serviceType, scheduledStartTime, origin, destination, clientName, serviceTypeName, vehicleManufacturerName, vehicleModelName, prestacionIdentifier, companyName, contract } = fullServiceData;

    const infoItems = [
        { icon: Clock, label: 'Hora', value: scheduledStartTime ? format(new Date(scheduledStartTime), 'HH:mm', { locale: es }) : 'N/A' },
        { icon: FileText, label: 'ID Prestación', value: prestacionIdentifier || 'N/A' },
        { icon: User, label: 'Cliente', value: client?.name || clientName || 'N/A' },
        { icon: Briefcase, label: 'Empresa', value: companyName || client?.company || 'N/A' },
        { icon: Briefcase, label: 'Contrato', value: contract || 'N/A' },
        { icon: Phone, label: 'Teléfono Cliente', value: client?.phone, href: `tel:${client?.phone}`},
        { icon: MapPin, label: 'Origen', value: origin },
        { icon: MapPin, label: 'Destino', value: destination },
        { icon: Car, label: 'Vehículo', value: (vehicle?.model?.manufacturer?.name && vehicle?.model?.name) ? `${vehicle.model.manufacturer.name} ${vehicle.model.name}` : `${vehicleManufacturerName || ''} ${vehicleModelName || ''}`.trim() || 'N/A' },
        { icon: FileText, label: 'Patente', value: vehicle?.plateNumber || 'N/A' },
        { icon: Wrench, label: 'Servicio', value: serviceType?.name || serviceTypeName || 'N/A' },
    ];


    return (
        <>
            <main className="p-4 pb-20">
                <header className="mb-6">
                    <Link href={`/driver/${driverId}`} className="text-sm text-primary hover:underline mb-2 block">&larr; Volver a mis servicios</Link>
                    <h1 className="text-3xl font-bold tracking-tight">Detalle del Servicio</h1>
                    <p className="text-muted-foreground">#{fullServiceData.id}</p>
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
                                        {item.href && item.value ? (
                                            <a href={item.href} className="font-medium text-primary hover:underline">{item.value}</a>
                                        ) : (
                                            <span className="font-medium">{item.value || 'N/A'}</span>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </CardContent>
                    </Card>

                    {origin && destination && (
                        <ServiceMap origin={origin} destination={destination} />
                    )}

                    <Separator />
                    
                    <ServiceCompletionForm service={fullServiceData} />

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><DollarSign className="h-5 w-5 text-primary"/>Rendición de Gastos</CardTitle>
                            <CardDescription>Añade gastos asociados a este servicio, como peajes o estacionamiento.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Button className="w-full" variant="outline" onClick={() => setIsExpenseDialogOpen(true)}>
                                Añadir Gasto
                            </Button>
                        </CardContent>
                    </Card>
                </div>
            </main>
            <ExpenseFormDialog 
                isOpen={isExpenseDialogOpen} 
                setIsOpen={setIsExpenseDialogOpen} 
                service={fullServiceData} 
            />
        </>
    );
}
