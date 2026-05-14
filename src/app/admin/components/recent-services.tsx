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
import { cn } from '@/lib/utils';

interface RecentServicesProps {
  services: Service[] | null;
  isLoading: boolean;
}

const statusColors: Record<ServiceStatus, string> = {
    'FINALIZADO': 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900/40 dark:text-green-300 dark:border-green-700',
    'CERRADO': 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900/40 dark:text-green-300 dark:border-green-700',
    'EN CURSO': 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700',
    'ASIGNADO': 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/40 dark:text-sky-300 dark:border-sky-700',
    'POR ASIGNAR': 'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/40 dark:text-yellow-300 dark:border-yellow-700',
    'ANULADO': 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700',
    'FALLIDO': 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700',
    'PENDIENTE REVISION': 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700',
    'PENDIENTE REVISION TAXI': 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700',
    'SOLICITADO': 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700',
    'SOLICITADU': 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700',
};


export function RecentServices({ services, isLoading }: RecentServicesProps) {
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  const render skeleton = () => (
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
                      <Badge className={cn('border font-normal', statusColors[service.status])}>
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
