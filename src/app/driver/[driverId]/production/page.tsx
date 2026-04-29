
'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import { format, startOfMonth, endOfMonth, subMonths, isWithinInterval, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import type { Service } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Wrench, DollarSign, Calendar, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import TaxiProductionPage from '@/app/admin/taxi-production/page';

export default function DriverProductionPage() {
    const params = useParams();
    const driverId = params.driverId as string;
    
    // Hardcoded Coordinator UID for conditional rendering
    const COORDINATOR_UID = 'qTIQeKOi2VRF43A6tLCCOgRwZqW2';

    // --- Render correct view based on user role ---
    if (driverId === COORDINATOR_UID) {
        return <TaxiProductionPage />;
    }
    
    // --- Regular Driver Production View Logic ---
    console.log("Filtrando producción para el ID:", driverId);
    
    const firestore = useFirestore();
    const { user, isUserLoading } = useUser();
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
        (firestore && driverId)
            ? query(
                collection(firestore, 'services'),
                where('driverId', '==', driverId),
                where('status', 'in', ['FINALIZADO', 'CERRADO', 'FALLIDO'])
              )
            : null,
        [firestore, driverId]
    );
    const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

    const filteredServices = useMemo(() => {
        if (!services) return [];
        const monthStart = selectedMonth;
        const monthEnd = endOfMonth(selectedMonth);
        return services.filter(service => {
            const serviceDate = parseISO(service.scheduledStartTime);
            return isWithinInterval(serviceDate, { start: monthStart, end: monthEnd });
        });
    }, [services, selectedMonth]);

    const productionTotals = useMemo(() => {
        const totalGanado = filteredServices.reduce((acc, service) => acc + (service.valorColaborador || 0), 0);
        return {
            totalServicios: filteredServices.length,
            totalGanado,
        };
    }, [filteredServices]);

    const isLoading = isUserLoading || isLoadingServices;

    return (
        <main className="p-4 flex flex-col gap-6 pb-20">
            <header className="flex items-center gap-4">
                <Button asChild variant="outline" size="icon" className="h-9 w-9">
                    <Link href={`/driver/${driverId}`}>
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
                                <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </CardContent>
            </Card>

            <div className="grid grid-cols-2 gap-4">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Servicios Realizados</CardTitle>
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
                <h2 className="text-xl font-semibold">Detalle de Servicios</h2>
                {isLoading ? (
                    <div className="space-y-4">
                        <Skeleton className="h-24 w-full" />
                        <Skeleton className="h-24 w-full" />
                    </div>
                ) : filteredServices.length > 0 ? (
                    <div className="space-y-4">
                        {filteredServices.map(service => {
                            const isFailed = service.status === 'FALLIDO';
                            return (
                            <Card key={service.id}>
                                <CardHeader>
                                    <div className="flex justify-between items-start">
                                        <CardTitle className="text-base">{service.serviceTypeName}</CardTitle>
                                        <Badge variant={isFailed ? 'destructive' : 'secondary'}>
                                            {service.status}
                                        </Badge>
                                    </div>
                                    <CardDescription>Patente: {service.vehiclePlateNumber}</CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-1 text-sm">
                                    <p className="font-medium">Cliente: {service.clientName}</p>
                                    <p className="text-xs text-muted-foreground">
                                        {format(parseISO(service.scheduledStartTime), "dd 'de' MMMM, yyyy", { locale: es })}
                                    </p>
                                </CardContent>
                                <CardFooter className="flex justify-between items-center pt-4">
                                    <div className={cn("text-lg font-bold", isFailed ? 'text-destructive' : 'text-primary')}>
                                        {(service.valorColaborador || 0).toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}
                                    </div>
                                    <Button asChild variant="outline" size="sm">
                                        <Link href={`/driver/${driverId}/service/${service.id}`}>
                                            <FileText className="mr-2 h-4 w-4" />
                                            Ver Detalle
                                        </Link>
                                    </Button>
                                </CardFooter>
                            </Card>
                            )
                        })}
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
