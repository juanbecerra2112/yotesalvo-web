
'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useFirestore, useDoc, useMemoFirebase, useStorage, useUser } from '@/firebase';
import { collection, doc, setDoc, addDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { resizeImage } from '@/lib/image-utils';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from '@/components/ui/skeleton';
import { ChevronLeft, Loader2, Image as ImageIcon } from 'lucide-react';
import Image from 'next/image';
import { Switch } from '@/components/ui/switch';
import type { TaxiMovil } from '@/lib/types';

const movilSchema = z.object({
  nombreMovil: z.string().min(1, 'El nombre es requerido.'),
  patente: z.string().min(6, 'La patente debe tener al menos 6 caracteres.').transform(v => v.toUpperCase()),
  pinAcceso: z.string().length(4, 'El PIN debe tener 4 dígitos.'),
  marca: z.string().min(1, 'La marca es requerida.'),
  modelo: z.string().min(1, 'El modelo es requerido.'),
  nombreConductor: z.string().min(1, 'El nombre del conductor es requerido.'),
  rutConductor: z.string().min(1, 'El RUT del conductor es requerido.'),
  activo: z.boolean().default(true),
});

type MovilFormData = z.infer<typeof movilSchema>;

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
                    <Input type="file" accept="image/*" className="text-xs" onChange={(e) => onFileChange(e.target.files ? e.target.files[0] : null)} />
                </CardContent>
            </Card>
        </div>
    );
}

export default function MovilFormPage() {
    const params = useParams();
    const router = useRouter();
    const { toast } = useToast();
    const firestore = useFirestore();
    const storage = useStorage();
    const { user } = useUser();

    const coordinatorId = params.driverId as string;
    const movilId = params.slug?.[0] as string | undefined;
    const isEditMode = !!movilId;

    const movilRef = useMemoFirebase(() => (firestore && user && movilId) ? doc(firestore, 'taxi_moviles', movilId) : null, [firestore, user, movilId]);
    const { data: movilData, isLoading: isLoadingMovil } = useDoc<TaxiMovil>(movilRef);

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [profilePic, setProfilePic] = useState<ImageFileState>(initialImageState);
    const [idFront, setIdFront] = useState<ImageFileState>(initialImageState);
    const [idBack, setIdBack] = useState<ImageFileState>(initialImageState);
    const [licenseFront, setLicenseFront] = useState<ImageFileState>(initialImageState);
    const [licenseBack, setLicenseBack] = useState<ImageFileState>(initialImageState);

    const imageStates = { profilePictureUrl: { state: profilePic, set: setProfilePic }, idCardFrontUrl: { state: idFront, set: setIdFront }, idCardBackUrl: { state: idBack, set: setIdBack }, licenseFrontUrl: { state: licenseFront, set: setLicenseFront }, licenseBackUrl: { state: licenseBack, set: setLicenseBack } };

    const { register, handleSubmit, control, setValue, formState: { errors } } = useForm<MovilFormData>({
        resolver: zodResolver(movilSchema),
        defaultValues: { activo: true }
    });

    useEffect(() => {
        if (isEditMode && movilData) {
            Object.keys(movilData).forEach(key => {
                if (key in movilSchema.shape) {
                    setValue(key as keyof MovilFormData, movilData[key as keyof TaxiMovil] || '');
                }
            });
            Object.entries(imageStates).forEach(([key, { set }]) => {
                const url = movilData[key as keyof TaxiMovil];
                if (url && typeof url === 'string') {
                    set(s => ({ ...s, currentUrl: url }));
                }
            });
        }
    }, [movilData, isEditMode, setValue]);

    const handleFileChange = (setter: React.Dispatch<React.SetStateAction<ImageFileState>>) => (file: File | null) => {
        if (file) {
            setter({ file, preview: URL.createObjectURL(file), currentUrl: null });
        } else {
            setter(s => ({ ...s, file: null, preview: null }));
        }
    };

    const onSubmit = async (formData: MovilFormData) => {
        if (!firestore || !storage || !coordinatorId) return;

        setIsSubmitting(true);
        try {
            const uploadedImageUrls: { [key: string]: string } = {};
            for (const [key, { state }] of Object.entries(imageStates)) {
                if (state.file) {
                    const resizedFile = await resizeImage(state.file);
                    const docIdForPath = movilId || doc(collection(firestore, 'taxi_moviles')).id; // Generate ID ahead if new
                    const storageRef = ref(storage, `taxi_moviles/${docIdForPath}/${key}_${Date.now()}`);
                    await uploadBytes(storageRef, resizedFile);
                    const url = await getDownloadURL(storageRef);
                    uploadedImageUrls[key] = url;
                }
            }

            const dataForFirestore = {
                ...formData,
                coordinatorUid: coordinatorId,
                ...uploadedImageUrls,
            };

            const docRef = isEditMode ? doc(firestore, 'taxi_moviles', movilId!) : doc(collection(firestore, 'taxi_moviles'));
            await setDoc(docRef, dataForFirestore, { merge: true });

            toast({ title: isEditMode ? "Móvil Actualizado" : "Móvil Creado", description: "Los datos del móvil se han guardado." });
            router.push(`/driver/${coordinatorId}/moviles`);
            router.refresh();
        } catch (error: any) {
            console.error("Error saving movil:", error);
            toast({ variant: 'destructive', title: "Error", description: `Ocurrió un error: ${error.message}` });
        } finally {
            setIsSubmitting(false);
        }
    };

    if (isLoadingMovil && isEditMode) return <div>Cargando...</div>;

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6 max-w-4xl mx-auto p-4">
            <header className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                     <Button asChild variant="outline" size="icon" className="h-7 w-7">
                        <Link href={`/driver/${coordinatorId}/moviles`}>
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold md:text-2xl">{isEditMode ? 'Editar Móvil' : 'Añadir Móvil'}</h1>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" type="button" onClick={() => router.push(`/driver/${coordinatorId}/moviles`)}>Cancelar</Button>
                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Guardar Cambios
                    </Button>
                </div>
            </header>

            <Card>
                <CardHeader><CardTitle>Información del Móvil y Conductor</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="space-y-2"><Label htmlFor="nombreMovil">Nombre/Nº Móvil</Label><Input id="nombreMovil" {...register('nombreMovil')} />{errors.nombreMovil && <p className="text-sm text-destructive">{errors.nombreMovil.message}</p>}</div>
                    <div className="space-y-2"><Label htmlFor="patente">Patente</Label><Input id="patente" {...register('patente')} />{errors.patente && <p className="text-sm text-destructive">{errors.patente.message}</p>}</div>
                    <div className="space-y-2"><Label htmlFor="pinAcceso">PIN de Acceso</Label><Input id="pinAcceso" {...register('pinAcceso')} maxLength={4} />{errors.pinAcceso && <p className="text-sm text-destructive">{errors.pinAcceso.message}</p>}</div>
                    <div className="space-y-2"><Label htmlFor="marca">Marca</Label><Input id="marca" {...register('marca')} />{errors.marca && <p className="text-sm text-destructive">{errors.marca.message}</p>}</div>
                    <div className="space-y-2"><Label htmlFor="modelo">Modelo</Label><Input id="modelo" {...register('modelo')} />{errors.modelo && <p className="text-sm text-destructive">{errors.modelo.message}</p>}</div>
                    <div className="space-y-2 flex items-center gap-2 pt-6"><Controller name="activo" control={control} render={({ field }) => <Switch id="activo" checked={field.value} onCheckedChange={field.onChange} />} /><Label htmlFor="activo">Móvil Activo</Label></div>
                    <div className="space-y-2 md:col-span-2 lg:col-span-3 border-t pt-4 mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2"><Label htmlFor="nombreConductor">Nombre Conductor</Label><Input id="nombreConductor" {...register('nombreConductor')} />{errors.nombreConductor && <p className="text-sm text-destructive">{errors.nombreConductor.message}</p>}</div>
                        <div className="space-y-2"><Label htmlFor="rutConductor">RUT Conductor</Label><Input id="rutConductor" {...register('rutConductor')} />{errors.rutConductor && <p className="text-sm text-destructive">{errors.rutConductor.message}</p>}</div>
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Documentos y Fotografías</CardTitle>
                    <CardDescription>Sube los documentos requeridos para el conductor y móvil.</CardDescription>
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
