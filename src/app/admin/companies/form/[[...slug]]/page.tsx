'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useFirestore, useDoc, useMemoFirebase, useUser } from '@/firebase';
import { collection, doc, addDoc, updateDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from '@/components/ui/skeleton';
import { ChevronLeft, Loader2 } from 'lucide-react';
import type { Company } from '@/lib/types';
import { PlacesAutocomplete } from '@/components/ui/places-autocomplete';

const companySchema = z.object({
  name: z.string().min(1, 'El nombre es requerido.').transform(val => val.toUpperCase()),
  rut: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  razonSocial: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  direccion: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  comuna: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  ciudad: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  giro: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  correoElectronico: z.string().email('Email no válido.').optional().or(z.literal('')),
  nombreContacto: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  rutContacto: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  telefonoContacto: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  correoElectronicoContacto: z.string().email('Email no válido.').optional().or(z.literal('')),
});

type CompanyFormData = z.infer<typeof companySchema>;

export default function CompanyFormPage() {
    const params = useParams();
    const router = useRouter();
    const { toast } = useToast();
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();

    const companyId = params.slug?.[0] as string | undefined;
    const isEditMode = !!companyId;

    const companyRef = useMemoFirebase(() => (firestore && user && companyId) ? doc(firestore, 'companies', companyId) : null, [firestore, user, companyId]);
    const { data: companyData, isLoading: isLoadingCompany } = useDoc<Company>(companyRef);

    const { register, handleSubmit, control, setValue, formState: { errors, isSubmitting } } = useForm<CompanyFormData>({
        resolver: zodResolver(companySchema),
    });

    useEffect(() => {
        if (isEditMode && companyData) {
            Object.keys(companyData).forEach(key => {
                if (key in companySchema.shape) {
                    setValue(key as keyof CompanyFormData, companyData[key as keyof Company] || '');
                }
            });
        }
    }, [companyData, isEditMode, setValue]);
    
    const onSubmit = async (formData: CompanyFormData) => {
        if (!firestore) return;

        try {
            if (isEditMode) {
                await updateDoc(doc(firestore, 'companies', companyId!), formData);
                toast({ title: "Empresa Actualizada", description: "La empresa ha sido actualizada exitosamente." });
            } else {
                await addDoc(collection(firestore, 'companies'), formData);
                toast({ title: "Empresa Creada", description: "La nueva empresa ha sido creada exitosamente." });
            }
            router.push('/admin/companies');
            router.refresh();
        } catch (error) {
            console.error("Error saving company:", error);
            toast({ variant: 'destructive', title: "Error", description: "Ocurrió un error al guardar la empresa." });
        }
    };
    
    if ((isAuthLoading || isLoadingCompany) && isEditMode) {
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
                        <Link href="/admin/companies">
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold md:text-2xl">{isEditMode ? 'Editar Empresa' : 'Añadir Empresa'}</h1>
                        <p className="text-sm text-muted-foreground">{isEditMode ? `ID: ${companyId}` : "Rellena los campos para crear una nueva empresa."}</p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" type="button" onClick={() => router.push('/admin/companies')}>Cancelar</Button>
                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Guardar Cambios
                    </Button>
                </div>
            </header>

            <Card>
                <CardHeader>
                    <CardTitle>Información de la Empresa</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {isEditMode && (
                        <div className="space-y-2 lg:col-span-1">
                            <Label htmlFor="id">ID</Label>
                            <Input id="id" value={companyId || ''} readOnly className="font-mono" />
                        </div>
                    )}
                    <div className="space-y-2">
                        <Label htmlFor="rut">RUT</Label>
                        <Input id="rut" {...register('rut')} />
                        {errors.rut && <p className="text-sm font-medium text-destructive">{errors.rut.message}</p>}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="name">Nombre</Label>
                        <Input id="name" {...register('name')} />
                        {errors.name && <p className="text-sm font-medium text-destructive">{errors.name.message}</p>}
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="razonSocial">Razón Social</Label>
                        <Input id="razonSocial" {...register('razonSocial')} />
                    </div>
                    <div className="space-y-2 lg:col-span-2">
                        <Label htmlFor="direccion">Dirección</Label>
                        <Controller
                            name="direccion"
                            control={control}
                            render={({ field }) => (
                                <PlacesAutocomplete
                                    value={field.value || ''}
                                    onChange={field.onChange}
                                    placeholder="Ingresar dirección..."
                                />
                            )}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="comuna">Comuna</Label>
                        <Input id="comuna" {...register('comuna')} />
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="ciudad">Ciudad</Label>
                        <Input id="ciudad" {...register('ciudad')} />
                    </div>
                    <div className="space-y-2 lg:col-span-2">
                        <Label htmlFor="giro">Giro</Label>
                        <Input id="giro" {...register('giro')} />
                    </div>
                    <div className="space-y-2 lg:col-span-3">
                        <Label htmlFor="correoElectronico">Correo Electrónico</Label>
                        <Input id="correoElectronico" type="email" {...register('correoElectronico')} />
                        {errors.correoElectronico && <p className="text-sm font-medium text-destructive">{errors.correoElectronico.message}</p>}
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Información del Contacto</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    <div className="space-y-2">
                        <Label htmlFor="nombreContacto">Nombre del Contacto</Label>
                        <Input id="nombreContacto" {...register('nombreContacto')} />
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="rutContacto">RUT del Contacto</Label>
                        <Input id="rutContacto" {...register('rutContacto')} />
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="telefonoContacto">Teléfono del Contacto</Label>
                        <Input id="telefonoContacto" {...register('telefonoContacto')} />
                    </div>
                    <div className="space-y-2 lg:col-span-3">
                        <Label htmlFor="correoElectronicoContacto">Correo Electrónico del Contacto</Label>
                        <Input id="correoElectronicoContacto" type="email" {...register('correoElectronicoContacto')} />
                        {errors.correoElectronicoContacto && <p className="text-sm font-medium text-destructive">{errors.correoElectronicoContacto.message}</p>}
                    </div>
                </CardContent>
            </Card>
        </form>
    );
}
