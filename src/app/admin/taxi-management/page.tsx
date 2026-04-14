'use client';

import React, { useState, useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, addDoc, doc, writeBatch, query, where, updateDoc } from 'firebase/firestore';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useToast } from '@/hooks/use-toast';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoreHorizontal, PlusCircle, Loader2, Trash2, Power, PowerOff } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import type { TaxiMovil, Service, MovilStatus } from '@/lib/types';
import DeleteMovilDialog from '../components/delete-movil-dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Select, SelectValue, SelectTrigger, SelectContent, SelectItem } from '@/components/ui/select';

const movilSchema = z.object({
  nombreMovil: z.string().min(3, 'El nombre debe tener al menos 3 caracteres.'),
  pinAcceso: z.string().length(4, 'El PIN debe tener exactamente 4 dígitos.').regex(/^\d{4}$/, 'El PIN solo debe contener números.'),
});

type MovilFormData = z.infer<typeof movilSchema>;

const statusVariant: Record<MovilStatus, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  'ACEPTADO': 'default',
  'PENDIENTE': 'secondary',
  'RECHAZADO': 'destructive',
};

export default function TaxiManagementPage() {
    const { user, isUserLoading } = useUser();
    const firestore = useFirestore();
    const { toast } = useToast();
    const [isDeleting, setIsDeleting] = useState(false);
    const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
    const [movilToDelete, setMovilToDelete] = useState<TaxiMovil | null>(null);

    const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<MovilFormData>({
        resolver: zodResolver(movilSchema),
    });

    const movilesQuery = useMemoFirebase(() =>
        (firestore && user) ? query(collection(firestore, 'taxi_moviles'), where('coordinatorUid', '==', user.uid)) : null,
        [firestore, user]
    );
    const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);
    
    const assignedServicesQuery = useMemoFirebase(() => 
        (firestore && user) ? query(collection(firestore, 'services'), where('coordinatorUid', '==', user.uid)) : null,
        [firestore, user]
    );
    const { data: assignedServices, isLoading: isLoadingServices } = useCollection<Service>(assignedServicesQuery);

    const movilMap = useMemo(() => new Map(moviles?.map(m => [m.id, m.nombreMovil])), [moviles]);

    const isLoading = isUserLoading || isLoadingMoviles || isLoadingServices;

    const onSubmit = async (data: MovilFormData) => {
        if (!user || !firestore) return;
        try {
            await addDoc(collection(firestore, 'taxi_moviles'), {
                ...data,
                coordinatorUid: user.uid,
                activo: true,
            });
            toast({ title: "Móvil Creado", description: `El móvil "${data.nombreMovil}" ha sido añadido.` });
            reset();
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error", description: `No se pudo crear el móvil: ${error.message}` });
        }
    };
    
    const handleDeleteMovil = async () => {
        if (!firestore || !movilToDelete) return;
        setIsDeleting(true);
        try {
            const batch = writeBatch(firestore);
            batch.delete(doc(firestore, 'taxi_moviles', movilToDelete.id));
            await batch.commit();
            toast({ title: "Móvil Eliminado", description: "El móvil ha sido eliminado exitosamente." });
        } catch (error: any) {
            toast({ variant: "destructive", title: "Error", description: "No se pudo eliminar el móvil." });
        } finally {
            setIsDeleting(false);
            setIsDeleteDialogOpen(false);
            setMovilToDelete(null);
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

    return (
        <>
            <div className="flex flex-col gap-6">
                <header>
                    <h1 className="text-3xl font-bold tracking-tight">Gestión de Taxis</h1>
                    <p className="text-muted-foreground">Crea y administra tus móviles (taxis) y monitorea los servicios asignados.</p>
                </header>

                 <Tabs defaultValue="asignacion">
                    <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="asignacion">Asignación y Monitoreo</TabsTrigger>
                        <TabsTrigger value="gestion">Gestión de Móviles</TabsTrigger>
                    </TabsList>
                    <TabsContent value="gestion" className="space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>Añadir Nuevo Móvil</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="nombreMovil">Nombre del Móvil</Label>
                                        <Input id="nombreMovil" {...register('nombreMovil')} placeholder="Ej: MÓVIL-01" />
                                        {errors.nombreMovil && <p className="text-sm font-medium text-destructive">{errors.nombreMovil.message}</p>}
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="pinAcceso">PIN de Acceso (4 dígitos)</Label>
                                        <Input id="pinAcceso" type="password" {...register('pinAcceso')} maxLength={4} />
                                        {errors.pinAcceso && <p className="text-sm font-medium text-destructive">{errors.pinAcceso.message}</p>}
                                    </div>
                                    <Button type="submit" disabled={isSubmitting}>
                                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlusCircle className="mr-2 h-4 w-4" />}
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
                                        {isLoading ? (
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
                                                        <Button variant="ghost" size="icon" onClick={() => { setMovilToDelete(movil); setIsDeleteDialogOpen(true); }}>
                                                            <Trash2 className="h-4 w-4 text-destructive" />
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
                                <CardTitle>Monitor de Servicios Asignados</CardTitle>
                                <CardDescription>Estado en tiempo real de los servicios asignados a tus móviles.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Fecha/Hora</TableHead>
                                            <TableHead>Servicio</TableHead>
                                            <TableHead>Móvil Asignado</TableHead>
                                            <TableHead>Estado del Móvil</TableHead>
                                            <TableHead>Origen</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {isLoading ? (
                                            Array.from({ length: 5 }).map((_, i) => (
                                                <TableRow key={i}><TableCell colSpan={5}><Skeleton className="h-6 w-full" /></TableCell></TableRow>
                                            ))
                                        ) : assignedServices?.length > 0 ? (
                                            assignedServices.filter(s => s.assignedMovilId).map(service => (
                                                <TableRow key={service.id}>
                                                    <TableCell>{format(parseISO(service.scheduledStartTime), 'dd-MM-yy HH:mm')}</TableCell>
                                                    <TableCell>{service.serviceTypeName}</TableCell>
                                                    <TableCell>{movilMap.get(service.assignedMovilId!) || 'Desconocido'}</TableCell>
                                                    <TableCell>
                                                        <Badge variant={statusVariant[service.movilStatus!]}>{service.movilStatus}</Badge>
                                                    </TableCell>
                                                    <TableCell>{service.origin}</TableCell>
                                                </TableRow>
                                            ))
                                        ) : (
                                            <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">No hay servicios asignados.</TableCell></TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>
                    </TabsContent>
                </Tabs>
            </div>
            <DeleteMovilDialog 
                isOpen={isDeleteDialogOpen}
                setIsOpen={setIsDeleteDialogOpen}
                movil={movilToDelete}
                onConfirm={handleDeleteMovil}
                isDeleting={isDeleting}
            />
        </>
    );
}
