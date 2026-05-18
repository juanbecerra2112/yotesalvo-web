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
  Check,
  Loader2,
  Clock,
  Plus,
  X,
  Reply,
  CornerUpLeft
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
  ack?: number;
  messageId?: string;
  quotedMessageId?: string;
  quotedBody?: string;
}

interface Contact {
  name: string;
  phone: string;
  email: string;
  isTyping?: boolean;
}

export default function WhatsAppCRMPage() {
  const firebaseApp = useFirebaseApp();
  const db = useMemo(() => getDatabase(firebaseApp), [firebaseApp]);

  const [messages, setMessages] = useState<Message[]>([]);
  const [contacts, setContacts] = useState<Record<string, Contact>>({});
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [outboundText, setOutboundText] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [isSavingContact, setIsSaving] = useState(false);
  const [contactForm, setContactForm] = useState<Contact>({ name: '', phone: '', email: '' });
  const [isNewChatOpen, setIsNewChatOpen] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState('');
  const [newChatMessage, setNewChatMessage] = useState('');
  
  // --- ESTADO PARA RESPUESTAS (CITAS) ---
  const [replyingTo, setReplyingTo] = useState<{ messageId: string, body: string } | null>(null);

  // --- ESTADO PARA EL SEGURO DEL GATILLO ---
  const [isSending, setIsSending] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    return onValue(ref(db, 'whatsapp/contacts'), (snapshot) => {
      setContacts(snapshot.val() || {});
    });
  }, [db]);

  useEffect(() => {
    if (selectedChatId) {
      const existing = contacts[selectedChatId];
      setContactForm({
        name: existing?.name || '',
        phone: existing?.phone || '',
        email: existing?.email || ''
      });
      setReplyingTo(null); // Limpiar respuesta al cambiar de chat
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    }
  }, [selectedChatId, contacts]);

  useEffect(() => {
    const phoneToSearch = contactForm.phone?.trim() || '';
    if (phoneToSearch.length >= 8) {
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
        const idMatch = (chat.chatId || '').toLowerCase().includes(searchTerm.toLowerCase());
        return searchTerm === '' || nameMatch || idMatch;
      });
  }, [messages, contacts, searchTerm]);

  // --- FILTRO INTELIGENTE ANTI-DUPLICADOS ---
  const activeChatMessages = useMemo(() => {
    const filtered = messages.filter(m => m.chatId === selectedChatId);
    
    const uniqueMessages: Message[] = [];
    const seenIds = new Set();

    for (const msg of filtered) {
      const uniqueKey = msg.messageId || msg.id; 
      if (!seenIds.has(uniqueKey)) {
        seenIds.add(uniqueKey);
        uniqueMessages.push(msg);
      }
    }

    return uniqueMessages.sort((a, b) => a.timestamp - b.timestamp);
  }, [messages, selectedChatId]);

  // --- FUNCIÓN CON SEGURO Y SOPORTE DE CITAS ---
  const handleSendMessage = async () => {
    if (!selectedChatId || !outboundText.trim() || isSending) return;
    
    setIsSending(true); 
    const textToSend = outboundText; 
    setOutboundText(''); 
    
    try {
      const payload: any = {
        phone: selectedChatId,
        message: textToSend
      };

      // Inyectar datos de respuesta si existen
      if (replyingTo) {
        payload.quotedMessageId = replyingTo.messageId;
        payload.quotedText = replyingTo.body;
      }

      await push(ref(db, 'whatsapp/outbox'), payload);
      setReplyingTo(null); // Limpiar estado de respuesta tras el envío
    } catch (error) {
       console.error("Error al enviar mensaje:", error);
    } finally {
      setTimeout(() => setIsSending(false), 500); 
    }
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
        name: (contactForm.name || '').toUpperCase(),
        updatedAt: Date.now()
      });
      setIsSaving(false);
    } catch (err) {
      console.error(err);
      setIsSaving(false);
    }
  };

  return (
    <div className="flex h-full w-full flex-1 overflow-hidden rounded-xl border bg-white shadow-lg">
      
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
                  {contacts[selectedChatId]?.isTyping ? (
                    <p className="text-[11px] text-green-500 italic animate-pulse font-medium">
                      escribiendo...
                    </p>
                  ) : (
                    <p className="text-[10px] text-slate-500 uppercase font-mono">
                      {selectedChatId}
                    </p>
                  )}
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
                      "group flex flex-col max-w-[75%] rounded-lg px-3 py-2 text-sm shadow-sm relative",
                      msg.fromMe 
                        ? "ml-auto bg-[#d9fdd3] text-slate-800 rounded-tr-none" 
                        : "mr-auto bg-white text-slate-800 rounded-tl-none"
                    )}
                  >
                    {/* Botón Responder (Solo visible al hover en mensajes entrantes) */}
                    {!msg.fromMe && (
                      <button 
                        onClick={() => setReplyingTo({ messageId: msg.messageId || msg.id, body: msg.body })}
                        className="absolute -right-8 top-1/2 -translate-y-1/2 p-1.5 bg-white rounded-full shadow-md opacity-0 group-hover:opacity-100 transition-opacity text-slate-400 hover:text-primary z-20"
                        title="Responder"
                      >
                        <CornerUpLeft className="h-4 w-4" />
                      </button>
                    )}

                    {/* Visualización de Cita si existe */}
                    {msg.quotedBody && (
                        <div className={cn(
                            "mb-1.5 p-2 rounded border-l-4 bg-black/5 text-[11px] line-clamp-2 italic",
                            msg.fromMe ? "border-green-500" : "border-primary"
                        )}>
                            <p className="font-bold uppercase text-[9px] mb-0.5 opacity-60">Citado:</p>
                            {msg.quotedBody}
                        </div>
                    )}

                    <p className="whitespace-pre-wrap">{msg.body}</p>
                    
                    <span className="mt-1 self-end text-[10px] text-slate-500 flex items-center gap-1 opacity-80">
                      {format(msg.timestamp * 1000, 'HH:mm')}
                      {msg.fromMe && (
                        <span className="flex items-center">
                          {(!msg.ack || msg.ack === 0) && <Clock className="h-3.5 w-3.5 text-slate-400" />}
                          {msg.ack === 1 && <Check className="h-3.5 w-3.5 text-slate-400" />}
                          {msg.ack === 2 && <CheckCheck className="h-3.5 w-3.5 text-slate-400" />}
                          {msg.ack === 3 && <CheckCheck className="h-3.5 w-3.5 text-blue-500" />}
                        </span>
                      )}
                    </span>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>
            </ScrollArea>

            {/* Input de Envío con Vista Previa de Respuesta */}
            <div className="bg-white p-4 border-t space-y-3">
              {/* VISTA PREVIA DE RESPUESTA */}
              {replyingTo && (
                  <div className="bg-slate-50 border-l-4 border-primary p-2 rounded-r-md flex justify-between items-start animate-in slide-in-from-bottom-2">
                      <div className="flex-1 min-w-0">
                          <p className="text-[10px] font-bold text-primary uppercase mb-0.5">Respondiendo a:</p>
                          <p className="text-xs text-slate-600 truncate italic">{replyingTo.body}</p>
                      </div>
                      <button 
                        onClick={() => setReplyingTo(null)}
                        className="text-slate-400 hover:text-destructive p-0.5"
                      >
                          <X className="h-4 w-4" />
                      </button>
                  </div>
              )}

              <div className="flex gap-2">
                <Input 
                  placeholder={replyingTo ? "Escribe tu respuesta..." : "Escribe un mensaje..."}
                  className="flex-1"
                  value={outboundText}
                  onChange={(e) => setOutboundText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                  disabled={isSending}
                />
                <Button size="icon" onClick={handleSendMessage} disabled={!outboundText.trim() || isSending}>
                  {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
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