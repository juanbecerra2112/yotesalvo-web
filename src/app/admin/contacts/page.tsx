'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useFirebaseApp } from '@/firebase';
import { getDatabase, ref, onValue, update, query, orderByChild, equalTo } from 'firebase/database';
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { 
  Search, 
  User, 
  Edit2, 
  Loader2, 
  Phone, 
  Mail, 
  Hash,
  Save,
  Users,
  Trash2,
  MessageSquare,
  Clock,
  ChevronLeft
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

interface Contact {
  id: string; // El LID o JID limpio
  name: string;
  phone: string;
  email: string;
  updatedAt?: number;
}

interface ChatMessage {
  id: string;
  body: string;
  fromMe: boolean;
  timestamp: number;
}

export default function ContactDirectoryPage() {
  const { toast } = useToast();
  const firebaseApp = useFirebaseApp();
  const db = useMemo(() => getDatabase(firebaseApp), [firebaseApp]);

  // --- ESTADOS ---
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modales
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isChatHistoryOpen, setIsChatHistoryOpen] = useState(false);
  
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [isLoadingChat, setIsLoadingChat] = useState(false);

  // --- FORMULARIO DE EDICIÓN ---
  const [editForm, setEditForm] = useState({
    name: '',
    phone: '',
    email: ''
  });

  // --- LÓGICA DE LECTURA REAL-TIME CONTACTOS ---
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
    setSelectedContact(contact);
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
      updates[`whatsapp/contacts/${lid}`] = {
        name: editForm.name.toUpperCase(),
        phone: editForm.phone,
        email: (editForm.email || '').toLowerCase(),
        updatedAt: Date.now()
      };
      updates[`enlaces_lid/${lid}`] = cleanPhone;

      if (cleanPhone) {
        updates[`clientes/${cleanPhone}/telefono`] = cleanPhone;
        updates[`clientes/${cleanPhone}/nombre`] = editForm.name.toUpperCase();
        updates[`clientes/${cleanPhone}/email`] = (editForm.email || '').toLowerCase();
      }

      await update(ref(db), updates);
      toast({ title: "Contacto Actualizado", description: `Se han sincronizado los datos de ${editForm.name}.` });
      setIsEditDialogOpen(false);
    } catch (error: any) {
      console.error("Error al guardar contacto:", error);
      toast({ variant: "destructive", title: "Error", description: "No se pudo actualizar el directorio." });
    } finally {
      setIsSaving(false);
    }
  };

  // --- MANEJO DE ELIMINACIÓN ---
  const confirmDelete = (contact: Contact) => {
    setSelectedContact(contact);
    setIsDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!selectedContact || !db) return;
    setIsDeleting(true);
    const lid = selectedContact.id;

    try {
      const updates: Record<string, any> = {};
      updates[`whatsapp/contacts/${lid}`] = null;
      updates[`enlaces_lid/${lid}`] = null;

      await update(ref(db), updates);
      toast({ title: "Contacto Eliminado", description: "El registro de identidad ha sido borrado del CRM." });
      setIsDeleteDialogOpen(false);
    } catch (error: any) {
      toast({ variant: "destructive", title: "Error", description: "No se pudo eliminar el contacto." });
    } finally {
      setIsDeleting(false);
    }
  };

  // --- VISOR DE CHAT ---
  const handleViewChat = (lid: string, name: string) => {
    if (!db) return;
    setIsLoadingChat(true);
    setChatMessages([]);
    setSelectedContact({ id: lid, name, phone: '', email: '' });
    setIsChatHistoryOpen(true);

    const messagesQuery = query(
      ref(db, 'whatsapp/messages'), 
      orderByChild('chatId'), 
      equalTo(lid)
    );

    onValue(messagesQuery, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        const msgs = Object.entries(data).map(([key, val]: [string, any]) => ({
          id: key,
          body: val.body || '',
          fromMe: val.fromMe || false,
          timestamp: val.timestamp || 0
        })).sort((a, b) => a.timestamp - b.timestamp);
        setChatMessages(msgs);
      }
      setIsLoadingChat(false);
    }, { onlyOnce: true });
  };

  return (
    <div className="flex flex-col gap-6 p-4 max-w-7xl mx-auto">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Users className="text-primary" /> Directorio de Contactos
          </h1>
          <p className="text-muted-foreground text-sm">
            Gestión de identidades vinculadas a WhatsApp y Fichas Maestras de Clientes.
          </p>
        </div>
      </header>

      <Card className="border-primary/10 shadow-sm overflow-hidden">
        <CardHeader className="pb-3 border-b bg-muted/20">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <CardTitle className="text-lg">Base de Datos de Identidad</CardTitle>
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input 
                placeholder="Buscar por nombre, teléfono o LID..." 
                className="pl-9 h-10 bg-white"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="rounded-none border-0 bg-white overflow-hidden">
            <Table>
              <TableHeader className="bg-slate-50">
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
                      <TableCell className="lowercase text-slate-600 text-xs">{contact.email || '---'}</TableCell>
                      <TableCell>
                        <button 
                          onClick={() => handleViewChat(contact.id, contact.name)}
                          className="text-[10px] font-mono text-blue-600 hover:text-blue-800 hover:underline bg-blue-50 px-2 py-0.5 rounded border border-blue-100 flex items-center gap-1.5 transition-colors"
                        >
                          <MessageSquare className="h-2.5 w-2.5" />
                          {contact.id}
                        </button>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                            <Button 
                                variant="outline" 
                                size="sm" 
                                className="h-8 gap-1.5 font-bold border-primary/20 text-primary hover:bg-primary/5"
                                onClick={() => handleEditClick(contact)}
                            >
                                <Edit2 className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">Editar</span>
                            </Button>
                            <Button 
                                variant="outline" 
                                size="sm" 
                                className="h-8 gap-1.5 font-bold border-destructive/20 text-destructive hover:bg-destructive/5 hover:text-destructive"
                                onClick={() => confirmDelete(contact)}
                            >
                                <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                        </div>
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
              Editar Identidad
            </DialogTitle>
            <DialogDescription>
              Sincroniza los datos en el CRM, el Guardián y la Ficha Maestra.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-6 py-4">
            <div className="space-y-2">
              <Label className="text-[10px] uppercase font-bold text-muted-foreground ml-1">ID de Chat (LID - Bloqueado)</Label>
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

      {/* --- ALERTA DE ELIMINACIÓN --- */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive flex items-center gap-2">
              <Trash2 className="h-5 w-5" />
              ¿Eliminar Identidad?
            </AlertDialogTitle>
            <AlertDialogDescription>
                Esta acción eliminará el rastro de <strong>{selectedContact?.name}</strong> en el CRM y el Guardián. Los mensajes en la base de datos no se borrarán, pero el usuario volverá a verse como desconocido.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction 
                className="bg-destructive hover:bg-destructive/90"
                onClick={handleDelete}
                disabled={isDeleting}
            >
                {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Eliminar Registro'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* --- MODAL VISOR DE CHAT --- */}
      <Dialog open={isChatHistoryOpen} onOpenChange={setIsChatHistoryOpen}>
        <DialogContent className="max-w-2xl h-[80vh] flex flex-col p-0 overflow-hidden">
            <DialogHeader className="p-6 bg-slate-900 text-white shrink-0">
                <div className="flex justify-between items-center">
                    <div className="space-y-1">
                        <DialogTitle className="text-xl font-bold uppercase tracking-tight flex items-center gap-2">
                            <MessageSquare className="h-5 w-5 text-primary-foreground" />
                            Historial de Conversación
                        </DialogTitle>
                        <DialogDescription className="text-slate-400 font-mono text-[10px]">
                            LID: {selectedContact?.id}
                        </DialogDescription>
                    </div>
                </div>
            </DialogHeader>
            
            <ScrollArea className="flex-1 bg-slate-50 p-6">
                <div className="flex flex-col gap-4">
                    {isLoadingChat ? (
                        <div className="flex flex-col items-center justify-center py-20 gap-3">
                            <Loader2 className="h-8 w-8 animate-spin text-primary/40" />
                            <p className="text-xs text-muted-foreground uppercase font-bold tracking-widest">Recuperando Mensajes...</p>
                        </div>
                    ) : chatMessages.length > 0 ? (
                        chatMessages.map((msg) => (
                            <div 
                                key={msg.id} 
                                className={cn(
                                    "flex flex-col max-w-[85%] rounded-xl px-4 py-2 text-sm shadow-sm relative animate-in fade-in zoom-in-95 duration-300",
                                    msg.fromMe 
                                        ? "ml-auto bg-[#d9fdd3] text-slate-800 rounded-tr-none border border-green-200" 
                                        : "mr-auto bg-white text-slate-800 rounded-tl-none border border-slate-200"
                                )}
                            >
                                <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                                <span className="mt-1 text-[10px] text-slate-500 self-end flex items-center gap-1 opacity-70">
                                    <Clock className="h-2.5 w-2.5" />
                                    {format(msg.timestamp * 1000, 'HH:mm')}
                                </span>
                            </div>
                        ))
                    ) : (
                        <div className="flex flex-col items-center justify-center py-20 text-slate-400 italic">
                            <MessageSquare className="h-10 w-10 mb-2 opacity-20" />
                            <p className="text-xs">No se encontraron mensajes para este chat</p>
                        </div>
                    )}
                </div>
            </ScrollArea>
            
            <DialogFooter className="p-4 border-t bg-white shrink-0">
                <div className="w-full flex justify-between items-center">
                    <p className="text-[10px] text-muted-foreground uppercase font-bold">Total: {chatMessages.length} mensajes</p>
                    <DialogClose asChild>
                        <Button variant="ghost" className="font-bold">Cerrar Visor</Button>
                    </DialogClose>
                </div>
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
