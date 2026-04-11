'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ArrowRight, Clock, MapPin, AlertTriangle, Phone, User, MessageSquare, Satellite, BarChart, Shield } from 'lucide-react';
import type { ServiceStatus, Driver, Service, ServiceType, Client, Vehicle, VehicleModel, VehicleManufacturer } from '@/lib/types';
import { format, startOfDay, isBefore } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams } from 'next/navigation';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, orderBy, doc, setDoc, serverTimestamp, GeoPoint } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { useEffect, useState, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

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

const safeGetDate = (timestamp: any): Date | null => {
    if (!timestamp) return null;
    // Check if it's a Firestore Timestamp
    if (typeof timestamp.toDate === 'function') {
        return timestamp.toDate();
    }
    // Check if it's already a Date object
    if (timestamp instanceof Date) {
        return timestamp;
    }
    // Try to parse from string or number
    const d = new Date(timestamp);
    // Check if the created date is valid
    if (!isNaN(d.getTime())) {
        return d;
    }
    return null;
};


// Full types for client-side join
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & {
    id: string;
    clientId: string;
    driverId: string;
    vehicleId: string;
    serviceTypeId: string;
};
type RawVehicle = Omit<Vehicle, 'id' | 'model' | 'plateNumber'> & { id: string, modelId: string, plateNumber: string };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer' > & { id: string; manufacturerId: string; };
type FullVehicle = Vehicle & { model: VehicleModel & { manufacturer: VehicleManufacturer }};
type FullService = RawService & {
    client: Client;
    driver: Driver | undefined;
    vehicle: FullVehicle;
    serviceType: ServiceType;
    isAlert: boolean;
};

export default function DriverDashboard() {
    const params = useParams();
    const driverId = params.driverId as string;
    const firestore = useFirestore();
    const { user, isUserLoading: isUserLoadingAuth } = useUser();
    const [isClient, setIsClient] = useState(false);

    const [isSharingLocation, setIsSharingLocation] = useState(false);
    const [locationError, setLocationError] = useState<string | null>(null);
    const watchIdRef = useRef<number | null>(null);

    useEffect(() => {
        setIsClient(true);
        // Clean up location watch on unmount
        return () => {
            if (watchIdRef.current !== null) {
                navigator.geolocation.clearWatch(watchIdRef.current);
            }
             if (firestore && driverId) {
                const locationRef = doc(firestore, 'driverLocations', driverId);
                setDoc(locationRef, { isActive: false }, { merge: true });
            }
        }
    }, [firestore, driverId]);

    const driverRef = useMemoFirebase(() => 
        firestore && driverId ? doc(firestore, 'drivers', driverId) : null,
        [firestore, driverId]
    );
    const { data: driver, isLoading: isLoadingDriver } = useDoc<Driver>(driverRef);

    // Fetch user profile to check for admin role
    const adminProfileQuery = useMemoFirebase(() =>
        (firestore && user?.email) ? query(collection(firestore, 'drivers'), where('email', '==', user.email)) : null,
        [firestore, user]
    );
    const { data: adminProfiles, isLoading: isLoadingRole } = useCollection<Driver>(adminProfileQuery);
    const isAdmin = useMemo(() => adminProfiles?.[0]?.collaboratorType === 'ADMINISTRADOR', [adminProfiles]);

    // Fetch all data for client-side join
    const servicesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'services'), orderBy('scheduledStartTime', 'asc')) : null, [firestore]);
    const { data: allServices, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);
    
    const clientsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'clients') : null, [firestore]);
    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    
    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const vehiclesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicles') : null, [firestore]);
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<RawVehicle>(vehiclesQuery);
    
    const modelsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleModels') : null, [firestore]);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    
    const manufacturersQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleManufacturers') : null, [firestore]);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);

    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const isLoading = isLoadingDriver || isLoadingServices || isUserLoadingAuth || isLoadingRole || isLoadingClients || isLoadingDrivers || isLoadingVehicles || isLoadingModels || isLoadingManufacturers || isLoadingServiceTypes;

    // Memoized maps for joining
    const clientMap = useMemo(() => new Map(clients?.map((c) => [c.id, c])), [clients]);
    const driverMap = useMemo(() => new Map(drivers?.map((d) => [d.id, d])), [drivers]);
    const serviceTypeMap = useMemo(() => new Map(serviceTypes?.map((st) => [st.id, st])), [serviceTypes]);
    const modelMap = useMemo(() => new Map(models?.map((m) => [m.id, m])), [models]);
    const manufacturerMap = useMemo(() => new Map(manufacturers?.map((m) => [m.id, m])), [manufacturers]);
    
    const resolvedVehiclesMap = useMemo(() => {
        const map = new Map<string, FullVehicle>();
        if (vehicles && modelMap.size > 0 && manufacturerMap.size > 0) {
            vehicles.forEach((vehicle) => {
                const model = modelMap.get(vehicle.modelId);
                const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;
                if (model && manufacturer) {
                    map.set(vehicle.id, { ...vehicle, model: { ...model, manufacturer } } as FullVehicle);
                }
            });
        }
        return map;
    }, [vehicles, modelMap, manufacturerMap]);

    const washServiceTypeId = useMemo(() => {
        if (!serviceTypes) return null;
        return serviceTypes.find(st => st.name.trim().toUpperCase() === 'LAVADO')?.id || null;
    }, [serviceTypes]);

    const processedServices = useMemo(() => {
        if (!allServices) return [];
        return allServices
            .map((service) => {
                const client = clientMap.get(service.clientId);
                const driver = driverMap.get(service.driverId);
                const vehicle = resolvedVehiclesMap.get(service.vehicleId);
                const serviceType = serviceTypeMap.get(service.serviceTypeId);
                if (client && vehicle && serviceType) {
                    return { ...service, client, driver, vehicle, serviceType, isAlert: false } as FullService;
                }
                return null;
            })
            .filter((s): s is FullService => s !== null);
    }, [allServices, clientMap, driverMap, resolvedVehiclesMap, serviceTypeMap]);
    
    const pendingServices = useMemo(() => {
        if (!processedServices || washServiceTypeId === null) return [];
    
        const driverServices = isAdmin 
            ? processedServices 
            : processedServices.filter(s => s.driverId === driverId);
    
        const pending = driverServices.filter(service => {
            if (service.serviceTypeId === washServiceTypeId) return false; // Exclude wash services
            return !terminalStatuses.includes(service.status);
        });
    
        // Add alert logic
        const today = startOfDay(new Date());
        pending.forEach(service => {
            const serviceDate = new Date(service.scheduledStartTime);
            const isOverdueUnassigned = isBefore(serviceDate, today) && !service.driver;
            if (isOverdueUnassigned) {
                service.isAlert = true;
            }
        });
    
        // Sort: alerts first, then by scheduled time
        return pending.sort((a, b) => {
            if (a.isAlert !== b.isAlert) return a.isAlert ? -1 : 1;
            return new Date(a.scheduledStartTime).getTime() - new Date(b.scheduledStartTime).getTime();
        });
    
    }, [processedServices, washServiceTypeId, isAdmin, driverId]);
    
    const completedServices = useMemo(() => {
        if (!processedServices || washServiceTypeId === null) return [];
    
        const driverServices = isAdmin 
            ? processedServices 
            : processedServices.filter(s => s.driverId === driverId);
    
        const completed = driverServices.filter(service => {
            if (service.serviceTypeId === washServiceTypeId) return false; // Exclude wash services
            return terminalStatuses.includes(service.status);
        });
    
        // Sort by end time descending
        return completed.sort((a, b) => {
            const dateA = safeGetDate(a.actualEndTime) || safeGetDate(a.scheduledStartTime) || new Date(0);
            const dateB = safeGetDate(b.actualEndTime) || safeGetDate(b.scheduledStartTime) || new Date(0);
            return dateB.getTime() - dateA.getTime();
        });
    }, [processedServices, washServiceTypeId, isAdmin, driverId]);

     const handleLocationSharingChange = (checked: boolean) => {
        if (checked) {
            if (!navigator.geolocation) {
                setLocationError("Geolocalización no es soportada por este navegador.");
                return;
            }

            const options = {
                enableHighAccuracy: true,
                timeout: 10000,
                maximumAge: 0,
            };

            watchIdRef.current = navigator.geolocation.watchPosition(
                async (position) => {
                    const { latitude, longitude } = position.coords;
                    if (firestore && driverId) {
                        const locationRef = doc(firestore, 'driverLocations', driverId);
                        await setDoc(locationRef, {
                            id: driverId,
                            location: new GeoPoint(latitude, longitude),
                            timestamp: serverTimestamp(),
                            isActive: true,
                        });
                    }
                },
                (error) => {
                    if (error.code === error.PERMISSION_DENIED) {
                        setLocationError("Permiso de ubicación denegado. Por favor, habilítalo en la configuración de tu navegador.");
                    } else {
                        setLocationError(`Error de ubicación: ${error.message}`);
                    }
                    setIsSharingLocation(false);
                },
                options
            );
            setIsSharingLocation(true);
            setLocationError(null);
        } else {
            if (watchIdRef.current !== null) {
                navigator.geolocation.clearWatch(watchIdRef.current);
                watchIdRef.current = null;
            }
            if (firestore && driverId) {
                const locationRef = doc(firestore, 'driverLocations', driverId);
                setDoc(locationRef, { isActive: false }, { merge: true });
            }
            setIsSharingLocation(false);
        }
    };
    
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

    const loggedInUserForHeader = adminProfiles?.[0] || driver;
    const displayName = loggedInUserForHeader?.name || 'Conductor';
    const displayAvatar = loggedInUserForHeader?.profilePictureUrl;
    
    if (!driver && !isLoading && !isAdmin) {
        return <div className="p-4 text-center">Conductor no encontrado o no tienes permiso para ver esta página.</div>
    }

    const portalTitle = isAdmin ? 'Agenda de Conductores (Vista Admin)' : 'Mis Servicios';

    const renderServiceList = (services: FullService[], isPending: boolean) => {
        if (services.length === 0) {
            return (
                <Card className="text-center p-8">
                    <p className="text-muted-foreground">No se encontraron servicios en esta categoría.</p>
                </Card>
            );
        }
        return (
            <div className="space-y-4">
            {services.map(service => {
                const { status, serviceTypeName } = service; // Destructure to ensure correct scope
                const dateToFormat = isPending
                    ? safeGetDate(service.scheduledStartTime)
                    : (safeGetDate(service.actualEndTime) || safeGetDate(service.scheduledStartTime));

                return (
                <Link href={`/driver/${service.driverId || driverId}/service/${service.id}`} key={service.id} className="block group">
                    <Card className={cn("transition-all duration-300 ease-in-out hover:border-primary hover:shadow-lg", service.isAlert && "border-destructive/40 bg-destructive/5 hover:border-destructive")}>
                        <CardHeader>
                            <div className="flex justify-between items-start gap-2">
                                <CardTitle className="text-lg">{serviceTypeName}</CardTitle>
                                <Badge variant={terminalStatuses.includes(status) ? 'default' : 'secondary'}>
                                    <span className={`mr-2 h-2 w-2 rounded-full ${statusColors[status]}`}></span>
                                    {status}
                                </Badge>
                            </div>
                            {service.isAlert && (
                                <div className="flex items-center gap-2 text-destructive font-medium pt-2">
                                    <AlertTriangle className="h-4 w-4" />
                                    <span className="text-xs">Servicio atrasado y sin asignar</span>
                                </div>
                            )}
                        </CardHeader>
                        <CardContent className="space-y-4 text-sm">
                            <div className="flex items-start gap-4">
                                <User className="h-4 w-4 text-muted-foreground mt-1 flex-shrink-0" />
                                <div className="flex-grow">
                                    <p className="font-semibold">{service.client.name}</p>
                                    {isPending && service.client.phone && (
                                        <div className="flex items-center justify-between text-muted-foreground">
                                            <span>{service.client.phone}</span>
                                            <div className="flex items-center">
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-8 w-8"
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        window.location.href = `tel:${service.client.phone}`;
                                                    }}
                                                >
                                                    <Phone className="h-4 w-4" />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-8 w-8"
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        window.open(`https://wa.me/${service.client.phone!.replace(/\D/g, '')}`, '_blank', 'noopener,noreferrer');
                                                    }}
                                                >
                                                    <MessageSquare className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="flex items-start gap-4">
                                <MapPin className="h-4 w-4 text-muted-foreground mt-1 flex-shrink-0" />
                                <div>
                                    <p className="text-muted-foreground">Desde</p>
                                    <p className="font-semibold">{service.origin}</p>
                                </div>
                            </div>
                            
                            <div className="flex items-start gap-4">
                                <Clock className="h-4 w-4 text-muted-foreground mt-1 flex-shrink-0" />
                                <div>
                                    <p className="text-muted-foreground">{isPending ? "Hora" : "Finalizado"}</p>
                                    <p className="font-semibold">{isClient && dateToFormat ? format(dateToFormat, "d 'de' MMMM, HH:mm 'hrs'", { locale: es }) : "..."}</p>
                                </div>
                            </div>
                        </CardContent>
                         <CardFooter className="text-sm text-primary font-semibold flex justify-end items-center">
                            {isPending ? 'Ir al servicio' : 'Ver Detalle'} <ArrowRight className="h-4 w-4 ml-2 transition-transform group-hover:translate-x-1" />
                         </CardFooter>
                    </Card>
                </Link>
            )})}
            </div>
        );
    }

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
            <header className="flex items-center gap-4">
                <Avatar className="h-16 w-16 border-2 border-primary">
                    <AvatarImage src={displayAvatar} alt={displayName} />
                    <AvatarFallback>{displayName ? displayName.substring(0,2).toUpperCase() : 'Co'}</AvatarFallback>
                </Avatar>
                <div>
                    <p className="text-muted-foreground">Bienvenido,</p>
                    <h1 className="text-2xl font-bold">{displayName} {loggedInUserForHeader?.lastName1}</h1>
                </div>
            </header>

            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2"><Satellite className="h-5 w-5 text-primary" />Estado</CardTitle>
                    <CardDescription>Activa para compartir tu ubicación en tiempo real con el administrador.</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="flex items-center space-x-3">
                        <Switch
                            id="location-sharing"
                            checked={isSharingLocation}
                            onCheckedChange={handleLocationSharingChange}
                        />
                        <Label htmlFor="location-sharing" className="text-sm">
                            {isSharingLocation ? 'Compartiendo ubicación' : 'Ubicación desactivada'}
                        </Label>
                    </div>
                    {locationError && <p className="text-sm font-medium text-destructive mt-2">{locationError}</p>}
                </CardContent>
            </Card>

            <div className="grid grid-cols-2 gap-4">
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base"><BarChart className="h-5 w-5 text-primary" />Producción</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <Button asChild className="w-full">
                            <Link href={`/driver/${driverId}/production`}>
                                Ver Resumen
                                <ArrowRight className="ml-2 h-4 w-4" />
                            </Link>
                        </Button>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base"><User className="h-5 w-5 text-primary" />Mis Datos</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <Button asChild className="w-full">
                            <Link href={`/driver/${driverId}/profile`}>
                                Actualizar
                                <ArrowRight className="ml-2 h-4 w-4" />
                            </Link>
                        </Button>
                    </CardContent>
                </Card>
            </div>

            <section>
                <h2 className="text-xl font-semibold mb-4">{portalTitle}</h2>
                <Tabs defaultValue="pendientes" className="w-full">
                    <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="pendientes">Servicios Pendientes</TabsTrigger>
                        <TabsTrigger value="finalizados">Servicios Finalizados</TabsTrigger>
                    </TabsList>
                    <TabsContent value="pendientes" className="pt-4">
                        {renderServiceList(pendingServices, true)}
                    </TabsContent>
                    <TabsContent value="finalizados" className="pt-4">
                        {renderServiceList(completedServices, false)}
                    </TabsContent>
                </Tabs>
            </section>
        </main>
    );
}
