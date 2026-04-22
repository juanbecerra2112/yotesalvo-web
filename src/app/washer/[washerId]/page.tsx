'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ArrowRight, Clock, Car, AlertTriangle, User, Shield, LogOut, Loader2, BarChart } from 'lucide-react';
import type { ServiceStatus, Driver, Service, ServiceType } from '@/lib/types';
import { format, startOfDay, isBefore, isDate } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams, useRouter } from 'next/navigation';
import { useState, useEffect, useMemo, useRef, ChangeEvent } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useDoc, useUser, useAuth, useStorage } from '@/firebase';
import { collection, query, where, orderBy, doc, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { signOut } from 'firebase/auth';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { StatusBar } from '@/components/ui/status-bar';
import { useToast } from '@/hooks/use-toast';
import { resizeImage } from '@/lib/image-utils';
import CoordinatorDashboard from '../../driver/components/CoordinatorDashboard';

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
    if (isDate(d) && !isNaN(d.getTime())) {
        return d;
    }
    return null;
};

export default function WasherDashboard() {
    const params = useParams();
    const washerId = params.washerId as string;
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();
    const auth = useAuth();
    const storage = useStorage();
    const router = useRouter();
    const { toast } = useToast();
    
    const [isClient, setIsClient] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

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

        const now = new Date();
    
        return allServices
            .filter(service => !terminalStatuses.includes(service.status))
            .map(service => {
                const serviceDate = safeGetDate(service.scheduledStartTime);
                const isOverdue = serviceDate ? isBefore(serviceDate, now) : false;
                return {
                    ...service,
                    isAlert: isOverdue || !serviceDate,
                };
            })
            .sort((a, b) => {
                if (a.isAlert && !b.isAlert) return -1;
                if (!a.isAlert && b.isAlert) return 1;
                const dateA = safeGetDate(a.scheduledStartTime) || new Date(0);
                const dateB = safeGetDate(b.scheduledStartTime) || new Date(0);
                return dateA.getTime() - dateB.getTime();
            });
    }, [allServices]);
    
    const handleAvatarClick = () => fileInputRef.current?.click();

    const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file || !user) return;
        setIsUploading(true);
        try {
            const resizedFile = await resizeImage(file);
            const filePath = `drivers/${user.uid}/profile_photo.jpg`;
            const fileRef = ref(storage, filePath);
            await uploadBytes(fileRef, resizedFile);
            const photoURL = await getDownloadURL(fileRef);
            await updateDoc(doc(firestore, 'drivers', user.uid), { profilePictureUrl: photoURL });
            toast({ title: 'Foto de perfil actualizada.' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: 'No se pudo subir la imagen.' });
            console.error("Avatar upload error:", error);
        } finally {
            setIsUploading(false);
        }
    };
    
     const handleLogout = async () => {
        try {
            await signOut(auth);
            router.push('/login');
        } catch (error) {
            console.error("Error during sign out:", error);
        }
    };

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
    
    if (washerId === 'qTIQeKOi2VRF43A6tLCCOgRwZqW2') {
        return <CoordinatorDashboard coordinatorId={washerId} />;
    }
    
    const loggedInUser = isAdmin ? (drivers?.find(d => d.id === user?.uid)) : washer;
    const displayName = loggedInUser?.name || `Colaborador #${washerId}`;
    const displayAvatar = loggedInUser?.profilePictureUrl;
    const portalTitle = isAdmin ? 'Agenda de Lavados (Vista Admin)' : 'Mis Lavados Asignados';

    return (
        <div className="flex flex-col h-screen">
             <header className="sticky top-0 z-10 bg-primary text-primary-foreground p-4 shadow-md">
                <div className="container mx-auto max-w-2xl">
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                            <div className="relative">
                                <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />
                                <Avatar className="h-12 w-12 border-2 border-primary-foreground/50 cursor-pointer" onClick={handleAvatarClick}>
                                    <AvatarImage src={displayAvatar} alt={displayName} />
                                    <AvatarFallback>{displayName ? displayName.substring(0, 2) : 'L'}</AvatarFallback>
                                </Avatar>
                                {isUploading && (
                                    <div className="absolute inset-0 bg-black/60 rounded-full flex items-center justify-center">
                                        <Loader2 className="h-6 w-6 animate-spin text-white" />
                                    </div>
                                )}
                            </div>
                            <div>
                                <p className="text-sm opacity-80">Bienvenido,</p>
                                <h1 className="text-xl font-bold">{displayName}</h1>
                            </div>
                        </div>
                        <div className="flex items-center gap-4">
                            <StatusBar />
                            <Button variant="ghost" size="icon" onClick={handleLogout} aria-label="Cerrar sesión">
                                <LogOut className="h-5 w-5" />
                            </Button>
                        </div>
                    </div>
                </div>
            </header>
            
            <main className="flex-1 overflow-y-auto">
                <div className="container mx-auto max-w-2xl p-4 space-y-6">
                    <div className="flex justify-center items-center pt-4">
                        <Image
                            src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31"
                            alt="YOTESALVO.CL Logo"
                            width={200}
                            height={53}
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
                     <div className="grid grid-cols-2 gap-4">
                        <Button asChild variant="outline">
                           <Link href={`/washer/${washerId}/production`}>
                                <BarChart className="mr-2 h-4 w-4"/>
                                Mi Producción
                            </Link>
                        </Button>
                        <Button asChild variant="outline">
                           <Link href={`/washer/${washerId}/profile`}>
                                <User className="mr-2 h-4 w-4"/>
                                Mis Datos
                            </Link>
                        </Button>
                    </div>
                    <section>
                        <h2 className="text-xl font-semibold mb-4">{portalTitle}</h2>
                        {washServices.length > 0 ? (
                            <div className="space-y-4">
                            {washServices.map(service => {
                                const dateToFormat = isClient && service.scheduledStartTime ? safeGetDate(service.scheduledStartTime) : null;
                                return(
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
                                                    <span>Servicio atrasado</span>
                                                </div>
                                            )}
                                            <div className="flex items-center gap-3">
                                                <Clock className={cn("h-4 w-4 text-muted-foreground", service.isAlert && "text-destructive")} />
                                                <span className={cn(service.isAlert && "text-destructive font-bold")}>
                                                    {isClient && dateToFormat ? format(dateToFormat, "d 'de' MMMM, HH:mm 'hrs.'", { locale: es }) : 'Cargando...'}
                                                </span>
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
                            )})}
                            </div>
                        ) : (
                            <Card className="text-center p-8">
                                <p className="text-muted-foreground">No se encontraron servicios de lavado para la vista actual.</p>
                            </Card>
                        )}
                    </section>
                </div>
            </main>
        </div>
    );
}
