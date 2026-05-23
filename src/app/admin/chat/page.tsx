'use client';

import React, { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { useFirebaseApp, useStorage, useUser } from '@/firebase';
import { getDatabase, ref as dbRef, onValue, push, set, query, limitToLast, get, update, off } from 'firebase/database';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogDescription
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { 
  Search, 
  Send, 
  User, 
  Mail,
  Phone, 
  MessageSquare,
  MessageCircle,
  CheckCheck,
  Check,
  Loader2,
  Clock,
  Plus,
  X,
  CornerUpLeft,
  Smile,
  Paperclip,
  FileIcon,
  Zap,
  ShieldCheck,
  Headset,
  Star,
  Shield,
  Save,
  ArrowLeft
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import dynamic from 'next/dynamic';
import { useToast } from '@/hooks/use-toast';
import { useSearchParams } from 'next/navigation';

const EmojiPicker = dynamic(() => import('emoji-picker-react'), { ssr: false });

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
  mediaUrl?: string;
  type?: string;
  sentBy?: string;
  from?: string;
  contactName?: string;
}

interface Contact {
  name: string;
  phone: string;
  email: string;
  isTyping?: boolean;
}

interface QuickResponse {
  id: string;
  titulo: string;
  mensaje: string;
}

/**
 * Función auxiliar para limpiar JIDs de WhatsApp o identificadores de chat.
 * Extrae solo el número antes del @.
 */
const cleanPhoneNumber = (id: string) => {
  if (!id) return 'Desconocido';
  return id.split('@')[0]; 
};

function ChatPageContent() {
  const { toast } = useToast();
  const firebaseApp = useFirebaseApp();
  const storage = useStorage();
  const { user } = useUser();
  const db = useMemo(() => getDatabase(firebaseApp), [firebaseApp]);
  const searchParams = useSearchParams();

  const [messages, setMessages] = useState<Message[]>([]);
  const [contacts, setContacts] = useState<Record<string, Contact>>({});
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [outboundText, setOutboundText] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [isSavingContact, setIsSavingContact] = useState(false);
  const [contactForm, setContactForm] = useState<Contact>({ name: '', phone: '', email: '' });
  
  const [quickResponses, setQuickResponses] = useState<QuickResponse[]>([]);

  const [isNewChatOpen, setIsNewChatOpen] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState('');
  const [newChatMessage, setNewChatMessage] = useState('');

  const [replyingTo, setReplyingTo] = useState<{ messageId: string, body: string } | null>(null);
  const [isSending, setIsSending] = useState(false);

  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // --- ESTADOS IA CONTROL ---
  const [isHumanMode, setIsHumanMode] = useState(false);
  const [isGuardianActive, setIsGuardianActive] = useState(true);
  const [isCurrentClientVip, setIsCurrentClientVip] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const alertAudio = useRef<HTMLAudioElement | null>(null);
  const isInitialHistoryLoaded = useRef(false);
  const lastProcessedMsgId = useRef<string | null>(null);

  useEffect(() => {
    alertAudio.current = new Audio('https://cdn.pixabay.com/download/audio/2021/08/04/audio_0625c1539c.mp3');
    if (typeof window !== 'undefined' && "Notification" in window) {
      if (Notification.permission !== "granted" && Notification.permission !== "denied") {
        Notification.requestPermission();
      }
    }
    const handleWindowFocus = () => {
      document.title = 'WhatsApp CRM - YoTeSalvo';
    };
    window.addEventListener('focus', handleWindowFocus);
    return () => window.removeEventListener('focus', handleWindowFocus);
  }, []);

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior });
    }
  };

  useEffect(() => {
    const qrRef = dbRef(db, 'respuestas_rapidas');
    get(qrRef).then((snapshot) => {
      if (!snapshot.exists()) {
        const initialTemplates = {
          conf_aero: {
            titulo: "Confirmación Aeropuerto",
            mensaje: "Buenos dias {{nombre_cliente}} como esta? soy Juan Ignacio Becerra de yotesalvo.cl, le escribo por un servicios de Conductor Aeropuerto que tenemos para usted el {{fecha_servicio}} a las {{hora_servicio}}"
          },
          conf_retorno: {
            titulo: "Confirmación Retorno",
            mensaje: "Buenos dias {{nombre_cliente}} Como esta? Le escribo para confirmar su retorno el {{fecha_servicio}} a las {{hora_servicio}}"
          },
          inst_entrega: {
            titulo: "Instrucción de entrega",
            mensaje: "Nuestro conductor estara desde las 01:50 horas (así el la espera a usted) en el nivel 1 del estacionamiento expreso 2, así mientras usted baja su equipaje el realizará el chequeo de recepción de su vehículo."
          },
          sol_vuelo: {
            titulo: "Solicitud número de vuelo",
            mensaje: "Genial, favor me comparte su número de vuelo para hacerle seguimiento, la idea es que nos comuniquemos apenas aterrice y vamos coordinando la entrega en funcion de la demora de sus trámites de ingreso"
          }
        };
        set(qrRef, initialTemplates);
      }
    });

    return onValue(qrRef, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        const list = Object.entries(data).map(([id, val]: [string, any]) => ({
          id,
          ...val
        }));
        setQuickResponses(list);
      }
    });
  }, [db]);

  useEffect(() => {
    const telefono = searchParams.get('telefono');
    const nombre = searchParams.get('nombre');

    if (telefono && nombre && db) {
      const cleanPhone = telefono.replace(/\D/g, '');
      const chatId = cleanPhone; 

      const setupAutoChat = async () => {
        try {
          const clientRef = dbRef(db, `clientes/${cleanPhone}`);
          const clientSnap = await get(clientRef);
          if (!clientSnap.exists()) {
            await set(clientRef, {
              nombre: nombre.toUpperCase(),
              telefono: cleanPhone,
              fechaCreacion: Date.now(),
              origen: 'monitor'
            });
          }

          const contactRef = dbRef(db, `whatsapp/contacts/${chatId}`);
          await update(contactRef, {
              name: nombre.toUpperCase(),
              phone: cleanPhone,
              updatedAt: Date.now()
          });

          setSelectedChatId(chatId);
          const newUrl = window.location.pathname;
          window.history.replaceState({}, '', newUrl);
          toast({ title: 'Chat Abierto', description: `Iniciando conversación con ${nombre.toUpperCase()}` });
        } catch (err) {
          console.error("Error en setupAutoChat:", err);
        }
      };

      setupAutoChat();
    }
  }, [searchParams, db, toast]);

  useEffect(() => {
    // Aumento del límite de mensajes a 1000 para cargar un historial más extenso en la barra lateral
    const msgsQuery = query(dbRef(db, 'whatsapp/messages'), limitToLast(1000));
    return onValue(msgsQuery, (snapshot) => {
      const data = snapshot.val();
      if (data) {
        const list = Object.entries(data).map(([id, val]: [string, any]) => ({
          id,
          ...val
        }));
        const keys = Object.keys(data);
        const latestId = keys[keys.length - 1];
        const latestMsg = data[latestId];

        if (!isInitialHistoryLoaded.current) {
          lastProcessedMsgId.current = latestId;
          isInitialHistoryLoaded.current = true;
        } else if (latestId !== lastProcessedMsgId.current) {
          lastProcessedMsgId.current = latestId;
          if (!latestMsg.fromMe && latestMsg.from !== 'YO' && latestMsg.sentBy !== 'EJECUTIVO_IA') {
            alertAudio.current?.play().catch(() => {});
            if (document.hidden) {
              document.title = '🔔 ¡Nuevo Mensaje!';
              if (Notification.permission === "granted") {
                new Notification(latestMsg.contactName || latestMsg.from || 'Nuevo Mensaje en Chat', {
                  body: latestMsg.body,
                  icon: '/logotipo-header.png'
                });
              }
            }
          }
        }
        setMessages(list);
      }
    });
  }, [db]);

  useEffect(() => {
    return onValue(dbRef(db, 'whatsapp/contacts'), (snapshot) => {
      setContacts(snapshot.val() || {});
    });
  }, [db]);

  useEffect(() => {
    if (!selectedChatId || !db) return;

    const cleanPhone = selectedChatId.replace(/\D/g, '');
    const humanModeRef = dbRef(db, `clientes/${cleanPhone}/requiere_human`);
    const vipRef = dbRef(db, `enlaces_lid/${selectedChatId}`);

    const unsubHuman = onValue(humanModeRef, (snapshot) => {
        setIsHumanMode(!!snapshot.val());
    });

    const unsubVip = onValue(vipRef, (snapshot) => {
        setIsCurrentClientVip(snapshot.exists());
    });

    return () => {
        off(humanModeRef, 'value', unsubHuman);
        off(vipRef, 'value', unsubVip);
    };
  }, [selectedChatId, db]);

  useEffect(() => {
      if (!db) return;
      const guardianRef = dbRef(db, 'configuracion_ia/estado_guardian');
      return onValue(guardianRef, (snapshot) => {
          setIsGuardianActive(snapshot.exists() ? !!snapshot.val() : true);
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
      setReplyingTo(null);
      setAttachedFile(null);
      setFilePreview(null);
      setTimeout(() => scrollToBottom('instant'), 100);
    } else {
      setContactForm({ name: '', phone: '', email: '' });
    }
  }, [selectedChatId, contacts]);

  const handleToggleGuardian = async (checked: boolean) => {
    if (!db) return;
    try {
        await set(dbRef(db, 'configuracion_ia/estado_guardian'), checked);
        toast({ 
            title: checked ? 'Guardián Global Activado' : 'Guardián Global Desactivado',
            description: checked ? 'El bot identificará contactos nuevos.' : 'El bot ignorará contactos desconocidos.'
        });
    } catch (err) {
        console.error(err);
    }
  };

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

  useEffect(() => {
    if (selectedChatId && activeChatMessages.length > 0) {
      scrollToBottom();
    }
  }, [activeChatMessages.length, selectedChatId]);

  const handleQuickResponseSelect = async (templateId: string) => {
    if (!selectedChatId || !db) return;
    const template = quickResponses.find(q => q.id === templateId);
    if (!template) return;
    let finalMessage = template.mensaje;
    try {
      const cleanPhone = selectedChatId.replace(/\D/g, '');
      const activeServicesRef = dbRef(db, `clientes/${cleanPhone}/servicios_activos`);
      const snapshot = await get(activeServicesRef);
      
      let nombre = contacts[selectedChatId]?.name || selectedChatId;
      let fecha = "---";
      let hora = "---";

      if (snapshot.exists()) {
        const services = snapshot.val();
        const firstId = Object.keys(services)[0];
        const s = services[firstId];
        fecha = s.fecha_recepcion || "---";
        hora = s.hora_recepcion || "---";
      }

      finalMessage = finalMessage.replace(/{{nombre_cliente}}/g, nombre);
      finalMessage = finalMessage.replace(/{{fecha_servicio}}/g, fecha);
      finalMessage = finalMessage.replace(/{{hora_servicio}}/g, hora);

      setOutboundText(finalMessage);
    } catch (err) {
      console.error(err);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudieron recuperar datos del servicio.' });
    }
  };

  const handleSendMessage = () => {
    if (!selectedChatId || !db || (!outboundText.trim() && !attachedFile)) return;
    setIsSending(true);

    const payload: any = {
      phone: selectedChatId,
      message: outboundText,
      timestamp: Date.now()
    };

    if (replyingTo) {
      payload.quotedMessageId = replyingTo.messageId;
      payload.quotedText = replyingTo.body;
    }

    push(dbRef(db, 'whatsapp/outbox'), payload).then(() => {
        setOutboundText('');
        setReplyingTo(null);
        setAttachedFile(null);
        setFilePreview(null);
        setIsSending(false);
    }).catch(err => {
        console.error(err);
        setIsSending(false);
        toast({ variant: 'destructive', title: 'Error', description: 'No se pudo enviar el mensaje.' });
    });
  };

  const handleStartNewChat = async () => {
      const cleanPhone = newChatPhone.replace(/\D/g, '');
      if (!cleanPhone || !newChatMessage.trim() || !db) return;

      const jid = cleanPhone.includes('@') ? cleanPhone : `${cleanPhone}@s.whatsapp.net`;
      
      try {
          const updates: Record<string, any> = {};
          updates[`enlaces_lid/${jid}`] = cleanPhone;
          updates[`clientes/${cleanPhone}`] = {
              telefono: cleanPhone,
              requiere_humano: true,
              origen: 'iniciado_desde_panel'
          };
          updates[`whatsapp/contacts/${jid}`] = {
              name: 'NUEVO CONTACTO',
              phone: cleanPhone,
              updatedAt: Date.now()
          };
          
          await update(dbRef(db), updates);

          await push(dbRef(db, 'whatsapp/outbox'), {
              phone: jid,
              message: newChatMessage,
              timestamp: Date.now()
          });

          setSelectedChatId(jid);
          setIsNewChatOpen(false);
          setNewChatPhone('');
          setNewChatMessage('');
          toast({ title: 'Chat Iniciado', description: 'Mensaje enviado y cliente vinculado.' });
      } catch (err: any) {
          toast({ variant: 'destructive', title: 'Error', description: err.message });
      }
  };

  const handleSaveContact = async () => {
    if (!selectedChatId || !db) return;
    setIsSavingContact(true);

    const cleanPhone = contactForm.phone.replace(/\D/g, '');

    try {
        const updates: Record<string, any> = {};
        updates[`whatsapp/contacts/${selectedChatId}`] = {
            ...contactForm,
            name: contactForm.name.toUpperCase(),
            updatedAt: Date.now()
        };
        updates[`enlaces_lid/${selectedChatId}`] = cleanPhone;

        if (cleanPhone) {
            updates[`clientes/${cleanPhone}/telefono`] = cleanPhone;
            updates[`clientes/${cleanPhone}/nombre`] = contactForm.name.toUpperCase();
            updates[`clientes/${cleanPhone}/email`] = (contactForm.email || '').toLowerCase();
        }

        await update(dbRef(db), updates);
        toast({ title: 'Datos Guardados', description: 'Sincronización completa con CRM e IA.' });
    } catch (err: any) {
        toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
        setIsSavingContact(false);
    }
  };

  const handleCreateVip = async () => {
    if (!selectedChatId || !db) return;
    const cleanPhone = selectedChatId.replace(/\D/g, '');
    
    try {
        const updates: Record<string, any> = {};
        updates[`enlaces_lid/${selectedChatId}`] = cleanPhone;
        updates[`clientes/${cleanPhone}`] = {
            telefono: cleanPhone,
            origen: 'creado_desde_panel',
            actualizadoEn: Date.now()
        };
        await update(dbRef(db), updates);
        toast({ title: 'Pase VIP Creado', description: 'El Guardián ha sido desactivado para este contacto.' });
    } catch (err: any) {
        toast({ variant: 'destructive', title: 'Error', description: err.message });
    }
  };

  const handleToggleHumanMode = async (checked: boolean) => {
    if (!selectedChatId || !db) return;
    const cleanPhone = selectedChatId.replace(/\D/g, '');
    try {
        await set(dbRef(db, `clientes/${cleanPhone}/requiere_human`), checked);
        toast({ 
            title: checked ? 'Modo Humano Activado' : 'Modo IA Activado',
            description: checked ? 'Salva ha sido silenciado para este chat.' : 'Salva volverá a responder automáticamente.'
        });
    } catch (err: any) {
        console.error(err);
    }
  };

  return (
    <div className="flex h-[calc(100vh-8rem)] w-full overflow-hidden border rounded-xl bg-background shadow-xl">
      {/* SIDEBAR: LISTA DE CHATS */}
      <div className="w-1/4 border-r flex flex-col bg-muted/10">
        <div className="p-4 border-b space-y-4 bg-background">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-primary" />
                Conversaciones
            </h2>
            <Dialog open={isNewChatOpen} onOpenChange={setIsNewChatOpen}>
                <DialogTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-primary">
                        <Plus className="h-5 w-5" />
                    </Button>
                </DialogTrigger>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Iniciar Nueva Conversación</DialogTitle>
                        <DialogDescription>El cliente será vinculado automáticamente a la gestión manual.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label>Teléfono de Destino</Label>
                            <Input placeholder="56912345678" value={newChatPhone} onChange={e => setNewChatPhone(e.target.value)} />
                        </div>
                        <div className="space-y-2">
                            <Label>Mensaje Inicial</Label>
                            <Input placeholder="Hola..." value={newChatMessage} onChange={e => setNewChatMessage(e.target.value)} />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button onClick={handleStartNewChat} disabled={!newChatPhone || !newChatMessage.trim()}>Iniciar Chat</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
          </div>

          <div className="flex flex-col gap-3">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input 
                    placeholder="Buscar contacto..." 
                    className="pl-9 h-9"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Auto-Guardián</span>
                  <Switch checked={isGuardianActive} onCheckedChange={handleToggleGuardian} className="scale-75" />
              </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="divide-y">
            {chatList.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground text-sm italic">
                No hay actividad reciente
              </div>
            ) : (
              chatList.map((chat: any) => {
                const contact = contacts[chat.chatId];
                const isActive = selectedChatId === chat.chatId;
                return (
                  <button
                    key={chat.chatId}
                    onClick={() => setSelectedChatId(chat.chatId)}
                    className={cn(
                      "w-full text-left p-4 hover:bg-muted/50 transition-all border-l-4",
                      isActive ? "bg-background border-l-primary" : "border-l-transparent"
                    )}
                  >
                    <div className="flex justify-between items-start mb-1">
                      <p className="font-bold text-sm truncate uppercase flex-1 mr-2">
                        {contact?.name || cleanPhoneNumber(chat.chatId)}
                      </p>
                      <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                        {/* Formato de tiempo actualizado para mostrar día/mes y hora */}
                        {format(chat.timestamp * 1000, 'dd/MM HH:mm')}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-1">
                      {chat.fromMe && <span className="text-primary font-bold mr-1">Tú:</span>}
                      {chat.lastBody}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* ÁREA PRINCIPAL: CHAT ACTIVO */}
      <div className="flex-1 flex flex-col bg-[#efeae2]">
        {selectedChatId ? (
          <>
            {/* HEADER CHAT */}
            <div className="p-4 border-b bg-background flex items-center justify-between shadow-sm z-10 shrink-0">
              <div className="flex items-center gap-3">
                <Avatar className="h-10 w-10 border">
                    <AvatarFallback>{(contacts[selectedChatId]?.name || '?').substring(0,2).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm uppercase">{contacts[selectedChatId]?.name || cleanPhoneNumber(selectedChatId)}</h3>
                    {isCurrentClientVip && <Badge className="h-5 bg-green-100 text-green-700 border-green-200 text-[10px] font-black uppercase">🌟 Enlazado</Badge>}
                  </div>
                  <p className="text-[10px] text-muted-foreground font-mono">{selectedChatId}</p>
                </div>
              </div>

              <div className="flex items-center gap-4">
                  {!isCurrentClientVip && (
                      <Button size="sm" onClick={handleCreateVip} variant="outline" className="h-8 gap-2 border-primary/20 text-primary">
                          <Shield className="h-3.5 w-3.5" />
                          Crear Pase VIP
                      </Button>
                  )}
                  <div className="flex items-center gap-2 bg-muted/40 px-3 py-1.5 rounded-full border">
                      <Label className="text-[10px] font-bold uppercase text-slate-500">Modo Humano</Label>
                      <Switch checked={isHumanMode} onCheckedChange={handleToggleHumanMode} className="scale-75 data-[state=checked]:bg-green-500" />
                  </div>
              </div>
            </div>

            {/* MENSAJES */}
            <ScrollArea className="flex-1 p-6 bg-slate-50/20">
              <div className="flex flex-col gap-3">
                {activeChatMessages.map((msg) => (
                    <div
                        key={msg.id}
                        className={cn(
                        "group flex flex-col max-w-[75%] relative animate-in fade-in zoom-in-95 duration-300",
                        msg.fromMe ? "ml-auto items-end" : "mr-auto items-start"
                        )}
                    >
                        {!msg.fromMe && (
                            <button 
                                onClick={() => setReplyingTo({ messageId: msg.messageId || msg.id, body: msg.body })}
                                className="absolute -right-8 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity text-slate-400 hover:text-primary"
                            >
                                <CornerUpLeft className="h-4 w-4" />
                            </button>
                        )}
                        <div className={cn(
                            "px-4 py-2 rounded-xl text-sm shadow-sm border",
                            msg.fromMe 
                                ? "bg-[#d9fdd3] text-slate-800 rounded-tr-none border-green-200" 
                                : "bg-white text-slate-800 rounded-tl-none border-slate-200"
                        )}>
                            {msg.sentBy === 'EJECUTIVO_IA' && (
                                <div className="flex items-center gap-1.5 mb-1.5 pb-1 border-b border-green-300/30 text-[9px] font-black text-green-700 uppercase tracking-tighter">
                                    <Zap className="h-2.5 w-2.5" /> Robot Salva (AI)
                                </div>
                            )}
                            {msg.quotedBody && (
                                <div className="mb-2 p-2 bg-black/5 rounded-lg border-l-4 border-primary text-[10px] italic line-clamp-2 text-slate-500 bg-muted/50">
                                    {msg.quotedBody}
                                </div>
                            )}
                            <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                            <div className="flex items-center justify-end gap-1.5 mt-1.5 opacity-50">
                                <span className="text-[9px] font-bold tabular-nums">
                                    {format(msg.timestamp * 1000, 'dd/MM HH:mm')}
                                </span>
                                {msg.fromMe && <CheckCheck className="h-3 w-3" />}
                            </div>
                        </div>
                    </div>
                ))}
                <div ref={messagesEndRef} />
              </div>
            </ScrollArea>

            {/* ÁREA DE ENTRADA */}
            <div className="p-4 bg-background border-t space-y-3 shrink-0 shadow-[0_-4px_10px_rgba(0,0,0,0.02)]">
                {/* Herramientas Rápidas */}
                <div className="flex items-center gap-3">
                    <Select onValueChange={handleQuickResponseSelect}>
                        <SelectTrigger className="w-56 h-8 text-[11px] font-bold uppercase border-primary/20 bg-primary/5 text-primary">
                            <Zap className="h-3.5 w-3.5 mr-2" />
                            <SelectValue placeholder="Respuestas Rápidas" />
                        </SelectTrigger>
                        <SelectContent>
                            {quickResponses.map(r => (
                                <SelectItem key={r.id} value={r.id} className="text-xs uppercase font-medium">{r.titulo}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                {replyingTo && (
                    <div className="flex justify-between items-center bg-muted/30 p-2 px-4 rounded-xl border border-primary/10 animate-in slide-in-from-bottom-2">
                        <div className="flex items-center gap-2 overflow-hidden">
                            <CornerUpLeft className="h-3.5 w-3.5 text-primary shrink-0" />
                            <p className="text-[11px] italic text-muted-foreground truncate">
                                Respondiendo a: {replyingTo.body}
                            </p>
                        </div>
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setReplyingTo(null)}>
                            <X className="h-4 w-4" />
                        </Button>
                    </div>
                )}

                <div className="flex gap-3 items-end">
                    <div className="flex-1 relative border rounded-2xl bg-slate-50 focus-within:ring-2 focus-within:ring-primary/20 transition-all">
                        <textarea
                            ref={inputRef}
                            value={outboundText}
                            onChange={(e) => setOutboundText(e.target.value)}
                            placeholder="Escribe un mensaje..."
                            className="w-full bg-transparent p-4 pr-12 min-h-[44px] max-h-32 text-sm border-0 focus:outline-none resize-none no-scrollbar"
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    handleSendMessage();
                                }
                            }}
                        />
                        <div className="absolute right-3 bottom-3 flex items-center gap-2">
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400">
                                <Smile className="h-5 w-5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400">
                                <Paperclip className="h-5 w-5" />
                            </Button>
                        </div>
                    </div>
                    <Button 
                        onClick={handleSendMessage} 
                        disabled={isSending || (!outboundText.trim() && !attachedFile)} 
                        className="h-11 w-11 rounded-full bg-primary shadow-lg hover:shadow-primary/20 transition-all shrink-0"
                    >
                        {isSending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
                    </Button>
                </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground p-12 text-center space-y-4">
             <div className="p-6 bg-background rounded-full shadow-inner">
                <MessageCircle className="h-16 w-16 opacity-10" />
             </div>
             <div className="space-y-1">
                <h3 className="text-xl font-black text-slate-400 uppercase tracking-tighter">Central de Mensajería</h3>
                <p className="text-sm">Selecciona una conversación para iniciar la gestión operativa.</p>
             </div>
          </div>
        )}
      </div>

      {/* PANEL DERECHO: FICHA CLIENTE */}
      <div className="w-1/4 border-l bg-background flex flex-col">
        <div className="p-4 border-b bg-muted/10 shrink-0">
          <h2 className="text-xs font-black uppercase tracking-[0.2em] text-muted-foreground flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5" /> Ficha de Identidad
          </h2>
        </div>

        {selectedChatId ? (
            <ScrollArea className="flex-1 p-6">
                <div className="space-y-8 pb-10">
                    {/* Identificación de Chat */}
                    <div className="space-y-3">
                        <Label className="text-[10px] uppercase font-bold text-muted-foreground ml-1">Referencia de Chat (LID)</Label>
                        <div className="p-3 bg-slate-50 border rounded-xl font-mono text-[11px] break-all leading-relaxed text-slate-500">
                            {selectedChatId}
                        </div>
                    </div>

                    <Separator />

                    {/* Formulario Editable */}
                    <div className="space-y-6">
                        <div className="space-y-2">
                            <Label htmlFor="name" className="text-[10px] uppercase font-bold text-primary ml-1">Nombre Completo</Label>
                            <div className="relative">
                                <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <Input 
                                    id="name" 
                                    className="pl-9 font-bold uppercase bg-slate-50/50 focus:bg-white transition-colors"
                                    placeholder="N/A"
                                    value={contactForm.name}
                                    onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="phone" className="text-[10px] uppercase font-bold text-primary ml-1">Teléfono Real</Label>
                            <div className="relative">
                                <Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <Input 
                                    id="phone" 
                                    className="pl-9 font-mono bg-slate-50/50 focus:bg-white transition-colors"
                                    placeholder="569XXXXXXXX"
                                    value={contactForm.phone}
                                    onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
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
                                    className="pl-9 lowercase bg-slate-50/50 focus:bg-white transition-colors"
                                    placeholder="cliente@email.com"
                                    value={contactForm.email}
                                    onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                                />
                            </div>
                        </div>

                        <Button 
                            className="w-full bg-primary hover:bg-primary/90 font-black h-12 shadow-lg"
                            onClick={handleSaveContact}
                            disabled={isSavingContact}
                        >
                            {isSavingContact ? <Loader2 className="h-5 w-5 animate-spin" /> : <><Save className="mr-2 h-4 w-4" /> Guardar y Sincronizar</>}
                        </Button>
                    </div>

                    <Separator />

                    {/* Acciones de Contexto */}
                    <div className="space-y-3">
                         <Button variant="outline" className="w-full h-11 justify-start gap-3 border-slate-200 text-slate-600 font-bold hover:bg-slate-50 group">
                             <div className="p-1.5 rounded-lg bg-slate-100 group-hover:bg-primary/10 transition-colors">
                                <ActivityIcon className="h-4 w-4 text-slate-500 group-hover:text-primary" />
                             </div>
                             <span className="text-xs uppercase tracking-tight">Ver Historial de Servicios</span>
                         </Button>
                         <Button variant="outline" className="w-full h-11 justify-start gap-3 border-slate-200 text-slate-600 font-bold hover:bg-slate-50 group">
                             <div className="p-1.5 rounded-lg bg-slate-100 group-hover:bg-primary/10 transition-colors">
                                <MilestoneIcon className="h-4 w-4 text-slate-500 group-hover:text-primary" />
                             </div>
                             <span className="text-xs uppercase tracking-tight">Vincular con Expediente</span>
                         </Button>
                    </div>
                </div>
            </ScrollArea>
        ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted-foreground italic">
                <User className="h-12 w-12 mb-2 opacity-10" />
                <p className="text-xs">Ficha no disponible</p>
            </div>
        )}
      </div>
    </div>
  );
}

function ActivityIcon(props: any) {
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
      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
  )
}

function MilestoneIcon(props: any) {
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
      <path d="M18 6H5a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h13l4-3.5L18 6Z" />
      <path d="M12 13v8" />
      <path d="M12 3v3" />
    </svg>
  )
}

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="flex h-full items-center justify-center"><Loader2 className="h-12 w-12 animate-spin text-primary" /></div>}>
      <ChatPageContent />
    </Suspense>
  );
}
