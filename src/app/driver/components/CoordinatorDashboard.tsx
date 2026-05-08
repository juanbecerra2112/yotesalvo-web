
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, doc, updateDoc, where, getDocs, writeBatch, addDoc, serverTimestamp, getDoc } from 'firebase/firestore';
import {
  startOfDay,
  endOfDay,
  isWithinInterval,
  format,
  parseISO,
} from 'date-fns';
import { es } from 'date-fns/locale';
import Link from 'next/link';

import type {
  Service,
  Client,
  Driver,
  Vehicle,
  VehicleManufacturer,
  VehicleModel,
  ServiceType,
  Company,
  ServiceStatus,
  Notification,
  TaxiMovil,
} from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose
} from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import {
  Loader2,
  CarTaxiFront,
  UserCheck,
  Phone,
  MessageSquare,
  FileText,
  History,
  Briefcase,
  BarChart,
  Clock
} from 'lucide-react';
import { Combobox } from '@/components/ui/combobox';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { AddressMapTooltip } from '@/app/admin/monitor/components/address-map-tooltip';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import ServiceLogDialog from './ServiceLogDialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';


type RawService = Omit<
  Service,
  'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'
> & {
  id: string;
  clientId: string;
  driverId: string;
  vehicleId: string;
  companyName?: string;
  destination?: string;
  totalPrice?: number;
  valorColaborador?: number;
  notes?: string;
  assignedMovilId?: string;
};

type FullVehicle = Vehicle & {
  model: VehicleModel & { manufacturer: VehicleManufacturer };
};

type FullService = RawService & {
    client: Client;
    driver: Driver | undefined;
    vehicle: FullVehicle;
    serviceType: ServiceType;
};

function AssignMovilDialog({
  isOpen,
  setIsOpen,
  service,
  moviles,
}: {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  service: FullService | null;
  moviles: TaxiMovil[];
}) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [selectedMovilId, setSelectedMovilId] = useState<string>('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    
    useEffect(() => {
        if (service) {
            setSelectedMovilId(service.assignedMovilId || '');
        }
    }, [service]);
    
    const movilOptions = useMemo(() => [...moviles].filter(m => m.activo).sort((a,b) => a.patente.localeCompare(b.patente, 'es', { sensitivity: 'base'})).map(m => ({ value: m.id, label: `${m.patente} - ${m.nombreConductor}` })), [moviles]);

    const handleSave = async () => {
        if (!service || !firestore || !selectedMovilId) return;
        
        setIsSubmitting(true);
        try {
            const serviceRef = doc(firestore, 'services', service.id);
            const selectedMovil = moviles.find(m => m.id === selectedMovilId);

            if (!selectedMovil) {
                throw new Error("Móvil seleccionado no es válido.");
            }

            const dataToUpdate: any = { 
                assignedMovilId: selectedMovilId,
                // Mantenemos driverId apuntando al móvil para que los conductores vean sus servicios asignados
                driverId: selectedMovilId, 
                driverName: (selectedMovil.nombreConductor || '').toUpperCase(), 
            };

            if (!service.assignedMovilId) {
                dataToUpdate.movilStatus = 'PENDIENTE';
            }

            await updateDoc(serviceRef, dataToUpdate);

            toast({ title: "Móvil Asignado", description: `El servicio ha sido asignado a ${selectedMovil.nombreConductor}.` });
            setIsOpen(false);
        } catch (error: any) {
            console.error("Error assigning movil:", error);
            toast({ variant: 'destructive', title: "Error", description: `No se pudo asignar el móvil: ${error.message}` });
        } finally {
            setIsSubmitting(false);
        }
    };

    if (!service) return null;

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Asignar Móvil (Taxi)</DialogTitle>
                    <DialogDescription>
                        Servicio: {service.serviceTypeName} para {service.clientName}
                    </DialogDescription>
                </DialogHeader>
                <div className="py-4">
                    <Label>Móvil</Label>
                    <Combobox
                        options={movilOptions}
                        value={selectedMovilId}
                        onChange={setSelectedMovilId}
                        placeholder="-- Seleccionar Móvil --"
                        searchPlaceholder="Buscar móvil..."
                    />
                </div>
                <DialogFooter>
                    <DialogClose asChild><Button type="button" variant="outline">Cancelar</Button></DialogClose>
                    <Button onClick={handleSave} disabled={isSubmitting || !selectedMovilId}>
                        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Asignar Móvil
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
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
    'SOLICITADO': 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700',
    'SOLICITADU': 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700',
};


export default function CoordinatorDashboard({ coordinatorId }: { coordinatorId: string }) {
  const firestore = useFirestore();
  const [dateFrom, setDateFrom] = useState<Date | undefined>(new Date());
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [searchTerm, setSearchTerm] = useState('');
  const [isAssignMovilDialogOpen, setIsAssignMovilDialogOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<FullService | null>(null);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [logServiceId, setLogServiceId] = useState<string | null>(null);

  const movilesQuery = useMemoFirebase(() => (firestore && coordinatorId) ? query(collection(firestore, 'taxi_moviles'), where('coordinatorUid', '==', coordinatorId)) : null, [firestore, coordinatorId]);
  const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);
  const movilMap = useMemo(() => new Map(moviles?.map(m => [m.id, m])), [moviles]);

  const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
  const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

  const taxiServiceTypeIds = useMemo(() => {
    if (!serviceTypes) return null;
    const taxiServiceNames = [
        'TAXI GRUA', 
        'TAXI SOS (IDA)', 
        'TAXI SOS (VUELTA)', 
        'TAXI AEROPUERTO (IDA)', 
        'TAXI AEROPUERTO (VUELTA)', 
        'SERVICIO YOTESALVO'
    ];
    return serviceTypes.filter(st => st.name && taxiServiceNames.includes(st.name.toUpperCase())).map(st => st.id);
  }, [serviceTypes]);

  const servicesQuery = useMemoFirebase(() => {
    if (!firestore || !coordinatorId || !taxiServiceTypeIds || taxiServiceTypeIds.length === 0) return null;
    return query(
        collection(firestore, 'services'), 
        where('driverId', '==', coordinatorId), 
        where('serviceTypeId', 'in', taxiServiceTypeIds)
    );
  }, [firestore, coordinatorId, taxiServiceTypeIds]);
  
  const { data: rawServices, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);

  const processedServices = useMemo(() => {
    if (!rawServices) return [];
    return rawServices as FullService[];
  }, [rawServices]);
  
  const filteredAndSortedServices = useMemo(() => {
    if (!processedServices) return [];

    const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

    const filteredList = processedServices.filter(service => {
        if (dateFrom) {
            const serviceDate = parseISO(service.scheduledStartTime);
            if (isNaN(serviceDate.getTime())) return false;
            const filterStart = startOfDay(dateFrom);
            const filterEnd = dateTo ? endOfDay(dateTo) : new Date(8640000000000000);
            if (!isWithinInterval(serviceDate, { start: filterStart, end: filterEnd })) {
                return false;
            }
        }
        
        if (searchTerm) {
             const lowerSearchTerm = searchTerm.toLowerCase();
             const searchableText = [
                service.clientName,
                service.companyName,
                service.clientInternalId,
                service.prestacionIdentifier,
                service.origin,
                service.destination,
                movilMap.get(service.assignedMovilId || '')?.nombreMovil,
                movilMap.get(service.assignedMovilId || '')?.patente
             ].filter(Boolean).join(' ').toLowerCase();
             if(!searchableText.includes(lowerSearchTerm)) return false;
        }
        return true;
    });

    const servicesToShow = (dateFrom || dateTo)
      ? filteredList
      : filteredList.filter(service => !terminalStatuses.includes(service.status));
      
    servicesToShow.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
    return servicesToShow;

  }, [processedServices, dateFrom, dateTo, searchTerm, movilMap]);

  const servicesByDay = useMemo(() => {
    const grouped = new Map<string, FullService[]>();
    filteredAndSortedServices.forEach(service => {
        const dayKey = format(parseISO(service.scheduledStartTime), 'yyyy-MM-dd');
        if (!grouped.has(dayKey)) grouped.set(dayKey, []);
        grouped.get(dayKey)!.push(service);
    });
    return Array.from(grouped.entries());
  }, [filteredAndSortedServices]);

  const isLoading = isLoadingServices || isLoadingMoviles || isLoadingServiceTypes;

  return (
    <>
      <div className="space-y-6">
        <Card>
            <CardHeader>
                <CardTitle>Acciones de Coordinación</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Button asChild variant="outline" className="h-12 text-base shadow-sm">
                    <Link href={`/driver/${coordinatorId}/moviles`}>
                        <Briefcase className="mr-2 h-4 w-4" />
                        Gestionar Móviles
                    </Link>
                </Button>
                <Button asChild variant="outline" className="h-12 text-base shadow-sm">
                    <Link href={`/driver/${coordinatorId}/production`}>
                        <BarChart className="mr-2 h-4 w-4" />
                        Producción Mensual
                    </Link>
                </Button>
                 <Button asChild variant="outline" className="h-12 text-base shadow-sm">
                    <Link href={`/driver/${coordinatorId}/pending-services`}>
                        <Clock className="mr-2 h-4 w-4" />
                        Cierres Pendientes
                    </Link>
                </Button>
            </CardContent>
        </Card>
        
        <Card>
            <CardHeader>
                <CardTitle>Centro de Control de Taxis</CardTitle>
                <CardDescription>
                    {filteredAndSortedServices.length} servicio(s) encontrado(s) para gestionar.
                </CardDescription>
            </CardHeader>
            <CardContent>
                 <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                    <Input
                        type="date"
                        value={dateFrom ? format(dateFrom, 'yyyy-MM-dd') : ''}
                        onChange={(e) => setDateFrom(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)}
                    />
                    <Input
                        type="date"
                        value={dateTo ? format(dateTo, 'yyyy-MM-dd') : ''}
                        onChange={(e) => setDateTo(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)}
                    />
                    <Input placeholder="Buscar por cliente, empresa, origen..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                </div>
                 <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Hora</TableHead>
                            <TableHead className="min-w-[150px]">Servicio</TableHead>
                            <TableHead className="min-w-[180px]">Cliente / Empresa</TableHead>
                            <TableHead className="min-w-[300px]">Ruta</TableHead>
                            <TableHead>Móvil / Conductor</TableHead>
                            <TableHead>Estado</TableHead>
                            <TableHead className="text-right">Acciones</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {isLoading ? (
                            Array.from({ length: 5 }).map((_, i) => (
                                <TableRow key={i}>
                                    <TableCell colSpan={7}><Skeleton className="h-8 w-full" /></TableCell>
                                </TableRow>
                            ))
                        ) : servicesByDay.length > 0 ? (
                            servicesByDay.map(([day, servicesInDay]) => (
                                <React.Fragment key={day}>
                                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                                        <TableCell colSpan={7} className="py-3">
                                            <h3 className="font-semibold text-base text-foreground capitalize">
                                                {format(parseISO(day), "EEEE, d 'de' MMMM", { locale: es })}
                                            </h3>
                                        </TableCell>
                                    </TableRow>
                                    {servicesInDay.map(service => {
                                        const movil = service.assignedMovilId ? movilMap.get(service.assignedMovilId) : null;
                                        return (
                                            <TableRow key={service.id}>
                                                <TableCell className="font-medium">{format(parseISO(service.scheduledStartTime), "HH:mm")}</TableCell>
                                                <TableCell>{service.serviceTypeName}</TableCell>
                                                <TableCell>
                                                    <div className="flex flex-col gap-0.5">
                                                        <span className="font-bold text-sm">{service.clientName}</span>
                                                        <div className="flex flex-col text-[10px] leading-tight text-muted-foreground uppercase">
                                                            <span>{service.companyName || 'PARTICULAR'}</span>
                                                            {service.clientInternalId && <span className="font-mono">ID: {service.clientInternalId}</span>}
                                                        </div>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="max-w-xs truncate">
                                                    <AddressMapTooltip origin={service.origin} destination={service.destination} />
                                                </TableCell>
                                                <TableCell>
                                                    {movil ? (
                                                        <div>
                                                            <span className="font-semibold">{movil.patente}</span>
                                                            <p className="text-xs text-muted-foreground uppercase">{movil.nombreConductor}</p>
                                                        </div>
                                                    ) : (
                                                        <Badge variant="destructive">Sin Asignar</Badge>
                                                    )}
                                                </TableCell>
                                                <TableCell><Badge className={cn('border', statusColors[service.status])}>{service.status}</Badge></TableCell>
                                                <TableCell className="text-right">
                                                    <div className="flex gap-1 justify-end">
                                                        <Button variant="outline" size="sm" onClick={() => { setSelectedService(service); setIsAssignMovilDialogOpen(true); }}>
                                                            <CarTaxiFront className="mr-2 h-4 w-4" />
                                                            Asignar
                                                        </Button>
                                                        
                                                        <TooltipProvider>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Button 
                                                                        variant="ghost" 
                                                                        size="icon" 
                                                                        className="h-8 w-8" 
                                                                        onClick={() => { setLogServiceId(service.id); setIsLogOpen(true); }}
                                                                    >
                                                                        <History className="h-4 w-4" />
                                                                    </Button>
                                                                </TooltipTrigger>
                                                                <TooltipContent><p>Ver Bitácora</p></TooltipContent>
                                                            </Tooltip>
                                                        </TooltipProvider>

                                                        {service.status === 'FINALIZADO' && service.reportUrl && (
                                                            <TooltipProvider>
                                                                <Tooltip>
                                                                    <TooltipTrigger asChild>
                                                                        <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                                                                            <a href={service.reportUrl} target="_blank" rel="noopener noreferrer">
                                                                                <FileText className="h-4 w-4" />
                                                                            </a>
                                                                        </Button>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent><p>Ver Formulario</p></TooltipContent>
                                                                </Tooltip>
                                                            </TooltipProvider>
                                                        )}

                                                        <TooltipProvider>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                                                                        <a href={`tel:${service.clientPhone}`}><Phone className="h-4 w-4" /></a>
                                                                    </Button>
                                                                </TooltipTrigger>
                                                                <TooltipContent><p>Llamar Cliente</p></TooltipContent>
                                                            </Tooltip>
                                                        </TooltipProvider>

                                                        <TooltipProvider>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
                                                                        <a href={`https://wa.me/${service.clientPhone?.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">
                                                                            <MessageSquare className="h-4 w-4" />
                                                                        </a>
                                                                    </Button>
                                                                </TooltipTrigger>
                                                                <TooltipContent><p>WhatsApp Cliente</p></TooltipContent>
                                                            </Tooltip>
                                                        </TooltipProvider>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        )
                                    })}
                                </React.Fragment>
                            ))
                        ) : (
                             <TableRow>
                                <TableCell colSpan={7} className="text-center h-24 text-muted-foreground">
                                    No hay servicios de taxi para mostrar con los filtros actuales.
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
      </div>
       <AssignMovilDialog
            isOpen={isAssignMovilDialogOpen}
            setIsOpen={setIsAssignMovilDialogOpen}
            service={selectedService}
            moviles={moviles ?? []}
        />
        <ServiceLogDialog 
            isOpen={isLogOpen}
            setIsOpen={setIsLogOpen}
            serviceId={logServiceId}
        />
    </>
  )
}
