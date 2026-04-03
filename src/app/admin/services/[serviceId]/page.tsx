'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useFirestore, useDoc, useCollection, useMemoFirebase } from '@/firebase';
import { doc, collection } from 'firebase/firestore';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams } from 'next/navigation';

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Skeleton } from '@/components/ui/skeleton';
import { ChevronLeft, History } from 'lucide-react';

import type { Service, Client, Driver, Vehicle, VehicleModel, VehicleManufacturer, ServiceType } from '@/lib/types';

// Define the raw types as they are in Firestore
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string; vehicleId: string; serviceTypeId: string; };
type RawVehicle = Omit<Vehicle, 'id' | 'model' | 'plateNumber'> & { id: string; modelId: string; plateNumber: string; };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer' > & { id: string; manufacturerId: string; };


export default function ServiceDetailsPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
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
    const fullServiceData = useMemo(() => {
        if (!service) return null;

        const client = clientMap.get(service.clientId);
        const driver = driverMap.get(service.driverId);
        const vehicleRaw = vehicleMap.get(service.vehicleId);
        const modelRaw = vehicleRaw ? modelMap.get(vehicleRaw.modelId) : undefined;
        const manufacturer = modelRaw ? manufacturerMap.get(modelRaw.manufacturerId) : undefined;
        const serviceType = serviceTypeMap.get(service.serviceTypeId);

        let vehicle: Vehicle | undefined;
        if (vehicleRaw && modelRaw && manufacturer) {
            const model: VehicleModel = { ...modelRaw, manufacturer };
            vehicle = { ...vehicleRaw, model } as Vehicle;
        }
        
        if (client && driver && serviceType) {
            return { ...service, client, driver, vehicle, serviceType };
        }
        return service;

    }, [service, clientMap, driverMap, vehicleMap, modelMap, manufacturerMap, serviceTypeMap]);

    if (isLoading) {
        return (
             <div className="flex flex-col gap-6">
                <header className="flex items-center gap-4">
                     <Button asChild variant="outline" size="icon" className="h-7 w-7">
                        <Link href="/admin/monitor">
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <h1 className="text-xl font-semibold md:text-2xl">Cargando Servicio...</h1>
                </header>
                <Card><CardContent className="pt-6"><Skeleton className="h-48 w-full" /></CardContent></Card>
                <Card><CardContent className="pt-6"><Skeleton className="h-24 w-full" /></CardContent></Card>
                <Card><CardContent className="pt-6"><Skeleton className="h-24 w-full" /></CardContent></Card>
            </div>
        )
    }

    if (!fullServiceData) {
        return <div className="p-4">Servicio no encontrado.</div>;
    }

    const {
        status,
        id,
        notes,
        client,
        vehicle,
        driver,
        serviceType,
        origin,
        destination,
        totalPrice,
        valorColaborador,
        contract,
    } = fullServiceData as any; // Use any to simplify access to potentially missing nested data

    const rentabilidad = (totalPrice || 0) - (valorColaborador || 0);
    const formattedDate = fullServiceData.scheduledStartTime ? format(new Date(fullServiceData.scheduledStartTime), 'yyyy-MM-dd') : '';
    const formattedTime = fullServiceData.scheduledStartTime ? format(new Date(fullServiceData.scheduledStartTime), 'HH:mm') : '';
    const nameParts = client?.name.split(' ') || [''];

    return (
        <div className="flex flex-col gap-6">
            <header className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <Button asChild variant="outline" size="icon" className="h-7 w-7">
                        <Link href="/admin/monitor">
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold md:text-2xl">Editor Servicio</h1>
                        <p className="text-sm text-muted-foreground">ID: {id}</p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" asChild>
                        <Link href="#log">
                            <History className="mr-2 h-4 w-4" />
                            Ver Bitácora
                        </Link>
                    </Button>
                    <Button disabled>Guardar Cambios</Button>
                </div>
            </header>

            {/* Datos Servicio */}
            <Card>
                <CardHeader>
                    <CardTitle>Datos Servicio</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="status">Estado</Label>
                            <Input id="status" value={status || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="billing-period">Periodo de facturación</Label>
                             <Input id="billing-period" value="Abril" readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="id">ID</Label>
                            <Input id="id" value={id} readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="client-service">Nº servicio cliente</Label>
                            <Input id="client-service" value={client?.company || ''} readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="date">Fecha</Label>
                            <Input id="date" type="date" value={formattedDate} readOnly/>
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="hour">Hora</Label>
                            <Input id="hour" value={formattedTime} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="company">Empresa</Label>
                             <Input id="company" value={client?.company || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="contract">Contrato</Label>
                            <Input id="contract" value={contract || ''} readOnly />
                        </div>
                         <div className="space-y-2 col-span-full">
                            <Label htmlFor="service-cause">Prestación</Label>
                            <Input id="service-cause" value={serviceType?.name || ''} readOnly />
                        </div>
                        <div className="space-y-2 col-span-full">
                            <Label htmlFor="start-location">Direccion Origen</Label>
                            <Input id="start-location" value={origin || ''} readOnly />
                        </div>
                        <div className="space-y-2 col-span-full">
                            <Label htmlFor="end-location">Direccion Destino</Label>
                            <Input id="end-location" value={destination || ''} readOnly />
                        </div>
                         <div className="space-y-2 col-span-full">
                            <Label htmlFor="observations">Observaciones</Label>
                            <Textarea id="observations" rows={4} value={notes || ''} readOnly />
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Cliente */}
            <Card>
                <CardHeader>
                    <CardTitle>Cliente</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="client-rut">RUT</Label>
                            <Input id="client-rut" value={client?.rut || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="client-name">Nombre</Label>
                            <Input id="client-name" value={nameParts[0]} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="client-lastname1">Primer Apellido</Label>
                            <Input id="client-lastname1" value={nameParts.slice(1, -1).join(' ')} readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="client-lastname2">Segundo Apellido</Label>
                            <Input id="client-lastname2" value={nameParts[nameParts.length - 1]} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="client-email">Email</Label>
                            <Input id="client-email" type="email" value={client?.email || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="client-phone">Teléfono</Label>
                            <Input id="client-phone" type="tel" value={client?.phone || ''} readOnly />
                        </div>
                    </div>
                </CardContent>
            </Card>
            
            {/* Vehículo */}
            <Card>
                <CardHeader>
                    <CardTitle>Vehículo</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="vehicle-plate">Patente</Label>
                            <Input id="vehicle-plate" value={vehicle?.plateNumber || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="vehicle-color">Color</Label>
                            <Input id="vehicle-color" value={vehicle?.color || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="vehicle-make">Marca</Label>
                             <Input id="vehicle-make" value={vehicle?.model?.manufacturer?.name || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="vehicle-model">Modelo</Label>
                            <Input id="vehicle-model" value={vehicle?.model?.name || ''} readOnly />
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Valores y Asignación */}
            <Card>
                <CardHeader>
                    <CardTitle>Valores y Asignación</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="driver-name">Colaborador</Label>
                            <Input id="driver-name" value={driver?.name || 'No asignado'} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="service-value">Valor</Label>
                            <Input id="service-value" value={totalPrice?.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' }) ?? '$0'} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="collaborator-value">Valor Colaborador</Label>
                            <Input id="collaborator-value" value={valorColaborador?.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' }) ?? '$0'} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="profitability">Rentabilidad</Label>
                            <Input id="profitability" value={rentabilidad.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })} readOnly />
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Bitácora */}
            <Card id="log">
                <CardHeader>
                    <CardTitle>Bitácora del Servicio</CardTitle>
                    <CardDescription>Historial de eventos y documentos de la prestación.</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="text-center text-muted-foreground py-8">
                        <p>La bitácora de este servicio está vacía.</p>
                        <p className="text-xs mt-2">Los eventos como la creación, asignación y finalización aparecerán aquí.</p>
                    </div>
                </CardContent>
            </Card>
        </div>
    )
}
