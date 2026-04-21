'use client';

import React, { useState, ChangeEvent, useEffect } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Camera, Loader2, Image as ImageIcon } from 'lucide-react';
import Image from 'next/image';
import { useToast } from '@/hooks/use-toast';
import { useStorage, useUser } from '@/firebase';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { resizeImage } from '@/lib/image-utils';

interface DamageReportDrawerProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  serviceId: string;
  part: { id: string, name: string } | null;
  damageType: string | null;
  onDamageReported: (damage: { part: string; type: string; photoUrl?: string, timestamp: string }) => void;
}

export default function DamageReportDrawer({ isOpen, onOpenChange, serviceId, part, damageType, onDamageReported }: DamageReportDrawerProps) {
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const { toast } = useToast();
  const storage = useStorage();
  const { user } = useUser();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const resetState = () => {
    setPhotoFile(null);
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(null);
    setIsUploading(false);
  };

  const handleClose = (open: boolean) => {
    if (!open) {
      resetState();
    }
    onOpenChange(open);
  };

  useEffect(() => {
    if (!isOpen) {
      resetState();
    }
  }, [isOpen]);

  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      if (file.name.toLowerCase().endsWith('.heic')) {
          toast({
              variant: 'destructive',
              title: 'Formato no soportado',
              description: "Por favor, desactive 'Alta Eficiencia' en su cámara o suba un JPEG/PNG.",
          });
          return;
      }
      try {
        const resized = await resizeImage(file);
        setPhotoFile(resized);
        if (photoPreview) URL.revokeObjectURL(photoPreview);
        setPhotoPreview(URL.createObjectURL(resized));
      } catch (error) {
        toast({ variant: 'destructive', title: 'Error', description: 'No se pudo procesar la imagen.' });
      }
    }
  };

  const handleConfirm = async () => {
    if (!user || !storage || !part || !damageType) {
        toast({ variant: 'destructive', title: 'Error', description: 'Faltan datos para registrar el daño.' });
        return;
    }
    setIsUploading(true);
    try {
        let photoUrl: string | undefined = undefined;

        if (photoFile) {
            const photoRef = ref(storage, `services/${serviceId}/danos_preexistentes/${damageType}_${part.id}_${Date.now()}.jpg`);
            await uploadBytes(photoRef, photoFile);
            photoUrl = await getDownloadURL(photoRef);
        }
        
        const damageEntry: { part: string, type: string, photoUrl?: string, timestamp: string } = {
            part: part.id,
            type: damageType,
            timestamp: new Date().toISOString(),
        };

        if (photoUrl) {
            damageEntry.photoUrl = photoUrl;
        }

        onDamageReported(damageEntry);

        toast({ title: 'Daño Registrado', description: `${damageType} en ${part.name} guardado.` });
        handleClose(false);

    } catch (error) {
        console.error("Error uploading damage photo:", error);
        toast({ variant: 'destructive', title: 'Error de Carga', description: 'No se pudo guardar el registro del daño.' });
    } finally {
        setIsUploading(false);
    }
  };

  if (!part || !damageType) return null;

  return (
    <Sheet open={isOpen} onOpenChange={handleClose}>
      <SheetContent side="bottom" className="rounded-t-lg">
        <SheetHeader className="text-left">
          <SheetTitle>Reportar Daño: <span className="text-primary">{part.name}</span></SheetTitle>
          <SheetDescription>
            Confirma el tipo de daño y añade una foto si es necesario.
          </SheetDescription>
        </SheetHeader>
        <div className="py-6 space-y-6">
            <div>
                <p className="text-sm text-muted-foreground">Tipo de Daño</p>
                <p className="text-lg font-semibold">{damageType}</p>
            </div>

            {photoPreview ? (
                <div className="space-y-2">
                    <Image src={photoPreview} alt="Vista previa del daño" width={400} height={300} className="rounded-md object-contain w-full max-h-64 border bg-muted" />
                </div>
            ) : (
                <div className="p-4 text-center bg-muted/50 rounded-md">
                    <ImageIcon className="mx-auto h-8 w-8 text-muted-foreground"/>
                    <p className="text-sm text-muted-foreground mt-2">Sin foto de evidencia.</p>
                </div>
            )}
            
            <Button type="button" variant="outline" className="w-full" onClick={() => fileInputRef.current?.click()}>
                <Camera className="mr-2 h-4 w-4" />
                {photoFile ? 'Cambiar Foto' : 'Añadir Foto'}
            </Button>

            <div className="grid grid-cols-1 gap-4 pt-4">
                <Button onClick={handleConfirm} disabled={isUploading} size="lg" className="h-12">
                    {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Guardar Daño
                </Button>
            </div>
        </div>
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
      </SheetContent>
    </Sheet>
  );
}
