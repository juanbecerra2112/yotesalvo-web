'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFirestore, useDoc, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Clock, Car, Wrench, User, History, Phone, Mail, Edit, AlertTriangle } from 'lucide-react';
import { StatusBar } from '@/components/ui/status-bar';

import type { Service } from '@/lib/types';
import ServiceCompletionForm from '@/app/driver/components/service-completion-form';
import ServiceLogDialog from '@/app/driver/components/ServiceLogDialog';
import { useState } from 'react';
import EditContactDialog from '@/app/driver/components/EditContactDialog';
import ServiceMap from '@/app/driver/components/service-map';


const InfoRow = ({ icon: Icon, label, value, isLink }: { icon: React.ElementType, label: string, value: string | React.ReactNode, isLink?: string }) => (
    <div className="flex items-start gap-4 text-sm">
        <Icon className="h-5 w-5 text-muted-foreground mt-0.5 flex-shrink-0" />
        <div className="flex flex-col">
            <span className="text-muted-foreground">{label}</span>
            {isLink && value ? (
                <a href={isLink} className="font-medium text-primary hover:underline">{value}</a>
            ) : (
                 <span className="font-medium">{value || 'N/A'}</span>
            )}
        </div>
    </div>
);


export default function DriverServiceDetailPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const driverId = params.driverId as string;
    const firestore = useFirestore();

    const [isEditContactOpen, setIsEditContactOpen] = useState(false);

    const serviceRef = useMemoFirebase(() => (firestore && serviceId) ? doc(firestore, 'services', serviceId) : null, [firestore, serviceId]);
    const { data: service, isLoading: isLoadingService } = useDoc<Service>(serviceRef);

    const isLoading = isLoadingService;

    if (isLoading) {
       return (
         <main className="p-4 pb-20 space-y-6">
             <header className="mb-6">
                <Skeleton className="h-5 w-48 mb-2" />
                <Skeleton className="h-9 w-64" />
                <Skeleton className="h-4 w-40 mt-1" />
            </header>
            <Card>
                <CardHeader><Skeleton className="h-6 w-40" /></CardHeader>
                <CardContent className="space-y-4">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                </CardContent>
            </Card>
             <Card>
                <CardHeader><Skeleton className="h-6 w-40" /></CardHeader>
                <CardContent className="space-y-4">
                    <Skeleton className="h-24 w-full" />
                     <Skeleton className="h-24 w-full" />
                    <Skeleton className="h-10 w-full" />
                </CardContent>
            </Card>
        </main>
       )
    }

    if (!service) {
        return <div className="p-4 text-center">Servicio no encontrado.</div>
    }

    const { scheduledStartTime, vehicleManufacturerName, vehicleModelName, vehiclePlateNumber, clientName, serviceTypeName, clientPhone, clientEmail, origin, destination, notes } = service;

    const infoItems = [
        { icon: Clock, label: 'Hora Agendada', value: format(parseISO(scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es }) },
        { icon: Car, label: 'Vehículo', value: `${vehicleManufacturerName || ''} ${vehicleModelName || ''}`.trim() },
        { icon: Wrench, label: 'Patente', value: vehiclePlateNumber },
        { icon: User, label: 'Cliente', value: clientName },
        { icon: Phone, label: 'Teléfono', value: clientPhone, isLink: `tel:${clientPhone}` },
        { icon: Mail, label: 'Email', value: clientEmail, isLink: `mailto:${clientEmail}` },
        { icon: Wrench, label: 'Servicio', value: serviceTypeName },
    ];

    return (
        <>
            <main className="p-4 pb-20">
                <header className="mb-6">
                    <div className="flex justify-between items-center mb-2">
                        <Button asChild variant="outline" size="sm">
                            <Link href={`/driver/${driverId}`}>
                                <ArrowLeft className="mr-2 h-4 w-4" />
                                Volver a mi agenda
                            </Link>
                        </Button>
                        <StatusBar />
                    </div>
                    <h1 className="text-3xl font-bold tracking-tight">Detalle del Servicio</h1>
                    <p className="text-muted-foreground">ID Servicio: #{serviceId.substring(0,7)}...</p>
                </header>

                <div className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle className="flex justify-between items-center">
                                <span>Información del Servicio</span>
                                <Button variant="outline" size="icon" onClick={() => setIsEditContactOpen(true)}>
                                    <Edit className="h-4 w-4" />
                                    <span className="sr-only">Editar Contacto</span>
                                </Button>
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {infoItems.map((item, index) => (
                                <InfoRow key={index} icon={item.icon} label={item.label} value={item.value} isLink={item.isLink} />
                            ))}
                        </CardContent>
                    </Card>

                    {/* NUEVO: Cuadro de Observaciones de la Prestación */}
                    {notes && (
                        <Card className="border-amber-200 bg-amber-50 dark:bg-amber-950/20 shadow-sm">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-black flex items-center gap-2 text-amber-800 dark:text-amber-400 uppercase tracking-wider">
                                    <AlertTriangle className="h-4 w-4" />
                                    Instrucciones y Observaciones
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <p className="text-sm whitespace-pre-wrap text-amber-900 dark:text-amber-100 font-semibold leading-relaxed">
                                    {notes}
                                </p>
                            </CardContent>
                        </Card>
                    )}

                    <ServiceMap origin={origin} destination={destination} />
                    
                    <ServiceCompletionForm service={service} driverId={driverId} />

                    <ServiceLogDialog serviceId={service.expedienteId || serviceId} inline />
                </div>
            </main>
            <EditContactDialog isOpen={isEditContactOpen} setIsOpen={setIsEditContactOpen} service={service} />
        </>
    );
}
