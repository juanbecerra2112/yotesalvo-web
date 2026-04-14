'use client';

import React, { useState, useMemo } from 'react';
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
import { PlusCircle, Loader2, Power, PowerOff, LogOut } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';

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


export default function CoordinatorDashboard({ coordinatorId }: CoordinatorDashboardProps) {
  const firestore = useFirestore();
  const auth = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  const [dateFrom, setDateFrom] = useState<Date | undefined>(new Date());
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [searchTerm, setSearchTerm] = useState('');
  const [isMovilManagementOpen, setIsMovilManagementOpen] = useState(false);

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

  const handleAssignMovil = async (serviceId: string, assignedMovilId: string) => {
    if (!firestore || !assignedMovilId) return;
    try {
        const serviceRef = doc(firestore, 'services', serviceId);
        await updateDoc(serviceRef, { 
            assignedMovilId: assignedMovilId,
            movilStatus: 'PENDIENTE',
        });
        toast({ title: 'Móvil Asignado', description: 'El servicio está listo para ser aceptado por el conductor del móvil.' });
    } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error de Asignación', description: e.message });
    }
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
                                <TableHead>Prestación</TableHead>
                                <TableHead>Estado Móvil</TableHead>
                                <TableHead>Cliente</TableHead>
                                <TableHead>Origen</TableHead>
                                <TableHead>Patente</TableHead>
                                <TableHead className="w-[200px]">Asignar Móvil</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                 Array.from({ length: 5 }).map((_, i) => (
                                    <TableRow key={i}><TableCell colSpan={9}><Skeleton className="h-6 w-full" /></TableCell></TableRow>
                                ))
                            ) : filteredServices.length > 0 ? (
                                filteredServices.map(service => (
                                    <TableRow key={service.id}>
                                        <TableCell>{format(parseISO(service.scheduledStartTime), 'HH:mm')}</TableCell>
                                        <TableCell>{service.companyName}</TableCell>
                                        <TableCell className="font-mono text-xs">{service.prestacionIdentifier}</TableCell>
                                        <TableCell>{service.serviceTypeName}</TableCell>
                                        <TableCell>
                                            {service.assignedMovilId ? (
                                                <Badge variant={movilStatusVariant[service.movilStatus!] || 'secondary'}>
                                                    {service.movilStatus || 'PENDIENTE'}
                                                </Badge>
                                            ) : (
                                                <Badge variant="outline">Sin Asignar</Badge>
                                            )}
                                        </TableCell>
                                        <TableCell>{service.clientName}</TableCell>
                                        <TableCell className="max-w-xs truncate">{service.origin}</TableCell>
                                        <TableCell>{service.vehiclePlateNumber}</TableCell>
                                        <TableCell>
                                            <Select
                                                defaultValue={service.assignedMovilId}
                                                onValueChange={(movilId) => handleAssignMovil(service.id, movilId)}
                                            >
                                                <SelectTrigger>
                                                    <SelectValue placeholder="Asignar móvil..." />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {activeMoviles.map(movil => (
                                                        <SelectItem key={movil.id} value={movil.id}>{movil.nombreMovil}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground h-24">No hay servicios que coincidan con tu búsqueda.</TableCell></TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
        <Dialog open={isMovilManagementOpen} onOpenChange={setIsMovilManagementOpen}>
            <DialogContent className="max-w-4xl">
                <DialogHeader>
                    <DialogTitle>Gestión de Móviles</DialogTitle>
                    <DialogDescription>Crea, visualiza y gestiona el estado de tus móviles (taxis).</DialogDescription>
                </DialogHeader>
                <div className="space-y-6 py-4">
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
