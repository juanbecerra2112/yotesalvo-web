'use client';

import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Phone, Mail, Edit2, Save } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import type { Service } from '@/lib/types';
import { Separator } from '@/components/ui/separator';

interface EditContactDialogProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  service: Service | null;
}

export default function EditContactDialog({ isOpen, setIsOpen, service }: EditContactDialogProps) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  useEffect(() => {
    if (isOpen && service) {
        setPhone(service.clientPhone || '');
        setEmail(service.clientEmail || '');
        setIsEditing(false); // Reset to view mode when opening
    }
  }, [isOpen, service]);

  const handleSave = async () => {
    if (!firestore || !service) return;

    setIsSubmitting(true);
    try {
      const serviceRef = doc(firestore, 'services', service.id);

      const serviceUpdates: { clientPhone?: string, clientEmail?: string } = {};

      if (phone !== (service.clientPhone || '')) {
          serviceUpdates.clientPhone = phone;
      }
      if (email !== (service.clientEmail || '')) {
          serviceUpdates.clientEmail = email;
      }
      
      if (Object.keys(serviceUpdates).length > 0) {
        await updateDoc(serviceRef, serviceUpdates);
        toast({
          title: 'Contacto Actualizado',
          description: 'La información del contacto ha sido actualizada en este servicio.',
        });
      } else {
        toast({
          title: 'Sin cambios',
          description: 'No se detectaron cambios en la información de contacto.'
        });
      }

      setIsEditing(false); // Return to view mode
      setIsOpen(false); // Optional: close modal or stay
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserIcon className="h-5 w-5 text-primary" />
            Contacto del Cliente
          </DialogTitle>
          <DialogDescription>
            Gestión de datos de contacto para el servicio #{service.prestacionIdentifier || service.id.substring(0,7)}
          </DialogDescription>
        </DialogHeader>

        <div className="py-6 space-y-6">
          {isEditing ? (
            <div className="space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
                <div className="space-y-2">
                    <Label htmlFor="phone" className="text-xs uppercase font-bold text-muted-foreground">Teléfono de contacto</Label>
                    <div className="relative">
                        <Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                        <Input
                        id="phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+56912345678"
                        className="pl-9"
                        />
                    </div>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="email" className="text-xs uppercase font-bold text-muted-foreground">Email de contacto</Label>
                    <div className="relative">
                        <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                        <Input
                        id="email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="cliente@ejemplo.com"
                        className="lowercase pl-9"
                        />
                    </div>
                </div>
            </div>
          ) : (
            <div className="space-y-4 animate-in fade-in duration-200">
                <div className="flex items-start gap-3">
                    <div className="bg-primary/10 p-2 rounded-full">
                        <Phone className="h-4 w-4 text-primary" />
                    </div>
                    <div>
                        <p className="text-[10px] uppercase font-bold text-muted-foreground">Teléfono</p>
                        <p className="text-sm font-medium">{phone || 'No registrado'}</p>
                    </div>
                </div>
                <Separator />
                <div className="flex items-start gap-3">
                    <div className="bg-primary/10 p-2 rounded-full">
                        <Mail className="h-4 w-4 text-primary" />
                    </div>
                    <div>
                        <p className="text-[10px] uppercase font-bold text-muted-foreground">Correo Electrónico</p>
                        <p className="text-sm font-medium break-all">{email || 'No registrado'}</p>
                    </div>
                </div>
            </div>
          )}
        </div>

        <DialogFooter className="sm:justify-between gap-2">
          <DialogClose asChild>
            <Button type="button" variant="ghost" size="sm">
              Cerrar
            </Button>
          </DialogClose>
          
          {isEditing ? (
            <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setIsEditing(false)} disabled={isSubmitting}>
                    Cancelar
                </Button>
                <Button size="sm" onClick={handleSave} disabled={isSubmitting}>
                    {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Guardar
                </Button>
            </div>
          ) : (
            <Button size="sm" onClick={() => setIsEditing(true)} variant="secondary">
                <Edit2 className="mr-2 h-3 w-3" />
                Editar Datos
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UserIcon(props: any) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  )
}
