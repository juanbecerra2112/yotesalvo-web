'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where, orderBy, limit, getDocs } from 'firebase/firestore';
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
import { ChevronDown, History, FileText, Search, Eye, X, Loader2 } from 'lucide-react';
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

type ExpedienteStatus = 'INGRESADO' | 'EN CURSO' | 'FINALIZADO';

const statusColors: Record<ServiceStatus, string> = {
    'FINALIZADO': 'bg-green-100 text-green-800 border-green-200',
    'CERRADO': 'bg-green-100 text-green-800 border-green-200',
    'EN CURSO': 'bg-blue-100 text-blue-800 border-blue-200',
    'ASIGNADO': 'bg-sky-100 text-sky-800 border-sky-200',
    'POR ASIGNAR': 'bg-yellow-100 text-yellow-800 border-yellow-200',
    'ANULADO': 'bg-red-100 text-red-800 border-red-200',
    'FALLIDO': 'bg-red-100 text-red-800 border-red-200',
    'PENDIENTE REVISION': 'bg-gray-100 text-gray-800 border-gray-200',
    'PENDIENTE REVISION TAXI': 'bg-gray-100 text-gray-800 border-gray-200',
    'SOLICITADO': 'bg-gray-100 text-gray-800 border-gray-200',
    'SOLICITADU': 'bg-gray-100 text-gray-800 border-gray-200',
};

const expedienteStatusColors: Record<ExpedienteStatus, string> = {
    'FINALIZADO': 'bg-green-100 text-green-800 border-green-200',
    'EN CURSO': 'bg-yellow-100 text-yellow-800 border-yellow-200',
    'INGRESADO': 'bg-gray-200 text-gray-700 border-gray-300',
};

const MAP_LIBRARIES: ("places" | "drawing" | "geometry" | "localContext" | "visualization")[] = ['places', 'geometry'];

const searchFields = [
    { value: 'clientInternalId', label: 'N° expediente' },
    { value: 'vehiclePlateNumber', label: 'Patente' },
    { value: 'clientName', label: 'Nombre Cliente' },
];

const getExpedienteStatus = (prestaciones: Service[]): ExpedienteStatus => {
    if (!prestaciones || prestaciones.length === 0) {
      return 'INGRESADO';
    }
  
    const total = prestaciones.length;
    const finalizadosCount = prestaciones.filter(
      p => p.status?.trim().toUpperCase() === 'FINALIZADO'
    ).length;
  
    if (finalizadosCount === 0) {
        return 'INGRESADO';
    } else if (finalizadosCount === total) {
      return 'FINALIZADO';
    } else {
      return 'EN CURSO';
    }
};

interface Expediente {
  id: string;
  clientInternalId?: string;
  clientName?: string;
  vehicleManufacturerName?: string;
  vehicleModelName?: string;
  vehiclePlateNumber?: string;
  prestaciones: Service[];
  expedienteStatus: ExpedienteStatus;
}

export default function AuxiliaDashboardPage() {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [openLogServiceId, setOpenLogServiceId] = useState<string | null>(null);
    const [detailService, setDetailService] = useState<Service | null>(null);

    const [searchField, setSearchField] = useState('clientInternalId');
    const [searchTerm, setSearchTerm] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [displayedExpedientes, setDisplayedExpedientes] = useState<Expediente[]>([]);
    
    const { isLoaded, loadError } = useJsApiLoader({
        id: 'google-maps-script',
        googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
        libraries: MAP_LIBRARIES,
    });

    const servicesQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(
            collection(firestore, 'services'),
            where('companyName', '==', 'AUXILIA CLUB ASISTENCIA S.A.'),
            orderBy('clientInternalId', 'desc'),
            limit(500)
        );
    }, [firestore]);

    const { data: initialServices, isLoading } = useCollection<Service>(servicesQuery);

    const processServicesIntoExpedientes = (servicesToProcess: Service[] | null): Expediente[] => {
        if (!servicesToProcess) return [];
        
        const grouped = new Map<string, Service[]>();
        for (const service of servicesToProcess) {
            const expedienteId = service.expedienteId || service.id;
            if (!grouped.has(expedienteId)) {
                grouped.set(expedienteId, []);
            }
            grouped.get(expedienteId)!.push(service);
        }

        const expedientesArray = Array.from(grouped.values()).map(serviceGroup => {
            serviceGroup.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
            const mainService = serviceGroup[0];
            return {
                id: mainService.expedienteId || mainService.id,
                clientInternalId: mainService.clientInternalId,
                clientName: mainService.clientName,
                vehicleManufacturerName: mainService.vehicleManufacturerName,
                vehicleModelName: mainService.vehicleModelName,
                vehiclePlateNumber: mainService.vehiclePlateNumber,
                prestaciones: serviceGroup,
                expedienteStatus: getExpedienteStatus(serviceGroup),
            };
        });

        // Sort by 'clientInternalId' numerically in descending order.
        expedientesArray.sort((a, b) => {
            const idA = String(a.clientInternalId || '');
            const idB = String(b.clientInternalId || '');
            return idB.localeCompare(idA, undefined, { numeric: true, sensitivity: 'base' });
        });
        
        return expedientesArray;
    };

    const initialExpedientes = useMemo(() => processServicesIntoExpedientes(initialServices), [initialServices]);

    useEffect(() => {
        if (!isSearching) {
            setDisplayedExpedientes(initialExpedientes);
        }
    }, [initialExpedientes, isSearching]);

    const handleSearch = async () => {
        if (!searchTerm.trim()) {
            handleClearSearch();
            return;
        }

        setIsSearching(true);
        
        const lowercasedFilter = searchTerm.toLowerCase();
        const localResults = initialExpedientes.filter(expediente => {
            const searchTarget = expediente[searchField as keyof Expediente] as string | undefined;
             return searchTarget?.toLowerCase().includes(lowercasedFilter);
        });
        
        if (localResults.length > 0) {
            setDisplayedExpedientes(localResults);
            setIsSearching(false);
            return;
        }

        toast({ title: 'Búsqueda local sin resultados.', description: 'Buscando en registros históricos...' });
        
        try {
            if (!firestore) throw new Error("Firestore not available");
            const remoteQuery = query(
                collection(firestore, 'services'),
                where('companyName', '==', 'AUXILIA CLUB ASISTENCIA S.A.'),
                where(searchField, '>=', searchTerm.toUpperCase()),
                where(searchField, '<=', searchTerm.toUpperCase() + '\uf8ff')
            );
            const querySnapshot = await getDocs(remoteQuery);
            const remoteServices = querySnapshot.docs.map(doc => doc.data() as Service);
            
            const remoteExpedientes = processServicesIntoExpedientes(remoteServices);
            setDisplayedExpedientes(remoteExpedientes);
            
            if (remoteExpedientes.length === 0) {
                toast({ variant: 'destructive', title: 'Búsqueda sin Resultados', description: 'No se encontraron expedientes históricos para su criterio.' });
            }

        } catch (error) {
            console.error("Remote search error:", error);
            toast({ variant: 'destructive', title: 'Error en Búsqueda', description: 'No se pudo realizar la búsqueda en el servidor.' });
        } finally {
            setIsSearching(false);
        }
    };
    
    const handleClearSearch = () => {
        setSearchTerm('');
        setDisplayedExpedientes(initialExpedientes);
    }

    const [openExpediente, setOpenExpediente] = useState<string | null>(null);

    return (
        <>
            <div className="space-y-6">
                <header>
                    <h1 className="text-3xl font-bold tracking-tight">Panel de Control Operativo</h1>
                    <p className="text-muted-foreground">
                        Seguimiento en tiempo real de los servicios de asistencia solicitados por Auxilia.
                    </p>
                </header>

                <Card className="overflow-hidden">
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
                            <div className="relative flex-1">
                                <Input 
                                    placeholder="Ingresa el término y presiona 'Buscar'..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSearch();
                                    }}
                                />
                                {searchTerm && (
                                    <Button variant="ghost" size="icon" className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7" onClick={handleClearSearch}>
                                        <X className="h-4 w-4 text-muted-foreground" />
                                    </Button>
                                )}
                            </div>
                            <Button onClick={handleSearch} disabled={isSearching} className="w-full sm:w-auto">
                                {isSearching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                                Buscar
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent className="pt-0">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-12"></TableHead>
                                    <TableHead>N° expediente</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead>Cliente</TableHead>
                                    <TableHead>Marca</TableHead>
                                    <TableHead>Modelo</TableHead>
                                    <TableHead>Patente</TableHead>
                                </TableRow>
                            </TableHeader>
                             <tbody>
                                {isLoading || isSearching ? (
                                    Array.from({ length: 5 }).map((_, i) => (
                                        <TableRow key={`skeleton-${i}`}>
                                            <TableCell colSpan={7}><Skeleton className="h-8 w-full" /></TableCell>
                                        </TableRow>
                                    ))
                                ) : displayedExpedientes.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={7} className="text-center h-24 text-muted-foreground">
                                            {searchTerm ? "No se encontraron expedientes que coincidan con su búsqueda." : "No hay expedientes recientes."}
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    displayedExpedientes.map(expediente => (
                                        <React.Fragment key={expediente.id}>
                                            <TableRow 
                                                onClick={() => setOpenExpediente(openExpediente === expediente.id ? null : expediente.id)}
                                                className="cursor-pointer border-b even:bg-orange-50 hover:bg-orange-100 transition-colors duration-150"
                                            >
                                                <TableCell>
                                                    <ChevronDown className={`h-4 w-4 transition-transform ${openExpediente === expediente.id ? 'rotate-180' : ''}`} />
                                                </TableCell>
                                                <TableCell className="font-mono text-xs font-semibold text-slate-900">{expediente.clientInternalId || expediente.id.substring(0, 7)}</TableCell>
                                                <TableCell>
                                                    <Badge className={cn('border', expedienteStatusColors[expediente.expedienteStatus])}>
                                                        {expediente.expedienteStatus}
                                                    </Badge>
                                                </TableCell>
                                                <TableCell>{expediente.clientName}</TableCell>
                                                <TableCell>{expediente.vehicleManufacturerName}</TableCell>
                                                <TableCell>{expediente.vehicleModelName}</TableCell>
                                                <TableCell className="font-mono">{expediente.vehiclePlateNumber}</TableCell>
                                            </TableRow>
                                            {openExpediente === expediente.id && (
                                                <TableRow>
                                                    <TableCell colSpan={7} className="p-0">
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
                                                                        const hasReport = !!prestacion.reportUrl;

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
                                                                                        disabled={!isFinalizado}
                                                                                        className={cn(
                                                                                            isFinalizado
                                                                                                ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer pointer-events-auto'
                                                                                                : 'bg-gray-300 text-gray-500 cursor-not-allowed pointer-events-none opacity-60'
                                                                                        )}
                                                                                        onClick={() => {
                                                                                            if (isFinalizado && hasReport) {
                                                                                                window.open(prestacion.reportUrl, '_blank', 'noopener,noreferrer');
                                                                                            } else if (isFinalizado && !hasReport) {
                                                                                                toast({
                                                                                                    title: "Formulario en Proceso",
                                                                                                    description: "El documento aún se está generando. Por favor, intente de nuevo en unos momentos.",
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
