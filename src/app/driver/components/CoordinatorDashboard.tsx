'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useFirestore, useCollection, useMemoFirebase, useAuth, useDoc } from '@/firebase';
import { collection, addDoc, doc, writeBatch, query, where, updateDoc } from 'firebase/firestore';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useToast } from '@/hooks/use-toast';
import type { Driver, Service, TaxiMovil, ServiceStatus, ServiceType } from '@/lib/types';
import { format, parseISO, startOfDay, endOfDay, isWithinInterval } from 'date-fns';
import { es } from 'date-fns/locale';
import { useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PlusCircle, Loader2, Power, PowerOff, LogOut, FileText, History, DollarSign, Phone, MessageSquare, CarTaxiFront, Pencil, AlertTriangle, Edit, Briefcase } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import ServiceLogDialog from './ServiceLogDialog';
import EditContactDialog from './EditContactDialog';
import { AddressMapTooltip } from '../../admin/monitor/components/address-map-tooltip';
import AnularServicioDialog from '@/components/ui/anular-servicio-dialog';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';


const movilSchema = z.object({
  nombreMovil: z.string().min(3, 'El nombre debe tener al menos 3 caracteres.'),
  pinAcceso: z.string().length(4, 'El PIN debe tener exactamente 4 dígitos.').regex(/^\d{4}$/, 'El PIN solo debe contener números.'),
  marca: z.string().min(1, "La marca es obligatoria."),
  modelo: z.string().min(1, "El modelo es obligatorio."),
  patente: z.string().min(6, "La patente debe tener al menos 6 caracteres.").transform(val => val.toUpperCase()),
  nombreConductor: z.string().min(1, "El nombre del conductor es obligatorio."),
  rutConductor: z.string().min(1, "El RUT del conductor es obligatorio."),
});

type MovilFormData = z.infer<typeof movilSchema>;

interface CoordinatorDashboardProps {
  coordinatorId: string;
  isAdminView?: boolean;
}

const movilStatusVariant = {
  'PENDIENTE': 'secondary',
  'ACEPTADO': 'default',
  'RECHAZADO': 'destructive',
} as const;

// MovilManagementDialog Component
const MovilManagementDialog = ({ isOpen, setIsOpen, coordinatorId }: { isOpen: boolean, setIsOpen: (open: boolean) => void, coordinatorId: string }) => {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [editingMovil, setEditingMovil] = useState<TaxiMovil | null>(null);

    const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<MovilFormData>({
        resolver: zodResolver(movilSchema),
        defaultValues: {
            nombreMovil: '', pinAcceso: '', marca: '', modelo: '', patente: '', nombreConductor: '', rutConductor: '',
        }
    });

    const movilesQuery = useMemoFirebase(() =>
        (firestore && coordinatorId) ? query(collection(firestore, 'taxi_moviles'), where('coordinatorUid', '==', coordinatorId)) : null,
        [firestore, coordinatorId]
    );
    const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);
    
    useEffect(() => {
        if (editingMovil) {
            reset({
                nombreMovil: editingMovil.nombreMovil,
                pinAcceso: editingMovil.pinAcceso,
                marca: editingMovil.marca,
                modelo: editingMovil.modelo,
                patente: editingMovil.patente,
                nombreConductor: editingMovil.nombreConductor,
                rutConductor: editingMovil.rutConductor,
            });
        } else {
            reset({ nombreMovil: '', pinAcceso: '', marca: '', modelo: '', patente: '', nombreConductor: '', rutConductor: '' });
        }
    }, [editingMovil, reset]);
    
    const onSubmitMovil = async (data: MovilFormData) => {
        if (!firestore || !coordinatorId) return;
        try {
            if (editingMovil) {
                const movilRef = doc(firestore, 'taxi_moviles', editingMovil.id);
                await updateDoc(movilRef, data);
                toast({ title: "Móvil Actualizado", description: `El móvil "${data.nombreMovil}" ha sido actualizado.` });
                setEditingMovil(null);
            } else {
                await addDoc(collection(firestore, 'taxi_moviles'), {
                    ...data,
                    coordinatorUid: coordinatorId,
                    activo: true,
                });
                toast({ title: "Móvil Creado", description: `El móvil "${data.nombreMovil}" ha sido añadido.` });
            }
            reset({ nombreMovil: '', pinAcceso: '', marca: '', modelo: '', patente: '', nombreConductor: '', rutConductor: '' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error", description: `No se pudo guardar el móvil: ${error.message}` });
        }
    };
    
    const handleToggleMovilStatus = async (movil: TaxiMovil) => {
        if (!firestore) return;
        try {
            const movilRef = doc(firestore, 'taxi_moviles', movil.id);
            await updateDoc(movilRef, { activo: !movil.activo });
            toast({ title: 'Estado Actualizado', description: `El móvil ${movil.nombreMovil} ha sido ${!movil.activo ? 'reactivado' : 'dado de baja'}.`});
        } catch(e: any) {
            toast({ variant: 'destructive', title: 'Error', description: `No se pudo actualizar el móvil: ${e.message}`});
        }
    }
    
    const startEdit = (movil: TaxiMovil) => {
        setEditingMovil(movil);
    };

    const cancelEdit = () => {
        setEditingMovil(null);
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent className="max-w-4xl">
                <DialogHeader>
                    <DialogTitle>Gestión de Móviles</DialogTitle>
                    <DialogDescription>Crea, visualiza y gestiona el estado de tus móviles (taxis).</DialogDescription>
                </DialogHeader>
                <div className="space-y-6 py-4 max-h-[70vh] overflow-y-auto pr-2">
                    <Card>
                        <CardHeader>
                            <CardTitle>{editingMovil ? 'Editar Móvil' : 'Añadir Nuevo Móvil'}</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={handleSubmit(onSubmitMovil)} className="space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                    <div className="space-y-2"><Label htmlFor="nombreMovil">Nombre del Móvil</Label><Input id="nombreMovil" {...register('nombreMovil')} placeholder="Ej: MÓVIL-01" />{errors.nombreMovil && <p className="text-sm font-medium text-destructive">{errors.nombreMovil.message}</p>}</div>
                                    <div className="space-y-2"><Label htmlFor="pinAcceso">PIN de Acceso</Label><Input id="pinAcceso" type="password" {...register('pinAcceso')} maxLength={4} />{errors.pinAcceso && <p className="text-sm font-medium text-destructive">{errors.pinAcceso.message}</p>}</div>
                                    <div className="space-y-2"><Label htmlFor="patente">Patente</Label><Input id="patente" {...register('patente')} />{errors.patente && <p className="text-sm font-medium text-destructive">{errors.patente.message}</p>}</div>
                                    <div className="space-y-2"><Label htmlFor="marca">Marca</Label><Input id="marca" {...register('marca')} />{errors.marca && <p className="text-sm font-medium text-destructive">{errors.marca.message}</p>}</div>
                                    <div className="space-y-2"><Label htmlFor="modelo">Modelo</Label><Input id="modelo" {...register('modelo')} />{errors.modelo && <p className="text-sm font-medium text-destructive">{errors.modelo.message}</p>}</div>
                                    <div className="space-y-2"><Label htmlFor="nombreConductor">Nombre Conductor</Label><Input id="nombreConductor" {...register('nombreConductor')} />{errors.nombreConductor && <p className="text-sm font-medium text-destructive">{errors.nombreConductor.message}</p>}</div>
                                    <div className="space-y-2"><Label htmlFor="rutConductor">RUT Conductor</Label><Input id="rutConductor" {...register('rutConductor')} />{errors.rutConductor && <p className="text-sm font-medium text-destructive">{errors.rutConductor.message}</p>}</div>
                                </div>
                                <div className="flex justify-end gap-2 pt-4">
                                    {editingMovil && <Button type="button" variant="outline" onClick={cancelEdit}>Cancelar Edición</Button>}
                                    <Button type="submit" disabled={isSubmitting}>
                                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : editingMovil ? null : <PlusCircle className="mr-2 h-4 w-4" />}
                                        {editingMovil ? 'Guardar Cambios' : 'Crear Móvil'}
                                    </Button>
                                </div>
                            </form>
                        </CardContent>
                    </Card>
                    <Separator />
                    <Table>
                        <TableHeader><TableRow><TableHead>Nombre</TableHead><TableHead>Patente</TableHead><TableHead>Conductor</TableHead><TableHead>Estado</TableHead><TableHead className="text-right">Acciones</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {isLoadingMoviles ? Array.from({ length: 3 }).map((_, i) => (<TableRow key={i}><TableCell colSpan={5}><Skeleton className="h-6 w-full" /></TableCell></TableRow>))
                             : moviles?.length > 0 ? moviles.map(movil => (
                                <TableRow key={movil.id}>
                                    <TableCell className="font-medium">{movil.nombreMovil}</TableCell>
                                    <TableCell>{movil.patente}</TableCell>
                                    <TableCell>{movil.nombreConductor}</TableCell>
                                    <TableCell><Badge variant={movil.activo ? 'default' : 'outline'}>{movil.activo ? 'Activo' : 'Inactivo'}</Badge></TableCell>
                                    <TableCell className="text-right">
                                        <Button variant="ghost" size="icon" onClick={() => startEdit(movil)}><Edit className="h-4 w-4" /></Button>
                                        <Button variant="ghost" size="icon" onClick={() => handleToggleMovilStatus(movil)}>
                                            {movil.activo ? <PowerOff className="h-4 w-4 text-destructive" /> : <Power className="h-4 w-4 text-green-600" />}
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            )) : <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">No has creado ningún móvil.</TableCell></TableRow>}
                        </TableBody>
                    </Table>
                </div>
            </DialogContent>
        </Dialog>
    );
};


// EditCostDialog Component
const EditCostDialog = ({ isOpen, setIsOpen, service }: { isOpen: boolean, setIsOpen: (open: boolean) => void, service: Service | null }) => {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [costo, setCosto] = useState(0);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (service) {
            setCosto(service.valorColaborador || 0);
        }
    }, [service]);

    const handleSave = async () => {
        if (!firestore || !service) return;
        setIsSaving(true);
        try {
            const serviceRef = doc(firestore, 'services', service.id);
            await updateDoc(serviceRef, { valorColaborador: Number(costo) });
            toast({ title: "Costo Actualizado", description: "El costo del servicio para el coordinador ha sido guardado." });
            setIsOpen(false);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: `No se pudo guardar el costo: ${error.message}` });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Actualizar Costo del Servicio</DialogTitle>
                    <DialogDescription>
                        Servicio #{service?.prestacionIdentifier || service?.id.substring(0, 7)}
                    </DialogDescription>
                </DialogHeader>
                <div className="py-4 space-y-2">
                    <Label htmlFor="costoCoordinador">Costo del servicio para el coordinador</Label>
                    <Input
                        id="costoCoordinador"
                        type="number"
                        value={costo}
                        onChange={(e) => setCosto(Number(e.target.value))}
                        className="font-mono"
                    />
                </div>
                <DialogFooter>
                    <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
                    <Button onClick={handleSave} disabled={isSaving}>
                        {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Guardar Costo
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

// AssignMovilDialog Component
const AssignMovilDialog = ({ isOpen, setIsOpen, service, moviles }: { isOpen: boolean; setIsOpen: (open: boolean) => void; service: Service | null; moviles: TaxiMovil[] }) => {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [selectedMovilId, setSelectedMovilId] = useState('');
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (service) {
            setSelectedMovilId(service.assignedMovilId || '');
        }
    }, [service]);

    const handleSave = async () => {
        if (!firestore || !service || !selectedMovilId) return;
        setIsSaving(true);
        try {
            const serviceRef = doc(firestore, 'services', service.id);
            await updateDoc(serviceRef, { 
                assignedMovilId: selectedMovilId,
                movilStatus: 'PENDIENTE',
            });
            toast({ title: "Móvil Asignado", description: "El servicio ha sido asignado al móvil." });
            setIsOpen(false);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error de Asignación', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Asignar Móvil</DialogTitle>
                    <DialogDescription>
                        Selecciona un móvil para el servicio de {service?.clientName}.
                    </DialogDescription>
                </DialogHeader>
                 <div className="py-4">
                    <Select value={selectedMovilId} onValueChange={setSelectedMovilId}>
                        <SelectTrigger>
                            <SelectValue placeholder="Seleccionar móvil..." />
                        </SelectTrigger>
                        <SelectContent>
                            {moviles.map(movil => (
                                <SelectItem key={movil.id} value={movil.id}>{movil.nombreMovil} - {movil.nombreConductor}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <DialogFooter>
                    <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
                    <Button onClick={handleSave} disabled={isSaving || !selectedMovilId}>
                        {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Asignar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};


export default function CoordinatorDashboard({ coordinatorId, isAdminView = false }: CoordinatorDashboardProps) {
  const firestore = useFirestore();
  const auth = useAuth();
  const router = useRouter();
  
  const [dateFrom, setDateFrom] = useState<Date | undefined>(new Date());
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [searchTerm, setSearchTerm] = useState('');
  
  // Dialog states
  const [isMovilManagementOpen, setIsMovilManagementOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [isCostOpen, setIsCostOpen] = useState(false);
  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [isEditContactOpen, setIsEditContactOpen] = useState(false);
  const [isAnularDialogOpen, setIsAnularDialogOpen] = useState(false);
  const [serviceToAnular, setServiceToAnular] = useState<Service | null>(null);

  const coordinatorRef = useMemoFirebase(() =>
    (firestore && coordinatorId) ? doc(firestore, 'drivers', coordinatorId) : null,
    [firestore, coordinatorId]
  );
  const { data: coordinator, isLoading: isLoadingCoordinator } = useDoc<Driver>(coordinatorRef);

  const movilesQuery = useMemoFirebase(() =>
    (firestore && coordinatorId) ? query(collection(firestore, 'taxi_moviles'), where('coordinatorUid', '==', coordinatorId)) : null,
    [firestore, coordinatorId]
  );
  const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);
  const activeMoviles = useMemo(() => moviles?.filter(m => m.activo) ?? [], [moviles]);

  const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
  const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

  const taxiServiceTypeIds = useMemo(() => {
      if (!serviceTypes) return null;
      const taxiServiceNames = [
        'TAXI SOS IDA', 'TAXI SOS VUELTA', 'TAXI AEROPUERTO IDA',
        'TAXI AEROPUERTO VUELTA', 'TAXI GRUA', 'SERVICIO YOTESALVO'
      ];
      return serviceTypes
        .filter(st => st.name && taxiServiceNames.includes(st.name.toUpperCase()))
        .map(st => st.id);
  }, [serviceTypes]);

  const servicesQuery = useMemoFirebase(() => {
    if (!firestore) return null;

    if (isAdminView) {
        if (taxiServiceTypeIds === null) return null; // Wait for service types
        if (taxiServiceTypeIds.length === 0) return query(collection(firestore, 'services'), where('serviceTypeId', '==', 'dummy-id-for-empty-result'));
        return query(
            collection(firestore, 'services'),
            where('serviceTypeId', 'in', taxiServiceTypeIds)
        );
    } else {
        // Original coordinator-only logic
        return query(
            collection(firestore, 'services'),
            where('driverId', '==', coordinatorId)
        );
    }
  }, [firestore, coordinatorId, isAdminView, taxiServiceTypeIds]);

  const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

  const filteredAndSortedServices = useMemo(() => {
    if (!services || !dateFrom) return [];
    
    const now = new Date();
    const today = startOfDay(now);
    const filterStart = startOfDay(dateFrom);
    const filterEnd = dateTo ? endOfDay(dateTo) : undefined;
    
    const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

    const filteredList = services.filter(service => {
        if (!service.scheduledStartTime) return false;
        const serviceDate = parseISO(service.scheduledStartTime);
        if (isNaN(serviceDate.getTime())) return false;

        if (!isWithinInterval(serviceDate, { start: filterStart, end: filterEnd || new Date(8640000000000000) })) {
            return false;
        }
        
        if (searchTerm) {
            const lowerSearchTerm = searchTerm.toLowerCase();
            const searchableText = [
                service.clientName, service.companyName, service.prestacionIdentifier,
                service.serviceTypeName, service.vehiclePlateNumber, service.origin, service.destination
            ].filter(Boolean).join(' ').toLowerCase();
            if (!searchableText.includes(lowerSearchTerm)) return false;
        }
        return true;
    });

    const overdueServices: Service[] = [];
    const regularServices: Service[] = [];

    for (const service of filteredList) {
        const serviceDate = parseISO(service.scheduledStartTime);
        const isOverdue = serviceDate < today && !terminalStatuses.includes(service.status);
        if (isOverdue) {
            overdueServices.push(service);
        } else {
            regularServices.push(service);
        }
    }

    overdueServices.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
    regularServices.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());

    return [...overdueServices, ...regularServices];

  }, [services, dateFrom, dateTo, searchTerm]);

  const servicesByDay = useMemo(() => {
    const grouped = new Map<string, Service[]>();
    filteredAndSortedServices.forEach(service => {
        const dayKey = format(parseISO(service.scheduledStartTime), 'yyyy-MM-dd');
        if (!grouped.has(dayKey)) {
            grouped.set(dayKey, []);
        }
        grouped.get(dayKey)!.push(service);
    });
    return Array.from(grouped.entries());
  }, [filteredAndSortedServices]);

  const isLoading = isLoadingCoordinator || isLoadingMoviles || isLoadingServices || (isAdminView && isLoadingServiceTypes);
  
  const handleLogout = async () => {
    await signOut(auth);
    router.push('/login');
  };

  const openDialog = (dialog: 'log' | 'cost' | 'assign' | 'anular', service: Service) => {
    setSelectedService(service);
    if (dialog === 'log') setIsLogOpen(true);
    if (dialog === 'cost') setIsCostOpen(true);
    if (dialog === 'assign') setIsAssignOpen(true);
    if (dialog === 'anular') {
        setServiceToAnular(service);
        setIsAnularDialogOpen(true);
    }
  };

  const getRowHighlight = (service: Service) => {
    const now = new Date();
    const serviceDate = parseISO(service.scheduledStartTime);
    const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];
  
    const isOverdue = serviceDate < startOfDay(now) && !terminalStatuses.includes(service.status);
    if (isOverdue) {
      return { className: 'bg-red-900/40 hover:bg-red-900/60', tooltip: 'Alerta: Servicio atrasado.', Icon: AlertTriangle };
    }
  
    const isUnassigned = !service.assignedMovilId;
    const isTodayOrPastUnassigned = serviceDate <= endOfDay(now) && isUnassigned;
    if (isTodayOrPastUnassigned) {
       return { className: 'bg-orange-800/40 hover:bg-orange-800/60', tooltip: 'Alerta: Servicio sin móvil asignado.', Icon: AlertTriangle };
    }
    return null;
  };
  
  return (
    <>
        <div className="flex flex-col gap-6">
            <header className="flex justify-between items-center">
                 <div className="flex items-center gap-4">
                    <Image src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31" alt="Yotesalvo Logo" width={180} height={48} />
                    <div>
                        <h1 className="text-3xl font-bold tracking-tight">Centro de Control de Servicios Taxis</h1>
                        <p className="text-muted-foreground">
                           {isAdminView ? "Vista de administrador" : "Bienvenida, ANA KARELYS"}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Button asChild variant="outline">
                        <Link href="/admin/internal-service">
                            <Briefcase className="mr-2 h-4 w-4" />
                            Servicio Interno
                        </Link>
                    </Button>
                    <Button asChild variant="outline">
                        <Link href="/admin/taxi-production">
                           <DollarSign className="mr-2 h-4 w-4" />
                           Producción
                        </Link>
                    </Button>
                    <Button variant="outline" onClick={() => setIsMovilManagementOpen(true)}>
                        Gestionar Móviles
                    </Button>
                    {!isAdminView && (
                        <Button variant="outline" onClick={handleLogout}>
                            <LogOut className="mr-2 h-4 w-4" />
                            Cerrar Sesión
                        </Button>
                    )}
                </div>
            </header>

            <Card>
                <CardHeader>
                    <CardTitle>Monitor de asignaciones</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                        <DatePicker date={dateFrom} setDate={setDateFrom} />
                        <DatePicker date={dateTo} setDate={setDateTo} />
                        <Input 
                            placeholder="Buscar por cliente, patente, etc..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="lg:col-span-2"
                        />
                    </div>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Hora</TableHead>
                                <TableHead>Empresa</TableHead>
                                <TableHead>ID</TableHead>
                                <TableHead>Cliente</TableHead>
                                <TableHead>Origen</TableHead>
                                <TableHead>Patente</TableHead>
                                <TableHead>Marca</TableHead>
                                <TableHead>Modelo</TableHead>
                                <TableHead>Estado Móvil</TableHead>
                                <TableHead className="text-right">Acciones</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                 Array.from({ length: 5 }).map((_, i) => (
                                    <TableRow key={i}><TableCell colSpan={10}><Skeleton className="h-6 w-full" /></TableCell></TableRow>
                                ))
                            ) : servicesByDay.length > 0 ? (
                                servicesByDay.map(([day, servicesInDay]) => (
                                    <React.Fragment key={day}>
                                        <TableRow className="bg-muted/30 hover:bg-muted/30">
                                            <TableCell colSpan={10} className="py-3">
                                                <h3 className="font-semibold text-base text-foreground capitalize">
                                                    {format(parseISO(day), "EEEE, d 'de' MMMM", { locale: es })}
                                                </h3>
                                            </TableCell>
                                        </TableRow>
                                        {servicesInDay.map((service) => {
                                            const highlight = getRowHighlight(service);
                                            return (
                                                <TableRow key={service.id} className={cn(highlight?.className)}>
                                                    <TableCell>
                                                        {highlight ? (
                                                            <TooltipProvider>
                                                                <Tooltip>
                                                                    <TooltipTrigger asChild>
                                                                        <span className="inline-flex items-center">
                                                                            <highlight.Icon className="h-4 w-4 mr-2 -ml-1" />
                                                                            {format(parseISO(service.scheduledStartTime), 'HH:mm', { locale: es })}
                                                                        </span>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent><p>{highlight.tooltip}</p></TooltipContent>
                                                                </Tooltip>
                                                            </TooltipProvider>
                                                        ) : (
                                                            format(parseISO(service.scheduledStartTime), 'HH:mm', { locale: es })
                                                        )}
                                                    </TableCell>
                                                    <TableCell>{service.companyName}</TableCell>
                                                    <TableCell className="font-mono text-xs">{service.prestacionIdentifier}</TableCell>
                                                    <TableCell>{service.clientName}</TableCell>
                                                    <TableCell className="max-w-[200px]">
                                                        <AddressMapTooltip origin={service.origin} destination={service.destination} />
                                                    </TableCell>
                                                    <TableCell>{service.vehiclePlateNumber}</TableCell>
                                                    <TableCell>{service.vehicleManufacturerName}</TableCell>
                                                    <TableCell>{service.vehicleModelName}</TableCell>
                                                    <TableCell>
                                                        {service.assignedMovilId ? (
                                                            <Badge variant={movilStatusVariant[service.movilStatus!] || 'secondary'}>
                                                                {service.movilStatus || 'PENDIENTE'}
                                                            </Badge>
                                                        ) : (
                                                            <Badge variant="outline">Sin Asignar</Badge>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        <TooltipProvider>
                                                            <div className="flex items-center justify-end gap-1">
                                                                <Tooltip><TooltipTrigger asChild>
                                                                    <Button asChild variant="ghost" size="icon" className="h-8 w-8">
                                                                        <Link href={`/driver/${coordinatorId}/service/${service.id}`}>
                                                                            <FileText className="h-4 w-4" />
                                                                        </Link>
                                                                    </Button>
                                                                </TooltipTrigger><TooltipContent><p>Ver Detalle y Reporte</p></TooltipContent></Tooltip>
                                                                <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openDialog('log', service)}><History className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent><p>Bitácora</p></TooltipContent></Tooltip>
                                                                <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openDialog('cost', service)}><DollarSign className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent><p>Editar Costo</p></TooltipContent></Tooltip>
                                                                <Tooltip><TooltipTrigger asChild><Button as="a" href={`tel:${service.clientPhone}`} disabled={!service.clientPhone} variant="ghost" size="icon" className="h-8 w-8"><Phone className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent><p>Llamar al Cliente</p></TooltipContent></Tooltip>
                                                                <Tooltip><TooltipTrigger asChild><Button as="a" href={`https://wa.me/${service.clientPhone?.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" disabled={!service.clientPhone} variant="ghost" size="icon" className="h-8 w-8"><MessageSquare className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent><p>WhatsApp Cliente</p></TooltipContent></Tooltip>
                                                                <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openDialog('assign', service)}><CarTaxiFront className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent><p>Asignar Móvil</p></TooltipContent></Tooltip>
                                                                <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => openDialog('anular', service)}><AlertTriangle className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent><p>Terminar Servicio (Anular/Fallido)</p></TooltipContent></Tooltip>
                                                            </div>
                                                        </TooltipProvider>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </React.Fragment>
                                ))
                            ) : (
                                <TableRow><TableCell colSpan={10} className="text-center text-muted-foreground h-24">No hay servicios que coincidan con tu búsqueda.</TableCell></TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
        
        {/* Dialogs */}
        {coordinatorId && <MovilManagementDialog isOpen={isMovilManagementOpen} setIsOpen={setIsMovilManagementOpen} coordinatorId={coordinatorId} />}
        <ServiceLogDialog isOpen={isLogOpen} setIsOpen={setIsLogOpen} serviceId={selectedService?.id || null} />
        <EditCostDialog isOpen={isCostOpen} setIsOpen={setIsCostOpen} service={selectedService} />
        <AssignMovilDialog isOpen={isAssignOpen} setIsOpen={setIsAssignOpen} service={selectedService} moviles={activeMoviles} />
        <AnularServicioDialog
            isOpen={isAnularDialogOpen}
            setIsOpen={setIsAnularDialogOpen}
            serviceIds={serviceToAnular ? [serviceToAnular.id] : []}
            onSuccess={() => {
                setServiceToAnular(null);
            }}
        />

        {selectedService && (
            <EditContactDialog
                isOpen={isEditContactOpen}
                setIsOpen={setIsEditContactOpen}
                service={selectedService}
            />
        )}
    </>
  )
}
