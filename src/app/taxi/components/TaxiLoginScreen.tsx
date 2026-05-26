'use client';

import React, { useState, useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import type { TaxiMovil } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useRouter } from 'next/navigation';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, Check } from 'lucide-react';
import Image from 'next/image';

interface TaxiLoginScreenProps {
  onLoginSuccess: (movilId: string) => void;
}

/**
 * Diccionario de Mapeo de Flotas (Multi-Tenant)
 * Enlaza el UID Maestro de la tablet con el identificador de la coordinadora dueña de los móviles.
 */
const FLEET_MAPPING: Record<string, string> = {
  "MkjVXgR7ohcTjT6GH38olOgzyhO2": "qTIQeKOi2VRF43A6tLCCOgRwZqW2", // Flota de Ana Tosta
  "zbf0PtJmKohdewK75qqn31FghSx1": "4ZAUPI5obGerNmK0bqPAeq8BTSt1"  // Flota de Darlys (RG Translogistic)
};

export default function TaxiLoginScreen({ onLoginSuccess }: TaxiLoginScreenProps) {
    const firestore = useFirestore();
    const { user } = useUser();
    const router = useRouter();
    const [selectedMovilId, setSelectedMovilId] = useState('');
    const [pin, setPin] = useState('');
    const [error, setError] = useState('');
    const [isLoggingIn, setIsLoggingIn] = useState(false);

    // Consulta dinámica basada en el mapeo de flota del usuario autenticado
    const movilesQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        
        // Obtenemos el ID de la coordinadora vinculada a esta cuenta maestra
        const coordinatorId = FLEET_MAPPING[user.uid];
        
        // Si el dispositivo no está mapeado, no permitimos la consulta
        if (!coordinatorId) {
            console.error("Dispositivo no autorizado para ninguna flota conocida.");
            return null;
        }

        return query(
            collection(firestore, 'taxi_moviles'), 
            where('activo', '==', true),
            where('coordinatorUid', '==', coordinatorId)
        );
    }, [firestore, user]);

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
            setPin('');
            setIsLoggingIn(false);
            return;
        }

        // PERSISTENCIA DE SESIÓN LOCAL (Fleet Isolation)
        // Guardamos los datos del móvil para mantener el contexto tras la redirección
        localStorage.setItem('activeTaxiMobileId', selectedMovil.id);
        localStorage.setItem('activeTaxiPlate', selectedMovil.patente);
        localStorage.setItem('activeCoordinatorId', selectedMovil.coordinatorUid);
        localStorage.setItem('yotesalvo_movil_verified', 'true');

        // Ejecutar callback de éxito y redirigir físicamente al portal del chofer
        onLoginSuccess(selectedMovil.id);
        router.push('/taxi/dashboard');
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
                    <div className="space-y-3">
                        {isLoadingMoviles ? (
                            <>
                                <Skeleton className="h-16 w-full" />
                                <Skeleton className="h-16 w-full" />
                            </>
                        ) : (
                            sortedMoviles.map(movil => (
                                <button
                                    key={movil.id}
                                    type="button"
                                    className={cn(
                                        "w-full p-4 h-auto justify-between items-center text-left transition-all border-2 rounded-xl flex",
                                        selectedMovilId === movil.id
                                            ? "border-destructive bg-destructive/10 text-destructive font-semibold"
                                            : "bg-background border-input hover:bg-accent/50"
                                    )}
                                    onClick={() => setSelectedMovilId(movil.id)}
                                >
                                    <span>{movil.patente} - {movil.nombreMovil}</span>
                                    {selectedMovilId === movil.id && <Check className="h-5 w-5" />}
                                </button>
                            ))
                        )}
                        {!isLoadingMoviles && sortedMoviles.length === 0 && (
                            <p className="text-sm text-center text-muted-foreground py-4 italic">No hay móviles registrados para tu flota.</p>
                        )}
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
