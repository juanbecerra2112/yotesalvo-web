'use client';

import React, { useState, useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import type { TaxiMovil } from '@/lib/types';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2 } from 'lucide-react';
import Image from 'next/image';

interface TaxiLoginScreenProps {
  onLoginSuccess: (movilId: string) => void;
}

export default function TaxiLoginScreen({ onLoginSuccess }: TaxiLoginScreenProps) {
    const firestore = useFirestore();
    const { user } = useUser();
    const [selectedMovilId, setSelectedMovilId] = useState('');
    const [pin, setPin] = useState('');
    const [error, setError] = useState('');
    const [isLoggingIn, setIsLoggingIn] = useState(false);

    const movilesQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'taxi_moviles'), where('activo', '==', true)) : null, [firestore, user]);
    const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);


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
    
    const sortedMoviles = useMemo(() => {
        if (!moviles) return [];
        return [...moviles].sort((a,b) => a.nombreMovil.localeCompare(b.nombreMovil, 'es', { sensitivity: 'base' }))
    }, [moviles]);

    return (
        <div className="flex flex-col items-center justify-center min-h-[80vh]">
            <Card className="w-full max-w-sm">
                <CardHeader className="text-center">
                    <Image src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31" alt="Logo" width={200} height={50} className="mx-auto mb-4" />
                    <CardTitle>Portal de Móviles</CardTitle>
                    <CardDescription>Ingresa para ver tus servicios asignados.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                    <div className="space-y-2 mb-2">
                        <Select value={selectedMovilId} onValueChange={setSelectedMovilId} disabled={isLoadingMoviles}>
                            <SelectTrigger>
                                <SelectValue placeholder="Selecciona tu móvil..." />
                            </SelectTrigger>
                            <SelectContent>
                                {isLoadingMoviles ? (
                                    <SelectItem value="loading" disabled>Cargando móviles...</SelectItem>
                                ) : (
                                    sortedMoviles.map(movil => (
                                        <SelectItem key={movil.id} value={movil.id}>{movil.patente} - {movil.nombreMovil}</SelectItem>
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
