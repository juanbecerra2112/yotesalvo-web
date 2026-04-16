'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useParams } from 'next/navigation';
import { useFirestore, useDoc, useMemoFirebase, useUser } from '@/firebase';
import { doc } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Clock, Car, Wrench, User, FileText, ArrowLeft } from 'lucide-react';
import WashCompletionForm from '@/app/washer/components/wash-completion-form';
import RelatedServiceLog from '@/app/washer/components/related-service-log';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import type { Service } from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBar } from '@/components/ui/status-bar';
import { Button } from '@/components/ui/button';

export default function WashServiceDetailPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const washerId = params.washerId as string;
    const firestore = useFirestore();

    const { user, isUserLoading: isAuthLoading } = useUser();
    const adminRoleRef = useMemoFirebase(
        () => (firestore && user) ? doc(firestore, 'roles_admin', user.uid) : null,
        [firestore, user]
    );
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = !!adminRole;

    const serviceRef = useMemoFirebase(() => (firestore && serviceId) ? doc(firestore, 'services', serviceId) : null, [firestore, serviceId]);
    const { data: fullServiceData, isLoading: isLoadingService } = useDoc<Service>(serviceRef);

    const isLoading = isLoadingService || isAuthLoading || isLoadingRole;

    if (isLoading) {
       return (
         <main className="p-4 pb-20 space-y-6">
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
                 <Card>
                    <CardHeader><Skeleton className="h-6 w-40" /></CardHeader>
                    <CardContent className="space-y-4">
                        <Skeleton className="h-24 w-full" />
                         <Skeleton className="h-24 w-full" />
                        <Skeleton className="h-10 w-full" />
                    </CardContent>
                </Card>
            </div>
        </main>
       )
    }

    if (!fullServiceData || (!isAdmin && fullServiceData.driverId !== washerId)) {
        return <div className="p-4 text-center">Servicio de lavado no encontrado o no tienes permiso para verlo.</div>
    }
    
    if (!fullServiceData) {
        return null;
    }
    
    const { scheduledStartTime, expedienteId, vehicleManufacturerName, vehicleModelName, vehiclePlateNumber, clientName, serviceTypeName } = fullServiceData;

    const infoItems = [
        { icon: Clock, label: 'Hora Agendada', value: format(new Date(scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es }) },
        { icon: Car, label: 'Vehículo', value: `${vehicleManufacturerName || ''} ${vehicleModelName || ''}`.trim() },
        { icon: FileText, label: 'Patente', value: vehiclePlateNumber },
        { icon: User, label: 'Cliente', value: clientName },
        { icon: Wrench, label: 'Servicio', value: serviceTypeName },
    ];

    return (
        <main className="p-4 pb-20">
             <header className="mb-6">
                <div className="flex justify-between items-center mb-2">
                    <Button asChild variant="outline" size="sm">
                        <Link href={`/washer/${washerId}`}>
                            <ArrowLeft className="mr-2 h-4 w-4" />
                            Volver a mi agenda
                        </Link>
                    </Button>
                    <StatusBar />
                </div>
                <h1 className="text-3xl font-bold tracking-tight">Detalle del Lavado</h1>
                <p className="text-muted-foreground">ID Servicio: #{serviceId.substring(0,7)}...</p>
            </header>

            <div className="space-y-6">
                <Card>
                    <CardHeader>
                        <CardTitle>Información del Servicio</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {infoItems.map((item, index) => (
                            <div key={index} className="flex items-start gap-4 text-sm">
                                <item.icon className="h-5 w-5 text-muted-foreground mt-0.5 flex-shrink-0" />
                                <div className="flex flex-col">
                                    <span className="text-muted-foreground">{item.label}</span>
                                    <span className="font-medium">{item.value || 'N/A'}</span>
                                </div>
                            </div>
                        ))}
                    </CardContent>
                </Card>
                
                {expedienteId && (
                    <RelatedServiceLog expedienteId={expedienteId} currentServiceId={serviceId} />
                )}
                
                <WashCompletionForm service={fullServiceData} />
            </div>
        </main>
    );
}
