'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ArrowRight, Clock, Car, AlertTriangle, User, Shield } from 'lucide-react';
import type { ServiceStatus, Driver, Service, ServiceType } from '@/lib/types';
import { format, startOfDay, isBefore } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams } from 'next/navigation';
import { useState, useEffect, useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useDoc, useUser } from '@/firebase';
import { collection, query, where, orderBy, doc } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { StatusBar } from '@/components/ui/status-bar';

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

const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

type FullService = Service & {
    isAlert: boolean;
};

const safeGetDate = (timestamp: any): Date | null => {
    if (!timestamp) return null;
    if (typeof timestamp.toDate === 'function') {
        return timestamp.toDate();
    }
    if (timestamp instanceof Date) {
        return timestamp;
    }
    const d = new Date(timestamp);
    if (!isNaN(d.getTime())) {
        return d;
    }
    return null;
};

export default function WasherDashboard() {
    const params = useParams();
    const washerId = params.washerId as string;
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();
    const [isClient, setIsClient] = useState(false);

    useEffect(() => {
        setIsClient(true);
    }, []);

    const adminRoleRef = useMemoFirebase(() =>
        (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null,
        [firestore, user]
    );
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = useMemo(() => !!adminRole, [adminRole]);

    const washerRef = useMemoFirebase(() => firestore && washerId ? doc(firestore, 'drivers', washerId) : null, [firestore, washerId]);
    const { data: washer, isLoading: isLoadingWasher } = useDoc<Driver>(washerRef);

    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);
    
    const washServiceTypeId = useMemo(() => {
        if (!serviceTypes) return null;
        return serviceTypes.find(st => st.name && st.name.trim().toUpperCase() === 'LAVADO')?.id || null;
    }, [serviceTypes]);

    const servicesQuery = useMemoFirebase(() => {
        if (!firestore || !user?.uid || washServiceTypeId === null) return null;
        
        return query(
            collection(firestore, 'services'),
            where('driverId', '==', user.uid),
            where('serviceTypeId', '==', washServiceTypeId),
            orderBy('scheduledStartTime', 'asc')
        );
    }, [firestore, user?.uid, washServiceTypeId]);
    const { data: allServices, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);
    
    const driversQuery = useMemoFirebase(() => {
        if (firestore && isAdmin) {
            return collection(firestore, 'drivers');
        }
        return null;
    }, [firestore, isAdmin]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const isLoading = isAuthLoading || isLoadingWasher || isLoadingServices || isLoadingRole || isLoadingServiceTypes || isLoadingDrivers;
    
    const washServices = useMemo(() => {
        if (!allServices) return [];
    
        const today = startOfDay(new Date());
    
        const allWashServices: FullService[] = allServices
            .filter(service => {
                const serviceDate = safeGetDate(service.scheduledStartTime);
                const isTerminal = terminalStatuses.includes(service.status);

                if (!serviceDate) {
                    if (!isTerminal && !service.driverId) return true; // Alert
                    return false;
                }
        
                const isAgenda = !isBefore(serviceDate, today) && !isTerminal;
                const isPastAlert = isBefore(serviceDate, today) && !isTerminal && !service.driverId;
        
                return isAgenda || isPastAlert;
            })
            .map(service => {
                 const serviceDate = safeGetDate(service.scheduledStartTime);
                 const isPastAlert = serviceDate && isBefore(serviceDate, today) && !terminalStatuses.includes(service.status) && !service.driverId;
                 return {
                     ...service,
                     isAlert: isPastAlert || !serviceDate
                 }
            });

        return allWashServices.sort((a, b) => {
            if (a.isAlert !== b.isAlert) return a.isAlert ? -1 : 1;
            const dateA = safeGetDate(a.scheduledStartTime) || new Date(0);
            const dateB = safeGetDate(b.scheduledStartTime) || new Date(0);
            return dateB.getTime() - dateA.getTime();
        });
    
    }, [allServices]);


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
    
    const loggedInUser = isAdmin ? (drivers?.find(d => d.id === user?.uid)) : washer;
    const displayName = loggedInUser?.name || `Colaborador #${washerId}`;
    const displayAvatar = loggedInUser?.profilePictureUrl;
    const displayRole = loggedInUser?.collaboratorType || (isAdmin ? 'VISOR ADMIN' : 'LAVADOR');
    const portalTitle = isAdmin ? 'Agenda de Lavados (Vista Admin)' : 'Mis Lavados Asignados';

    return (
        <main className="p-4 flex flex-col gap-6 pb-20">
            <div className="flex justify-center items-center my-4">
                <Image
                    src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31"
                    alt="YOTESALVO.CL Logo"
                    width={250}
                    height={66}
                    priority
                />
            </div>
             {isAdmin && (
                <Button asChild variant="outline">
                    <Link href="/admin">
                        <Shield className="mr-2 h-4 w-4" />
                        Volver al Portal de Administración
                    </Link>
                </Button>
            )}
            <header className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <Avatar className="h-16 w-16 border-2 border-primary">
                        <AvatarImage src={displayAvatar} alt={displayName} />
                        <AvatarFallback>{displayName.substring(0,2)}</AvatarFallback>
                    </Avatar>
                    <div>
                        <p className="text-muted-foreground">Bienvenido,</p>
                        <h1 className="text-2xl font-bold">{displayName}</h1>
                        <p className="text-sm font-semibold text-primary">ROL: {displayRole}</p>
                    </div>
                </div>
                <StatusBar />
            </header>

            <section>
                <h2 className="text-xl font-semibold mb-4">{portalTitle}</h2>
                {washServices.length > 0 ? (
                    <div className="space-y-4">
                    {washServices.map(service => (
                        <Link href={`/washer/${service.driverId || washerId}/service/${service.id}`} key={service.id} className="block group">
                            <Card className={cn(
                                "transition-all duration-300 ease-in-out hover:border-primary",
                                service.isAlert && "border-destructive/40 bg-destructive/5 hover:border-destructive"
                            )}>
                                <CardHeader>
                                    <div className="flex justify-between items-start">
                                        <CardTitle className="text-lg">{service.vehicleManufacturerName} {service.vehicleModelName}</CardTitle>
                                        <Badge variant={service.status === 'EN CURSO' ? 'secondary' : 'outline'}>
                                            <span className={`mr-2 h-2 w-2 rounded-full ${statusColors[service.status]}`}></span>
                                            {service.status}
                                        </Badge>
                                    </div>
                                    <p className="text-sm text-muted-foreground">Patente: {service.vehiclePlateNumber}</p>
                                </CardHeader>
                                <CardContent className="space-y-3 text-sm">
                                    {service.isAlert && (
                                        <div className="flex items-center gap-3 text-destructive font-medium">
                                            <AlertTriangle className="h-4 w-4" />
                                            <span>Servicio atrasado y sin asignar</span>
                                        </div>
                                    )}
                                    <div className="flex items-center gap-3">
                                        <Clock className="h-4 w-4 text-muted-foreground" />
                                        <span>{isClient && service.scheduledStartTime ? format(new Date(service.scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es }) : 'Cargando...'}</span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <User className="h-4 w-4 text-muted-foreground" />
                                        <span>Cliente: {service.clientName}</span>
                                    </div>
                                    {isAdmin && service.driverId && (
                                        <div className="flex items-center gap-3">
                                            <User className="h-4 w-4 text-muted-foreground" />
                                            <span>Asignado a: {service.driverName || 'POR ASIGNAR'}</span>
                                        </div>
                                    )}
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
                        <p className="text-muted-foreground">No se encontraron servicios de lavado para la vista actual.</p>
                    </Card>
                )}
            </section>
        </main>
    );
}
