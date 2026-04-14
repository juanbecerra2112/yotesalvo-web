'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useAuth, useDoc } from '@/firebase';
import { collection, addDoc, doc, writeBatch, query, where, updateDoc } from 'firebase/firestore';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useToast } from '@/hooks/use-toast';
import type { Driver, Service, TaxiMovil, ServiceStatus } from '@/lib/types';
import { format, parseISO, startOfDay, endOfDay } from 'date-fns';
import { es } from 'date-fns/locale';
import { useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PlusCircle, Loader2, Power, PowerOff, LogOut, FileText, History, DollarSign, Phone, MessageSquare, CarTaxiFront, Pencil } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip![CDATA['use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useAuth, useDoc } from '@/firebase';
import { collection, addDoc, doc, writeBatch, query, where, updateDoc } from 'firebase/firestore';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useToast } from '@/hooks/use-toast';
import type { Driver, Service, TaxiMovil, ServiceStatus } from '@/lib/types';
import { format, parseISO, startOfDay, endOfDay } from 'date-fns';
import { es } from 'date-fns/locale';
import { useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PlusCircle, Loader2, Power, PowerOff, LogOut, FileText, History, DollarSign, Phone, MessageSquare, CarTaxiFront, Pencil } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import ServiceLogDialog from './ServiceLogDialog';
import EditContactDialog from './EditContactDialog';
import { AddressMapTooltip } from '../../admin/monitor/components/address-map-tooltip';


const movilSchema = z.object({
  nombreMovil: z.string().min(3, 'El nombre debe tener al menos 3 caracteres.'),
  pinAcceso: z.string().length(4, 'El PIN debe tener exactamente 4 dígitos.').regex(/^\d{4}$/, 'El PIN solo debe contener números.'),
});
type MovilFormData = z.infer<typeof movilSchema>;

interface CoordinatorDashboardProps {
  coordinatorId: string;
}

const movilStatusVariant = {
  'PENDIENTE': 'secondary',
  'ACEPTADO': 'default',
  'RECHAZADO': 'destructive',
} as const;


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

// ServiceDetailDialog Component
const ServiceDetailDialog = ({ isOpen, setIsOpen, service, onEditContact }: { isOpen: boolean, setIsOpen: (open: boolean) => void, service: Service | null, onEditContact: () => void }) => {
    if (!service) return null;

    const details = [
        { label: "ID Servicio", value: service.prestacionIdentifier },
        { label: "Empresa", value: service.companyName },
        { label: "Contrato", value: service.contract },
        { label: "Cliente", value: service.clientName },
        { label: "Teléfono", value: service.clientPhone, href: `tel:${service.clientPhone}` },
        { label: "Email", value: service.clientEmail, href: `mailto:${service.clientEmail}` },
        { label: "Vehículo", value: `${service.vehicleManufacturerName} ${service.vehicleModelName}` },
        { label: "Patente", value: service.vehiclePlateNumber },
        { label: "Origen", value: service.origin },
        { label: "Destino", value: service.destination },
        { label: "Notas", value: service.notes },
    ];

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Detalles del Servicio</DialogTitle>
                    <DialogDescription>
                        {service.serviceTypeName} - {format(parseISO(service.scheduledStartTime), "d 'de' MMMM, HH:mm", { locale: es })}
                    </DialogDescription>
                </DialogHeader>
                <div className="py-4 space-y-3 max-h-[60vh] overflow-y-auto">
                    {details.map((item, index) => (
                        item.value ? (
                            <div key={index} className="text-sm">
                                <p className="text-muted-foreground">{item.label}</p>
                                {item.href ? (
                                    <a href={item.href} className="font-medium text-primary hover:underline">{item.value}</a>
                                ) : (
                                    <p className="font-medium">{item.value}</p>
                                )}
                            </div>
                        ) : null
                    ))}
                </div>
                 <DialogFooter className="sm:justify-between gap-2">
                    <Button variant="outline" onClick={onEditContact}>
                        <Pencil className="mr-2 h-4 w-4" />
                        Editar Contacto
                    </Button>
                    <DialogClose asChild><Button>Cerrar</Button></DialogClose>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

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
                                <SelectItem key={movil.id} value={movil.id}>{movil.nombreMovil}</SelectItem>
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


export default function CoordinatorDashboard({ coordinatorId }: CoordinatorDashboardProps) {
  const firestore = useFirestore();
  const auth = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  const [dateFrom, setDateFrom] = useState<Date | undefined>(new Date());
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [searchTerm, setSearchTerm] = useState('');
  
  // Dialog states
  const [isMovilManagementOpen, setIsMovilManagementOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [isCostOpen, setIsCostOpen] = useState(false);
  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [isEditContactOpen, setIsEditContactOpen] = useState(false);


  const { register, handleSubmit, reset, formState: { errors, isSubmitting: isCreatingMovil } } = useForm<MovilFormData>({
    resolver: zodResolver(movilSchema),
  });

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

  const coordinatorServicesQuery = useMemoFirebase(() =>
    (firestore && coordinatorId) ? query(collection(firestore, 'services'), where('driverId', '==', coordinatorId)) : null,
    [firestore, coordinatorId]
  );
  const { data: coordinatorServices, isLoading: isLoadingServices } = useCollection<Service>(coordinatorServicesQuery);

  const filteredServices = useMemo(() => {
    if (!coordinatorServices) return [];
    
    return coordinatorServices.filter(service => {
        if (!service.scheduledStartTime) return false;
        const serviceDate = parseISO(service.scheduledStartTime);
        if (dateFrom && serviceDate < startOfDay(dateFrom)) return false;
        if (dateTo && serviceDate > endOfDay(dateTo)) return false;

        if (searchTerm) {
            const lowerSearchTerm = searchTerm.toLowerCase();
            const searchableText = [
                service.clientName, service.companyName, service.prestacionIdentifier,
                service.serviceTypeName, service.vehiclePlateNumber, service.origin, service.destination
            ].filter(Boolean).join(' ').toLowerCase();
            if (!searchableText.includes(lowerSearchTerm)) return false;
        }
        return true;
    }).sort((a,b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
  }, [coordinatorServices, dateFrom, dateTo, searchTerm]);

  const isLoading = isLoadingCoordinator || isLoadingMoviles || isLoadingServices;
  
  const handleLogout = async () => {
    await signOut(auth);
    router.push('/login');
  };

  const onSubmitMovil = async (data: MovilFormData) => {
    if (!firestore || !coordinatorId) return;
    try {
      await addDoc(collection(firestore, 'taxi_moviles'), {
        ...data,
        coordinatorUid: coordinatorId,
        activo: true,
      });
      toast({ title: "Móvil Creado", description: `El móvil "${data.nombreMovil}" ha sido añadido.` });
      reset();
    } catch (error: any) {
      toast({ variant: 'destructive', title: "Error", description: `No se pudo crear el móvil: ${error.message}` });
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

  const openDialog = (dialog: 'detail' | 'log' | 'cost' | 'assign', service: Service) => {
    setSelectedService(service);
    if (dialog === 'detail') setIsDetailOpen(true);
    if (dialog === 'log') setIsLogOpen(true);
    if (dialog === 'cost') setIsCostOpen(true);
    if (dialog === 'assign') setIsAssignOpen(true);
  };
  
  return (
    <>
        <div className="flex flex-col gap-6">
            <header className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Monitor de Coordinación</h1>
                    <p className="text-muted-foreground">
                        Bienvenida, {coordinator?.name || 'Coordinadora'}. Asigna y monitorea tus servicios de taxi.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" onClick={() => setIsMovilManagementOpen(true)}>
                        Gestionar Móviles
                    </Button>
                    <Button variant="outline" onClick={handleLogout}>
                        <LogOut className="mr-2 h-4 w-4" />
                        Cerrar Sesión
                    </Button>
                </div>
            </header>

            <Card>
                <CardHeader>
                    <CardTitle>Bolsa de Servicios</CardTitle>
                    <CardDescription>Servicios asignados a ti, listos para ser sub-asignados a un móvil.</CardDescription>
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
                            ) : filteredServices.length > 0 ? (
                                filteredServices.map(service => (
                                    <TableRow key={service.id}>
                                        <TableCell>{format(parseISO(service.scheduledStartTime), 'HH:mm')}</TableCell>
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
                                                    <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openDialog('detail', service)}><FileText className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent><p>Ver Detalles</p></TooltipContent></Tooltip>
                                                    <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openDialog('log', service)}><History className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent><p>Bitácora</p></TooltipContent></Tooltip>
                                                    <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openDialog('cost', service)}><DollarSign className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent><p>Editar Costo</p></TooltipContent></Tooltip>
                                                    <Tooltip><TooltipTrigger asChild><Button as="a" href={`tel:${service.clientPhone}`} disabled={!service.clientPhone} variant="ghost" size="icon" className="h-8 w-8"><Phone className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent><p>Llamar al Cliente</p></TooltipContent></Tooltip>
                                                    <Tooltip><TooltipTrigger asChild><Button as="a" href={`https://wa.me/${service.clientPhone?.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" disabled={!service.clientPhone} variant="ghost" size="icon" className="h-8 w-8"><MessageSquare className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent><p>WhatsApp Cliente</p></TooltipContent></Tooltip>
                                                    <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openDialog('assign', service)}><CarTaxiFront className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent><p>Asignar Móvil</p></TooltipContent></Tooltip>
                                                </div>
                                            </TooltipProvider>
                                        </TableCell>
                                    </TableRow>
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
        <ServiceDetailDialog 
            isOpen={isDetailOpen} 
            setIsOpen={setIsDetailOpen} 
            service={selectedService}
            onEditContact={() => {
                setIsDetailOpen(false);
                setIsEditContactOpen(true);
            }}
        />
        <ServiceLogDialog isOpen={isLogOpen} setIsOpen={setIsLogOpen} serviceId={selectedService?.id || null} />
        <EditCostDialog isOpen={isCostOpen} setIsOpen={setIsCostOpen} service={selectedService} />
        <AssignMovilDialog isOpen={isAssignOpen} setIsOpen={setIsAssignOpen} service={selectedService} moviles={activeMoviles} />

        {selectedService && (
            <EditContactDialog
                isOpen={isEditContactOpen}
                setIsOpen={setIsEditContactOpen}
                service={selectedService}
            />
        )}

        <Dialog open={isMovilManagementOpen} onOpenChange={setIsMovilManagementOpen}>
            <DialogContent className="max-w-4xl">
                <DialogHeader>
                    <DialogTitle>Gestión de Móviles</DialogTitle>
                    <DialogDescription>Crea, visualiza y gestiona el estado de tus móviles (taxis).</DialogDescription>
                </DialogHeader>
                <div className="space-y-6 py-4 max-h-[70vh] overflow-y-auto">
                    <form onSubmit={handleSubmit(onSubmitMovil)} className="flex flex-col sm:flex-row items-start gap-4 p-4 border rounded-lg">
                        <div className="flex-1 w-full space-y-2">
                            <Label htmlFor="nombreMovil">Nombre del Móvil</Label>
                            <Input id="nombreMovil" {...register('nombreMovil')} placeholder="Ej: MÓVIL-01" />
                            {errors.nombreMovil && <p className="text-sm font-medium text-destructive">{errors.nombreMovil.message}</p>}
                        </div>
                        <div className="flex-1 w-full space-y-2">
                            <Label htmlFor="pinAcceso">PIN de Acceso (4 dígitos)</Label>
                            <Input id="pinAcceso" type="password" {...register('pinAcceso')} maxLength={4} />
                            {errors.pinAcceso && <p className="text-sm font-medium text-destructive">{errors.pinAcceso.message}</p>}
                        </div>
                        <Button type="submit" disabled={isCreatingMovil} className="w-full sm:w-auto sm:self-end">
                            {isCreatingMovil ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlusCircle className="mr-2 h-4 w-4" />}
                            Crear Móvil
                        </Button>
                    </form>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Nombre</TableHead>
                                <TableHead>PIN</TableHead>
                                <TableHead>Estado</TableHead>
                                <TableHead className="text-right">Acciones</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoadingMoviles ? (
                                Array.from({ length: 3 }).map((_, i) => (
                                    <TableRow key={i}><TableCell colSpan={4}><Skeleton className="h-6 w-full" /></TableCell></TableRow>
                                ))
                            ) : moviles?.length > 0 ? (
                                moviles.map(movil => (
                                    <TableRow key={movil.id}>
                                        <TableCell className="font-medium">{movil.nombreMovil}</TableCell>
                                        <TableCell className="font-mono">****</TableCell>
                                        <TableCell>
                                            <Badge variant={movil.activo ? 'default' : 'outline'}>{movil.activo ? 'Activo' : 'Inactivo'}</Badge>
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button variant="ghost" size="icon" onClick={() => handleToggleMovilStatus(movil)}>
                                                {movil.activo ? <PowerOff className="h-4 w-4 text-destructive" /> : <Power className="h-4 w-4 text-green-600" />}
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">No has creado ningún móvil.</TableCell></TableRow>
                            )}
                        </TableBody>
                    </Table>
                </div>
            </DialogContent>
        </Dialog>
    </>
  )
}
