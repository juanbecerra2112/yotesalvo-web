'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useFirebaseApp } from '@/firebase';
import { getDatabase, ref, onValue, update } from 'firebase/database';
import { 
  Card, 
  CardContent, 
  CardHeader, 
  CardTitle, 
  CardDescription 
} from '@/components/ui/card';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter,
  DialogClose
} from '@/components/ui/dialog';
import { 
  Search, 
  User, 
  Edit2, 
  Loader2, 
  Phone, 
  Mail, 
  Hash,
  Save,
  Users
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface Contact {
  id: string; // El LID o JID limpio
  name: string;
  phone: string;
  email: string;
  updatedAt?: number;
}

export default function ContactDirectoryPage() {
  const { toast } = useToast();
  const firebaseApp = useFirebaseApp();
  const db = useMemo(() => getDatabase(firebaseApp), [firebaseApp]);

  // --- ESTADOS ---
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  const [selectedContact, setSelectedService] = useState<Contact | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // --- FORMULARIO DE EDICIÓN ---
  const [editForm, setEditForm] = useState({
    name: '',
    phone: '',
    email: ''
  });

  // --- LÓGICA DE LECTURA REAL-TIME ---
  useEffect(() => {
    if (!db) return;

    const contactsRef = ref(db, 'whatsapp/contacts');
    const unsubscribe = onValue(contactsRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        const list = Object.entries(data).map(([id, val]: [string, any]) => ({
          id,
          name: val.name || '',
          phone: val.phone || '',
          email: val.email || '',
          updatedAt: val.updatedAt
        }));
        // Ordenar por actualización más reciente
        setContacts(list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
      } else {
        setContacts([]);
      }
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [db]);

  // --- FILTRADO ---
  const filteredContacts = useMemo(() => {
    return contacts.filter(c => 
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.phone.includes(searchTerm) ||
      c.id.includes(searchTerm)
    );
  }, [contacts, searchTerm]);

  // --- MANEJO DE EDICIÓN ---
  const handleEditClick = (contact: Contact) => {
    setSelectedService(contact);
    setEditForm({
      name: contact.name,
      phone: contact.phone,
      email: contact.email
    });
    setIsEditDialogOpen(true);
  };

  const handleSave = async () => {
    if (!selectedContact || !db) return;
    setIsSaving(true);

    const lid = selectedContact.id;
    const cleanPhone = editForm.phone.replace(/\D/g, '');

    try {
      const updates: Record<string, any> = {};

      // A) whatsapp/contacts/${lid}
      updates[`whatsapp/contacts/${lid}`] = {
        name: editForm.name.toUpperCase(),
        phone: editForm.phone,
        email: editForm.email.toLowerCase(),
        updatedAt: Date.now()
      };

      // B) enlaces_lid/${lid}
      updates[`enlaces_lid/${lid}`] = cleanPhone;

      // C) clientes/${cleanPhone}
      if (cleanPhone) {
        updates[`clientes/${cleanPhone}/telefono`] = cleanPhone;
        updates[`clientes/${cleanPhone}/nombre`] = editForm.name.toUpperCase();
        updates[`clientes/${cleanPhone}/email`] = editForm.email.toLowerCase();
      }

      await update(ref(db), updates);

      toast({
        title: "Contacto Actualizado",
        description: `Se han sincronizado los datos de ${editForm.name}.`,
      });
      
      setIsEditDialogOpen(false);
    } catch (error: any) {
      console.error("Error al guardar contacto:", error);
      toast({
        variant: "destructive",
        title: "Error",
        description: "No se pudo actualizar el directorio.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 p-4 max-w-7xl mx-auto">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Users className="text-primary" /> Directorio de Contactos
          </h1>
          <p className="text-muted-foreground">
            Gestión de identidades vinculadas a WhatsApp y Fichas Maestras de Clientes.
          </p>
        </div>
      </header>

      <Card className="border-primary/10 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <CardTitle className="text-lg">Base de Datos de Identidad</CardTitle>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input 
                placeholder="Buscar por nombre o teléfono..." 
                className="pl-9 h-10 bg-white"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border bg-white overflow-hidden">
            <Table>
              <TableHeader className="bg-muted/30">
                <TableRow>
                  <TableHead className="font-bold">Nombre del Cliente</TableHead>
                  <TableHead className="font-bold">Teléfono Real</TableHead>
                  <TableHead className="font-bold">Correo Electrónico</TableHead>
                  <TableHead className="font-bold">ID de Chat (LID)</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={5}><Skeleton className="h-10 w-full" /></TableCell>
                    </TableRow>
                  ))
                ) : filteredContacts.length > 0 ? (
                  filteredContacts.map((contact) => (
                    <TableRow key={contact.id} className="hover:bg-muted/10 transition-colors">
                      <TableCell className="font-bold text-slate-700 uppercase">
                        <div className="flex items-center gap-2">
                          <div className="bg-primary/10 p-1.5 rounded-full">
                            <User className="h-3.5 w-3.5 text-primary" />
                          </div>
                          {contact.name || cleanPhoneNumber(contact.id)}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{contact.phone || '---'}</TableCell>
                      <TableCell className="lowercase text-slate-600">{contact.email || '---'}</TableCell>
                      <TableCell className="font-mono text-[10px] text-muted-foreground">{contact.id}</TableCell>
                      <TableCell className="text-right">
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="h-8 gap-1.5 font-bold border-primary/20 text-primary hover:bg-primary/5"
                          onClick={() => handleEditClick(contact)}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          Editar
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} className="h-32 text-center text-muted-foreground italic">
                      No se encontraron contactos en el directorio.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* --- MODAL DE EDICIÓN --- */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Edit2 className="h-5 w-5 text-primary" />
              Editar Identidad del Contacto
            </DialogTitle>
            <DialogDescription>
              La actualización sincronizará los datos en el CRM, el Guardián y la Ficha Maestra.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-6 py-4">
            <div className="space-y-2">
              <Label className="text-[10px] uppercase font-bold text-muted-foreground ml-1">ID de Chat (LID - No Editable)</Label>
              <div className="relative">
                <Hash className="absolute left-3 top-3 h-4 w-4 text-muted-foreground opacity-50" />
                <Input value={selectedContact?.id || ''} readOnly className="bg-muted font-mono text-xs pl-9" />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="name" className="text-[10px] uppercase font-bold text-primary ml-1">Nombre Completo</Label>
              <div className="relative">
                <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input 
                  id="name" 
                  className="pl-9 font-bold uppercase"
                  value={editForm.name}
                  onChange={(e) => setEditForm({...editForm, name: e.target.value})}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone" className="text-[10px] uppercase font-bold text-primary ml-1">Teléfono Real</Label>
              <div className="relative">
                <Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input 
                  id="phone" 
                  className="pl-9 font-mono"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({...editForm, phone: e.target.value})}
                />
              </div>
              <p className="text-[10px] text-muted-foreground italic">Formato recomendado: 569XXXXXXXX</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="email" className="text-[10px] uppercase font-bold text-primary ml-1">Correo Electrónico</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input 
                  id="email" 
                  type="email"
                  className="pl-9 lowercase"
                  value={editForm.email}
                  onChange={(e) => setEditForm({...editForm, email: e.target.value})}
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button variant="ghost" disabled={isSaving}>Cancelar</Button>
            </DialogClose>
            <Button 
              className="bg-primary hover:bg-primary/90 font-bold px-8"
              onClick={handleSave}
              disabled={isSaving}
            >
              {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Guardar Cambios
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const cleanPhoneNumber = (id: string) => {
  if (!id) return 'Desconocido';
  return id.split('@')[0]; 
};
