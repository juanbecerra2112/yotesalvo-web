'use client';

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, updateDoc, getDoc } from 'firebase/firestore';
import type { Service } from '@/lib/types';

interface EditContactDialogProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  service: Service;
}

export default function EditContactDialog({ isOpen, setIsOpen, service }: EditContactDialogProps) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen && service && firestore) {
      const fetchClientData = async () => {
        const clientRef = doc(firestore, 'clients', service.clientId);
        const clientSnap = await getDoc(clientRef);
        if (clientSnap.exists()) {
          const clientData = clientSnap.data();
          setPhone(clientData.phone || '');
          setEmail(clientData.email || '');
        } else {
            setPhone(service.clientPhone || '');
            setEmail(service.clientEmail || '');
        }
      };
      fetchClientData();
    }
  }, [isOpen, service, firestore]);

  const handleSave = async () => {
    if (!firestore || !service) return;

    setIsSubmitting(true);
    try {
      const clientRef = doc(firestore, 'clients', service.clientId);
      const serviceRef = doc(firestore, 'services', service.id);

      const clientUpdates: { phone?: string, email?: string } = {};
      
      const clientSnap = await getDoc(clientRef);
      if(clientSnap.exists()) {
          const currentClientData = clientSnap.data();
           if (phone !== currentClientData.phone) {
                clientUpdates.phone = phone;
           }
           if (email !== currentClientData.email) {
                clientUpdates.email = email;
           }
      }


      if (Object.keys(clientUpdates).length > 0) {
        await updateDoc(clientRef, clientUpdates);
        
        const serviceUpdates: { clientPhone?: string; clientEmail?: string; } = {};
        if(clientUpdates.phone) {
            serviceUpdates.clientPhone = clientUpdates.phone;
        }
        if(clientUpdates.email) {
            serviceUpdates.clientEmail = clientUpdates.email;
        }
        if(Object.keys(serviceUpdates).length > 0) {
             await updateDoc(serviceRef, serviceUpdates);
        }

        toast({
          title: 'Contacto Actualizado',
          description: 'La información del cliente ha sido actualizada.',
        });
      }

      setIsOpen(false);
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: `No se pudo actualizar el contacto: ${error.message}`,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if(!service) return null;

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar Contacto del Cliente</DialogTitle>
          <DialogDescription>
            Actualiza el teléfono y correo electrónico de {service.clientName}.
          </DialogDescription>
        </DialogHeader>
        <div className="py-4 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="phone">Teléfono</Label>
            <Input
              id="phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+56912345678"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Correo Electrónico</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="cliente@ejemplo.com"
              className="lowercase"
            />
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Cancelar
            </Button>
          </DialogClose>
          <Button onClick={handleSave} disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Guardar Cambios
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
