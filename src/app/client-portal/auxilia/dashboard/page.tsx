
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where, orderBy, limit } from 'firebase/firestore';
import type { Service, ServiceStatus } from '@/lib/types';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { useJsApiLoader } from '@react-google-maps/api';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';

import {
  Card,
  CardHeader,
  CardContent,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ChevronDown, History, FileText, Search, Eye } from 'lucide-react';
import BitacoraDialog from './components/BitacoraDialog';
import ServiceDetailDialog from './components/ServiceDetailDialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const statusColors: Record<ServiceStatus, string> = {
    'FINALIZADO': 'bg-green-100 text-green-800 border-green-200',
    'CERRADO': 'bg-green-100 text-green-800 border-green-200',
    'EN CURSO': 'bg-blue-100 text-blue-800 border-blue-200',
    'ASIGNADO': 'bg-sky-100 text-sky-800 border-sky-200',
    'POR ASIGNAR': 'bg-yellow-100 text-yellow-800 border-yellow-200',
    'ANULADO': 'bg-red-100 text-red-800 border-red-200',
    'FALLIDO': 'bg-red-100 text-red-800 border-red-200',
    'PENDIENTE REVISION': 'bg-gray-100 text-gray-800 border-gray-200',
    'SOLICITADO': 'bg-gray-100 text-gray-800 border-gray-200',
    'SOLICITADU': 'bg-gray-100 text-gray-800 border-gray-200',
};

const searchFields = [
    { value: 'clientInternalId', label: 'Numulario' },
    { value: 'vehiclePlateNumber', label: 'Patente' },
    { value: 'clientName', label: 'Nombre Cliente' },
];

export default function AuxiliaDashboardPage() {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [openLogServiceId, setOpenLogServiceId] = useState<string | null>(null);
    const [detailService, setDetailService] = useState<Service | null>(null);

    const [searchField, setSearchField] = useState('clientInternalId');
    const [searchTerm, setSearchTerm] = useState('');
    const [activeSearch, setActiveSearch] = useState<{ field: string; term: string } | null>(null);

    const { isLoaded, loadError } = useJsApiLoader({
        id: 'google-maps-script', // Unique ID to prevent multiple loads
        googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
        libraries: ['places'],
    });

    const servicesQuery = useMemoFirebase(() => {
        if (!firestore) return null;

        if (activeSearch && activeSearch.term) {
            return query(
                collection(firestore, 'services'),
                where('companyName', '==', 'AUXILIA CLUB ASISTENCIA S.A.'),
                where(activeSearch.field, '==', activeSearch.term.toUpperCase())
            );
        }
        
        return query(
            collection(firestore, 'services'),
            where('companyName', '==', 'AUXILIA CLUB ASISTENCIA S.A.'),
            orderBy('scheduledStartTime', 'desc'),
            limit(50)
        );
    }, [firestore, activeSearch]);

    const { data: services, isLoading } = useCollection<Service>(servicesQuery);

    const handleSearch = () => {
        if (!searchTerm.trim()) {
            setActiveSearch(null);
        } else {
            setActiveSearch({ field: searchField, term: searchTerm });
        }
    };
    
    const expedientes = useMemo(() => {
        if (!services) return [];
        
        const grouped = new Map<string, Service[]>();
        for (const service of services) {
            const expedienteId = service.expedienteId || service.id;
            if (!grouped.has(expedienteId)) {
                grouped.set(expedienteId, []);
            }
            grouped.get(expedienteId)!.push(service);
        }

        return Array.from(grouped.values()).map(serviceGroup => {
            const mainService = serviceGroup.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime())[0];
            serviceGroup.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
            return {
                id: mainService.expedienteId || mainService.id,
                clientInternalId: mainService.clientInternalId,
                clientName: mainService.clientName,
                vehicleManufacturerName: mainService.vehicleManufacturerName,
                vehicleModelName: mainService.vehicleModelName,
                vehiclePlateNumber: mainService.vehiclePlateNumber,
                prestaciones: serviceGroup,
            };
        }).sort((a,b) => {
             const dateA = a.prestaciones[0]?.scheduledStartTime ? parseISO(a.prestaciones[0].scheduledStartTime).getTime() : 0;
             const dateB = b.prestaciones[0]?.scheduledStartTime ? parseISO(b.prestaciones[0].scheduledStartTime).getTime() : 0;
             return dateB - dateA;
        });
    }, [services]);

    const [openExpediente, setOpenExpediente] = useState<string | null>(null);

    return (
        <>
            <div className="space-y-6">
                <header>
                    <h1 className="text-3xl font-bold tracking-tight">Monitor de Expedientes</h1>
                    <p className="text-muted-foreground">
                        Visualización en tiempo real de los servicios solicitados para Auxilia.
                    </p>
                </header>

                <Card>
                    <CardHeader>
                        <div className="flex flex-col sm:flex-row gap-2">
                            <Select value={searchField} onValueChange={setSearchField}>
                                <SelectTrigger className="w-full sm:w-48">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {searchFields.map(field => (
                                        <SelectItem key={field.value} value={field.value}>{field.label}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Input 
                                placeholder="Ingresa el término de búsqueda..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleSearch();
                                }}
                                className="flex-1"
                            />
                            <Button onClick={handleSearch} className="w-full sm:w-auto">
                                <Search className="mr-2 h-4 w-4" />
                                Buscar
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent className="pt-0">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-12"></TableHead>
                                    <TableHead>Numulario</TableHead>
                                    <TableHead>Cliente</TableHead>
                                    <TableHead>Marca</TableHead>
                                    <TableHead>Modelo</TableHead>
                                    <TableHead>Patente</TableHead>
                                </TableRow>
                            </TableHeader>
                             <tbody>
                                {isLoading ? (
                                    Array.from({ length: 5 }).map((_, i) => (
                                        <TableRow key={`skeleton-${i}`}>
                                            <TableCell colSpan={6}><Skeleton className="h-8 w-full" /></TableCell>
                                        </TableRow>
                                    ))
                                ) : expedientes.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={6} className="text-center h-24 text-muted-foreground">
                                            {activeSearch ? 'No se encontraron expedientes que coincidan con su búsqueda.' : 'No se encontraron expedientes.'}
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    expedientes.map(expediente => (
                                        <React.Fragment key={expediente.id}>
                                            <TableRow 
                                                onClick={() => setOpenExpediente(openExpediente === expediente.id ? null : expediente.id)}
                                                className="cursor-pointer border-b"
                                            >
                                                <TableCell>
                                                    <ChevronDown className={`h-4 w-4 transition-transform ${openExpediente === expediente.id ? 'rotate-180' : ''}`} />
                                                </TableCell>
                                                <TableCell className="font-mono text-xs">{expediente.clientInternalId || expediente.id.substring(0, 7)}</TableCell>
                                                <TableCell>{expediente.clientName}</TableCell>
                                                <TableCell>{expediente.vehicleManufacturerName}</TableCell>
                                                <TableCell>{expediente.vehicleModelName}</TableCell>
                                                <TableCell className="font-mono">{expediente.vehiclePlateNumber}</TableCell>
                                            </TableRow>
                                            {openExpediente === expediente.id && (
                                                <TableRow>
                                                    <TableCell colSpan={6} className="p-0">
                                                        <div className="p-4 bg-muted/50">
                                                            <h4 className="font-semibold mb-2 ml-2">Prestaciones del Expediente</h4>
                                                            <Table>
                                                                <TableHeader>
                                                                    <TableRow>
                                                                        <TableHead>Prestación</TableHead>
                                                                        <TableHead>Fecha Programada</TableHead>
                                                                        <TableHead>Estado</TableHead>
                                                                        <TableHead className="text-right">Acciones</TableHead>
                                                                    </TableRow>
                                                                </TableHeader>
                                                                <TableBody>
                                                                    {expediente.prestaciones.map(prestacion => {
                                                                        const isFinalizado = prestacion.status?.trim().toUpperCase() === 'FINALIZADO';
                                                                        return (
                                                                        <TableRow key={prestacion.id}>
                                                                            <TableCell>{prestacion.serviceTypeName}</TableCell>
                                                                            <TableCell>{format(parseISO(prestacion.scheduledStartTime), 'dd-MM-yyyy HH:mm')}</TableCell>
                                                                            <TableCell><Badge className={cn('border', statusColors[prestacion.status])}>{prestacion.status}</Badge></TableCell>
                                                                            <TableCell className="text-right">
                                                                                <div className="flex gap-2 justify-end">
                                                                                    <Button variant="outline" size="sm" onClick={() => setDetailService(prestacion)}>
                                                                                        <Eye className="mr-2 h-4 w-4" /> Vista
                                                                                    </Button>
                                                                                    <Button variant="outline" size="sm" onClick={() => setOpenLogServiceId(prestacion.id)}>
                                                                                        <History className="mr-2 h-4 w-4" /> Bitácora
                                                                                    </Button>
                                                                                     <Button
                                                                                        size="sm"
                                                                                        className={cn(
                                                                                            !isFinalizado 
                                                                                            ? 'bg-gray-300 text-gray-500 cursor-not-allowed pointer-events-none opacity-60' 
                                                                                            : 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer pointer-events-auto'
                                                                                        )}
                                                                                        disabled={!isFinalizado}
                                                                                         onClick={() => {
                                                                                            if (isFinalizado && prestacion.reportUrl) {
                                                                                                window.open(prestacion.reportUrl, '_blank', 'noopener,noreferrer');
                                                                                            } else if (isFinalizado) {
                                                                                                toast({
                                                                                                    title: "Formulario en Proceso",
                                                                                                    description: "El documento del formulario aún se está generando. Por favor, intente de nuevo en unos momentos.",
                                                                                                });
                                                                                            }
                                                                                        }}
                                                                                    >
                                                                                        <FileText className="mr-2 h-4 w-4" /> Formulario
                                                                                    </Button>
                                                                                </div>
                                                                            </TableCell>
                                                                        </TableRow>
                                                                    )})}
                                                                </TableBody>
                                                            </Table>
                                                        </div>
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                        </React.Fragment>
                                    ))
                                )}
                            </tbody>
                        </Table>
                    </CardContent>
                </Card>
            </div>
            <BitacoraDialog isOpen={!!openLogServiceId} setIsOpen={() => setOpenLogServiceId(null)} serviceId={openLogServiceId} />
            <ServiceDetailDialog 
                isOpen={!!detailService} 
                setIsOpen={() => setDetailService(null)} 
                service={detailService}
                isLoaded={isLoaded}
                loadError={loadError}
            />
        </>
    );
}
