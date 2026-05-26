
'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { ArrowRight, Clock, Car, AlertTriangle, Phone, User, MessageSquare, Satellite, BarChart, Shield, FileText, LogOut, Plane, Wrench, Calendar, Flag, Navigation, Bell, MapPin, DollarSign, PlusCircle, Loader2 } from 'lucide-react';
import type { ServiceStatus, Driver, Service, Expense } from '@/lib/types';
import { format, startOfDay, isBefore, startOfMonth, endOfMonth } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams, useRouter } from 'next/navigation';
import { useFirestore, useDoc, useMemoFirebase, useUser, useAuth, useCollection } from '@/firebase';
import { collection, query, where, orderBy, doc, setDoc, serverTimestamp, GeoPoint } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@radix-ui/react-tabs';
import { signOut } from 'firebase/auth';
import { BotonRastrearVuelo } from '../components/flight-status-card';
import { Separator } from '@/components/ui/separator';
import CoordinatorDashboard from '../components/CoordinatorDashboard';
import { StatusBar } from '@/components/ui/status-bar';
import NotificationButton from '@/components/ui/NotificationButton';
import DriverNotificationCenter from '@/components/ui/DriverNotificationCenter';
import RendicionGastosDialog from '../components/RendicionGastosDialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';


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

function FullPageLoader() {
    return (
        <div className="flex flex-col h-screen">
            <header className="sticky top-0 z-10 bg-primary text-primary-foreground p-4 shadow-md">
                    <div className="container mx-auto max-w-2xl">
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <Skeleton className="h-12 w-12 rounded-full" />
                            <div className="space-y-1">
                                <Skeleton className="h-4 w-20" />
                                <Skeleton className="h-6 w-32" />
                            </div>
                        </div>
                        <Skeleton className="h-8 w-24" />
                    </div>
                </div>
            </header>
            <main className="flex-1 overflow-y-auto">
                <div className="container mx-auto max-w-2xl p-4 space-y-6">
                    <Skeleton className="h-48 w-full rounded-lg" />
                    <Skeleton className="h-48 w-full rounded-lg" />
                </div>
            </main>
        </div>
    )
}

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
    const [isRendicionOpen, setIsRendicionOpen] = useState(false);
    const watchIdRef = useRef<number | null>(null);

    // ARREGLO DE COORDINADORAS DE TAXI
    const coordinadorasTaxi = ["qTIQeKOi2VRF43A6tLCCOgRwZqW2", "4ZAUPI5obGerNmK0bqPAeq8BTSt1"];
    const isCoordinator = coordinadorasTaxi.includes(driverId);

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
        (firestore && !isUserLoadingAuth && user && driverId) ? doc(firestore, 'drivers', driverId) : null,
        [firestore, driverId, isUserLoadingAuth, user]
    );
    const { data: driver, isLoading: isLoadingDriver } = useDoc<Driver>(driverRef);

    const adminRoleRef = useMemoFirebase(() =>
        (firestore && !isUserLoadingAuth && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null,
        [firestore, user, isUserLoadingAuth]
    );
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = useMemo(() => !!adminRole, [adminRole]);

    const servicesQuery = useMemoFirebase(() => {
        if (!firestore || isUserLoadingAuth || !user?.uid) return null;
        
        return query(
            collection(firestore, 'services'), 
            where('driverId', '==', user.uid)
        );
    }, [firestore, user?.uid, isUserLoadingAuth]);
    const { data: allServices, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

    // Consulta de Gastos del Mes Actual
    const expensesQuery = useMemoFirebase(() => {
        if (!firestore || isUserLoadingAuth || !user || !driverId) return null;
        const start = startOfMonth(new Date());
        const end = endOfMonth(new Date());
        return query(
            collection(firestore, 'gastos'),
            where('conductorUid', '==', driverId),
            where('fechaRegistro', '>=', start),
            where('fechaRegistro', '<=', end),
            orderBy('fechaRegistro', 'desc')
        );
    }, [firestore, driverId, isUserLoadingAuth, user]);
    const { data: expenses, isLoading: isLoadingExpenses } = useCollection<any>(expensesQuery);

    const totalRendidoMes = useMemo(() => {
        if (!expenses) return 0;
        return expenses.reduce((acc, curr) => acc + (curr.monto || 0), 0);
    }, [expenses]);
    
    const isLoading = isLoadingDriver || isLoadingServices || isUserLoadingAuth || isLoadingRole || !isClient;

    const dynamicName = useMemo(() => {
        if (user?.displayName) return user.displayName.toUpperCase();
        if (user?.email) return user.email.split('@')[0].toUpperCase();
        return 'COORDINADOR';
    }, [user]);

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
        try {
            await signOut(auth);
            router.push('/login');
        } catch (error) {
            console.error("Error during sign out:", error);
            router.push('/login');
        }
    };
    
    if (isLoading) {
        return <FullPageLoader />
    }

    if (!driver && !isLoading) {
        return <div className="p-4 text-center">Conductor no encontrado o no tienes permiso para ver esta página.</div>
    }
    
    const displayAvatar = driver?.profilePictureUrl || user?.photoURL;
    const portalTitle = isAdmin ? `Agenda de ${dynamicName} (Vista Admin)` : 'Mis Servicios';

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
                const { status, clientName, clientPhone, scheduledStartTime, vehiclePlateNumber, vehicleManufacturerName, vehicleModelName, origin, destination } = service;
                const dateToFormat = isClient && scheduledStartTime ? safeGetDate(scheduledStartTime) : null;
                const isAirportService = service.serviceTypeName?.toUpperCase().includes('AEROPUERTO');
                
                return (
                <Card key={service.id} className={cn(
                    "overflow-hidden shadow-sm",
                    service.isAlert && "border-destructive/50 bg-destructive/10"
                )}>
                    <CardHeader className="p-4">
                        <div className="flex justify-between items-start">
                            <CardTitle className="text-lg font-bold text-primary">{service.serviceTypeName}</CardTitle>
                            <Badge variant={terminalStatuses.includes(status) ? 'default' : 'secondary'}>
                                <span className={`mr-2 h-2 w-2 rounded-full ${statusColors[status]}`}></span>
                                {status}
                            </Badge>
                        </div>
                        <CardDescription>ID: {service.prestacionIdentifier || service.id.substring(0, 7)}</CardDescription>
                    </CardHeader>
                    <CardContent className="p-4 pt-0 space-y-4">
                        
                        <div className="space-y-3 text-sm">
                            <div className="flex items-center gap-3">
                                <UserIcon className="h-4 w-4 text-muted-foreground" />
                                <span className="font-medium">{clientName}</span>
                            </div>
                            <div className="flex items-center gap-3">
                                <Car className="h-4 w-4 text-muted-foreground" />
                                <div className="flex flex-wrap items-center gap-1.5 font-medium">
                                    <span className="uppercase">{vehiclePlateNumber}</span>
                                    <span className="text-muted-foreground flex items-center gap-1.5 text-xs sm:text-sm font-normal">
                                        {[
                                            (vehicleManufacturerName || vehicleModelName) ? [vehicleManufacturerName, vehicleModelName].filter(Boolean).join(' ') : null,
                                            (service as any).vehicleColor || (service as any).color
                                        ].filter(Boolean).map((info, idx) => (
                                            <React.Fragment key={idx}>
                                                <span className="opacity-50">•</span>
                                                <span className="capitalize">{info}</span>
                                            </React.Fragment>
                                        ))}
                                    </span>
                                </div>
                            </div>
                            <div className="flex items-start gap-3">
                                <MapPin className="h-5 w-5 text-green-600 dark:text-green-500 mt-0.5 flex-shrink-0" />
                                <span className="font-medium">{origin || 'Origen no especificado'}</span>
                            </div>
                            <div className="flex items-start gap-3">
                                <Flag className="h-5 w-5 text-orange-600 dark:text-orange-500 mt-0.5 flex-shrink-0" />
                                <span className="font-medium">{destination || 'Destino no especificado'}</span>
                            </div>
                             <div className="flex items-center gap-3">
                                <UserIcon className="h-4 w-4 text-muted-foreground" />
                                <span className="font-medium">Conductor: {service.driverName || 'POR ASIGNAR'}</span>
                            </div>
                            <div className="flex items-center gap-3">
                                <Clock className="h-4 w-4 text-muted-foreground" />
                                <span>{isClient && dateToFormat ? format(dateToFormat, "d 'de' MMMM, HH:mm 'hrs.'", { locale: es }) : "..."}</span>
                            </div>
                            {isAirportService && service.flightNumber && (
                                <>
                                    <Separator />
                                    <div className="flex items-center gap-3 !mt-4">
                                        <Plane className="h-4 w-4 text-muted-foreground" />
                                        <div className="flex flex-col">
                                            <span className="text-sm text-muted-foreground">Vuelo</span>
                                            <span className="font-medium">{service.flightNumber}</span>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    </CardContent>

                    <CardFooter className="p-2 pt-0 flex-col items-stretch gap-2">
                         {isAirportService && service.flightNumber && (
                            <BotonRastrearVuelo flightNumber={service.flightNumber} />
                        )}
                        <Button className="h-12 text-base" asChild>
                            <Link href={`/driver/${service.driverId || driverId}/service/${service.id}`}>
                               {isPending ? 'Ir al servicio' : 'Ver Detalle'}
                               <ArrowRight className="ml-2 h-4 w-4" />
                            </Link>
                        </Button>
                        {isPending && (
                            <div className="grid grid-cols-3 gap-2">
                                <Button variant="outline" className="h-11" asChild>
                                    <a href={`tel:${clientPhone}`} onClick={(e) => { if (!clientPhone) e.preventDefault(); }}>
                                        <Phone className="mr-2 h-4 w-4"/> Llamar
                                    </a>
                                </Button>
                                <Button variant="outline" className="h-11" asChild>
                                    <a href={`https://wa.me/${clientPhone?.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (!clientPhone) e.preventDefault(); }}>
                                        <MessageSquare className="mr-2 h-4 w-4"/> WhatsApp
                                    </a>
                                </Button>
                                {origin ? (
                                    <Button variant="outline" className="h-11 text-cyan-600 border-cyan-200 hover:bg-cyan-50" asChild>
                                        <a href={`https://waze.com/ul?q=${encodeURIComponent(origin)}&navigate=yes`} target="_blank" rel="noopener noreferrer">
                                            <Navigation className="mr-2 h-4 w-4" /> Waze Origen
                                        </a>
                                    </Button>
                                ) : (
                                    <Button variant="outline" className="h-11" disabled>
                                        <Navigation className="mr-2 h-4 w-4" /> Waze Origen
                                    </Button>
                                )}
                            </div>
                        )}
                    </CardFooter>
                </Card>
            )})}
            </div>
        );
    }
    
    // --- START: Main Content Rendering ---
    const mainContent = (
      <div className={cn(isCoordinator ? "w-full max-w-none px-4 lg:px-8 xl:px-12 p-4 space-y-6" : "container mx-auto max-w-2xl p-4 space-y-6")}>
        <div className="flex justify-center items-center pt-4">
            <Image
                src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31"
                alt="YOTESALVO.CL Logo"
                width={250}
                height={66}
                priority
                className="dark:invert"
            />
        </div>
        {isAdmin && (
            <Button asChild variant="outline" className="w-full">
                <Link href="/admin">
                    <Shield className="mr-2 h-4 w-4" />
                    Volver al Portal de Administración
                </Link>
        </Button>
        )}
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card>
                <CardHeader className="p-4">
                    <CardTitle className="flex items-center gap-2 text-base"><BarChart className="h-5 w-5 text-primary" />Producción</CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                    <Button asChild className="w-full" size="sm">
                        <Link href={`/driver/${driverId}/production`}>
                            Ver Resumen
                            <ArrowRight className="ml-2 h-4 w-4" />
                        </Link>
                    </Button>
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="p-4">
                    <CardTitle className="flex items-center gap-2 text-base"><UserIcon className="h-5 w-5 text-primary" />Mis Datos</CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                    <Button asChild className="w-full" size="sm" variant="outline">
                        <Link href={`/driver/${driverId}/profile`}>
                            Actualizar
                            <ArrowRight className="ml-2 h-4 w-4" />
                        </Link>
                    </Button>
                </CardContent>
            </Card>
            <Card className="border-blue-200 bg-blue-50/50">
                <CardHeader className="p-4">
                    <CardTitle className="flex items-center gap-2 text-base"><DollarSign className="h-5 w-5 text-blue-600" />Gastos</CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                    <Button onClick={() => setIsRendicionOpen(true)} className="w-full bg-blue-600 hover:bg-blue-700" size="sm">
                        Rendir Gasto
                        <PlusCircle className="ml-2 h-4 w-4" />
                    </Button>
                </CardContent>
            </Card>
        </div>

        <section>
            <h2 className="text-xl font-semibold mb-4">{portalTitle}</h2>
            <Tabs defaultValue="pendientes" className="w-full">
                <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="pendientes" className="py-2 text-sm font-medium transition-all data-[state=active]:bg-background data-[state=active]:shadow-sm rounded-t-md">Servicios Pendientes</TabsTrigger>
                    <TabsTrigger value="finalizados" className="py-2 text-sm font-medium transition-all data-[state=active]:bg-background data-[state=active]:shadow-sm rounded-t-md">Servicios Finalizados</TabsTrigger>
                    <TabsTrigger value="gastos" className="py-2 text-sm font-medium transition-all data-[state=active]:bg-background data-[state=active]:shadow-sm rounded-t-md">Mis Gastos</TabsTrigger>
                </TabsList>
                <TabsContent value="pendientes" className="pt-4">
                    {renderServiceList(pendingServices, true)}
                </TabsContent>
                <TabsContent value="finalizados" className="pt-4">
                    {renderServiceList(completedServices, false)}
                </TabsContent>
                <TabsContent value="gastos" className="pt-4 space-y-4">
                    <Card className="bg-primary/5 border-primary/20">
                        <CardContent className="pt-6">
                            <div className="flex items-center justify-between">
                                <div className="space-y-1">
                                    <p className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Total Rendido este Mes</p>
                                    <p className="text-3xl font-black text-primary tabular-nums">
                                        {totalRendidoMes.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}
                                    </p>
                                </div>
                                <div className="p-3 bg-primary/10 rounded-full">
                                    <DollarSign className="h-8 w-8 text-primary" />
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-lg">Detalle de Gastos del Mes</CardTitle>
                        </CardHeader>
                        <CardContent className="p-0 sm:p-6">
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead className="w-24">Fecha</TableHead>
                                            <TableHead>Servicio</TableHead>
                                            <TableHead>Tipo</TableHead>
                                            <TableHead className="text-right">Monto</TableHead>
                                            <TableHead className="text-center">Estado</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {isLoadingExpenses ? (
                                            Array.from({ length: 3 }).map((_, i) => (
                                                <TableRow key={i}><TableCell colSpan={5}><Skeleton className="h-8 w-full" /></TableCell></TableRow>
                                            ))
                                        ) : expenses && expenses.length > 0 ? (
                                            expenses.map((expense: any) => (
                                                <TableRow key={expense.id}>
                                                    <TableCell className="text-xs">
                                                        {expense.fechaRegistro ? format(expense.fechaRegistro.toDate(), 'dd/MM/yy', { locale: es }) : '---'}
                                                    </TableCell>
                                                    <TableCell className="max-w-[150px] truncate text-[11px] font-medium" title={expense.servicioEtiqueta}>
                                                        {expense.servicioEtiqueta || 'Gasto General'}
                                                    </TableCell>
                                                    <TableCell className="text-xs uppercase font-bold text-muted-foreground">{expense.tipoGasto}</TableCell>
                                                    <TableCell className="text-right font-mono font-bold">
                                                        {expense.monto?.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}
                                                    </TableCell>
                                                    <TableCell className="text-center">
                                                        <Badge className={cn(
                                                            "text-[10px] font-black uppercase",
                                                            expense.estadoPago === 'pagado' ? "bg-green-100 text-green-700 border-green-200" : "bg-orange-100 text-orange-700 border-orange-200"
                                                        )}>
                                                            {expense.estadoPago || 'pendiente'}
                                                        </Badge>
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        ) : (
                                            <TableRow>
                                                <TableCell colSpan={5} className="h-32 text-center text-muted-foreground italic">
                                                    No has registrado gastos este mes.
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </section>

        <RendicionGastosDialog 
            isOpen={isRendicionOpen} 
            setIsOpen={setIsRendicionOpen} 
            driverId={driverId} 
        />
      </div>
    );
    
    if (isCoordinator) {
        return (
             <div className="flex flex-col min-h-screen">
                <header className="sticky top-0 z-10 bg-primary text-primary-foreground p-4 shadow-md">
                    <div className="w-full max-w-none px-4 lg:px-8 xl:px-12">
                        <div className="flex items-center justify-between gap-4">
                            <div className="flex items-center gap-4">
                                <Avatar className="h-12 w-12 border-2 border-primary-foreground/50">
                                    <AvatarImage src={displayAvatar} alt={dynamicName} />
                                    <AvatarFallback>{dynamicName ? dynamicName.substring(0,2).toUpperCase() : 'CO'}</AvatarFallback>
                                </Avatar>
                                <div>
                                    <p className="text-sm opacity-80">Bienvenida/o,</p>
                                    <h1 className="text-xl font-bold uppercase tracking-tight">{dynamicName}</h1>
                                </div>
                            </div>
                            <div className="flex items-center gap-4">
                                <StatusBar />
                                <DriverNotificationCenter />
                                <NotificationButton userId={user?.uid || ''} collectionName="drivers" />
                                <Button variant="ghost" size="icon" onClick={handleLogout} aria-label="Cerrar sesión">
                                    <LogOut className="h-5 w-5" />
                                </Button>
                            </div>
                        </div>
                    </div>
                </header>
                <main className="flex-1 overflow-y-auto">
                    <div className="w-full max-w-none px-4 lg:px-8 xl:px-12 p-4 space-y-6">
                        <CoordinatorDashboard coordinatorId={user?.uid || ''} />
                    </div>
                </main>
            </div>
        );
    }
    
    return (
        <div className="flex flex-col min-h-screen">
            <header className="sticky top-0 z-10 bg-primary text-primary-foreground p-4 shadow-md">
                 <div className={cn("container mx-auto", isCoordinator ? "max-w-none" : "max-w-2xl")}>
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <Avatar className="h-12 w-12 border-2 border-primary-foreground/50">
                                <AvatarImage src={displayAvatar} alt={dynamicName} />
                                <AvatarFallback>{dynamicName ? dynamicName.substring(0,2).toUpperCase() : 'CO'}</AvatarFallback>
                            </Avatar>
                            <div>
                                <p className="text-sm opacity-80">Bienvenida/o,</p>
                                <h1 className="text-xl font-bold uppercase tracking-tight">{dynamicName}</h1>
                            </div>
                        </div>
                        <div className="flex items-center gap-4">
                            <StatusBar />
                            <DriverNotificationCenter />
                            <NotificationButton userId={user?.uid || ''} collectionName="drivers" />
                            <Button variant="ghost" size="icon" onClick={handleLogout} aria-label="Cerrar sesión">
                                <LogOut className="h-5 w-5" />
                            </Button>
                        </div>
                    </div>
                 </div>
            </header>

            <main className="flex-1 overflow-y-auto">
                {mainContent}
            </main>
        </div>
    );
}

function UserIcon(props: any) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  )
}
