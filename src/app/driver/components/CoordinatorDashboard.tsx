
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, orderBy, doc, updateDoc, where, getDocs, writeBatch, addDoc, serverTimestamp, getDoc } from 'firebase/firestore';
import {
  startOfDay,
  endOfDay,
  isWithinInterval,
  format,
  parseISO,
  isBefore,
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
  Clock,
  Edit2,
  Smartphone,
  MousePointer2,
  ShieldCheck
} from 'lucide-react';
import { Combobox } from '@/components/ui/combobox';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { AddressMapTooltip } from '@/app/admin/monitor/components/address-map-tooltip';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import ServiceLogDialog from './ServiceLogDialog';
import { Tooltip, TooltipProvider, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import EditContactDialog from './EditContactDialog';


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
  assignedMovilPlate?: string;
  assignedMovilDriverName?: string;
};

type FullService = RawService & {
    client: Client;
    driver: Driver | undefined;
    vehicle: any;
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
                assignedMovilPlate: selectedMovil.patente,
                assignedMovilDriverName: (selectedMovil.nombreConductor || '').toUpperCase(),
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
  const { user: currentUser, isUserLoading } = useUser();
  const coordinadorasTaxi = ["qTIQeKOi2VRF43A6tLCCOgRwZqW2", "4ZAUPI5obGerNmK0bqPAeq8BTSt1"];

  const [dateFrom, setDateFrom] = useState<Date | undefined>(new Date());
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [searchTerm, setSearchTerm] = useState('');
  const [isAssignMovilDialogOpen, setIsAssignMovilDialogOpen] = useState(false);
  const [isEditContactOpen, setIsEditContactOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<FullService | null>(null);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [logServiceId, setLogServiceId] = useState<string | null>(null);

  const movilesQuery = useMemoFirebase(() => (firestore && !isUserLoading && currentUser && coordinatorId) ? query(collection(firestore, 'taxi_moviles'), where('coordinatorUid', '==', coordinatorId)) : null, [firestore, coordinatorId, isUserLoading, currentUser]);
  const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);
  const movilMap = useMemo(() => new Map(moviles?.map(m => [m.id, m])), [moviles]);

  const serviceTypesQuery = useMemoFirebase(() => (firestore && !isUserLoading && currentUser) ? collection(firestore, 'serviceTypes') : null, [firestore, isUserLoading, currentUser]);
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
    // CRITICAL GUARD: Bloqueamos la ejecución de la consulta si la sesión está cargando o no hay usuario
    if (!firestore || isUserLoading || !currentUser || !coordinatorId || !taxiServiceTypeIds || taxiServiceTypeIds.length === 0) return null;

    let finalCoordinatorId = coordinatorId;
    if (coordinadorasTaxi.includes(currentUser.uid)) {
        finalCoordinatorId = currentUser.uid;
    }

    return query(
        collection(firestore, 'services'), 
        where('driverId', '==', finalCoordinatorId), 
        where('serviceTypeId', 'in', taxiServiceTypeIds)
    );
  }, [firestore, coordinatorId, taxiServiceTypeIds, currentUser, isUserLoading]);
  
  const { data: rawServices, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);

  const processedServices = useMemo(() => {
    if (!rawServices) return [];
    return rawServices as FullService[];
  }, [rawServices]);

  const pendingClosuresCount = useMemo(() => {
    const now = new Date();
    const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'FALLIDO', 'ANULADO'];
    return processedServices.filter(s => {
        if (!s.scheduledStartTime) return false;
        const serviceDate = parseISO(s.scheduledStartTime);
        return !terminalStatuses.includes(s.status) && isBefore(serviceDate, now);
    }).length;
  }, [processedServices]);
  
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
                service.assignedMovilPlate,
                service.assignedMovilDriverName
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

  }, [processedServices, dateFrom, dateTo, searchTerm]);

  const closureStats = useMemo(() => {
    const finishedServices = filteredAndSortedServices.filter(s => 
        ['FINALIZADO', 'FALLIDO', 'CERRADO'].includes(s.status)
    );
    const total = finishedServices.length;
    if (total === 0) return { appPct: 0, manualPct: 0, appCount: 0, manualCount: 0 };
    
    const appCount = finishedServices.filter(s => !!s.assignedMovilId).length;
    const manualCount = total - appCount;
    
    return {
        appPct: Number(((appCount / total) * 100).toFixed(1)),
        manualPct: Number(((manualCount / total) * 100).toFixed(1)),
        appCount,
        manualCount
    };
  }, [filteredAndSortedServices]);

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

  // EARLY RETURN PARA BLOQUEAR EL RENDERIZADO SI NO HAY SESIÓN
  if (isUserLoading) {
      return (
          <div className="flex flex-col items-center justify-center p-20 gap-4 bg-muted/10 rounded-xl border border-dashed">
              <Loader2 className="h-10 w-10 animate-spin text-primary" />
              <div className="text-center">
                <p className="text-sm font-black text-slate-800 uppercase tracking-tighter">Validando Sesión Despacho</p>
                <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">Sincronizando con Firebase Auth...</p>
              </div>
          </div>
      );
  }

  if (!currentUser) return null;

  return (
    <>
      <div className="space-y-6 w-full mx-auto">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-4">
            <Card className="flex-1">
                <CardHeader className="py-3 px-4">
                    <CardTitle className="text-sm font-medium">Acciones Rápidas</CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Button asChild variant="outline" size="sm" className="h-9 text-xs">
                        <Link href={`/driver/${coordinatorId}/moviles`}>
                            <Briefcase className="mr-2 h-3.5 w-3.5" />
                            Móviles
                        </Link>
                    </Button>
                    <Button asChild variant="outline" size="sm" className="h-9 text-xs">
                        <Link href={`/driver/${coordinatorId}/production`}>
                            <BarChart className="mr-2 h-3.5 w-3.5" />
                            Producción
                        </Link>
                    </Button>
                    <Button asChild variant="outline" size="sm" className="h-9 text-xs">
                        <Link href={`/driver/${coordinatorId}/pending-services`}>
                            <Clock className="mr-2 h-3.5 w-3.5" />
                            Cierres
                            {pendingClosuresCount > 0 && (
                                <span className="bg-red-600 text-white animate-pulse rounded-full px-2 py-0.5 text-xs font-bold ml-2">
                                    {pendingClosuresCount}
                                </span>
                            )}
                        </Link>
                    </Button>
                </CardContent>
            </Card>

            <Card className="w-full lg:w-80">
                <CardHeader className="py-3 px-4">
                    <CardTitle className="text-sm font-medium">Eficiencia de la App (Serv. Terminados)</CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-4 flex items-center justify-between">
                    <div className="flex flex-col items-center">
                        <span className="text-xs text-muted-foreground uppercase font-bold mb-1">Vía App</span>
                        <Badge className="bg-green-100 text-green-700 border-green-200 text-lg py-1 px-3">
                            <Smartphone className="mr-1.5 h-4 w-4" />
                            {closureStats.appPct}%
                        </Badge>
                    </div>
                    <div className="h-8 w-px bg-border mx-2" />
                    <div className="flex flex-col items-center">
                        <span className="text-xs text-muted-foreground uppercase font-bold mb-1">Manual</span>
                        <Badge className="bg-red-50 text-red-700 border-red-100 text-lg py-1 px-3">
                            <MousePointer2 className="mr-1.5 h-4 w-4" />
                            {closureStats.manualPct}%
                        </Badge>
                    </div>
                </CardContent>
            </Card>
        </div>
        
        <Card className="w-full">
            <CardHeader className="pb-3 border-b">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <CardTitle>Centro de Control de Taxis</CardTitle>
                        <CardDescription>
                            {filteredAndSortedServices.length} servicio(s) encontrado(s) para gestionar.
                        </CardDescription>
                    </div>
                    <div className="flex wrap items-center gap-2">
                        <Input
                            type="date"
                            className="w-40 h-9 text-xs"
                            value={dateFrom ? format(dateFrom, 'yyyy-MM-dd') : ''}
                            onChange={(e) => setDateFrom(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)}
                        />
                        <Input
                            type="date"
                            className="w-40 h-9 text-xs"
                            value={dateTo ? format(dateTo, 'yyyy-MM-dd') : ''}
                            onChange={(e) => setDateTo(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)}
                        />
                        <div className="relative w-full sm:w-64">
                            <Input 
                                placeholder="Buscar por cliente, empresa, origen..." 
                                className="h-9 text-xs pl-8"
                                value={searchTerm} 
                                onChange={(e) => setSearchTerm(e.target.value)} 
                            />
                            <div className="absolute left-2.5 top-2.5 text-muted-foreground">
                                <History className="h-4 w-4 opacity-50" />
                            </div>
                        </div>
                    </div>
                </div>
            </CardHeader>
            <CardContent className="p-0">
                 <Table>
                    <TableHeader className="bg-muted/50">
                        <TableRow>
                            <TableHead className="w-20 py-2">Hora</TableHead>
                            <TableHead className="min-w-[150px] py-2">Servicio</TableHead>
                            <TableHead className="min-w-[200px] py-2">Cliente / Empresa</TableHead>
                            <TableHead className="min-w-[280px] py-2">Ruta</TableHead>
                            <TableHead className="w-48 py-2">Móvil / Conductor</TableHead>
                            <TableHead className="w-32 py-2">Estado</TableHead>
                            <TableHead className="text-right pr-4 py-2">Acciones</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {isLoading ? (
                            Array.from({ length: 5 }).map((_, i) => (
                                <TableRow key={i}>
                                    <TableCell colSpan={7} className="py-2"><Skeleton className="h-8 w-full" /></TableCell>
                                </TableRow>
                            ))
                        ) : servicesByDay.length > 0 ? (
                            servicesByDay.map(([day, servicesInDay]) => (
                                <React.Fragment key={day}>
                                    <TableRow className="bg-muted/30 hover:bg-muted/30 border-y">
                                        <TableCell colSpan={7} className="py-2 px-4">
                                            <h3 className="font-bold text-xs text-muted-foreground uppercase tracking-wider">
                                                {format(parseISO(day), "EEEE, d 'de' MMMM", { locale: es })}
                                            </h3>
                                        </TableCell>
                                    </TableRow>
                                    {servicesInDay.map(service => {
                                        return (
                                            <TableRow key={service.id} className="hover:bg-muted/10 transition-colors">
                                                <TableCell className="font-mono text-xs font-semibold py-2">{format(parseISO(service.scheduledStartTime), "HH:mm")}</TableCell>
                                                <TableCell className="text-xs font-medium py-2">{service.serviceTypeName}</TableCell>
                                                <TableCell className="py-2">
                                                    <div className="flex items-start gap-2 group">
                                                        <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                                                            <span className="font-bold text-sm truncate uppercase">{service.clientName}</span>
                                                            <div className="flex flex-col text-[10px] leading-tight text-muted-foreground uppercase">
                                                                <span className="truncate">{service.companyName || 'PARTICULAR'}</span>
                                                                {service.clientInternalId && <span className="font-mono text-[9px]">ID: {service.clientInternalId}</span>}
                                                            </div>
                                                        </div>
                                                        <Button 
                                                            variant="outline" 
                                                            size="sm" 
                                                            className="h-7 text-[10px] px-2"
                                                            onClick={() => {
                                                                setSelectedService(service);
                                                                setIsEditContactOpen(true);
                                                            }}
                                                        >
                                                            Ver Contacto
                                                        </Button>
                                                    </div>
                                                </TableCell>
                                                <TableCell className="max-w-[280px] py-2">
                                                    <div className="flex flex-col gap-1">
                                                        <AddressMapTooltip origin={service.origin} destination={service.destination} />
                                                        {service.destination && (
                                                            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground uppercase truncate">
                                                                <div className="w-1.5 h-1.5 rounded-full bg-destructive/50" />
                                                                {service.destination}
                                                            </div>
                                                        )}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="py-2">
                                                    {service.assignedMovilId ? (
                                                        <div className="flex flex-col">
                                                            <span className="font-bold text-xs bg-slate-100 px-2 py-0.5 rounded border inline-block w-fit mb-0.5">{service.assignedMovilPlate}</span>
                                                            <p className="text-[10px] text-muted-foreground uppercase truncate font-medium">{service.assignedMovilDriverName}</p>
                                                        </div>
                                                    ) : (
                                                        <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200 text-[10px] py-0 font-bold uppercase">Sin Asignar</Badge>
                                                    )}
                                                </TableCell>
                                                <TableCell className="py-2"><Badge className={cn('border text-[9px] h-5 py-0 font-bold', statusColors[service.status])}>{service.status}</Badge></TableCell>
                                                <TableCell className="text-right pr-4 py-2">
                                                    <div className="flex gap-1 justify-end">
                                                        <Button 
                                                            variant="outline" 
                                                            size="sm" 
                                                            className="h-8 text-[11px] font-bold border-primary/20 text-primary hover:bg-primary/5"
                                                            onClick={() => { setSelectedService(service); setIsAssignMovilDialogOpen(true); }}
                                                        >
                                                            <CarTaxiFront className="mr-1.5 h-3.5 w-3.5" />
                                                            Asignar
                                                        </Button>
                                                        
                                                        <TooltipProvider>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Button 
                                                                        variant="ghost" 
                                                                        size="icon" 
                                                                        className="h-8 w-8 text-muted-foreground" 
                                                                        onClick={() => { setLogServiceId(service.id); setIsLogOpen(true); }}
                                                                    >
                                                                        <History className="h-4 w-4" />
                                                                    </Button>
                                                                </TooltipTrigger>
                                                                <TooltipContent className="text-[10px]">Ver Bitácora</TooltipContent>
                                                            </Tooltip>
                                                        </TooltipProvider>

                                                        {service.status === 'FINALIZADO' && service.reportUrl && (
                                                            <TooltipProvider>
                                                                <Tooltip>
                                                                    <TooltipTrigger asChild>
                                                                        <Button variant="ghost" size="icon" className="h-8 w-8 text-blue-600" asChild>
                                                                            <a href={service.reportUrl} target="_blank" rel="noopener noreferrer">
                                                                                <FileText className="h-4 w-4" />
                                                                            </a>
                                                                        </Button>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent className="text-[10px]">Ver Formulario</TooltipContent>
                                                                </Tooltip>
                                                            </TooltipProvider>
                                                        )}

                                                        <TooltipProvider>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Button variant="ghost" size="icon" className="h-8 w-8 text-teal-600" asChild>
                                                                        <a href={`tel:${service.clientPhone}`}><Phone className="h-4 w-4" /></a>
                                                                    </Button>
                                                                </TooltipTrigger>
                                                                <TooltipContent className="text-[10px]">Llamar Cliente</TooltipContent>
                                                            </Tooltip>
                                                        </TooltipProvider>

                                                        <TooltipProvider>
                                                            <Tooltip>
                                                                <TooltipTrigger asChild>
                                                                    <Button variant="ghost" size="icon" className="h-8 w-8 text-green-600" asChild>
                                                                        <a href={`https://wa.me/${service.clientPhone?.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">
                                                                            <MessageSquare className="h-4 w-4" />
                                                                        </a>
                                                                    </Button>
                                                                </TooltipTrigger>
                                                                <TooltipContent className="text-[10px]">WhatsApp Cliente</TooltipContent>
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
                                <TableCell colSpan={7} className="text-center h-48 text-muted-foreground">
                                    <div className="flex flex-col items-center justify-center gap-2">
                                        <History className="h-8 w-8 opacity-20" />
                                        <p className="text-sm italic">No hay servicios de taxi para mostrar con los filtros actuales.</p>
                                    </div>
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
        <EditContactDialog
            isOpen={isEditContactOpen}
            setIsOpen={setIsEditContactOpen}
            service={selectedService}
        />
        <ServiceLogDialog 
            isOpen={isLogOpen}
            setIsOpen={setIsLogOpen}
            serviceId={logServiceId}
        />
    </>
  )
}
