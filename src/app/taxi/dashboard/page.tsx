'use client';

import React, { useMemo, useState } from 'react';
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
import { User, LogOut, ArrowRight, AlertTriangle, BarChart, Phone, MessageSquare, Edit, Mail } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipProvider, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { AddressMapTooltip } from '@/app/admin/monitor/components/address-map-tooltip';
import EditContactDialog from '@/app/driver/components/EditContactDialog';


// The generic UID for the moviles@yotesalvo.cl user
const TAXI_USER_UID = 'MkjVXgR7ohcTjT6GH38olOgzyhO2';


export default function TaxiDashboardPage() {
    const { movilId, setMovilId } = useTaxiAuth();
    const firestore = useFirestore();
    const auth = useAuth();
    
    const [isEditContactOpen, setIsEditContactOpen] = useState(false);
    const [selectedServiceForEdit, setSelectedServiceForEdit] = useState<Service | null>(null);

    const movilesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'taxi_moviles'), where('activo', '==', true)) : null, [firestore]);
    const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);

    const selectedMovil = useMemo(() => {
        if (!movilId || !moviles) return null;
        return moviles.find(m => m.id === movilId);
    }, [movilId, moviles]);

    const servicesQuery = useMemoFirebase(() => {
        if (!firestore || !movilId) return null;
        return query(
            collection(firestore, 'services'),
            where("assignedMovilId", "==", movilId),
            where("status", "in", ["POR ASIGNAR", "ASIGNADO", "EN CURSO"])
        )
    }, [firestore, movilId]);
    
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
        await signOut(auth);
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

    return (
        <>
            <div className="space-y-6">
                <header className="space-y-4">
                    <div className="flex justify-center items-center">
                        <Image src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31" alt="Logo" width={200} height={50} className="mx-auto" />
                    </div>
                    <div className="flex justify-between items-center">
                        <div>
                            <p className="text-muted-foreground">{selectedMovil?.nombreMovil} - {selectedMovil?.patente}</p>
                            <h1 className="text-2xl font-bold">{selectedMovil?.nombreConductor}</h1>
                        </div>
                        <Button variant="ghost" size="sm" onClick={handleLogout}><LogOut className="mr-2 h-4 w-4" /> Salir</Button>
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
                </header>
                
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
                                    const isOverdue = isBefore(serviceDate, startOfDay(new Date()));

                                    return (
                                    <Card key={service.id} className={cn("overflow-hidden", isOverdue && "border-destructive/50 bg-destructive/5")}>
                                        <CardHeader>
                                            <CardTitle>{service.serviceTypeName}</CardTitle>
                                            <CardDescription className="flex items-center gap-2">
                                                {isOverdue && (
                                                    <TooltipProvider>
                                                        <Tooltip>
                                                            <TooltipTrigger>
                                                                <AlertTriangle className="h-4 w-4 text-destructive" />
                                                            </TooltipTrigger>
                                                            <TooltipContent>
                                                                <p>Este servicio está atrasado.</p>
                                                            </TooltipContent>
                                                        </Tooltip>
                                                    </TooltipProvider>
                                                )}
                                                {format(serviceDate, "'a las' HH:mm 'hrs.'", { locale: es })}
                                            </CardDescription>
                                        </CardHeader>
                                        <CardContent className="space-y-4 text-sm">
                                            <div className="flex justify-between items-start gap-2">
                                                <div className="space-y-1">
                                                    <div className="flex items-center gap-2 font-medium">
                                                        <User className="h-4 w-4 text-muted-foreground" />
                                                        {service.clientName}
                                                    </div>
                                                    <div className="pl-6 text-muted-foreground">
                                                        <a href={`tel:${service.clientPhone}`} className="flex items-center gap-2 hover:text-primary" onClick={(e) => { if (!service.clientPhone) e.preventDefault(); }}>
                                                            <Phone className="h-4 w-4"/> {service.clientPhone || 'N/A'}
                                                        </a>
                                                    </div>
                                                    <div className="pl-6 text-muted-foreground">
                                                        <a href={`mailto:${service.clientEmail}`} className="flex items-center gap-2 hover:text-primary" onClick={(e) => { if (!service.clientEmail) e.preventDefault(); }}>
                                                            <Mail className="h-4 w-4"/> {service.clientEmail || 'N/A'}
                                                        </a>
                                                    </div>
                                                </div>
                                                <TooltipProvider>
                                                    <Tooltip>
                                                        <TooltipTrigger asChild>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-8 w-8"
                                                                onClick={(e) => {
                                                                    e.preventDefault();
                                                                    e.stopPropagation();
                                                                    setSelectedServiceForEdit(service);
                                                                    setIsEditContactOpen(true);
                                                                }}
                                                            >
                                                                <Edit className="h-4 w-4" />
                                                            </Button>
                                                        </TooltipTrigger>
                                                        <TooltipContent><p>Editar Contacto</p></TooltipContent>
                                                    </Tooltip>
                                                </TooltipProvider>
                                            </div>
                                            
                                            <div className="space-y-2">
                                                <div className="flex items-start gap-3">
                                                    <div className="w-4 shrink-0 text-muted-foreground mt-0.5 font-semibold">DE:</div>
                                                    <AddressMapTooltip origin={service.origin} destination={service.destination} />
                                                </div>
                                                <div className="flex items-start gap-3">
                                                    <div className="w-4 shrink-0 text-muted-foreground mt-0.5 font-semibold">A:</div>
                                                    <AddressMapTooltip origin={service.destination} />
                                                </div>
                                            </div>
                                        </CardContent>
                                        <CardFooter className="flex-col items-stretch gap-2">
                                            <Button className="w-full" asChild>
                                                <Link href={`/driver/${TAXI_USER_UID}/service/${service.id}`}>
                                                    {getButtonText(service.status)}
                                                    <ArrowRight className="ml-2 h-4 w-4" />
                                                </Link>
                                            </Button>
                                            <div className="flex gap-2">
                                                <Button className="w-full" variant="outline" asChild>
                                                    <a href={`tel:${service.clientPhone}`} onClick={(e) => { if (!service.clientPhone) e.preventDefault(); }}>
                                                        <Phone className="mr-2 h-4 w-4"/> Llamar
                                                    </a>
                                                </Button>
                                                <Button className="w-full" variant="outline" asChild>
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
             <EditContactDialog
                isOpen={isEditContactOpen}
                setIsOpen={setIsEditContactOpen}
                service={selectedServiceForEdit}
            />
        </>
    );
}
