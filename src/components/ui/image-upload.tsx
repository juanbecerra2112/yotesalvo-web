
'use client';

import { ChangeEvent, ClipboardEvent } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import Image from 'next/image';
import { UploadCloud, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface ImageUploadProps {
  onFileChange: (file: File | null) => void;
  preview: string | null;
  setPreview: (preview: string | null) => void;
  setFile: (file: File | null) => void;
}

export function ImageUpload({ onFileChange, preview, setPreview, setFile }: ImageUploadProps) {
  const { toast } = useToast();

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    if (file) {
        if (file.name.toLowerCase().endsWith('.heic')) {
            toast({
                variant: 'destructive',
                title: 'Formato no soportado',
                description: "Por favor, desactive 'Alta Eficiencia' en su cámara o suba un JPEG/PNG.",
            });
            onFileChange(null);
            setPreview(null);
            setFile(null);
            return;
        }
        onFileChange(file);
        setPreview(URL.createObjectURL(file));
    } else {
      onFileChange(null);
      setPreview(null);
    }
  };
  
  const clearImage = () => {
    setFile(null);
    setPreview(null);
    onFileChange(null);
  };

  const handlePaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
            const blob = items[i].getAsFile();
            if (blob) {
                const file = new File([blob], `pasted-image-${Date.now()}.${blob.type.split('/')[1] || 'png'}`, { type: blob.type });
                setFile(file);
                onFileChange(file);
                setPreview(URL.createObjectURL(file));
                e.preventDefault();
                return; // We only handle one image
            }
        }
    }
  };

  return (
    <Card onPaste={handlePaste}>
      <CardContent className="p-4 flex flex-col items-center justify-center gap-4">
        {preview ? (
          <div className="relative w-full">
            <Image
              src={preview}
              alt="Vista previa del requerimiento"
              width={500}
              height={300}
              className="rounded-md object-contain w-full max-h-96"
            />
             <Button variant="destructive" size="icon" className="absolute top-2 right-2 h-7 w-7" onClick={clearImage}>
                <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
            <label htmlFor="image-upload" className="w-full cursor-pointer border-2 border-dashed border-muted-foreground/30 rounded-lg p-8 text-center hover:bg-muted/50">
                <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <UploadCloud className="h-10 w-10" />
                    <span className="font-medium">Seleccionar captura de pantalla</span>
                    <span className="text-xs">O arrastra, suelta o pega la imagen aquí</span>
                </div>
                <Input id="image-upload" type="file" className="hidden" accept="image/*" capture="environment" onChange={handleFileChange} />
            </label>
        )}
      </CardContent>
    </Card>
  );
}
