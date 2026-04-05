'use client';

import Link from 'next/link';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ArrowRight, Clock, Car, AlertTriangle, User } from 'lucide-react';
import { ServiceStatus, Driver, Service, ServiceType } from '@/lib/types';
import { format, startOfDay, isBefore } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams } from 'next/navigation';
import { useState, useEffect, useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useDoc, useUser } from '@/firebase';
import { collection, query, where, orderBy, doc } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';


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
const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

export default function WasherDashboard() {
    const params = useParams();
    const washerId = params.washerId as string;
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();
    const [isClient, setIsClient] = useState(false);

    useEffect(() => {
        setIsClient(true);
    }, []);

    // Check for admin role
    const adminRoleRef = useMemoFirebase(
        () => (firestore && user) ? doc(firestore, 'roles_admin', user.uid) : null,
        [firestore, user]
    );
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = !!adminRole;

    // Data Fetching
    const washerRef = useMemoFirebase(() => firestore && washerId ? doc(firestore, 'drivers', washerId) : null, [firestore, washerId]);
    const { data: washer, isLoading: isLoadingWasher } = useDoc<Driver>(washerRef);

    const servicesQuery = useMemoFirebase(() => 
        firestore && user
            ? query(collection(firestore, 'services'), orderBy('scheduledStartTime', 'asc')) 
            : null, 
    [firestore, user]);
    
    const { data: allServices, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);
    
    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const isLoading = isAuthLoading || isLoadingWasher || isLoadingServices || isLoadingRole || isLoadingServiceTypes;
    
    const washServiceTypeId = useMemo(() => {
        if (!serviceTypes) return null;
        return serviceTypes.find(st => st.name.toUpperCase().trim() === 'LAVADO')?.id || null;
    }, [serviceTypes]);
    
    const processedServices = useMemo(() => {
        if (!allServices || !washServiceTypeId) return [];

        const today = startOfDay(new Date());
        
        let servicesToFilter: Service[];

        if (isAdmin) {
            // Admin sees all wash services
            servicesToFilter = allServices.filter(s => s.serviceTypeId === washServiceTypeId);
        } else {
            // Washer sees only their own active wash services
            servicesToFilter = allServices.filter(s => 
                s.driverId === washerId && 
                s.serviceTypeId === washServiceTypeId &&
                activeServiceStatuses.includes(s.status)
            );
        }

        return servicesToFilter.map(service => {
            const serviceDate = new Date(service.scheduledStartTime);
            const isOverdue = isBefore(serviceDate, today) && !terminalStatuses.includes(service.status);
            return { ...service, isOverdue };
        }).filter(service => {
            if (isAdmin) {
                const serviceDate = new Date(service.scheduledStartTime);
                // Admin sees future services AND past overdue services
                return !isBefore(serviceDate, today) || service.isOverdue;
            }
            // For non-admin, all their services are already pre-filtered to be active, so we show them all.
            return true; 
        }).sort((a, b) => new Date(a.scheduledStartTime).getTime() - new Date(b.scheduledStartTime).getTime());

    }, [allServices, washerId, isAdmin, washServiceTypeId]);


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

    if (!washer && !isAdmin) {
        return <div className="p-4 text-center">Perfil de lavador no encontrado.</div>
    }

    const displayName = washer?.name || `Colaborador #${washerId}`;
    const displayAvatar = washer?.profilePictureUrl;
    const displayRole = washer?.collaboratorType || (isAdmin ? 'VISOR ADMIN' : 'LAVADOR');

    return (
        <main className="p-4 flex flex-col gap-6 pb-20">
            <header className="flex items-center gap-4">
                <Avatar className="h-16 w-16 border-2 border-primary">
                    <AvatarImage src={displayAvatar} alt={displayName} />
                    <AvatarFallback>{displayName.substring(0,2)}</AvatarFallback>
                </Avatar>
                <div>
                    <p className="text-muted-foreground">Bienvenido,</p>
                    <h1 className="text-2xl font-bold">{displayName}</h1>
                    <p className="text-sm font-semibold text-primary">ROL: {displayRole}</p>
                </div>
            </header>

            <section>
                <h2 className="text-xl font-semibold mb-4">{isAdmin ? 'Agenda de Lavados (Vista Admin)' : 'Mi Agenda de Lavados'}</h2>
                {processedServices.length > 0 ? (
                    <div className="space-y-4">
                    {processedServices.map(service => (
                        <Link href={`/washer/${washerId}/service/${service.id}`} key={service.id} className="block group">
                            <Card className={cn(
                                "transition-all duration-300 ease-in-out hover:border-primary",
                                service.isOverdue && "border-destructive/40 bg-destructive/5 hover:border-destructive"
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
                                    {service.isOverdue && (
                                        <div className="flex items-center gap-3 text-destructive font-medium">
                                            <AlertTriangle className="h-4 w-4" />
                                            <span>Servicio Atrasado</span>
                                        </div>
                                    )}
                                    <div className="flex items-center gap-3">
                                        <Clock className="h-4 w-4 text-muted-foreground" />
                                        <span>{isClient && service.scheduledStartTime ? format(new Date(service.scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es }) : 'Cargando...'}</span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <Car className="h-4 w-4 text-muted-foreground" />
                                        <span>Cliente: {service.clientName}</span>
                                    </div>
                                    {isAdmin && (
                                        <div className="flex items-center gap-3">
                                            <User className="h-4 w-4 text-muted-foreground" />
                                            <span>Asignado a: {service.driverName}</span>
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
                        <p className="text-muted-foreground">No tienes lavados agendados.</p>
                    </Card>
                )}
            </section>
        </main>
    );
}
