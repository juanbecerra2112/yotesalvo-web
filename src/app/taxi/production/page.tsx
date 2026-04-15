'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import { format, startOfMonth, endOfMonth, subMonths, isWithinInterval, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

import { useTaxiAuth } from '../layout';
import type { Service, ServiceStatus } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Calendar, Wrench } from 'lucide-react';

export default function TaxiProductionPage() {
    const { movilId } = useTaxiAuth();
    const firestore = useFirestore();

    const [selectedMonth, setSelectedMonth] = useState(startOfMonth(new Date()));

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

    const servicesQuery = useMemoFirebase(() =>
        (firestore && movilId)
            ? query(
                collection(firestore, 'services'),
                where('assignedMovilId', '==', movilId),
                where('status', 'in', ['FINALIZADO', 'CERRADO'])
              )
            : null,
        [firestore, movilId]
    );
    const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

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

    const totalServicios = filteredServices.length;
    const isLoading = isLoadingServices;

    return (
        <main className="p-4 flex flex-col gap-6 pb-20">
            <header className="flex items-center gap-4">
                <Button asChild variant="outline" size="icon" className="h-9 w-9">
                    <Link href="/taxi">
                        <ArrowLeft className="h-4 w-4" />
                        <span className="sr-only">Volver</span>
                    </Link>
                </Button>
                <div>
                    <h1 className="text-2xl font-bold">Mi Producción</h1>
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

            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Servicios Realizados</CardTitle>
                    <Wrench className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                    {isLoading ? <Skeleton className="h-8 w-16" /> : (
                        <div className="text-2xl font-bold">{totalServicios}</div>
                    )}
                </CardContent>
            </Card>

            <section className="space-y-4">
                <h2 className="text-xl font-semibold">Detalle de Servicios</h2>
                {isLoading ? (
                    <div className="space-y-4">
                        <Skeleton className="h-24 w-full" />
                        <Skeleton className="h-24 w-full" />
                    </div>
                ) : filteredServices.length > 0 ? (
                    <div className="space-y-4">
                        {filteredServices.map(service => (
                            <Card key={service.id}>
                                <CardHeader>
                                    <CardTitle className="text-base">{service.serviceTypeName}</CardTitle>
                                    <CardDescription>ID: {service.prestacionIdentifier || service.id.substring(0, 7)}</CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-1 text-sm">
                                    <p className="font-medium">{service.clientName}</p>
                                    <p className="text-muted-foreground">{service.vehiclePlateNumber} - {service.vehicleManufacturerName} {service.vehicleModelName}</p>
                                </CardContent>
                                <CardFooter className="text-xs text-muted-foreground pt-4">
                                    {format(parseISO(service.scheduledStartTime), "dd 'de' MMMM, yyyy", { locale: es })}
                                </CardFooter>
                            </Card>
                        ))}
                    </div>
                ) : (
                    <Card className="text-center p-8">
                        <p className="text-muted-foreground">No se encontraron servicios para el mes seleccionado.</p>
                    </Card>
                )}
            </section>
        </main>
    );
}