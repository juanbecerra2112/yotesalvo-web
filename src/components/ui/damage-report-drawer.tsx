'use client';

import React, { useState, ChangeEvent } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Camera, Loader2, Image as ImageIcon } from 'lucide-react';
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
  onDamageReported: (damage: { part: string; type: string; photoUrl?: string, timestamp: string }) => void;
}

export default function DamageReportDrawer({ isOpen, onOpenChange, serviceId, part, onDamageReported }: DamageReportDrawerProps) {
  const [step, setStep] = useState<'type' | 'confirm'>('type');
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
    setStep('confirm');
  };

  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      try {
        const resized = await resizeImage(file);
        setPhotoFile(resized);
        setPhotoPreview(URL.createObjectURL(resized));
      } catch (error) {
        toast({ variant: 'destructive', title: 'Error', description: 'No se pudo procesar la imagen.' });
      }
    }
  };

  const handleConfirm = async () => {
    if (!user || !storage) {
        toast({ variant: 'destructive', title: 'Error', description: 'No autenticado o almacenamiento no disponible.' });
        return;
    }
    setIsUploading(true);
    try {
        let photoUrl: string | undefined = undefined;

        if (photoFile) {
            const photoRef = ref(storage, `damage_reports/${serviceId}/${part.id}_${Date.now()}.jpg`);
            await uploadBytes(photoRef, photoFile);
            photoUrl = await getDownloadURL(photoRef);
        }
        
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
        toast({ variant: 'destructive', title: 'Error de Carga', description: 'No se pudo guardar el registro del daño.' });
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
            {step === 'confirm' && "Confirma el tipo de daño y añade una foto si es necesario."}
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
          
            {step === 'confirm' && (
                <div className="space-y-6">
                    <div>
                        <p className="text-sm text-muted-foreground">Tipo de Daño</p>
                        <p className="text-lg font-semibold">{selectedType}</p>
                    </div>

                    {photoPreview ? (
                        <div className="space-y-2">
                             <Label>Evidencia Fotográfica</Label>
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

                    <div className="grid grid-cols-2 gap-4 pt-4">
                        <Button variant="ghost" onClick={() => setStep('type')}>Atrás</Button>
                        <Button onClick={handleConfirm} disabled={isUploading}>
                            {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Guardar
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
