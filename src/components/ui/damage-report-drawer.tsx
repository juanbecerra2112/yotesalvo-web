'use client';

import React, { useState, ChangeEvent } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Camera, Loader2 } from 'lucide-react';
import Image from 'next/image';
import { useToast } from '@/hooks/use-toast';
import { useStorage, useUser } from '@/firebase';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { resizeImage } from '@/lib/image-utils';

const damageTypes = ['Rayadura', 'Abolladura', 'Trizadura', 'Rotura', 'Mancha', 'Otro'];

interface DamageReportDrawerProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  serviceId: string;
  part: { id: string, name: string };
  onDamageReported: (damage: { part: string; type: string; photoUrl: string, timestamp: string }) => void;
}

export default function DamageReportDrawer({ isOpen, onOpenChange, serviceId, part, onDamageReported }: DamageReportDrawerProps) {
  const [step, setStep] = useState<'type' | 'photo' | 'confirm'>('type');
  const [selectedType, setSelectedType] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const { toast } = useToast();
  const storage = useStorage();
  const { user } = useUser();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const resetState = () => {
    setStep('type');
    setSelectedType('');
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

  const handleTypeSelect = (type: string) => {
    setSelectedType(type);
    setStep('photo');
    // Directly trigger the file input
    setTimeout(() => fileInputRef.current?.click(), 100);
  };

  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      try {
        const resized = await resizeImage(file);
        setPhotoFile(resized);
        setPhotoPreview(URL.createObjectURL(resized));
        setStep('confirm');
      } catch (error) {
        toast({ variant: 'destructive', title: 'Error', description: 'No se pudo procesar la imagen.' });
        resetState();
        onOpenChange(false);
      }
    } else {
        // User cancelled the file picker, go back
        setStep('type');
    }
  };

  const handleConfirm = async () => {
    if (!photoFile || !user || !storage) {
        toast({ variant: 'destructive', title: 'Error', description: 'Falta información para guardar el daño.' });
        return;
    }
    setIsUploading(true);
    try {
        const photoRef = ref(storage, `damage_reports/${serviceId}/${part.id}_${Date.now()}.jpg`);
        await uploadBytes(photoRef, photoFile);
        const photoUrl = await getDownloadURL(photoRef);
        
        onDamageReported({
            part: part.id,
            type: selectedType,
            photoUrl,
            timestamp: new Date().toISOString()
        });

        toast({ title: 'Daño Registrado', description: `${selectedType} en ${part.name} guardado.` });
        handleClose(false);

    } catch (error) {
        console.error("Error uploading damage photo:", error);
        toast({ variant: 'destructive', title: 'Error de Carga', description: 'No se pudo guardar la foto del daño.' });
    } finally {
        setIsUploading(false);
    }
  };

  return (
    <Sheet open={isOpen} onOpenChange={handleClose}>
      <SheetContent side="bottom" className="rounded-t-lg">
        <SheetHeader className="text-left">
          <SheetTitle>Reportar Daño en: <span className="text-primary">{part.name}</span></SheetTitle>
          <SheetDescription>
            {step === 'type' && "Selecciona el tipo de daño."}
            {step === 'photo' && "Captura una foto como evidencia."}
            {step === 'confirm' && "Confirma el registro del daño."}
          </SheetDescription>
        </SheetHeader>
        <div className="py-6">
          {step === 'type' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {damageTypes.map((type) => (
                <Button key={type} variant="outline" className="h-20 text-base" onClick={() => handleTypeSelect(type)}>
                  {type}
                </Button>
              ))}
            </div>
          )}
           {step === 'photo' && (
                <div className="flex flex-col items-center justify-center gap-4 text-center">
                    <Loader2 className="h-10 w-10 animate-spin text-muted-foreground" />
                    <p className="text-muted-foreground">Esperando por la cámara...</p>
                    <p className="text-xs text-muted-foreground">Si la cámara no se abre, haz clic en el botón.</p>
                     <Button type="button" variant="secondary" onClick={() => fileInputRef.current?.click()}>
                        <Camera className="mr-2 h-4 w-4" />
                        Abrir Cámara Manualmente
                    </Button>
                </div>
            )}
            {step === 'confirm' && photoPreview && (
                <div className="space-y-6">
                    <p><strong>Tipo:</strong> {selectedType}</p>
                    <Image src={photoPreview} alt="Vista previa del daño" width={400} height={300} className="rounded-md object-contain w-full max-h-64" />
                    <div className="grid grid-cols-2 gap-4">
                        <Button variant="outline" onClick={() => handleClose(true)}>Cancelar</Button>
                        <Button onClick={handleConfirm} disabled={isUploading}>
                            {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Confirmar Daño
                        </Button>
                    </div>
                </div>
            )}
        </div>
        <input ref={fileInputRef} type="file" accept="image/*" capture className="hidden" onChange={handlePhotoChange} />
      </SheetContent>
    </Sheet>
  );
}
