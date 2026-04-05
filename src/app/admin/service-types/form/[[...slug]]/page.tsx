'use client';

import React, { useEffect, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useForm, Controller, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, doc, addDoc, updateDoc, writeBatch } from 'firebase/firestore';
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
import type { ServiceType, ServiceComunaRate } from '@/lib/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const serviceComunaRateSchema = z.object({
  id: z.string().optional(),
  comunaName: z.string(),
  clientPrice: z.coerce.number().min(0, 'El valor debe ser positivo.'),
  collaboratorCost: z.coerce.number().min(0, 'El valor debe ser positivo.').optional(),
});

const serviceTypeSchema = z.object({
  name: z.string().min(1, 'El nombre es requerido.').transform(val => val.toUpperCase()),
  description: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  basePrice: z.coerce.number().min(0, 'El valor debe ser positivo.'),
  defaultCollaboratorCost: z.coerce.number().min(0, 'El valor debe ser positivo.').optional(),
  unit: z.string().min(1, 'La unidad es requerida.').transform(val => val.toUpperCase()),
  isActive: z.boolean().default(true),
  comunaRates: z.array(serviceComunaRateSchema).optional()
});

type ServiceTypeFormData = z.infer<typeof serviceTypeSchema>;

const rmComunas = [
    "Alhué", "Buin", "Calera de Tango", "Cerrillos", "Cerro Navia", "Colina", 
    "Conchalí", "Curacaví", "El Bosque", "El Monte", "Estación Central", 
    "Huechuraba", "Independencia", "Isla de Maipo", "La Cisterna", "La Florida", 
    "La Granja", "La Pintana", "La Reina", "Lampa", "Las Condes", "Lo Barnechea", 
    "Lo Espejo", "Lo Prado", "Macul", "Maipú", "María Pinto", "Melipilla", "Ñuñoa", 
    "Padre Hurtado", "Paine", "Pedro Aguirre Cerda", "Peñaflor", "Peñalolén", 
    "Pirque", "Providencia", "Pudahuel", "Puente Alto", "Quilicura", "Quinta Normal", 
    "Recoleta", "Renca", "San Bernardo", "San Joaquín", "San José de Maipo", 
    "San Miguel", "San Pedro", "San Ramón", "Santiago", "Talagante", "Tiltil", "Vitacura"
];

export default function ServiceTypeFormPage() {
    const params = useParams();
    const router = useRouter();
    const { toast } = useToast();
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();

    const serviceTypeId = params.slug?.[0] as string | undefined;
    const isEditMode = !!serviceTypeId;

    const serviceTypeRef = useMemoFirebase(() => (firestore && user && serviceTypeId) ? doc(firestore, 'serviceTypes', serviceTypeId) : null, [firestore, user, serviceTypeId]);
    const { data: serviceTypeData, isLoading: isLoadingServiceType } = useDoc<ServiceType>(serviceTypeRef);

    const { register, handleSubmit, control, setValue, watch, formState: { errors, isSubmitting } } = useForm<ServiceTypeFormData>({
        resolver: zodResolver(serviceTypeSchema),
        defaultValues: {
            isActive: true,
            basePrice: 0,
            defaultCollaboratorCost: 0,
            comunaRates: []
        }
    });

    const { fields, replace } = useFieldArray({
        control,
        name: 'comunaRates'
    });

    const watchedName = watch('name');
    const isConductorRT = useMemo(() => watchedName?.toUpperCase() === 'CONDUCTOR REVISION TECNICA', [watchedName]);
    
    const comunaRatesRef = useMemoFirebase(() => (firestore && user && isEditMode && isConductorRT) ? collection(firestore, 'serviceTypes', serviceTypeId!, 'comunaRates') : null, [firestore, user, isEditMode, serviceTypeId, isConductorRT]);
    const { data: comunaRates, isLoading: isLoadingRates } = useCollection<ServiceComunaRate>(comunaRatesRef);

    useEffect(() => {
        if (isEditMode && serviceTypeData) {
            Object.keys(serviceTypeData).forEach(key => {
                if (key in serviceTypeSchema.shape && key !== 'comunaRates') {
                    setValue(key as keyof ServiceTypeFormData, serviceTypeData[key as keyof ServiceType] || '');
                }
            });
        }
    }, [serviceTypeData, isEditMode, setValue]);

     useEffect(() => {
        if (isConductorRT && !isLoadingRates) {
            const ratesMap = new Map(comunaRates?.map(r => [r.comunaName, r]));
            const newRates = rmComunas.map(comunaName => {
                const existingRate = ratesMap.get(comunaName);
                return {
                    id: existingRate?.id,
                    comunaName: comunaName,
                    clientPrice: existingRate?.clientPrice ?? 0,
                    collaboratorCost: existingRate?.collaboratorCost ?? 0,
                };
            });
            replace(newRates);
        } else if (!isConductorRT) {
            replace([]);
        }
    }, [isConductorRT, comunaRates, isLoadingRates, replace]);
    
    const onSubmit = async (formData: ServiceTypeFormData) => {
        if (!firestore) return;

        try {
            const serviceTypePayload = {
                name: formData.name,
                description: formData.description,
                basePrice: formData.basePrice,
                defaultCollaboratorCost: formData.defaultCollaboratorCost,
                unit: formData.unit,
                isActive: formData.isActive,
            };

            if (isEditMode) {
                await updateDoc(doc(firestore, 'serviceTypes', serviceTypeId!), serviceTypePayload);
                if (isConductorRT && formData.comunaRates) {
                    const batch = writeBatch(firestore);
                    const ratesRef = collection(firestore, 'serviceTypes', serviceTypeId!, 'comunaRates');
                    for (const rate of formData.comunaRates) {
                        const originalRate = comunaRates?.find(r => r.comunaName === rate.comunaName);
                        if (!originalRate || originalRate.clientPrice !== rate.clientPrice || originalRate.collaboratorCost !== rate.collaboratorCost) {
                            const docRef = rate.id ? doc(ratesRef, rate.id) : doc(ratesRef);
                            batch.set(docRef, { 
                                serviceTypeId: serviceTypeId,
                                comunaName: rate.comunaName,
                                clientPrice: rate.clientPrice,
                                collaboratorCost: rate.collaboratorCost ?? 0
                            }, { merge: true });
                        }
                    }
                    await batch.commit();
                }
                toast({ title: "Prestación Actualizada", description: "La prestación ha sido actualizada exitosamente." });
            } else {
                const newDocRef = await addDoc(collection(firestore, 'serviceTypes'), serviceTypePayload);
                if (isConductorRT && formData.comunaRates) {
                    const batch = writeBatch(firestore);
                    const ratesRef = collection(firestore, 'serviceTypes', newDocRef.id, 'comunaRates');
                    formData.comunaRates.forEach(rate => {
                        if (rate.clientPrice > 0 || (rate.collaboratorCost ?? 0) > 0) {
                            const rateDocRef = doc(ratesRef);
                            batch.set(rateDocRef, {
                               serviceTypeId: newDocRef.id,
                               comunaName: rate.comunaName,
                               clientPrice: rate.clientPrice,
                               collaboratorCost: rate.collaboratorCost ?? 0
                            });
                        }
                    });
                    await batch.commit();
                }
                toast({ title: "Prestación Creada", description: "La nueva prestación ha sido creada exitosamente." });
            }
            router.push('/admin/service-types');
            router.refresh();
        } catch (error: any) {
            console.error("Error saving service type:", error);
            toast({ variant: 'destructive', title: "Error", description: `Ocurrió un error al guardar la prestación: ${error.message}` });
        }
    };
    
    if ((isAuthLoading || isLoadingServiceType || isLoadingRates) && isEditMode) {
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
                    {!isConductorRT && (
                        <>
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
                        </>
                    )}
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

            {isConductorRT && (
                 <Card>
                    <CardHeader>
                        <CardTitle>Tarifas por Comuna</CardTitle>
                        <CardDescription>Valores específicos para la prestación CONDUCTOR REVISION TECNICA.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="overflow-auto max-h-[600px]">
                            <Table>
                                <TableHeader className="sticky top-0 bg-card">
                                    <TableRow>
                                        <TableHead>Comuna</TableHead>
                                        <TableHead>Valor Cliente</TableHead>
                                        <TableHead>Valor Colaborador</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {fields.map((field, index) => (
                                        <TableRow key={field.id}>
                                            <TableCell className="font-medium">{field.comunaName}</TableCell>
                                            <TableCell>
                                                <Input type="number" {...register(`comunaRates.${index}.clientPrice`)} />
                                            </TableCell>
                                            <TableCell>
                                                <Input type="number" {...register(`comunaRates.${index}.collaboratorCost`)} />
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            )}
        </form>
    );
}
    

    
