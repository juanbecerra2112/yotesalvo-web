'use client';

import React, { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useFirestore, useDoc, useMemoFirebase } from '@/firebase';
import { collection, doc, addDoc, updateDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { ChevronLeft, Loader2 } from 'lucide-react';
import type { ServiceType } from '@/lib/types';

const serviceTypeSchema = z.object({
  name: z.string().min(1, 'El nombre es requerido.').transform(val => val.toUpperCase()),
  description: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  basePrice: z.coerce.number().min(0, 'El valor debe ser positivo.'),
  defaultCollaboratorCost: z.coerce.number().min(0, 'El valor debe ser positivo.').optional(),
  unit: z.string().min(1, 'La unidad es requerida.').transform(val => val.toUpperCase()),
  isActive: z.boolean().default(true),
});

type ServiceTypeFormData = z.infer<typeof serviceTypeSchema>;

export default function ServiceTypeFormPage() {
    const params = useParams();
    const router = useRouter();
    const { toast } = useToast();
    const firestore = useFirestore();

    const serviceTypeId = params.slug?.[0] as string | undefined;
    const isEditMode = !!serviceTypeId;

    const serviceTypeRef = useMemoFirebase(() => (firestore && serviceTypeId) ? doc(firestore, 'serviceTypes', serviceTypeId) : null, [firestore, serviceTypeId]);
    const { data: serviceTypeData, isLoading: isLoadingServiceType } = useDoc<ServiceType>(serviceTypeRef);

    const { register, handleSubmit, control, setValue, formState: { errors, isSubmitting } } = useForm<ServiceTypeFormData>({
        resolver: zodResolver(serviceTypeSchema),
        defaultValues: {
            isActive: true,
        }
    });

    useEffect(() => {
        if (isEditMode && serviceTypeData) {
            Object.keys(serviceTypeData).forEach(key => {
                if (key in serviceTypeSchema.shape) {
                    setValue(key as keyof ServiceTypeFormData, serviceTypeData[key as keyof ServiceType] || '');
                }
            });
        }
    }, [serviceTypeData, isEditMode, setValue]);
    
    const onSubmit = async (formData: ServiceTypeFormData) => {
        if (!firestore) return;

        try {
            if (isEditMode) {
                await updateDoc(doc(firestore, 'serviceTypes', serviceTypeId!), formData);
                toast({ title: "Prestación Actualizada", description: "La prestación ha sido actualizada exitosamente." });
            } else {
                await addDoc(collection(firestore, 'serviceTypes'), formData);
                toast({ title: "Prestación Creada", description: "La nueva prestación ha sido creada exitosamente." });
            }
            router.push('/admin/service-types');
            router.refresh();
        } catch (error) {
            console.error("Error saving service type:", error);
            toast({ variant: 'destructive', title: "Error", description: "Ocurrió un error al guardar la prestación." });
        }
    };
    
    if (isLoadingServiceType && isEditMode) {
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
                    </CardContent>
                </Card>
            </div>
        )
    }

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
            <header className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                     <Button asChild variant="outline" size="icon" className="h-7 w-7">
                        <Link href="/admin/service-types">
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold md:text-2xl">{isEditMode ? 'Editar Prestación' : 'Añadir Prestación'}</h1>
                        <p className="text-sm text-muted-foreground">{isEditMode ? `ID: ${serviceTypeId}` : "Rellena los campos para crear una nueva prestación."}</p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" type="button" onClick={() => router.push('/admin/service-types')}>Cancelar</Button>
                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Guardar Cambios
                    </Button>
                </div>
            </header>

            <Card>
                <CardHeader>
                    <CardTitle>Información de la Prestación</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2 md:col-span-2">
                        <Label htmlFor="name">Nombre de la Prestación</Label>
                        <Input id="name" {...register('name')} />
                        {errors.name && <p className="text-sm font-medium text-destructive">{errors.name.message}</p>}
                    </div>
                     <div className="space-y-2 md:col-span-2">
                        <Label htmlFor="description">Descripción</Label>
                        <Textarea id="description" {...register('description')} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="basePrice">Valor Cliente</Label>
                        <Input id="basePrice" type="number" {...register('basePrice')} />
                        {errors.basePrice && <p className="text-sm font-medium text-destructive">{errors.basePrice.message}</p>}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="defaultCollaboratorCost">Valor Colaborador</Label>
                        <Input id="defaultCollaboratorCost" type="number" {...register('defaultCollaboratorCost')} />
                        {errors.defaultCollaboratorCost && <p className="text-sm font-medium text-destructive">{errors.defaultCollaboratorCost.message}</p>}
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="unit">Unidad</Label>
                        <Input id="unit" {...register('unit')} placeholder="Ej: HORA, TRAMO, KM" />
                        {errors.unit && <p className="text-sm font-medium text-destructive">{errors.unit.message}</p>}
                    </div>
                    <div className="flex items-center space-x-2 pt-6">
                        <Controller
                            name="isActive"
                            control={control}
                            render={({ field }) => (
                                <Switch
                                    id="isActive"
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                />
                            )}
                        />
                        <Label htmlFor="isActive">Prestación Activa</Label>
                    </div>
                </CardContent>
            </Card>
        </form>
    );
}
    