'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, doc, getDocs, query, where, addDoc, updateDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from '@/components/ui/skeleton';
import { ChevronLeft, Loader2 } from 'lucide-react';
import type { VehicleManufacturer } from '@/lib/types';

const vehicleSchema = z.object({
  plateNumber: z.string().min(3, { message: "La patente es requerida." }).transform(val => val.toUpperCase()),
  color: z.string().min(3, { message: "El color es requerido." }).transform(val => val.toUpperCase()),
  manufacturerId: z.string().min(1, { message: "Debe seleccionar una marca." }),
  modelId: z.string().min(1, { message: "Debe seleccionar un modelo." }),
});

type VehicleFormData = z.infer<typeof vehicleSchema>;

interface RawVehicleModel {
    id: string;
    name: string;
    manufacturerId: string;
}

export default function VehicleFormPage() {
    const params = useParams();
    const router = useRouter();
    const { toast } = useToast();
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();

    const vehicleId = params.slug?.[0] as string | undefined;
    const isEditMode = !!vehicleId;

    const vehicleRef = useMemoFirebase(() => (firestore && user && vehicleId) ? doc(firestore, 'vehicles', vehicleId) : null, [firestore, user, vehicleId]);
    const { data: vehicleData, isLoading: isLoadingVehicle } = useDoc<any>(vehicleRef);
    
    const manufacturersQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, user]);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);

    const modelsQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleModels') : null, [firestore, user]);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    
    const { register, handleSubmit, control, watch, setValue, formState: { errors, isSubmitting } } = useForm<VehicleFormData>({
        resolver: zodResolver(vehicleSchema),
        defaultValues: {
            plateNumber: '',
            color: '',
            manufacturerId: '',
            modelId: ''
        }
    });

    const selectedManufacturerId = watch('manufacturerId');

    const filteredModels = useMemo(() => {
        if (!models || !selectedManufacturerId) return [];
        return [...models].filter(model => model.manufacturerId === selectedManufacturerId).sort((a,b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
    }, [models, selectedManufacturerId]);

    useEffect(() => {
        if (isEditMode && vehicleData && models) {
            const model = models.find(m => m.id === vehicleData.modelId);
            setValue('plateNumber', vehicleData.plateNumber || '');
            setValue('color', vehicleData.color || '');
            if(model) {
                setValue('manufacturerId', model.manufacturerId || '');
                // Timeout to ensure manufacturerId is set before modelId
                setTimeout(() => setValue('modelId', vehicleData.modelId || ''), 0);
            }
        }
    }, [vehicleData, isEditMode, setValue, models]);
    
    useEffect(() => {
        // Reset model when manufacturer changes, but not on initial load in edit mode
        if(!isEditMode || (isEditMode && vehicleData)) {
            setValue('modelId', '');
        }
    }, [selectedManufacturerId, setValue, isEditMode, vehicleData]);

    const onSubmit = async (data: VehicleFormData) => {
        if (!firestore) return;

        try {
            if (isEditMode) {
                // Update
                if (!vehicleId) return;
                const docRef = doc(firestore, 'vehicles', vehicleId);
                await updateDoc(docRef, {
                    plateNumber: data.plateNumber,
                    color: data.color,
                    modelId: data.modelId,
                });
                toast({ title: "Vehículo Actualizado", description: "El vehículo ha sido actualizado exitosamente." });
            } else {
                // Create
                const vehiclesRef = collection(firestore, 'vehicles');
                const q = query(vehiclesRef, where("plateNumber", "==", data.plateNumber));
                const querySnapshot = await getDocs(q);
                if (!querySnapshot.empty) {
                    toast({ variant: 'destructive', title: "Error", description: "Ya existe un vehículo con esta patente." });
                    return;
                }

                await addDoc(vehiclesRef, {
                    plateNumber: data.plateNumber,
                    color: data.color,
                    modelId: data.modelId,
                    vin: '',
                    currentMileage: 0,
                    isActive: true,
                });
                toast({ title: "Vehículo Creado", description: "El nuevo vehículo ha sido creado exitosamente." });
            }
            router.push('/admin/vehicles');
            router.refresh();
        } catch (error) {
            console.error("Error saving vehicle:", error);
            toast({ variant: 'destructive', title: "Error", description: "Ocurrió un error al guardar el vehículo." });
        }
    };
    
    const isLoading = isAuthLoading || isLoadingVehicle || isLoadingManufacturers || isLoadingModels;

    if (isLoading && isEditMode) {
        return (
            <div className="flex flex-col gap-6">
                <header className="flex items-center gap-4">
                    <Skeleton className="h-7 w-7 rounded-full" />
                    <Skeleton className="h-6 w-48" />
                </header>
                <Card>
                    <CardHeader><Skeleton className="h-6 w-32" /></CardHeader>
                    <CardContent className="space-y-4 pt-6">
                        <Skeleton className="h-10 w-full" />
                        <Skeleton className="h-10 w-full" />
                        <Skeleton className="h-10 w-full" />
                        <Skeleton className="h-10 w-full" />
                    </CardContent>
                </Card>
            </div>
        )
    }

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
             <header className="flex items-center gap-4">
                <Button asChild variant="outline" size="icon" className="h-7 w-7">
                    <Link href="/admin/vehicles">
                        <ChevronLeft className="h-4 w-4" />
                        <span className="sr-only">Volver</span>
                    </Link>
                </Button>
                <div>
                    <h1 className="text-xl font-semibold md:text-2xl">{isEditMode ? 'Editar Vehículo' : 'Añadir Vehículo'}</h1>
                    <p className="text-sm text-muted-foreground">
                        {isEditMode ? 'Modifica los detalles del vehículo.' : 'Rellena el formulario para añadir un nuevo vehículo.'}
                    </p>
                </div>
            </header>
            <Card>
                <CardHeader>
                    <CardTitle>Detalles del Vehículo</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                            <Label htmlFor="plateNumber">Patente</Label>
                            <Input id="plateNumber" {...register('plateNumber')} />
                            {errors.plateNumber && <p className="text-sm font-medium text-destructive">{errors.plateNumber.message}</p>}
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="color">Color</Label>
                            <Input id="color" {...register('color')} />
                            {errors.color && <p className="text-sm font-medium text-destructive">{errors.color.message}</p>}
                        </div>

                         <div className="space-y-2">
                            <Label htmlFor="manufacturerId">Marca</Label>
                            <Controller
                                name="manufacturerId"
                                control={control}
                                render={({ field }) => (
                                    <Select onValueChange={field.onChange} value={field.value}>
                                        <SelectTrigger>
                                            <SelectValue placeholder="Seleccionar marca..." />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {isLoadingManufacturers ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                                [...(manufacturers || [])].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })).map(man => (
                                                    <SelectItem key={man.id} value={man.id}>{man.name}</SelectItem>
                                                ))
                                            }
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                            {errors.manufacturerId && <p className="text-sm font-medium text-destructive">{errors.manufacturerId.message}</p>}
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="modelId">Modelo</Label>
                             <Controller
                                name="modelId"
                                control={control}
                                render={({ field }) => (
                                     <Select onValueChange={field.onChange} value={field.value} disabled={!selectedManufacturerId || isLoadingModels}>
                                        <SelectTrigger>
                                            <SelectValue placeholder="Seleccionar modelo..." />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {filteredModels.length > 0 ?
                                                filteredModels.map(model => (
                                                    <SelectItem key={model.id} value={model.id}>{model.name}</SelectItem>
                                                ))
                                                : <SelectItem value="no-models" disabled>
                                                    {selectedManufacturerId ? 'No hay modelos para esta marca' : 'Seleccione una marca primero'}
                                                  </SelectItem>
                                            }
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                            {errors.modelId && <p className="text-sm font-medium text-destructive">{errors.modelId.message}</p>}
                        </div>
                    </div>
                </CardContent>
            </Card>
            <div className="flex justify-end gap-2">
                <Button variant="outline" type="button" asChild>
                    <Link href="/admin/vehicles">Cancelar</Link>
                </Button>
                <Button type="submit" disabled={isSubmitting}>
                     {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    {isEditMode ? 'Guardar Cambios' : 'Añadir Vehículo'}
                </Button>
            </div>
        </form>
    )
}
