
'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useFirestore, useDoc, useMemoFirebase, useStorage, useUser } from '@/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import Image from 'next/image';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Loader2, Image as ImageIcon } from 'lucide-react';
import type { Driver } from '@/lib/types';
import { resizeImage } from '@/lib/image-utils';


type ImageFileState = {
    file: File | null;
    preview: string | null;
    currentUrl: string | null;
};

const initialImageState: ImageFileState = { file: null, preview: null, currentUrl: null };

export default function DriverProfilePage() {
    const params = useParams();
    const driverId = params.driverId as string;
    const router = useRouter();
    const { toast } = useToast();
    const firestore = useFirestore();
    const storage = useStorage();
    const { user, isUserLoading: isAuthLoading } = useUser();

    const [isSubmitting, setIsSubmitting] = useState(false);

    const driverRef = useMemoFirebase(() => (firestore && user && driverId) ? doc(firestore, 'drivers', driverId) : null, [firestore, user, driverId]);
    const { data: driverData, isLoading: isLoadingDriver } = useDoc<Driver>(driverRef);

    const [profilePic, setProfilePic] = useState<ImageFileState>(initialImageState);
    const [idFront, setIdFront] = useState<ImageFileState>(initialImageState);
    const [idBack, setIdBack] = useState<ImageFileState>(initialImageState);
    const [licenseFront, setLicenseFront] = useState<ImageFileState>(initialImageState);
    const [licenseBack, setLicenseBack] = useState<ImageFileState>(initialImageState);

    const imageStates = { 
        profilePictureUrl: { state: profilePic, set: setProfilePic }, 
        idCardFrontUrl: { state: idFront, set: setIdFront }, 
        idCardBackUrl: { state: idBack, set: setIdBack }, 
        licenseFrontUrl: { state: licenseFront, set: setLicenseFront }, 
        licenseBackUrl: { state: licenseBack, set: setLicenseBack } 
    };

    useEffect(() => {
        if (driverData) {
            Object.entries(imageStates).forEach(([key, { set }]) => {
                if (driverData[key as keyof Driver]) {
                    set(s => ({ ...s, currentUrl: driverData[key as keyof Driver] as string }));
                }
            });
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [driverData]);

    const handleFileChange = (setter: React.Dispatch<React.SetStateAction<ImageFileState>>) => (file: File | null) => {
        if (file) {
            if (file.name.toLowerCase().endsWith('.heic')) {
                toast({
                    variant: 'destructive',
                    title: 'Formato no soportado',
                    description: "Por favor, desactive 'Alta Eficiencia' en su cámara o suba un JPEG/PNG.",
                });
                return;
            }
            setter({ file, preview: URL.createObjectURL(file), currentUrl: null });
        } else {
            setter(s => ({ ...s, file: null, preview: null }));
        }
    };
    
    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!firestore || !storage || !driverId) return;

        setIsSubmitting(true);
        try {
            const uploadedImageUrls: { [key: string]: string } = {};
            
            for (const [key, { state }] of Object.entries(imageStates)) {
                if (state.file) {
                    const resizedFile = await resizeImage(state.file);
                    const storageRef = ref(storage, `drivers/${driverId}/${key}_${Date.now()}`);
                    await uploadBytes(storageRef, resizedFile);
                    const url = await getDownloadURL(storageRef);
                    uploadedImageUrls[key] = url;
                }
            }

            if (Object.keys(uploadedImageUrls).length > 0) {
                await updateDoc(doc(firestore, 'drivers', driverId), uploadedImageUrls);
                toast({ title: "Documentos Actualizados", description: "Tus imágenes han sido actualizadas exitosamente." });
            } else {
                 toast({ title: "Sin Cambios", description: "No has seleccionado nuevas imágenes para subir." });
            }
            router.refresh();
        } catch (error) {
            console.error("Error saving driver documents:", error);
            toast({ variant: 'destructive', title: "Error", description: `Ocurrió un error al guardar tus documentos.` });
        } finally {
            setIsSubmitting(false);
        }
    };

    if (isAuthLoading || isLoadingDriver) {
        return (
            <main className="p-4 flex flex-col gap-6 pb-20">
                <header className="flex items-center gap-4">
                    <Skeleton className="h-9 w-9 rounded-md" />
                    <div className="space-y-1">
                        <Skeleton className="h-6 w-32" />
                        <Skeleton className="h-4 w-48" />
                    </div>
                </header>
                <Card>
                    <CardHeader><Skeleton className="h-6 w-40" /></CardHeader>
                    <CardContent>
                        <Skeleton className="h-64 w-full" />
                    </CardContent>
                </Card>
            </main>
        )
    }

    return (
        <main className="p-4 flex flex-col gap-6 pb-20">
            <header className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                     <Button asChild variant="outline" size="icon" className="h-9 w-9">
                        <Link href={`/driver/${driverId}`}>
                            <ArrowLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-2xl font-bold">Mis Datos</h1>
                        <p className="text-muted-foreground">Actualiza tus fotos y documentos.</p>
                    </div>
                </div>
            </header>

            <form onSubmit={handleSubmit}>
                 <Card>
                    <CardHeader>
                        <CardTitle>Documentos y Fotografías</CardTitle>
                        <CardDescription>Sube aquí las imágenes requeridas. Las nuevas imágenes reemplazarán a las anteriores.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                       <ImageUploadField label="Foto de Perfil" imageState={profilePic} onFileChange={(file) => handleFileChange(imageStates.profilePictureUrl.set) (file)} />
                       <ImageUploadField label="Carnet Frontal" imageState={idFront} onFileChange={(file) => handleFileChange(imageStates.idCardFrontUrl.set) (file)} />
                       <ImageUploadField label="Carnet Trasero" imageState={idBack} onFileChange={(file) => handleFileChange(imageStates.idCardBackUrl.set) (file)} />
                       <ImageUploadField label="Licencia Frontal" imageState={licenseFront} onFileChange={(file) => handleFileChange(imageStates.licenseFrontUrl.set) (file)} />
                       <ImageUploadField label="Licencia Trasera" imageState={licenseBack} onFileChange={(file) => handleFileChange(imageStates.licenseBackUrl.set) (file)} />
                    </CardContent>
                </Card>

                <div className="mt-6 flex justify-end">
                     <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Guardar Cambios
                    </Button>
                </div>
            </form>
        </main>
    )
}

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
                        capture="environment"
                        className="text-xs"
                        onChange={(e) => onFileChange(e.target.files ? e.target.files[0] : null)}
                    />
                </CardContent>
            </Card>
        </div>
    );
}
