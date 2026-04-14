'use client';

import Link from 'next/link';
import { useMemo, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useFirestore, useDoc, useMemoFirebase, useUser } from '@/firebase';
import { doc } from 'firebase/firestore';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Clock, MapPin, User, Car, Wrench, Phone, DollarSign, Briefcase, FileText, Pencil, Mail } from 'lucide-react';
import ServiceCompletionForm from '@/app/driver/components/service-completion-form';
import WashCompletionForm from '@/app/driver/components/wash-completion-form';
import ServiceMap from '@/app/driver/components/service-map';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import type { Service } from '@/lib/types';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import ExpenseFormDialog from '@/app/driver/components/expense-form';
import { Button } from '@/components/ui/button';
import EditContactDialog from '@/app/driver/components/EditContactDialog';

export default function ServiceDetailPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const driverId = params.driverId as string;
    const firestore = useFirestore();
    const { user } = useUser();
    const [isClient, setIsClient] = useState(false);
    const [isExpenseDialogOpen, setIsExpenseDialogOpen] = useState(false);
    const [isEditContactOpen, setIsEditContactOpen] = useState(false);


    useEffect(() => {
        setIsClient(true);
    }, []);

    const serviceRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'services', serviceId) : null, [firestore, user, serviceId]);
    const { data: serviceData, isLoading: isLoadingService } = useDoc<Service>(serviceRef);
    
    // The service data from useDoc is now the source of truth, relying on denormalized fields.
    const fullServiceData = serviceData;
    const isLoading = isLoadingService;

    // Determine if it's a wash service
    const isWashService = useMemo(() => fullServiceData?.serviceTypeName?.toUpperCase() === 'LAVADO', [fullServiceData]);


    if (isLoading && isClient) {
       return (
         <main className="p-4 pb-20">
             <header className="mb-6">
                <Skeleton className="h-5 w-48 mb-2" />
                <Skeleton className="h-9 w-64" />
                <Skeleton className="h-4 w-40 mt-1" />
            </header>
            <div className="space-y-6">
                <Card>
                    <CardHeader><Skeleton className="h-6 w-40" /></CardHeader>
                    <CardContent className="space-y-4">
                        <Skeleton className="h-10 w-full" />
                        <Skeleton className="h-10 w-full" />
                        <Skeleton className="h-10 w-full" />
                    </CardContent>
                </Card>
                 <Separator />
                 <Card>
                    <CardHeader><Skeleton className="h-6 w-40" /></CardHeader>
                    <CardContent><Skeleton className="h-48 w-full" /></CardContent>
                </Card>
            </div>
        </main>
       )
    }

    if (!fullServiceData && !isLoading) {
        return <div className="p-4 text-center">Servicio no encontrado o datos incompletos.</div>
    }
    
    if (!fullServiceData) {
        return null;
    }
    
    const { scheduledStartTime, origin, destination, serviceTypeName, vehicleManufacturerName, vehicleModelName, prestacionIdentifier, companyName, contract, vehiclePlateNumber, clientName, clientPhone, clientEmail } = fullServiceData;

    const infoItems: {
        icon: React.ElementType;
        label: string;
        value: string | undefined | null;
        href?: string;
        editable?: boolean;
        isEmail?: boolean;
    }[] = [
        { icon: Clock, label: 'Hora', value: scheduledStartTime ? format(new Date(scheduledStartTime), 'HH:mm', { locale: es }) : 'N/A' },
        { icon: FileText, label: 'ID Prestación', value: prestacionIdentifier || 'N/A' },
        { icon: User, label: 'Cliente', value: clientName || 'N/A', editable: true },
        { icon: Briefcase, label: 'Empresa', value: companyName || 'N/A' },
        { icon: Briefcase, label: 'Contrato', value: contract || 'N/A' },
        { icon: Phone, label: 'Teléfono Cliente', value: clientPhone, href: `tel:${clientPhone}`, editable: true },
        { icon: Mail, label: 'Email Cliente', value: clientEmail, href: `mailto:${clientEmail}`, editable: true, isEmail: true },
        { icon: MapPin, label: 'Origen', value: origin },
        { icon: MapPin, label: 'Destino', value: destination },
        { icon: Car, label: 'Vehículo', value: `${vehicleManufacturerName || ''} ${vehicleModelName || ''}`.trim() || 'N/A' },
        { icon: FileText, label: 'Patente', value: vehiclePlateNumber || 'N/A' },
        { icon: Wrench, label: 'Servicio', value: serviceTypeName || 'N/A' },
    ];


    return (
        <>
            <main className="p-4 pb-20">
                <header className="mb-6">
                    <Link href={`/driver/${driverId}`} className="text-sm text-primary hover:underline mb-2 block">&larr; Volver a mis servicios</Link>
                    <h1 className="text-3xl font-bold tracking-tight">Detalle del Servicio</h1>
                    <p className="text-muted-foreground">#{fullServiceData.id}</p>
                </header>

                <div className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle>Información del Servicio</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {infoItems.map((item, index) => (
                                <div key={index} className="flex items-start justify-between gap-4 text-sm">
                                    <div className="flex items-start gap-4">
                                        <item.icon className="h-5 w-5 text-muted-foreground mt-0.5 flex-shrink-0" />
                                        <div className="flex flex-col">
                                            <span className="text-muted-foreground">{item.label}</span>
                                            {item.href && item.value ? (
                                                <a href={item.href} className={cn("font-medium text-primary hover:underline", item.isEmail && "lowercase")}>{item.value}</a>
                                            ) : (
                                                <span className={cn("font-medium", item.isEmail && "lowercase")}>{item.value || 'N/A'}</span>
                                            )}
                                        </div>
                                    </div>
                                    {item.editable && (
                                        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={() => setIsEditContactOpen(true)}>
                                            <Pencil className="h-4 w-4" />
                                        </Button>
                                    )}
                                </div>
                            ))}
                        </CardContent>
                    </Card>

                    {origin && destination && !isWashService && (
                        <ServiceMap origin={origin} destination={destination} />
                    )}

                    <Separator />
                    
                    {isWashService ? (
                        <WashCompletionForm service={fullServiceData} />
                    ) : (
                        <ServiceCompletionForm service={fullServiceData} driverId={driverId} />
                    )}

                    {!isWashService && (
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><DollarSign className="h-5 w-5 text-primary"/>Rendición de Gastos</CardTitle>
                                <CardDescription>Añade gastos asociados a este servicio, como peajes o estacionamiento.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Button className="w-full" variant="outline" onClick={() => setIsExpenseDialogOpen(true)}>
                                    Añadir Gasto
                                </Button>
                            </CardContent>
                        </Card>
                    )}
                </div>
            </main>
            <ExpenseFormDialog 
                isOpen={isExpenseDialogOpen} 
                setIsOpen={setIsExpenseDialogOpen} 
                service={fullServiceData} 
            />
            <EditContactDialog
                isOpen={isEditContactOpen}
                setIsOpen={setIsEditContactOpen}
                service={fullServiceData}
            />
        </>
    );
}
