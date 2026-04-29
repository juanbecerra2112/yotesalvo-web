'use client';

import React, { useState } from 'react';
import { Button } from './button';
import { Bell, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { requestForToken } from '@/firebase/fcm';

interface NotificationButtonProps {
    userId: string;
    collectionName: string;
}

export default function NotificationButton({ userId, collectionName }: NotificationButtonProps) {
    const { toast } = useToast();
    const [isLoading, setIsLoading] = useState(false);

    const handleActivate = async () => {
        setIsLoading(true);
        try {
            const token = await requestForToken(userId, collectionName);
            if (token) {
                toast({
                    title: 'Alertas Activadas',
                    description: 'Recibirás notificaciones en este dispositivo.',
                });
            } else {
                toast({
                    variant: 'destructive',
                    title: 'Permiso Denegado',
                    description: 'No se pudieron activar las notificaciones. Por favor, revisa los permisos en tu navegador.',
                });
            }
        } catch (error: any) {
             toast({
                variant: 'destructive',
                title: 'Error de Notificación',
                description: `No se pudo obtener el token: ${error.message}`,
            });
        } finally {
            setIsLoading(false);
        }
    };
    
    return (
        <Button onClick={handleActivate} disabled={isLoading} variant="outline" size="sm" className="bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100 hover:text-blue-800">
            {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bell className="mr-2 h-4 w-4" />}
            Activar Alertas
        </Button>
    );
}
