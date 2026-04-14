'use client';

import React, { useState, useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser, useAuth, useDoc } from '@/firebase';
import { collection, addDoc, doc, writeBatch, query, where, updateDoc } from 'firebase/firestore';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useToast } from '@/hooks/use-toast';
import type { Driver, Service, TaxiMovil } from '@/lib/types';
import { format, parseISO } from 'date-fns';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const movilSchema = z.object({
  nombreMovil: z.string().min(3, 'El nombre debe tener al menos 3 caracteres.'),
  pinAcceso: z.string().length(4, 'El PIN debe tener exactamente 4 dígitos.').regex(/^\d{4}$/, 'El PIN solo debe contener números.'),
});
type MovilFormData = z.infer<typeof movilSchema>;

interface CoordinatorDashboardProps {
  coordinatorId: string;
}

export default function CoordinatorDashboard({ coordinatorId }: CoordinatorDashboardProps) {
  const { user } = useUser();
  const firestore = useFirestore();
  const auth = useAuth();
  const router = useRouter();
  const { toast } = useToast();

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

  const isLoading = isLoadingCoordinator || isLoadingMoviles || isLoadingServices;
  
  const handleLogout = async () => {
    await signOut(auth);
    router.push('/login');
  };

  const onSubmitMovil = async (data: MovilFormData) => {
    if (!user || !firestore || !coordinatorId) return;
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
            movilStatus: 'PENDIENTE', // Set initial status for the mobile driver
        });
        toast({ title: 'Móvil Asignado', description: 'El servicio está listo para ser aceptado por el conductor del móvil.' });
    } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error de Asignación', description: e.message });
    }
  };

  return (
    <div className="flex flex-col gap-6">
        <header className="flex justify-between items-center">
            <div>
                <h1 className="text-3xl font-bold tracking-tight">Panel de Coordinación de Taxis</h1>
                <p className="text-muted-foreground">
                    Bienvenida, {coordinator?.name || 'Coordinadora'}. Gestiona tus móviles y asigna servicios.
                </p>
            </div>
            <Button variant="outline" onClick={handleLogout}>
                <LogOut className="mr-2 h-4 w-4" />
                Cerrar Sesión
            </Button>
        </header>
        <Tabs defaultValue="asignacion">
            <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="asignacion">Asignación de Servicios</TabsTrigger>
                <TabsTrigger value="gestion">Gestión de Móviles</TabsTrigger>
            </TabsList>
            <TabsContent value="gestion" className="space-y-6">
                <Card>
                    <CardHeader>
                        <CardTitle>Añadir Nuevo Móvil</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={handleSubmit(onSubmitMovil)} className="flex flex-col sm:flex-row items-start gap-4">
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
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <CardTitle>Mis Móviles</CardTitle>
                    </CardHeader>
                    <CardContent>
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
                    </CardContent>
                </Card>
            </TabsContent>
            <TabsContent value="asignacion">
                 <Card>
                    <CardHeader>
                        <CardTitle>Bolsa de Servicios</CardTitle>
                        <CardDescription>Servicios asignados a ti, listos para ser sub-asignados a un móvil.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Fecha/Hora</TableHead>
                                    <TableHead>Servicio</TableHead>
                                    <TableHead>Origen</TableHead>
                                    <TableHead>Estado Móvil</TableHead>
                                    <TableHead className="w-[250px]">Asignar a</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoadingServices ? (
                                     Array.from({ length: 5 }).map((_, i) => (
                                        <TableRow key={i}><TableCell colSpan={5}><Skeleton className="h-6 w-full" /></TableCell></TableRow>
                                    ))
                                ) : coordinatorServices && coordinatorServices.length > 0 ? (
                                    coordinatorServices.map(service => (
                                        <TableRow key={service.id}>
                                            <TableCell>{format(parseISO(service.scheduledStartTime), 'dd-MM-yy HH:mm')}</TableCell>
                                            <TableCell>{service.serviceTypeName}</TableCell>
                                            <TableCell className="max-w-xs truncate">{service.origin}</TableCell>
                                            <TableCell>
                                                {service.assignedMovilId ? (
                                                    <Badge variant={service.movilStatus === 'ACEPTADO' ? 'default' : 'secondary'}>{service.movilStatus || 'PENDIENTE'}</Badge>
                                                ) : (
                                                    <Badge variant="outline">Sin Asignar</Badge>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex gap-2">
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
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                ) : (
                                    <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground h-24">No tienes servicios asignados.</TableCell></TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                 </Card>
            </TabsContent>
        </Tabs>
    </div>
  )
}
