'use client';

import React, { useState, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import { format, startOfMonth, endOfMonth, subMonths, isWithinInterval, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

import type { Service, ServiceType } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Wrench, DollarSign } from 'lucide-react';


export default function WasherProductionPage() {
    const params = useParams();
    const washerId = params.washerId as string;
    const firestore = useFirestore();
    const { user, isUserLoading } = useUser();

    // State for the month filter, initialized to the current month
    const [selectedMonth, setSelectedMonth] = useState(startOfMonth(new Date()));

    // Generate options for the last 12 months
    const monthOptions = useMemo(() => {
        const options = [];
        let currentDate = new Date();
        for (let i = 0; i < 12; i++) {
            const monthStart = startOfMonth(currentDate);
            options.push({
                value: monthStart.toISOString(),
                label: format(monthStart, "MMMM yyyy", { locale: es }),
            });
            currentDate = subMonths(currentDate, 1);
        }
        return options;
    }, []);

    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const washServiceTypeId = useMemo(() => {
        if (!serviceTypes) return null;
        return serviceTypes.find(st => st.name.toUpperCase() === 'LAVADO')?.id;
    }, [serviceTypes]);

    // Fetch services that are completed for this washer
    const servicesQuery = useMemoFirebase(() =>
        (firestore && user && washerId && washServiceTypeId)
            ? query(
                collection(firestore, 'services'),
                where('driverId', '==', washerId),
                where('serviceTypeId', '==', washServiceTypeId),
                where('status', 'in', ['FINALIZADO', 'CERRADO'])
              )
            : null,
        [firestore, user, washerId, washServiceTypeId]
    );
    const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

    // Filter services based on the selected month
    const filteredServices = useMemo(() => {
        if (!services) return [];

        const monthStart = selectedMonth;
        const monthEnd = endOfMonth(selectedMonth);

        const sortedServices = [...services].sort((a, b) => parseISO(b.scheduledStartTime).getTime() - parseISO(a.scheduledStartTime).getTime());
        
        return sortedServices.filter(service => {
                const serviceDate = parseISO(service.scheduledStartTime);
                return isWithinInterval(serviceDate, { start: monthStart, end: monthEnd });
            });
    }, [services, selectedMonth]);

    // Calculate totals for the filtered services
    const productionTotals = useMemo(() => {
        const totalGanado = filteredServices.reduce((acc, service) => acc + (service.valorColaborador || 0), 0);
        return {
            totalServicios: filteredServices.length,
            totalGanado,
        };
    }, [filteredServices]);

    const isLoading = isUserLoading || isLoadingServices || isLoadingServiceTypes;

    return (
        <main className="p-4 flex flex-col gap-6 pb-20">
            <header className="flex items-center gap-4">
                <Button asChild variant="outline" size="icon" className="h-9 w-9">
                    <Link href={`/washer/${washerId}`}>
                        <ArrowLeft className="h-4 w-4" />
                        <span className="sr-only">Volver</span>
                    </Link>
                </Button>
                <div>
                    <h1 className="text-2xl font-bold">Mi Producción de Lavados</h1>
                    <p className="text-muted-foreground">Resumen de tus servicios completados.</p>
                </div>
            </header>

            <Card>
                <CardHeader>
                    <CardTitle>Filtro por Mes</CardTitle>
                </CardHeader>
                <CardContent>
                    <Select
                        value={selectedMonth.toISOString()}
                        onValueChange={(value) => setSelectedMonth(new Date(value))}
                    >
                        <SelectTrigger>
                            <SelectValue placeholder="Seleccionar mes..." />
                        </SelectTrigger>
                        <SelectContent>
                            {monthOptions.map(option => (
                                <SelectItem key={option.value} value={option.value}>
                                    {option.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </CardContent>
            </Card>

            <div className="grid grid-cols-2 gap-4">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Lavados Realizados</CardTitle>
                        <Wrench className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                        {isLoading ? <Skeleton className="h-8 w-16" /> : (
                            <div className="text-2xl font-bold">{productionTotals.totalServicios}</div>
                        )}
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Total Ganado</CardTitle>
                        <DollarSign className="h-4 w-4 text-muted-foreground" />
                    </CardHeader>
                    <CardContent>
                         {isLoading ? <Skeleton className="h-8 w-24" /> : (
                            <div className="text-2xl font-bold">
                                {productionTotals.totalGanado.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            <section className="space-y-4">
                <h2 className="text-xl font-semibold">Detalle de Lavados</h2>
                {isLoading ? (
                    <div className="space-y-4">
                        <Skeleton className="h-24 w-full" />
                        <Skeleton className="h-24 w-full" />
                        <Skeleton className="h-24 w-full" />
                    </div>
                ) : filteredServices.length > 0 ? (
                    <div className="space-y-4">
                        {filteredServices.map(service => (
                            <Card key={service.id}>
                                <CardHeader>
                                    <div className="flex justify-between items-start">
                                        <CardTitle className="text-base">{service.vehicleManufacturerName} {service.vehicleModelName}</CardTitle>
                                        <div className="text-lg font-bold text-primary">
                                            {(service.valorColaborador || 0).toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}
                                        </div>
                                    </div>
                                    <CardDescription>Patente: {service.vehiclePlateNumber}</CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-1 text-sm">
                                    <p className="font-medium">Cliente: {service.clientName}</p>
                                </CardContent>
                                <CardFooter className="text-xs text-muted-foreground pt-4">
                                    {format(parseISO(service.scheduledStartTime), "dd 'de' MMMM, yyyy", { locale: es })}
                                </CardFooter>
                            </Card>
                        ))}
                    </div>
                ) : (
                    <Card className="text-center p-8">
                        <p className="text-muted-foreground">No se encontraron lavados para el mes seleccionado.</p>
                    </Card>
                )}
            </section>

        </main>
    );
}
