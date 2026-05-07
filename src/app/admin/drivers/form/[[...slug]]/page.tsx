'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useFirestore, useDoc, useMemoFirebase, useStorage, useUser } from '@/firebase';
import { collection, doc, setDoc, writeBatch } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { resizeImage } from '@/lib/image-utils';
import { format } from 'date-fns';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from '@/components/ui/skeleton';
import { ChevronLeft, Loader2, Image as ImageIcon, AlertCircle } from 'lucide-react';
import Image from 'next/image';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PlacesAutocomplete } from '@/components/ui/places-autocomplete';
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

const driverSchema = z.object({
  id: z.string().min(20, 'El UID de Firebase es requerido y tiene al menos 20 caracteres.'),
  name: z.string().min(1, 'El nombre es requerido.').transform(val => val.toUpperCase()),
  lastName1: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  lastName2: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  rut: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  email: z.string().email('Email no válido.'),
  phone: z.string().optional(),
  address: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  hireDate: z.date().optional(),
  collaboratorType: z.enum(['CONDUCTOR', 'LAVADOR', 'ADMINISTRATIVO', 'ADMINISTRADOR']).optional(),
  idCardExpirationDate: z.date().optional(),
  licenseExpirationDate: z.date().optional(),
  associatedVehicles: z.string().optional().transform(val => val ? val.toUpperCase() : val),
  isActive: z.boolean().default(true),
  profilePictureUrl: z.string().url().optional().or(z.literal('')),
  idCardFrontUrl: z.string().url().optional().or(z.literal('')),
  idCardBackUrl: z.string().url().optional().or(z.literal('')),
  licenseFrontUrl: z.string().url().optional().or(z.literal('')),
  licenseBackUrl: z.string().url().optional().or(z.literal('')),
});

type DriverFormData = z.infer<typeof driverSchema>;

type ImageFileState = {
    file: File | null;
    preview: string | null;
    currentUrl: string | null;
};

const initialImageState: ImageFileState = { file: null, preview: null, currentUrl: null };

function ImageUploadField({ label, imageState, onFileChange }: { label: string; imageState: ImageFileState; onFileChange: (file: File | null) => void; }) {
    return (
        <div className="space-y-2 col-span-1">
            <Label>{label}</Label>
            <Card>
                <CardContent className="p-2 flex flex-col items-center justify-center gap-2">
                    <div className="w-full aspect-video rounded-md border border-dashed flex items-center justify-center bg-muted/40">
                         {imageState.preview ? (
                            <Image src={imageState.preview} alt="Vista previa" width={170} height={95} className="object-cover rounded-md" />
                        ) : imageState.currentUrl ? (
                            <Image src={imageState.currentUrl} alt="Imagen actual" width={170} height={95} className="object-cover rounded-md" />
                        ) : (
                            <ImageIcon className="h-10 w-10 text-muted-foreground" />
                        )}
                    </div>
                    <Input
                        type="file"
                        accept="image/*"
                        className="text-xs"
                        onChange={(e) => onFileChange(e.target.files ? e.target.files[0] : null)}
                    />
                </CardContent>
            </Card>
        </div>
    );
}

export default function DriverFormPage() {
    const params = useParams();
    const router = useRouter();
    const { toast } = useToast();
    const firestore = useFirestore();
    const storage = useStorage();
    const { user, isUserLoading: isAuthLoading } = useUser();

    const driverIdFromUrl = params.slug?.[0] as string | undefined;
    const isEditMode = !!driverIdFromUrl;

    const driverRef = useMemoFirebase(() => (firestore && user && driverIdFromUrl) ? doc(firestore, 'drivers', driverIdFromUrl) : null, [firestore, user, driverIdFromUrl]);
    const { data: driverData, isLoading: isLoadingDriver } = useDoc<any>(driverRef);

    const [profilePic, setProfilePic] = useState<ImageFileState>(initialImageState);
    const [idFront, setIdFront] = useState<ImageFileState>(initialImageState);
    const [idBack, setIdBack] = useState<ImageFileState>(initialImageState);
    const [licenseFront, setLicenseFront] = useState<ImageFileState>(initialImageState);
    const [licenseBack, setLicenseBack] = useState<ImageFileState>(initialImageState);

    const imageStates = { profilePictureUrl: { state: profilePic, set: setProfilePic }, idCardFrontUrl: { state: idFront, set: setIdFront }, idCardBackUrl: { state: idBack, set: setIdBack }, licenseFrontUrl: { state: licenseFront, set: setLicenseFront }, licenseBackUrl: { state: licenseBack, set: setLicenseBack } };

    const { register, handleSubmit, control, setValue, formState: { errors, isSubmitting } } = useForm<DriverFormData>({
        resolver: zodResolver(driverSchema),
        defaultValues: {
            id: driverIdFromUrl || '',
            isActive: true,
        }
    });

    // Logging de errores para debug administrativo
    useEffect(() => {
        if (Object.keys(errors).length > 0) {
            console.log("⚠️ Errores de Validación en el Formulario:", errors);
        }
    }, [errors]);

    useEffect(() => {
        if (isEditMode && driverData) {
            Object.keys(driverData).forEach(key => {
                if (key in driverSchema.shape) {
                    const value = driverData[key];
                    if ((key === 'hireDate' || key === 'idCardExpirationDate' || key === 'licenseExpirationDate') && value) {
                        if (typeof value === 'string' && value) {
                            setValue(key as any, new Date(value));
                        }
                    } else {
                        setValue(key as keyof DriverFormData, value || '');
                    }
                }
            });

            // Forzar que el ID sea siempre el original
            setValue('id', driverIdFromUrl!);

            Object.entries(imageStates).forEach(([key, { set }]) => {
                if (driverData[key]) {
                    set(s => ({ ...s, currentUrl: driverData[key] }));
                }
            });
        }
    }, [driverData, isEditMode, setValue, driverIdFromUrl]);

    const handleFileChange = (setter: React.Dispatch<React.SetStateAction<ImageFileState>>) => (file: File | null) => {
        if (file) {
            setter({ file, preview: URL.createObjectURL(file), currentUrl: null });
        } else {
            setter(s => ({ ...s, file: null, preview: null }));
        }
    };

    const onSubmit = async (formData: DriverFormData) => {
        if (!firestore || !storage) return;

        const uid = formData.id;
        
        try {
            const uploadedImageUrls: { [key: string]: string } = {};
            for (const [key, { state }] of Object.entries(imageStates)) {
                if (state.file) {
                    const resizedFile = await resizeImage(state.file);
                    const storageRef = ref(storage, `drivers/${uid}/${key}_${Date.now()}`);
                    await uploadBytes(storageRef, resizedFile);
                    const url = await getDownloadURL(storageRef);
                    uploadedImageUrls[key] = url;
                }
            }

            const dataForFirestore = {
                ...formData,
                id: uid,
                hireDate: formData.hireDate ? formData.hireDate.toISOString() : null,
                idCardExpirationDate: formData.idCardExpirationDate ? formData.idCardExpirationDate.toISOString() : null,
                licenseExpirationDate: formData.licenseExpirationDate ? formData.licenseExpirationDate.toISOString() : null,
                ...uploadedImageUrls,
            };

            const sanitizedData = Object.fromEntries(
                Object.entries(dataForFirestore).filter(([_, value]) => value !== undefined)
            );

            const batch = writeBatch(firestore);
            
            // 1. Guardar Perfil en /drivers (Maestro)
            const driverDocRef = doc(firestore, 'drivers', uid);
            batch.set(driverDocRef, sanitizedData, { merge: true });

            // 2. Lógica de Cambio de Roles (Transición Atómica)
            const adminRoleRef = doc(firestore, 'roles_admin', uid);
            const driverRoleRef = doc(firestore, 'roles_driver', uid);

            if (formData.collaboratorType === 'ADMINISTRADOR') {
                batch.set(adminRoleRef, { email: formData.email, name: formData.name });
                batch.delete(driverRoleRef);
            } else if (formData.collaboratorType === 'CONDUCTOR' || formData.collaboratorType === 'LAVADOR') {
                batch.set(driverRoleRef, { email: formData.email, name: formData.name });
                batch.delete(adminRoleRef);
            } else {
                // Otros roles (Administrativo) no tienen documentos en colecciones de seguridad de portal
                batch.delete(adminRoleRef);
                batch.delete(driverRoleRef);
            }

            await batch.commit();

            toast({ title: "Cambios Guardados", description: "El rol y los datos del colaborador se han actualizado correctamente." });
            router.push('/admin/drivers');
            router.refresh();

        } catch (error: any) {
            console.error("Error crítico al guardar:", error);
            toast({ variant: 'destructive', title: "Fallo al Guardar", description: `Error: ${error.message}` });
        }
    };
    
    if ((isAuthLoading || isLoadingDriver) && isEditMode) {
        return (
            <div className="flex flex-col gap-6 p-8">
                <Skeleton className="h-10 w-48" />
                <Card><CardContent className="p-8"><Skeleton className="h-64 w-full" /></CardContent></Card>
            </div>
        );
    }

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
            <header className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                     <Button asChild variant="outline" size="icon" className="h-7 w-7">
                        <Link href="/admin/drivers">
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold md:text-2xl">{isEditMode ? 'Editar Colaborador' : 'Añadir Colaborador'}</h1>
                        <p className="text-sm text-muted-foreground">{isEditMode ? driverData?.email : "Ingrese los datos del nuevo integrante de la flota."}</p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" type="button" onClick={() => router.push('/admin/drivers')}>Cancelar</Button>
                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Guardar Cambios
                    </Button>
                </div>
            </header>

            {Object.keys(errors).length > 0 && (
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Formulario no válido</AlertTitle>
                    <AlertDescription>
                        Hay errores en los campos obligatorios. Revisa el RUT, el Email o el UID del colaborador.
                    </AlertDescription>
                </Alert>
            )}

            <Card>
                <CardHeader><CardTitle>Información Personal y Acceso</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="space-y-2 lg:col-span-4">
                        <Label htmlFor="id">Firebase UID (Identificador Permanente)</Label>
                        <Input
                            id="id"
                            {...register('id')}
                            placeholder="Ej: gHZ9n7s2b9X8fJ2kP3s5t8YxVOE2"
                            className="font-mono bg-muted/30"
                            readOnly={isEditMode}
                        />
                        {errors.id && <p className="text-sm font-medium text-destructive">{errors.id.message}</p>}
                        <p className="text-[10px] text-muted-foreground italic">El UID es la llave única de acceso y no puede ser modificado después de la creación.</p>
                    </div>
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
                        <Label htmlFor="lastName1">Primer Apellido</Label>
                        <Input id="lastName1" {...register('lastName1')} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="lastName2">Segundo Apellido</Label>
                        <Input id="lastName2" {...register('lastName2')} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="email">Correo Electrónico</Label>
                        <Input id="email" type="email" {...register('email')} className="normal-case"/>
                         {errors.email && <p className="text-sm font-medium text-destructive">{errors.email.message}</p>}
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="phone">Teléfono</Label>
                        <Input id="phone" type="tel" {...register('phone')} />
                    </div>
                    <div className="space-y-2 lg:col-span-2">
                        <Label htmlFor="address">Dirección</Label>
                        <Controller
                            name="address"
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
                        <Label>Fecha de Ingreso</Label>
                        <Controller
                            name="hireDate"
                            control={control}
                            render={({ field }) => {
                                const dateValue = field.value ? format(new Date(field.value), 'yyyy-MM-dd') : '';
                                return <Input type="date" value={dateValue} onChange={(e) => field.onChange(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)} />;
                            }}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label>Rol del Colaborador</Label>
                        <Controller
                            name="collaboratorType"
                            control={control}
                            render={({ field }) => (
                                <Select onValueChange={field.onChange} value={field.value}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Seleccionar rol..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="CONDUCTOR">CONDUCTOR</SelectItem>
                                        <SelectItem value="LAVADOR">LAVADOR</SelectItem>
                                        <SelectItem value="ADMINISTRATIVO">ADMINISTRATIVO</SelectItem>
                                        <SelectItem value="ADMINISTRADOR">ADMINISTRADOR</SelectItem>
                                    </SelectContent>
                                </Select>
                            )}
                        />
                         {errors.collaboratorType && <p className="text-sm font-medium text-destructive">{errors.collaboratorType.message}</p>}
                    </div>
                    <div className="space-y-2">
                        <Label>Vencimiento Cédula</Label>
                        <Controller
                            name="idCardExpirationDate"
                            control={control}
                            render={({ field }) => {
                                const dateValue = field.value ? format(new Date(field.value), 'yyyy-MM-dd') : '';
                                return <Input type="date" value={dateValue} onChange={(e) => field.onChange(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)} />;
                            }}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label>Vencimiento Licencia</Label>
                        <Controller
                            name="licenseExpirationDate"
                            control={control}
                            render={({ field }) => {
                                const dateValue = field.value ? format(new Date(field.value), 'yyyy-MM-dd') : '';
                                return <Input type="date" value={dateValue} onChange={(e) => field.onChange(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)} />;
                            }}
                        />
                    </div>
                    <div className="space-y-2 lg:col-span-2">
                        <Label htmlFor="associatedVehicles">Vehículos Asociados</Label>
                        <Input id="associatedVehicles" {...register('associatedVehicles')} />
                    </div>
                    <div className="flex items-center space-x-2 pt-6">
                        <Controller name="isActive" control={control} render={({ field }) => <Checkbox id="isActive" checked={field.value} onCheckedChange={field.onChange} />} />
                        <Label htmlFor="isActive">Usuario Activo (Permitir acceso)</Label>
                    </div>
                </CardContent>
            </Card>

             <Card>
                <CardHeader>
                    <CardTitle>Documentos y Fotografías</CardTitle>
                    <CardDescription>Respaldo de identidad y credenciales del colaborador.</CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                   <ImageUploadField label="Foto de Perfil" imageState={profilePic} onFileChange={(file) => handleFileChange(imageStates.profilePictureUrl.set) (file)} />
                   <ImageUploadField label="Carnet Frontal" imageState={idFront} onFileChange={(file) => handleFileChange(imageStates.idCardFrontUrl.set) (file)} />
                   <ImageUploadField label="Carnet Trasero" imageState={idBack} onFileChange={(file) => handleFileChange(imageStates.idCardBackUrl.set) (file)} />
                   <ImageUploadField label="Licencia Frontal" imageState={licenseFront} onFileChange={(file) => handleFileChange(imageStates.licenseFrontUrl.set) (file)} />
                   <ImageUploadField label="Licencia Trasera" imageState={licenseBack} onFileChange={(file) => handleFileChange(imageStates.licenseBackUrl.set) (file)} />
                </CardContent>
            </Card>
        </form>
    );
}