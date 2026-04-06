'use client';

import Link from 'next/link';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ArrowRight, Clock, MapPin } from 'lucide-react';
import type { Service, ServiceStatus, Driver } from '@/lib/types';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams } from 'next/navigation';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, orderBy, doc }from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { useEffect, useState } from 'react';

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

    const servicesQuery = useMemoFirebase(() => 
        firestore && driverId ? query(
            collection(firestore, 'services'),
            where('driverId', '==', driverId),
            where('status', 'in', activeServiceStatuses),
            orderBy('scheduledStartTime', 'asc')
        ) : null,
        [firestore, driverId]
    );

    const { data: driverServices, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

    const isLoading = isLoadingDriver || isLoadingServices || isUserLoadingAuth;
    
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
                <h2 className="text-xl font-semibold mb-4">Mis Servicios Asignados</h2>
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
                        <p className="text-muted-foreground">No tienes servicios pendientes.</p>
                    </Card>
                )}
            </section>
        </main>
    );
}
