'use client';

import React, { useState, createContext, useContext, useMemo } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { useUser } from '@/firebase';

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
    const { isUserLoading } = useUser();
    const [movilId, setMovilId] = useState<string | null>(null);

    const contextValue = useMemo(() => ({ movilId, setMovilId }), [movilId]);

    if (isUserLoading) {
        return (
            <div className="flex min-h-screen w-full items-center justify-center bg-background">
                <Skeleton className="h-screen w-full max-w-md" />
            </div>
        );
    }

    return (
        <TaxiAuthContext.Provider value={contextValue}>
            <div className="min-h-screen w-full bg-gray-100 font-sans antialiased">
                <main className="container mx-auto max-w-lg p-4">
                    {children}
                </main>
            </div>
        </TaxiAuthContext.Provider>
    );
}
