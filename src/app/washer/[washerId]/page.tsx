'use client';

import Link from 'next/link';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ArrowRight, Clock, Car } from 'lucide-react';
import { ServiceStatus, Driver, Service, ServiceType } from '@/lib/types';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams } from 'next/navigation';
import { useState, useEffect, useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useDoc, useUser } from '@/firebase';
import { collection, query, where, orderBy, doc } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';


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

    // Fetch ALL services, just like the admin panel does. We will filter client-side.
    const servicesQuery = useMemoFirebase(() => 
        firestore && user
            ? query(collection(firestore, 'services'), orderBy('scheduledStartTime', 'asc')) 
            : null, 
    [firestore, user]);
    
    const { data: allServices, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);
    
    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const isLoading = isAuthLoading || isLoadingWasher || isLoadingServices || isLoadingRole || isLoadingServiceTypes;
    
    const serviceTypeMap = useMemo(() => {
        if (!serviceTypes) return new Map();
        return new Map(serviceTypes.map(st => [st.id, st]));
    }, [serviceTypes]);
    
    // Process services: filter for the specific washer and service type client-side
    const washerServices = useMemo(() => {
        if (!allServices || !washerId || serviceTypeMap.size === 0) return [];
        return allServices
            .filter(service => {
                const isCorrectDriver = service.driverId === washerId;
                
                const serviceType = serviceTypeMap.get(service.serviceTypeId);
                const isWashService = serviceType?.name.toUpperCase().trim() === 'LAVADO';

                if (!isCorrectDriver || !isWashService) {
                    return false;
                }

                // If the user is an admin, show all services for this washer, regardless of status.
                // Otherwise, only show active (non-terminal) services.
                if (isAdmin) {
                    return true;
                }
                
                return activeServiceStatuses.includes(service.status);
            });
    }, [allServices, washerId, isAdmin, serviceTypeMap]);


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

    // Only block if the washer profile is not found AND the user is not an admin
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
                <h2 className="text-xl font-semibold mb-4">Mi Agenda de Lavados</h2>
                {washerServices.length > 0 ? (
                    <div className="space-y-4">
                    {washerServices.map(service => (
                        <Link href={`/washer/${washerId}/service/${service.id}`} key={service.id} className="block group">
                            <Card className="transition-all duration-300 ease-in-out hover:border-primary">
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
                                    <div className="flex items-center gap-3">
                                        <Clock className="h-4 w-4 text-muted-foreground" />
                                        <span>{isClient && service.scheduledStartTime ? format(new Date(service.scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es }) : 'Cargando...'}</span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <Car className="h-4 w-4 text-muted-foreground" />
                                        <span>Cliente: {service.clientName}</span>
                                    </div>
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
