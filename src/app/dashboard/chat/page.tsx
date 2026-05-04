'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useFirebaseApp } from '@/firebase';
import { getDatabase, ref, onValue, push, set, query, limitToLast } from 'firebase/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter
} from "@/components/ui/dialog";
import { 
  Search, 
  Send, 
  User, 
  Mail,
  Phone, 
  MessageSquare, 
  CheckCheck, 
  Loader2,
  Clock,
  Plus,
  X
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

interface Message {
  id: string;
  chatId: string;
  body: string;
  fromMe: boolean;
  timestamp: number;
}

interface Contact {
  name: string;
  phone: string;
  email: string;
}

export default function WhatsAppCRMPage() {
  const firebaseApp = useFirebaseApp();
  const db = useMemo(() => getDatabase(firebaseApp), [firebaseApp]);

  // Estados de Datos
  const [messages, setMessages] = useState<Message[]>([]);
  const [contacts, setContacts] = useState<Record<string, Contact>>({});
  
  // Estados de UI
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [outboundText, setOutboundText] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [isSavingContact, setIsSaving] = useState(false);
  
  // Estados de Ficha
  const [contactForm, setContactForm] = useState<Contact>({ name: '', phone: '', email: '' });

  // Estados de Nuevo Chat
  const [isNewChatOpen, setIsNewChatOpen] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState('');
  const [newChatMessage, setNewChatMessage] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // 1. Suscripción a Mensajes (Últimos 200)
  useEffect(() => {
    const msgsQuery = query(ref(db, 'whatsapp/messages'), limitToLast(200));
    return onValue(msgsQuery, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        const list = Object.entries(data).map(([id, val]: [string, any]) => ({
          id,
          ...val
        }));
        setMessages(list);
      }
    });
  }, [db]);

  // 2. Suscripción a Contactos
  useEffect(() => {
    return onValue(ref(db, 'whatsapp/contacts'), (snapshot) => {
      setContacts(snapshot.val() || {});
    });
  }, [db]);

  // 3. Cargar Ficha al seleccionar chat
  useEffect(() => {
    if (selectedChatId) {
      const existing = contacts[selectedChatId];
      setContactForm({
        name: existing?.name || '',
        phone: existing?.phone || '',
        email: existing?.email || ''
      });
      // Auto-scroll al final
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    }
  }, [selectedChatId, contacts]);

  // 4. Lógica de Fusión (Autocompletado al escribir teléfono)
  useEffect(() => {
    const phoneToSearch = contactForm.phone.trim();
    if (phoneToSearch.length >= 8) {
      // Buscamos en todos los contactos si existe este teléfono guardado bajo otro ID
      const existingContact = Object.entries(contacts).find(([id, c]) => 
        id !== selectedChatId && c.phone === phoneToSearch
      );

      if (existingContact) {
        const [_, data] = existingContact;
        setContactForm(prev => ({
          ...prev,
          name: prev.name === '' ? data.name : prev.name,
          email: prev.email === '' ? data.email : prev.email
        }));
      }
    }
  }, [contactForm.phone, contacts, selectedChatId]);

  // Lógica de Bandeja (Agrupar y Ordenar)
  const chatList = useMemo(() => {
    const groups: Record<string, any> = {};
    messages.forEach(msg => {
      if (!groups[msg.chatId] || msg.timestamp > groups[msg.chatId].timestamp) {
        groups[msg.chatId] = {
          chatId: msg.chatId,
          lastBody: msg.body,
          timestamp: msg.timestamp,
          fromMe: msg.fromMe
        };
      }
    });

    return Object.values(groups)
      .sort((a: any, b: any) => b.timestamp - a.timestamp)
      .filter((chat: any) => {
        const contact = contacts[chat.chatId];
        const nameMatch = contact?.name?.toLowerCase().includes(searchTerm.toLowerCase());
        const idMatch = chat.chatId.toLowerCase().includes(searchTerm.toLowerCase());
        return searchTerm === '' || nameMatch || idMatch;
      });
  }, [messages, contacts, searchTerm]);

  // Mensajes del Chat Seleccionado
  const activeChatMessages = useMemo(() => {
    return messages
      .filter(m => m.chatId === selectedChatId)
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [messages, selectedChatId]);

  const handleSendMessage = () => {
    if (!selectedChatId || !outboundText.trim()) return;
    
    push(ref(db, 'whatsapp/outbox'), {
      phone: selectedChatId,
      message: outboundText
    });
    
    setOutboundText('');
  };

  const handleStartNewChat = () => {
    if (!newChatPhone.trim() || !newChatMessage.trim()) return;

    const cleanPhone = newChatPhone.replace(/\D/g, '');
    
    push(ref(db, 'whatsapp/outbox'), {
      phone: cleanPhone,
      message: newChatMessage
    });

    setSelectedChatId(cleanPhone + '@c.us');
    setIsNewChatOpen(false);
    setNewChatPhone('');
    setNewChatMessage('');
  };

  const handleSaveContact = async () => {
    if (!selectedChatId) return;
    setIsSaving(true);
    try {
      await set(ref(db, `whatsapp/contacts/${selectedChatId}`), {
        ...contactForm,
        name: contactForm.name.toUpperCase(),
        updatedAt: Date.now()
      });
      setIsSaving(false);
    } catch (err) {
      console.error(err);
      setIsSaving(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-100px)] w-full overflow-hidden rounded-xl border bg-white shadow-lg">
      
      {/* COLUMNA 1: BANDEJA CENTRAL */}
      <div className="flex w-1/4 flex-col border-r bg-slate-50">
        <div className="p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-slate-800">Bandeja</h2>
            
            <Dialog open={isNewChatOpen} onOpenChange={setIsNewChatOpen}>
              <DialogTrigger asChild>
                <Button size="sm" className="h-8 gap-1">
                  <Plus className="h-4 w-4" />
                  Nuevo Chat
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Iniciar Nueva Conversación</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div className="space-y-2">
                    <Label>Número de Teléfono (con código de país)</Label>
                    <Input 
                      placeholder="Ej: 56912345678" 
                      value={newChatPhone}
                      onChange={(e) => setNewChatPhone(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Mensaje Inicial</Label>
                    <Input 
                      placeholder="Hola, te escribo de YoTeSalvo..." 
                      value={newChatMessage}
                      onChange={(e) => setNewChatMessage(e.target.value)}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setIsNewChatOpen(false)}>Cancelar</Button>
                  <Button onClick={handleStartNewChat} disabled={!newChatPhone || !newChatMessage}>Enviar Mensaje</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Buscar chat o cliente..." 
              className="pl-9 bg-white"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>
        <Separator />
        <ScrollArea className="flex-1">
          {chatList.map((chat: any) => {
            const contact = contacts[chat.chatId];
            const isSelected = selectedChatId === chat.chatId;
            return (
              <div
                key={chat.chatId}
                onClick={() => setSelectedChatId(chat.chatId)}
                className={cn(
                  "cursor-pointer p-4 transition-colors hover:bg-slate-100",
                  isSelected && "bg-white border-l-4 border-l-primary shadow-sm"
                )}
              >
                <div className="flex justify-between items-start mb-1">
                  <span className={cn("truncate font-bold text-sm", isSelected ? "text-primary" : "text-slate-700")}>
                    {contact?.name || chat.chatId.split('@')[0]}
                  </span>
                  <span className="text-[10px] text-slate-400 whitespace-nowrap ml-2">
                    {format(chat.timestamp * 1000, 'HH:mm')}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {chat.fromMe && <CheckCheck className="h-3 w-3 text-blue-500" />}
                  <p className="truncate text-xs text-slate-500">
                    {chat.lastBody}
                  </p>
                </div>
              </div>
            );
          })}
        </ScrollArea>
      </div>

      {/* COLUMNA 2: CHAT ACTIVO */}
      <div className="flex flex-1 flex-col bg-[#efeae2] relative">
        {selectedChatId ? (
          <>
            {/* Header del Chat */}
            <div className="flex items-center justify-between bg-white/80 p-4 backdrop-blur-sm border-b z-10">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-slate-200 flex items-center justify-center">
                  <User className="h-6 w-6 text-slate-500" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 uppercase">
                    {contacts[selectedChatId]?.name || selectedChatId.split('@')[0]}
                  </h3>
                  <p className="text-[10px] text-slate-500 uppercase font-mono">
                    {selectedChatId}
                  </p>
                </div>
              </div>
            </div>

            {/* Area de Mensajes */}
            <ScrollArea className="flex-1 p-4">
              <div className="space-y-3">
                {activeChatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={cn(
                      "flex flex-col max-w-[75%] rounded-lg px-3 py-2 text-sm shadow-sm",
                      msg.fromMe 
                        ? "ml-auto bg-[#d9fdd3] text-slate-800 rounded-tr-none" 
                        : "mr-auto bg-white text-slate-800 rounded-tl-none"
                    )}
                  >
                    <p className="whitespace-pre-wrap">{msg.body}</p>
                    <span className="mt-1 self-end text-[9px] opacity-50">
                      {format(msg.timestamp * 1000, 'HH:mm')}
                    </span>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>
            </ScrollArea>

            {/* Input de Envío */}
            <div className="bg-white p-4 border-t">
              <div className="flex gap-2">
                <Input 
                  placeholder="Escribe un mensaje..." 
                  className="flex-1"
                  value={outboundText}
                  onChange={(e) => setOutboundText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                />
                <Button size="icon" onClick={handleSendMessage} disabled={!outboundText.trim()}>
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center text-slate-400">
            <MessageSquare className="mb-4 h-16 w-16 opacity-20" />
            <p>Selecciona una conversación para comenzar</p>
          </div>
        )}
      </div>

      {/* COLUMNA 3: FICHA DEL CLIENTE */}
      <div className={cn(
        "w-1/4 flex flex-col border-l bg-slate-50 transition-all",
        !selectedChatId && "hidden"
      )}>
        <div className="p-4 border-b bg-white">
          <h2 className="text-lg font-bold flex items-center gap-2 text-slate-800">
            <User className="h-5 w-5 text-primary" />
            Ficha del Cliente
          </h2>
        </div>
        
        <ScrollArea className="flex-1 p-6">
          <div className="space-y-6">
            <div className="space-y-2">
              <Label className="text-xs uppercase text-slate-500 font-bold">Nombre Completo</Label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input 
                  placeholder="JUAN PEREZ"
                  className="pl-9 bg-white uppercase"
                  value={contactForm.name || ''}
                  onChange={(e) => setContactForm({...contactForm, name: e.target.value})}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs uppercase text-slate-500 font-bold">Teléfono Real</Label>
              <div className="relative">
                <Phone className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input 
                  placeholder="+569..."
                  className="pl-9 bg-white"
                  value={contactForm.phone || ''}
                  onChange={(e) => setContactForm({...contactForm, phone: e.target.value})}
                />
              </div>
              <p className="text-[10px] text-muted-foreground italic">Se buscará automáticamente si este teléfono ya tiene datos asociados.</p>
            </div>

            <div className="space-y-2">
              <Label className="text-xs uppercase text-slate-500 font-bold">Correo Electrónico</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input 
                  placeholder="cliente@ejemplo.com"
                  className="pl-9 bg-white lowercase"
                  value={contactForm.email || ''}
                  onChange={(e) => setContactForm({...contactForm, email: e.target.value})}
                />
              </div>
            </div>

            <Separator />

            <div className="p-4 bg-blue-50 rounded-lg border border-blue-100">
              <h4 className="text-xs font-bold text-blue-700 flex items-center gap-1 mb-2">
                <Clock className="h-3 w-3" />
                ID DE CONEXIÓN
              </h4>
              <p className="text-[10px] text-blue-600 font-mono break-all">
                {selectedChatId}
              </p>
            </div>
          </div>
        </ScrollArea>

        <div className="p-4 bg-white border-t mt-auto">
          <Button 
            className="w-full h-12 text-base font-bold shadow-md"
            onClick={handleSaveContact}
            disabled={isSavingContact}
          >
            {isSavingContact ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Guardar Ficha
          </Button>
        </div>
      </div>

    </div>
  );
}