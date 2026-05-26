'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { useTaxiAuth } from '../layout';
import { useFirestore, useCollection, useMemoFirebase, useAuth } from '@/firebase';
import { signOut } from 'firebase/auth';
import { collection, query, where } from 'firebase/firestore';
import type { TaxiMovil, Service, ServiceStatus } from '@/lib/types';
import { format, parseISO, isBefore, startOfDay } from 'date-fns';
import { es } from 'date-fns/locale';
import Link from 'next/link';
import Image from 'next/image';

import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { User, LogOut, ArrowRight, AlertTriangle, BarChart, Phone, MessageSquare, Edit, Mail, MapPin, Clock, Flag, History } from 'lucide-center';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipProvider, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import EditContactDialog from '@/app/driver/components/EditContactDialog';
import { StatusBar } from '@/components/ui/status-bar';
import ServiceLogDialog from '@/app/driver/components/ServiceLogDialog';
import NotificationButton from '@/components/ui/NotificationButton';


export default function TaxiDashboardPage() {
    const { movilId, setMovilId } = useTaxiAuth();
    const firestore = useFirestore();
    const auth = useAuth();
    
    const [isEditContactOpen, setIsEditContactOpen] = useState(false);
    const [isLogOpen, setIsLogOpen] = useState(false);
    const [selectedService, setSelectedService] = useState<Service | null>(null);
    
    // ESTADO DE IDENTIDAD LOCAL (Aislamiento Multi-tenant)
    const [activeTaxiId, setActiveTaxiId] = useState<string | null>(null);

    useEffect(() => {
        const storedId = localStorage.getItem('activeTaxiMobileId');
        setActiveTaxiId(storedId || movilId);
    }, [movilId]);

    const movilesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'taxi_moviles'), where('activo', '==', true)) : null, [firestore]);
    const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);

    const selectedMovil = useMemo(() => {
        const targetId = activeTaxiId || movilId;
        if (!targetId || !moviles) return null;
        return moviles.find(m => m.id === targetId);
    }, [activeTaxiId, movilId, moviles]);

    const servicesQuery = useMemoFirebase(() => {
        const targetId = activeTaxiId || movilId;
        if (!firestore || !targetId) return null;
        
        return query(
            collection(firestore, 'services'),
            where("assignedMovilId", "==", targetId),
            where("status", "in", ["POR ASIGNAR", "ASIGNADO", "EN CURSO"])
        )
    }, [firestore, activeTaxiId, movilId]);
    
    const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

    const sortedServices = useMemo(() => {
        if (!services) return [];
        
        const now = new Date();
        const today = startOfDay(now);
        const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

        const overdueServices: Service[] = [];
        const regularServices: Service[] = [];

        for (const service of services) {
            const serviceDate = parseISO(service.scheduledStartTime);
            const isOverdue = isBefore(serviceDate, today) && !terminalStatuses.includes(service.status);
            if (isOverdue) {
                overdueServices.push(service);
            } else {
                regularServices.push(service);
            }
        }
        
        overdueServices.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
        regularServices.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());

        return [...overdueServices, ...regularServices];

    }, [services]);

    const servicesByDay = useMemo(() => {
        const grouped = new Map<string, Service[]>();
        sortedServices.forEach(service => {
            const dayKey = format(parseISO(service.scheduledStartTime), 'yyyy-MM-dd');
            if (!grouped.has(dayKey)) {
                grouped.set(dayKey, []);
            }
            grouped.get(dayKey)!.push(service);
        });
        return Array.from(grouped.entries());
    }, [sortedServices]);


    const handleLogout = async () => {
        setMovilId(null);
        try {
            await signOut(auth);
        } catch (error) {
            console.error("Error during sign out:", error);
        }
    }
    
    const isLoading = isLoadingMoviles || isLoadingServices;
    
    const getButtonText = (status: ServiceStatus) => {
        switch(status) {
            case 'POR ASIGNAR': return 'Iniciar Servicio';
            case 'ASIGNADO': return 'Ver y Aceptar';
            case 'EN CURSO': return 'Ver Detalle';
            default: return 'Ver Detalle';
        }
    }
    
     const AddressTooltip = ({ address, isDestination = false }: { address: string; isDestination?: boolean }) => {
        const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
        if (!address || !apiKey) {
            return <span className={cn(isDestination ? 'font-medium' : 'text-muted-foreground')}>{address || (isDestination ? 'Destino no especificado' : 'Origen no especificado')}</span>;
        }

        const mapSrc = `https://www.google.com/maps/embed/v1/place?key=${apiKey}&q=${encodeURIComponent(address)}&zoom=15`;
        return (
            <TooltipProvider>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <span className={cn('hover:text-primary cursor-pointer truncate', isDestination ? 'font-medium' : 'text-muted-foreground')}>{address}</span>
                    </TooltipTrigger>
                    <TooltipContent className="p-0 border-0 w-80 h-64" side="top" align="center">
                        <iframe width="100%" height="100%" style={{ border: 0, borderRadius: 'var(--radius)' }} loading="lazy" allowFullScreen referrerPolicy="no-referrer-when-downgrade" src={mapSrc}></iframe>
                    </TooltipContent>
                </Tooltip>
            </TooltipProvider>
        );
    };

    return (
        <>
            <div className="flex flex-col min-h-screen">
                <header className="sticky top-0 z-10 bg-primary text-primary-foreground p-4 shadow-md">
                    <div className="container mx-auto max-w-lg">
                        <div className="flex justify-between items-center">
                            <div>
                                <p className="text-primary-foreground/80 text-sm">{selectedMovil?.nombreMovil} - {selectedMovil?.patente}</p>
                                <h1 className="text-xl font-bold">{selectedMovil?.nombreConductor}</h1>
                            </div>
                            <div className="flex items-center gap-4">
                                <StatusBar />
                                {movilId && <NotificationButton userId={movilId} collectionName="taxi_moviles" />}
                                <Button variant="ghost" size="sm" onClick={handleLogout}><LogOut className="mr-2 h-4 w-4" /> Salir</Button>
                            </div>
                        </div>
                    </div>
                </header>

                <main className="flex-1 overflow-y-auto">
                    <div className="container mx-auto max-w-lg p-4 space-y-6">
                        <div className="flex justify-center items-center">
                            <Image src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31" alt="Logo" width={200} height={50} className="mx-auto dark:invert" />
                        </div>

                        <div className="grid grid-cols-2 gap-4 pt-2">
                             <Button asChild variant="outline">
                                <Link href="/taxi/production">
                                    <BarChart className="mr-2 h-4 w-4"/>
                                    Mi Producción
                                </Link>
                            </Button>
                            <Button asChild variant="outline">
                                <Link href="/taxi/profile">
                                    <User className="mr-2 h-4 w-4"/>
                                    Mis Datos
                                </Link>
                            </Button>
                        </div>
                
                        <h2 className="text-xl font-semibold">Servicios Asignados</h2>

                        {isLoading && (
                            <div className="space-y-4">
                                <Skeleton className="h-48 w-full rounded-lg" />
                                <Skeleton className="h-48 w-full rounded-lg" />
                            </div>
                        )}
                        
                        {!isLoading && sortedServices?.length === 0 && (
                            <Card className="text-center p-8">
                                <p className="text-muted-foreground">No tienes servicios pendientes por el momento.</p>
                            </Card>
                        )}

                        {!isLoading && servicesByDay && servicesByDay.length > 0 && (
                            <div className="space-y-6">
                                {servicesByDay.map(([day, servicesInDay]) => (
                                    <div key={day} className="space-y-4">
                                        <h3 className="font-semibold text-lg text-foreground capitalize pl-2">
                                            {format(parseISO(day), "EEEE, d 'de' MMMM", { locale: es })}
                                        </h3>
                                        {servicesInDay.map(service => {
                                            const serviceDate = parseISO(service.scheduledStartTime);
                                            const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];
                                            const isOverdue = isBefore(serviceDate, startOfDay(new Date())) && !terminalStatuses.includes(service.status);

                                            return (
                                            <Card key={service.id} className={cn("overflow-hidden shadow-sm transition-shadow hover:shadow-md", isOverdue && "border-destructive/50 bg-destructive/10 dark:bg-destructive/10")}>
                                                <CardHeader className="p-4 flex flex-row justify-between items-start">
                                                    <div>
                                                        <CardTitle className="text-lg font-bold text-primary flex items-center gap-2">
                                                            <Clock className="h-5 w-5" />
                                                            {format(serviceDate, "HH:mm 'hrs.'", { locale: es })}
                                                        </CardTitle>
                                                        <CardDescription className="font-semibold">{service.serviceTypeName}</CardDescription>
                                                    </div>
                                                    <TooltipProvider>
                                                        <Tooltip>
                                                            <TooltipTrigger asChild>
                                                                <Button
                                                                    variant="outline" size="icon"
                                                                    className="h-8 w-8 shrink-0"
                                                                    onClick={(e) => {
                                                                        e.preventDefault();
                                                                        e.stopPropagation();
                                                                        setSelectedService(service);
                                                                        setIsLogOpen(true);
                                                                    }}
                                                                >
                                                                    <History className="h-4 w-4" />
                                                                </Button>
                                                            </TooltipTrigger>
                                                            <TooltipContent><p>Ver Bitácora</p></TooltipContent>
                                                        </Tooltip>
                                                    </TooltipProvider>
                                                </CardHeader>
                                                <CardContent className="p-4 pt-0 space-y-4">
                                                    <div className="flex items-center gap-3">
                                                        <User className="h-4 w-4 text-muted-foreground" />
                                                        <span className="font-medium">{service.clientName}</span>
                                                    </div>
                                                    
                                                    <div className="space-y-1 text-sm">
                                                        <div className="flex items-start gap-3">
                                                            <MapPin className="h-5 w-5 text-green-600 dark:text-green-500 mt-0.5 flex-shrink-0" />
                                                            <AddressTooltip address={service.origin || ''} />
                                                        </div>
                                                        <div className="flex items-start gap-3">
                                                            <Flag className="h-5 w-5 text-red-600 dark:text-orange-500 mt-0.5 flex-shrink-0" />
                                                            <AddressTooltip address={service.destination || ''} isDestination />
                                                        </div>
                                                    </div>
                                                </CardContent>

                                                <CardFooter className="p-2 pt-0 flex-col items-stretch gap-2">
                                                    <Button className="h-12 text-base" asChild>
                                                        <Link href={`/taxi/service/${service.id}`}>
                                                            {getButtonText(service.status)}
                                                            <ArrowRight className="ml-2 h-4 w-4" />
                                                        </Link>
                                                    </Button>
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <Button variant="outline" className="h-11" asChild>
                                                            <a href={`tel:${service.clientPhone}`} onClick={(e) => { if (!service.clientPhone) e.preventDefault(); }}>
                                                                <Phone className="mr-2 h-4 w-4"/> Llamar
                                                            </a>
                                                        </Button>
                                                        <Button variant="outline" className="h-11" asChild>
                                                            <a href={`https://wa.me/${service.clientPhone?.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" onClick={(e) => { if (!service.clientPhone) e.preventDefault(); }}>
                                                                <MessageSquare className="mr-2 h-4 w-4"/> WhatsApp
                                                            </a>
                                                        </Button>
                                                    </div>
                                                </CardFooter>
                                            </Card>
                                        )})}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </main>
            </div>
            
            <EditContactDialog
                isOpen={isEditContactOpen}
                setIsOpen={setIsEditContactOpen}
                service={selectedService}
            />
            <ServiceLogDialog 
                isOpen={isLogOpen}
                setIsOpen={setIsLogOpen}
                serviceId={selectedService?.expedienteId || selectedService?.id || null}
            />
        </>
    );
}
