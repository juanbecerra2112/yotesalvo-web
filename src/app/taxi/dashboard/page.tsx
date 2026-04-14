'use client';

import React, { useState, useMemo } from 'react';
import { useTaxiAuth } from '../layout';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where, doc, updateDoc } from 'firebase/firestore';
import type { TaxiMovil, Service } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, Car, MapPin, Clock, User, LogOut } from 'lucide-react';
import Image from 'next/image';

function TaxiLoginScreen({ moviles, isLoading, onLoginSuccess }: { moviles: TaxiMovil[] | null, isLoading: boolean, onLoginSuccess: (movilId: string) => void }) {
    const [selectedMovilId, setSelectedMovilId] = useState('');
    const [pin, setPin] = useState('');
    const [error, setError] = useState('');
    const [isLoggingIn, setIsLoggingIn] = useState(false);

    const handleLogin = () => {
        setIsLoggingIn(true);
        setError('');
        const selectedMovil = moviles?.find(m => m.id === selectedMovilId);
        if (!selectedMovil) {
            setError('Por favor, selecciona un móvil.');
            setIsLoggingIn(false);
            return;
        }
        if (pin !== selectedMovil.pinAcceso) {
            setError('PIN incorrecto. Inténtalo de nuevo.');
            setIsLoggingIn(false);
            return;
        }
        onLoginSuccess(selectedMovilId);
    };

    return (
        <div className="flex flex-col items-center justify-center min-h-[80vh]">
            <Card className="w-full max-w-sm">
                <CardHeader className="text-center">
                    <Image src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31" alt="Logo" width={200} height={50} className="mx-auto mb-4" />
                    <CardTitle>Portal de Móviles</CardTitle>
                    <CardDescription>Ingresa para ver tus servicios asignados.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                    <div className="space-y-2">
                        <Select value={selectedMovilId} onValueChange={setSelectedMovilId} disabled={isLoading}>
                            <SelectTrigger>
                                <SelectValue placeholder="Selecciona tu móvil..." />
                            </SelectTrigger>
                            <SelectContent>
                                {isLoading ? (
                                    <SelectItem value="loading" disabled>Cargando móviles...</SelectItem>
                                ) : (
                                    moviles?.map(movil => (
                                        <SelectItem key={movil.id} value={movil.id}>{movil.nombreMovil}</SelectItem>
                                    ))
                                )}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2 flex flex-col items-center">
                        <InputOTP maxLength={4} value={pin} onChange={setPin}>
                            <InputOTPGroup>
                                <InputOTPSlot index={0} />
                                <InputOTPSlot index={1} />
                                <InputOTPSlot index={2} />
                                <InputOTPSlot index={3} />
                            </InputOTPGroup>
                        </InputOTP>
                    </div>
                    {error && <p className="text-sm font-medium text-destructive text-center">{error}</p>}
                    <Button onClick={handleLogin} disabled={isLoggingIn || !selectedMovilId || pin.length < 4} className="w-full">
                        {isLoggingIn && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Ingresar
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
}

export default function TaxiDashboardPage() {
    const { movilId, setMovilId } = useTaxiAuth();
    const firestore = useFirestore();
    const { toast } = useToast();

    const movilesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'taxi_moviles') : null, [firestore]);
    const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);

    const servicesQuery = useMemoFirebase(() =>
        (firestore && movilId) ? query(
            collection(firestore, 'services'),
            where("assignedMovilId", "==", movilId),
            where("movilStatus", "==", "PENDIENTE")
        ) : null,
        [firestore, movilId]
    );
    const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

    const handleAcceptService = async (serviceId: string) => {
        if (!firestore) return;
        try {
            const serviceRef = doc(firestore, 'services', serviceId);
            await updateDoc(serviceRef, { movilStatus: 'ACEPTADO' });
            toast({ title: 'Servicio Aceptado', description: 'El coordinador ha sido notificado.' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: `No se pudo aceptar el servicio: ${error.message}` });
        }
    };
    
    const handleLogout = () => {
        setMovilId(null);
    }

    if (!movilId) {
        return <TaxiLoginScreen moviles={moviles} isLoading={isLoadingMoviles} onLoginSuccess={(id) => setMovilId(id)} />;
    }

    return (
        <div className="space-y-6">
            <header className="flex justify-between items-center">
                <h1 className="text-2xl font-bold">Servicios Asignados</h1>
                <Button variant="ghost" size="sm" onClick={handleLogout}><LogOut className="mr-2 h-4 w-4" /> Salir</Button>
            </header>
            
            {isLoadingServices && (
                 <div className="space-y-4">
                    <Skeleton className="h-48 w-full rounded-lg" />
                    <Skeleton className="h-48 w-full rounded-lg" />
                </div>
            )}
            
            {!isLoadingServices && services?.length === 0 && (
                <Card className="text-center p-8">
                    <p className="text-muted-foreground">No tienes servicios pendientes por aceptar.</p>
                </Card>
            )}

            {!isLoadingServices && services && services.length > 0 && (
                <div className="space-y-4">
                    {services.map(service => (
                         <Card key={service.id} className="overflow-hidden">
                            <CardHeader>
                                <CardTitle>{service.serviceTypeName}</CardTitle>
                                <CardDescription>{format(parseISO(service.scheduledStartTime), "'el' d 'de' MMMM 'a las' HH:mm", { locale: es })}</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-3 text-sm">
                               <div className="flex items-start gap-3">
                                    <User className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                                    <span><strong className="font-medium">Cliente:</strong> {service.clientName}</span>
                                </div>
                                <div className="flex items-start gap-3">
                                    <MapPin className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                                    <span><strong className="font-medium">Origen:</strong> {service.origin}</span>
                                </div>
                                <div className="flex items-start gap-3">
                                    <Car className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                                    <span><strong className="font-medium">Vehículo:</strong> {service.vehicleManufacturerName} {service.vehicleModelName} ({service.vehiclePlateNumber})</span>
                                </div>
                            </CardContent>
                            <CardFooter>
                                <Button className="w-full" onClick={() => handleAcceptService(service.id)}>
                                    Aceptar Servicio
                                </Button>
                            </CardFooter>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
