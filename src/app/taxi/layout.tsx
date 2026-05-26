'use client';

import React, { useState, createContext, useContext, useMemo, useEffect } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { useUser } from '@/firebase';
import { useRouter } from 'next/navigation';

type TaxiAuthContextType = {
    movilId: string | null;
    setMovilId: (id: string | null) => void;
};

const TaxiAuthContext = createContext<TaxiAuthContextType | null>(null);

export const useTaxiAuth = () => {
    const context = useContext(TaxiAuthContext);
    if (!context) {
        throw new Error('useTaxiAuth must be used within a TaxiLayout');
    }
    return context;
};

export default function TaxiLayout({ children }: { children: React.ReactNode }) {
    const [movilId, setMovilIdState] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const { user, isUserLoading } = useUser();
    const router = useRouter();

    useEffect(() => {
        if (!isUserLoading && !user) {
            router.push('/login');
        }
    }, [user, isUserLoading, router]);

    useEffect(() => {
        try {
            // Leemos el ID del móvil persistido (activeTaxiMobileId)
            const storedMovilId = localStorage.getItem('activeTaxiMobileId');
            const isVerified = localStorage.getItem('yotesalvo_movil_verified') === 'true';

            if (storedMovilId && isVerified) {
                setMovilIdState(storedMovilId);
            }
        } catch (error) {
            console.error("Could not access localStorage", error);
        }
        setIsLoading(false);
    }, []);

    const setMovilId = (id: string | null) => {
        setMovilIdState(id);
        if (id) {
            localStorage.setItem('activeTaxiMobileId', id);
            localStorage.setItem('yotesalvo_movil_verified', 'true');
        } else {
            localStorage.removeItem('activeTaxiMobileId');
            localStorage.removeItem('activeTaxiPlate');
            localStorage.removeItem('activeCoordinatorId');
            localStorage.removeItem('yotesalvo_movil_verified');
        }
    };
    
    const contextValue = useMemo(() => ({ movilId, setMovilId }), [movilId]);

    if (isLoading || isUserLoading) {
        return (
            <div className="flex min-h-screen w-full items-center justify-center bg-background">
                <Skeleton className="h-screen w-full max-w-md" />
            </div>
        );
    }
    
    if (!user) {
        return (
             <div className="flex min-h-screen w-full items-center justify-center bg-background">
                <Skeleton className="h-screen w-full max-w-md" />
            </div>
        )
    }

    return (
        <TaxiAuthContext.Provider value={contextValue}>
            <div className="min-h-screen w-full bg-slate-50 dark:bg-slate-900">
                {children}
            </div>
        </TaxiAuthContext.Provider>
    );
}
