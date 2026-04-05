'use client';

import { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import type { Service, ServiceStatus } from '@/lib/types';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';

interface RecentServicesProps {
  services: Service[] | null;
  isLoading: boolean;
}

const statusVariant: Record<ServiceStatus, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  'FINALIZADO': 'default',
  'CERRADO': 'default',
  'EN CURSO': 'secondary',
  'ASIGNADO': 'secondary',
  'POR ASIGNAR': 'outline',
  'ANULADO': 'destructive',
  'FALLIDO': 'destructive',
  'PENDIENTE REVISION': 'outline',
  'SOLICITADO': 'outline',
  'SOLICITADU': 'outline',
};

const statusColors: Record<ServiceStatus, string> = {
    'FINALIZADO': 'bg-green-500',
    'CERRADO': 'bg-green-700',
    'EN CURSO': 'bg-yellow-500',
    'ASIGNADO': 'bg-blue-500',
    'POR ASIGNAR': 'bg-orange-500',
    'ANULADO': 'bg-red-500',
    'FALLIDO': 'bg-red-700',
    'PENDIENTE REVISION': 'bg-gray-500',
    'SOLICITADO': 'bg-gray-500',
    'SOLICITADU': 'bg-gray-500',
};


export function RecentServices({ services, isLoading }: RecentServicesProps) {
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  const renderSkeleton = () => (
    Array.from({ length: 5 }).map((_, i) => (
        <TableRow key={i}>
            <TableCell><Skeleton className="h-6 w-24 rounded-full" /></TableCell>
            <TableCell><Skeleton className="h-5 w-32" /></TableCell>
            <TableCell>
                <div className="flex items-center gap-2">
                    <Skeleton className="h-6 w-6 rounded-full" />
                    <Skeleton className="h-5 w-24" />
                </div>
            </TableCell>
            <TableCell><Skeleton className="h-5 w-28" /></TableCell>
            <TableCell><Skeleton className="h-5 w-24" /></TableCell>
        </TableRow>
    ))
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Servicios Recientes</CardTitle>
        <CardDescription>
          Un resumen de los servicios más recientes gestionados.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Estado</TableHead>
              <TableHead>Cliente</TableHead>
              <TableHead>Conductor</TableHead>
              <TableHead>Servicio</TableHead>
              <TableHead>Hora de Inicio</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? renderSkeleton() :
            services && services.length > 0 ? (
                services.slice(0, 5).map((service) => {
                const driverFullName = service.driverName || 'POR ASIGNAR';
                return (
                <TableRow key={service.id}>
                    <TableCell>
                    <Badge variant={statusVariant[service.status]} className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${statusColors[service.status]}`}></span>
                        {service.status}
                    </Badge>
                    </TableCell>
                    <TableCell className="font-medium">{service.clientName}</TableCell>
                    <TableCell>
                        <div className="flex items-center gap-2">
                            <Avatar className="h-6 w-6">
                                <AvatarImage src={service.driver?.profilePictureUrl} alt={driverFullName} />
                                <AvatarFallback>{driverFullName.charAt(0)}</AvatarFallback>
                            </Avatar>
                            {driverFullName}
                        </div>
                    </TableCell>
                    <TableCell>{service.serviceTypeName}</TableCell>
                    <TableCell>
                    {isClient && service.scheduledStartTime ? format(new Date(service.scheduledStartTime), 'd MMM, HH:mm', { locale: es }) : null}
                    </TableCell>
                </TableRow>
                )
            })
            ) : (
                <TableRow>
                    <TableCell colSpan={5} className="text-center text-muted-foreground h-24">
                        No se encontraron servicios.
                    </TableCell>
                </TableRow>
            )
            }
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
