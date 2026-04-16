
'use client';

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import type { Service } from '@/lib/types';

interface EditCostDialogProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  service: Service | null;
}

export default function EditCostDialog({ isOpen, setIsOpen, service }: EditCostDialogProps) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [costo, setCosto] = useState<number | undefined>(0);
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        if (service) {
            setCosto(service.valorColaborador || 0);
        }
    }, [service]);

    const handleSave = async () => {
        if (!firestore || !service) return;
        setIsSaving(true);
        try {
            const serviceRef = doc(firestore, 'services', service.id);
            await updateDoc(serviceRef, { valorColaborador: Number(costo) });
            toast({ title: "Valor actualizado" });
            setIsOpen(false);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: `No se pudo guardar el costo: ${error.message}` });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Actualizar valor del servicio</DialogTitle>
                    <DialogDescription>Servicio #{service?.prestacionIdentifier || service?.id.substring(0, 7)}</DialogDescription>
                </DialogHeader>
                 <div className="py-4 space-y-2">
                    <Label htmlFor="costoCoordinador">Valor del servicio</Label>
                    <Input id="costoCoordinador" type="text" inputMode="numeric" pattern="[0-9]*" value={costo ?? ''} onChange={(e) => { const val = e.target.value.replace(/\D/g, ''); setCosto(val === '' ? 0 : parseInt(val, 10)); }} />
                </div>
                <DialogFooter>
                    <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
                    <Button onClick={handleSave} disabled={isSaving}>
                        {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Guardar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
