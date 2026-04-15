'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ArrowRight, Clock, MapPin, AlertTriangle, Phone, User, MessageSquare, Satellite, BarChart, Shield, FileText, Car, LogOut, Plane } from 'lucide-react';
import type { ServiceStatus, Driver, Service, ServiceType } from '@/lib/types';
import { format, startOfDay, isBefore } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams, useRouter } from 'next/navigation';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser, useAuth } from '@/firebase';
import { collection, query, where, orderBy, doc, setDoc, serverTimestamp, GeoPoint } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { useEffect, useState, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { signOut } from 'firebase/auth';
import { BotonRastrearVuelo } from '../components/flight-status-card';
import { Separator } from '@/components/ui/separator';
import CoordinatorDashboard from '../components/CoordinatorDashboard';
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

type FullService = Service & {
    isAlert: boolean;
};

export default function DriverDashboard() {
    const params = useParams();
    const driverId = params.driverId as string;
    const firestore = useFirestore();
    const auth = useAuth();
    const router = useRouter();
    const { user, isUserLoading: isUserLoadingAuth } = useUser();
    const [isClient, setIsClient] = useState(false);

    const [isSharingLocation, setIsSharingLocation] = useState(false);
    const [locationError, setLocationError] = useState<string | null>(null);
    const watchIdRef = useRef<number | null>(null);

    // Hardcoded Coordinator UID
    const COORDINATOR_UID = 'qTIQeKOi2VRF43A6tLCCOgRwZqW2';

    useEffect(() => {
        setIsClient(true);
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

    const adminRoleRef = useMemoFirebase(() =>
        (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null,
        [firestore, user]
    );
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = useMemo(() => !!adminRole, [adminRole]);

    const servicesQuery = useMemoFirebase(() => {
        if (!firestore || !user?.uid) return null;
        
        return query(
            collection(firestore, 'services'), 
            where('driverId', '==', user.uid)
        );
    }, [firestore, user?.uid]);
    const { data: allServices, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);
    
    const isLoading = isLoadingDriver || isLoadingServices || isUserLoadingAuth || isLoadingRole;

    const pendingServices = useMemo(() => {
        if (!allServices) return [];
        
        const pending: FullService[] = allServices
            .filter(service => {
                return !terminalStatuses.includes(service.status);
            })
            .map(service => {
                const serviceDate = safeGetDate(service.scheduledStartTime);
                let isAlert = false;
                if (!serviceDate) {
                    isAlert = true;
                } else {
                    const today = startOfDay(new Date());
                    const isOverdueUnassigned = isBefore(serviceDate, today) && !service.driverId;
                    if (isOverdueUnassigned) {
                        isAlert = true;
                    }
                }
                return { ...service, isAlert } as FullService;
            })
            .sort((a, b) => {
                if (a.isAlert !== b.isAlert) return a.isAlert ? -1 : 1;
                const dateA = safeGetDate(a.scheduledStartTime) || new Date(0);
                const dateB = safeGetDate(b.scheduledStartTime) || new Date(0);
                return dateA.getTime() - dateB.getTime();
            });
    
        return pending;
    
    }, [allServices]);
    
    const completedServices = useMemo(() => {
        if (!allServices) return [];
    
        const completed: FullService[] = allServices
            .filter(service => {
                return terminalStatuses.includes(service.status);
            })
             .map(service => {
                return { ...service, isAlert: false } as FullService;
             });
    
        return completed.sort((a, b) => {
            const dateA = safeGetDate(a.actualEndTime) || safeGetDate(a.scheduledStartTime) || new Date(0);
            const dateB = safeGetDate(b.actualEndTime) || safeGetDate(b.scheduledStartTime) || new Date(0);
            return dateB.getTime() - dateA.getTime();
        });
    }, [allServices]);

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

    const handleLogout = async () => {
        await signOut(auth);
        router.push('/login');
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

    if (!driver && !isLoading) {
        return <div className="p-4 text-center">Conductor no encontrado o no tienes permiso para ver esta página.</div>
    }
    
    // Conditional rendering for the coordinator
    if (user?.uid === COORDINATOR_UID) {
        return <CoordinatorDashboard coordinatorId={user.uid} />;
    }

    const displayName = driver?.name || 'Conductor';
    const displayAvatar = driver?.profilePictureUrl;
    
    const portalTitle = isAdmin ? `Agenda de ${displayName} (Vista Admin)` : 'Mis Servicios';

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
                const { status, serviceTypeName, prestacionIdentifier, flightNumber, origin, destination } = service;
                const isAirportService = serviceTypeName?.toUpperCase().includes('AEROPUERTO');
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
                                    <span className={`mr-2 h-2 w-2 rounded-full ${statusColors[service.status]}`}></span>
                                    {service.status}
                                </Badge>
                            </div>
                            {isAirportService && flightNumber && <CardDescription>Vuelo: {flightNumber}</CardDescription>}
                            {service.isAlert && (
                                <div className="flex items-center gap-2 text-destructive font-medium pt-2">
                                    <AlertTriangle className="h-4 w-4" />
                                    <span className="text-xs">Servicio atrasado y sin asignar</span>
                                </div>
                            )}
                        </CardHeader>
                        <CardContent className="space-y-4 text-sm">
                             {prestacionIdentifier && (
                                <div className="flex items-start gap-4">
                                    <FileText className="h-4 w-4 text-muted-foreground mt-1 flex-shrink-0" />
                                    <div>
                                        <p className="text-muted-foreground">ID Prestación</p>
                                        <p className="font-semibold">{prestacionIdentifier}</p>
                                    </div>
                                </div>
                            )}
                            <div className="flex items-start gap-4">
                                <User className="h-4 w-4 text-muted-foreground mt-1 flex-shrink-0" />
                                <div className="flex-grow">
                                    <p className="text-muted-foreground">Cliente</p>
                                    <p className="font-semibold">{service.clientName}</p>
                                    {isPending && (
                                        <div className="flex items-center justify-between text-muted-foreground mt-2">
                                            <span>{service.clientPhone || 'Sin teléfono'}</span>
                                            <div className="flex items-center gap-1">
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-9 w-9 bg-sky-100 text-sky-700 hover:bg-sky-200 hover:text-sky-800 disabled:bg-gray-100 disabled:text-gray-400"
                                                    disabled={!service.clientPhone}
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        window.location.href = `tel:${service.clientPhone}`;
                                                    }}
                                                >
                                                    <Phone className="h-5 w-5" />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-9 w-9 bg-teal-100 text-teal-700 hover:bg-teal-200 hover:text-teal-800 disabled:bg-gray-100 disabled:text-gray-400"
                                                    disabled={!service.clientPhone}
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        window.open(`https://wa.me/${service.clientPhone!.replace(/\D/g, '')}`, '_blank', 'noopener,noreferrer');
                                                    }}
                                                >
                                                        <svg
                                                        className="h-5 w-5"
                                                        fill="currentColor"
                                                        viewBox="0 0 24 24"
                                                        xmlns="http://www.w3.org/2000/svg"
                                                    >
                                                        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.048-.67.15-.197.198-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.099-.198.05-.371-.025-.52l-.968-2.323c-.222-.511-.445-.588-.644-.588-.197 0-.42.025-.618.025-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871-.118.571-.355 1.758-2.16 2.006-2.864.248-.704.248-1.289.173-1.414-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.89 9.89 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c0-5.455 4.436-9.891 9.891-9.891 2.72 0 5.291 1.056 7.243 2.996s2.996 4.522 2.996 7.243-1.056 5.291-2.996 7.243a9.87 9.87 0 0 1-7.243 2.996zm0-18c-4.411 0-8 3.589-8 8s3.589 8 8 8 8-3.589 8-8-3.589-8-8-8z"/>
                                                    </svg>
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                            
                             <div className="flex items-start gap-4">
                                <Car className="h-4 w-4 text-muted-foreground mt-1 flex-shrink-0" />
                                <div>
                                    <p className="text-muted-foreground">Vehículo</p>
                                    <p className="font-semibold">{service.vehiclePlateNumber} - {service.vehicleManufacturerName} {service.vehicleModelName}</p>
                                </div>
                            </div>

                            <div className="flex items-start gap-4">
                                <User className="h-4 w-4 text-muted-foreground mt-1 flex-shrink-0" />
                                <div>
                                    <p className="text-muted-foreground">Conductor</p>
                                    <p className="font-semibold">{service.driverName || 'POR ASIGNAR'}</p>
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
                             {isAirportService && flightNumber && isPending && (
                                <BotonRastrearVuelo flightNumber={flightNumber} />
                            )}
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
            <header className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <Avatar className="h-16 w-16 border-2 border-primary">
                        <AvatarImage src={displayAvatar} alt={displayName} />
                        <AvatarFallback>{displayName ? displayName.substring(0,2).toUpperCase() : 'Co'}</AvatarFallback>
                    </Avatar>
                    <div>
                        <p className="text-muted-foreground">Bienvenido,</p>
                        <h1 className="text-2xl font-bold">{displayName} {driver?.lastName1}</h1>
                    </div>
                </div>
                <div className="flex items-center gap-4">
                    <StatusBar />
                    <Button variant="outline" size="icon" onClick={handleLogout} aria-label="Cerrar sesión">
                        <LogOut className="h-5 w-5" />
                    </Button>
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

    