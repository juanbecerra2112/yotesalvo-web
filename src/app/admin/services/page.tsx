import { services } from '@/lib/data';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { MoreHorizontal, PlusCircle } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
  } from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import type { ServiceStatus } from '@/lib/types';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
  
export const metadata: Metadata = {
    title: 'Servicios | Ruta Segura',
};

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

export default function ServicesPage() {
    
  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <div>
            <h1 className="text-3xl font-bold tracking-tight">Servicios</h1>
            <p className="text-muted-foreground">
                Gestiona todos los servicios de la plataforma.
            </p>
        </div>
        <Button asChild>
          <Link href="/admin/services/new">
            <PlusCircle className="mr-2 h-4 w-4" />
            Añadir Servicio
          </Link>
        </Button>
      </header>
      
      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Servicio</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead><span className="sr-only">Acciones</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {services.map((service) => (
                <TableRow key={service.id}>
                  <TableCell className="font-mono text-xs">{service.id}</TableCell>
                  <TableCell className="font-medium">{service.clientName}</TableCell>
                  <TableCell>{service.serviceTypeName}</TableCell>
                  <TableCell>{format(new Date(service.scheduledStartTime), 'd MMM yyyy, HH:mm', { locale: es })}</TableCell>
                  <TableCell>
                      <Badge variant={statusVariant[service.status]}>{service.status}</Badge>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button aria-haspopup="true" size="icon" variant="ghost" className="float-right">
                          <MoreHorizontal className="h-4 w-4" />
                          <span className="sr-only">Toggle menu</span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                        <DropdownMenuItem>Ver Detalles</DropdownMenuItem>
                        <DropdownMenuItem>Editar</DropdownMenuItem>
                        <DropdownMenuItem>Cancelar</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

    