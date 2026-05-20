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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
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
  CheckCheck,
  Check,
  Loader2,
  Clock,
  Plus,
  X,
  CornerUpLeft,
  Bold,
  Italic,
  Strikethrough,
  Smile,
  Paperclip,
  FileIcon,
  UserPlus,
  Zap,
  ShieldCheck,
  Headset,
  Star,
  Shield,
  Save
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
  
  const [isNewClientOpen, setIsNewClientOpen] = useState(false);
  const [newClientForm, setNewClientForm] = useState({ name: '', phone: '' });
  const [isSavingNewClient, setIsSavingNewClient] = useState(false);

  const [replyingTo, setReplyingTo] = useState<{ messageId: string, body: string } | null>(null);
  const [isSending, setIsSending] = useState(false);

  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // --- ESTADOS IA CONTROL ---
  const [isHumanMode, setIsHumanMode] = useState(false);
  const [isVipLoading, setIsVipLoading] = useState(false);
  const [isGuardianActive, setIsGuardianActive] = useState(true);
  const [isCurrentClientVip, setIsCurrentClientVip] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
    const msgsQuery = query(dbRef(db, 'whatsapp/messages'), limitToLast(200));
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

  // --- LÓGICA DE SINCRONIZACIÓN MODO HUMANO Y VIP ---
  useEffect(() => {
    if (!selectedChatId || !db) return;

    const cleanPhone = selectedChatId.replace(/\D/g, '');
    const humanModeRef = dbRef(db, `clientes/${cleanPhone}/requiere_humano`);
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

  // --- LÓGICA GUARDIÁN GLOBAL ---
  useEffect(() => {
      if (!db) return;
      const guardianRef = dbRef(db, 'configuracion_ia/estado_guardian');
      return onValue(guardianRef, (snapshot) => {
          setIsGuardianActive(snapshot.exists() ? !!snapshot.val() : true);
      });
  }, [db]);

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

  // --- SINCRONIZACIÓN DE FICHA DE CLIENTE (DERECHA) ---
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
      const activeServicesRef = dbRef(db, `clientes/${selectedChatId}/servicios_activos`);
      const snapshot = await get(activeServicesRef);
      let nombre = contacts[selectedChatId]?.name || selectedChatId;
      let fecha = "---";
      let hora = "---";
      if (snapshot.exists()) {
        const services = snapshot.val();
        const firstServiceId = Object.keys(services)[0];
        const serviceData = services[firstServiceId];
        fecha = serviceData.fecha_recepcion || "---";
        hora = serviceData.hora_recepcion || "---";
      }
      finalMessage = finalMessage.replace(/{{nombre_cliente}}/gi, nombre);
      finalMessage = finalMessage.replace(/{{fecha_servicio}}/gi, fecha);
      finalMessage = finalMessage.replace(/{{hora_servicio}}/gi, hora);
      setOutboundText(finalMessage);
      setTimeout(() => inputRef.current?.focus(), 50);
    } catch (error) {
      console.error("Error al inyectar plantilla:", error);
      setOutboundText(finalMessage);
    }
  };

  const applyFormat = (symbol: string) => {
    const input = inputRef.current;
    if (!input) return;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const selectedText = outboundText.substring(start, end);
    const before = outboundText.substring(0, start);
    const after = outboundText.substring(end);
    const newText = before + symbol + selectedText + symbol + after;
    setOutboundText(newText);
    setTimeout(() => {
      input.focus();
      if (selectedText.length > 0) {
        input.setSelectionRange(start + symbol.length, end + symbol.length);
      } else {
        input.setSelectionRange(start + symbol.length, start + symbol.length);
      }
    }, 0);
  };

  const onEmojiClick = (emojiData: any) => {
    const input = inputRef.current;
    if (!input) return;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const before = outboundText.substring(0, start);
    const after = outboundText.substring(end);
    const newText = before + emojiData.emoji + after;
    setOutboundText(newText);
    setTimeout(() => {
      input.focus();
      input.setSelectionRange(start + emojiData.emoji.length, start + emojiData.emoji.length);
    }, 0);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setAttachedFile(file);
      if (file.type.startsWith('image/')) {
        setFilePreview(URL.createObjectURL(file));
      } else {
        setFilePreview(null);
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const blob = items[i].getAsFile();
        if (blob) {
          const file = new File([blob], `pasted_image_${Date.now()}.png`, { type: blob.type });
          setAttachedFile(file);
          setFilePreview(URL.createObjectURL(file));
        }
      }
    }
  };

  const handleRemoveAttachment = () => {
    setAttachedFile(null);
    setFilePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSendMessage = async () => {
    if (!selectedChatId || isSending || isUploading) return;
    if (!outboundText.trim() && !attachedFile) return;
    setIsSending(true); 
    const textToSend = outboundText; 
    setOutboundText(''); 
    try {
      let payload: any = { phone: selectedChatId, message: textToSend };
      if (replyingTo) {
        payload.quotedMessageId = replyingTo.messageId;
        payload.quotedText = replyingTo.body;
      }
      if (attachedFile) {
        setIsUploading(true);
        const fileName = `${Date.now()}_${attachedFile.name}`;
        const fileRef = storageRef(storage, `whatsapp_media/${fileName}`);
        await uploadBytes(fileRef, attachedFile);
        const downloadUrl = await getDownloadURL(fileRef);
        if (attachedFile.type.startsWith('image/')) payload.imageUrl = downloadUrl;
        else {
          payload.documentUrl = downloadUrl;
          payload.fileName = attachedFile.name;
          payload.mimetype = attachedFile.type;
        }
        setIsUploading(false);
      }
      await push(dbRef(db, 'whatsapp/outbox'), payload);
      setReplyingTo(null);
      handleRemoveAttachment();
    } catch (error) {
       console.error("Error al enviar mensaje:", error);
       setIsUploading(false);
    } finally {
      setTimeout(() => setIsSending(false), 500); 
    }
  };

  // --- LÓGICA PASE VIP ---
  const registrarClienteVIP = async () => {
    if (!selectedChatId || !db) return;
    setIsVipLoading(true);
    const cleanPhone = selectedChatId.replace(/\D/g, '');

    try {
        await update(dbRef(db), {
            [`enlaces_lid/${selectedChatId}`]: cleanPhone,
            [`clientes/${cleanPhone}/telefono`]: cleanPhone,
            [`clientes/${cleanPhone}/origen`]: 'creado_desde_panel',
            [`clientes/${cleanPhone}/actualizadoEn`]: Date.now()
        });
        toast({ title: 'Pase VIP Creado', description: 'El Guardián ha sido desactivado para este contacto.' });
    } catch (err: any) {
        toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
        setIsVipLoading(false);
    }
  };

  // --- LÓGICA SWITCH MODO HUMANO ---
  const handleToggleHumanMode = async (checked: boolean) => {
    if (!selectedChatId || !db) return;
    const cleanPhone = selectedChatId.replace(/\D/g, '');
    
    try {
        await update(dbRef(db, `clientes/${cleanPhone}`), {
            requiere_humano: checked
        });
        toast({ 
            title: checked ? 'Modo Humano Activo' : 'IA Salva Activada', 
            description: checked ? 'El bot no responderá a este cliente.' : 'Salva retomará la conversación automáticamente.' 
        });
    } catch (err: any) {
        console.error(err);
    }
  };

  const handleStartNewChat = async () => {
    if (!newChatPhone.trim() || !newChatMessage.trim() || !db) return;
    
    const cleanPhone = newChatPhone.replace(/\D/g, '');
    const jid = cleanPhone.includes('@') ? cleanPhone : `${cleanPhone}@s.whatsapp.net`;

    try {
      await update(dbRef(db), {
        [`enlaces_lid/${cleanPhone}`]: cleanPhone, 
        [`clientes/${cleanPhone}`]: {
          telefono: cleanPhone,
          requiere_humano: true,
          origen: 'iniciado_desde_panel',
          actualizadoEn: Date.now()
        }
      });

      await push(dbRef(db, 'whatsapp/outbox'), {
        phone: jid, 
        message: newChatMessage,
        timestamp: Date.now()
      });

      setSelectedChatId(cleanPhone); 
      setIsNewChatOpen(false);
      setNewChatPhone('');
      setNewChatMessage('');
      
      toast({ 
        title: 'Chat Iniciado', 
        description: 'El mensaje ha sido enviado y el cliente ha sido vinculado automáticamente.' 
      });
    } catch (err: any) {
      console.error("Error al iniciar nuevo chat:", err);
      toast({ 
        variant: 'destructive', 
        title: 'Error al iniciar chat', 
        description: err.message 
      });
    }
  };
  
  const handleCreateNewClient = async () => {
    if (!newClientForm.name || !newClientForm.phone) return;
    setIsSavingNewClient(true);
    const cleanPhone = newClientForm.phone.replace(/\D/g, '');
    try {
      await set(dbRef(db, `clientes/${cleanPhone}`), {
        nombre: newClientForm.name.toUpperCase(),
        telefono: cleanPhone,
        fechaCreacion: Date.now(),
        creadoPor: 'ADMIN_PANEL'
      });
      toast({ title: 'Cliente Registrado', description: `Se ha creado la ficha para ${newClientForm.name}.` });
      setIsNewClientOpen(false);
      setNewClientForm({ name: '', phone: '' });
    } catch (err) {
      console.error(err);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo guardar la ficha del cliente.' });
    } finally {
      setIsSavingNewClient(false);
    }
  };

  // --- GUARDADO ATÓMICO UNIFICADO (DERECHA) ---
  const handleSaveContact = async () => {
    if (!selectedChatId || !db) return;
    setIsSavingContact(true);
    
    const cleanPhone = contactForm.phone.replace(/\D/g, '');
    const nameUpper = (contactForm.name || '').toUpperCase();
    const emailLower = (contactForm.email || '').toLowerCase();

    try {
      const updates: Record<string, any> = {};
      
      // A) whatsapp/contacts/${selectedChatId}
      updates[`whatsapp/contacts/${selectedChatId}`] = {
        name: nameUpper,
        phone: contactForm.phone,
        email: emailLower,
        updatedAt: Date.now()
      };

      // B) enlaces_lid/${selectedChatId}
      updates[`enlaces_lid/${selectedChatId}`] = cleanPhone;

      // C) clientes/${cleanPhone}
      if (cleanPhone) {
        updates[`clientes/${cleanPhone}/telefono`] = cleanPhone;
        updates[`clientes/${cleanPhone}/nombre`] = nameUpper;
        updates[`clientes/${cleanPhone}/email`] = emailLower;
      }

      await update(dbRef(db), updates);
      
      toast({ 
        title: 'Ficha Sincronizada', 
        description: 'La identidad se ha actualizado en el CRM, el Guardián y la Ficha Maestra.' 
      });
      setIsSavingContact(false);
    } catch (err: any) {
      console.error("Error al guardar ficha:", err);
      toast({ variant: 'destructive', title: 'Error al Guardar', description: err.message });
      setIsSavingContact(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-100px)] w-full overflow-hidden rounded-xl border bg-white shadow-lg">
      <div className="flex w-1/4 flex-col border-r bg-slate-50 min-w-[280px]">
        <div className="p-4 space-y-4 shrink-0">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-slate-800">WhatsApp CRM</h2>
                <div className="flex items-center gap-2 bg-slate-200/50 p-1 px-3 rounded-full border border-slate-300">
                    <Label htmlFor="guardian-global" className="text-[9px] font-black uppercase text-slate-500 cursor-pointer">Guardián</Label>
                    <Switch 
                        id="guardian-global" 
                        checked={isGuardianActive} 
                        onCheckedChange={handleToggleGuardian}
                        className="scale-75 data-[state=checked]:bg-primary"
                    />
                </div>
            </div>
            <div className="flex gap-2">
                <Dialog open={isNewChatOpen} onOpenChange={setIsNewChatOpen}>
                <DialogTrigger asChild>
                    <Button size="sm" className="h-8 gap-1 flex-1">
                    <Plus className="h-4 w-4" />
                    Nuevo Chat
                    </Button>
                </DialogTrigger>
                <DialogContent>
                    <DialogHeader><DialogTitle>Iniciar Nueva Conversación</DialogTitle></DialogHeader>
                    <div className="space-y-4 py-4">
                    <div className="space-y-2"><Label>Número de Teléfono</Label><Input placeholder="Ej: 56912345678" value={newChatPhone} onChange={(e) => setNewChatPhone(e.target.value)} /></div>
                    <div className="space-y-2"><Label>Mensaje Inicial</Label><Input placeholder="Hola, te escribo de YoTeSalvo..." value={newChatMessage} onChange={(e) => setNewChatMessage(e.target.value)} /></div>
                    </div>
                    <DialogFooter><Button variant="outline" onClick={() => setIsNewChatOpen(false)}>Cancelar</Button><Button onClick={handleStartNewChat} disabled={!newChatPhone || !newChatMessage}>Enviar</Button></DialogFooter>
                </DialogContent>
                </Dialog>
                <Dialog open={isNewClientOpen} onOpenChange={setIsNewClientOpen}>
                    <DialogTrigger asChild><Button size="sm" variant="outline" className="h-8 gap-1 flex-1 border-primary/30 text-primary"><UserPlus className="h-4 w-4" />Cliente</Button></DialogTrigger>
                    <DialogContent>
                        <DialogHeader><DialogTitle>Ficha Maestra de Cliente</DialogTitle></DialogHeader>
                        <div className="space-y-4 py-4">
                            <div className="space-y-2"><Label>Nombre Completo</Label><Input placeholder="JUAN PEREZ" className="uppercase" value={newClientForm.name} onChange={(e) => setNewClientForm({...newClientForm, name: e.target.value})} /></div>
                            <div className="space-y-2"><Label>Teléfono</Label><div className="flex items-center gap-2"><Badge variant="secondary" className="h-10 px-3">+56</Badge><Input placeholder="912345678" value={newClientForm.phone} onChange={(e) => setNewClientForm({...newClientForm, phone: e.target.value})} /></div></div>
                        </div>
                        <DialogFooter><Button variant="outline" onClick={() => setIsNewClientOpen(false)}>Cancelar</Button><Button onClick={handleCreateNewClient} disabled={isSavingNewClient || !newClientForm.name || !newClientForm.phone}>{isSavingNewClient ? <Loader2 className="animate-spin h-4 w-4" /> : 'Guardar'}</Button></DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
          </div>
          <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input placeholder="Buscar chat..." className="pl-9 bg-white" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} /></div>
        </div>
        <Separator />
        <ScrollArea className="flex-1">
          <div className="flex flex-col">
            {chatList.map((chat: any) => {
              const contact = contacts[chat.chatId];
              const isSelected = selectedChatId === chat.chatId;
              return (
                <div key={chat.chatId} onClick={() => setSelectedChatId(chat.chatId)} className={cn("cursor-pointer p-4 transition-colors hover:bg-slate-100 border-b", isSelected && "bg-white border-l-4 border-l-primary shadow-sm")}>
                  <div className="flex justify-between items-start mb-1"><span className={cn("truncate font-bold text-sm", isSelected ? "text-primary" : "text-slate-700")}>{contact?.name || chat.chatId}</span><span className="text-[10px] text-slate-400 whitespace-nowrap ml-2">{format(chat.timestamp * 1000, 'HH:mm')}</span></div>
                  <div className="flex items-center gap-1">{chat.fromMe && <CheckCheck className="h-3 w-3 text-blue-500" />}<p className="truncate text-xs text-slate-500 italic">{chat.lastBody}</p></div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </div>

      <div className="flex flex-1 flex-col bg-[#efeae2] relative min-w-0">
        {selectedChatId ? (
          <>
            <div className="flex items-center justify-between bg-white/80 p-4 backdrop-blur-sm border-b z-10 shrink-0">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-slate-200 flex items-center justify-center"><User className="h-6 w-6 text-slate-500" /></div>
                <div>
                    <div className="flex items-center gap-2">
                        <h3 className="font-bold text-slate-800 uppercase">{contacts[selectedChatId]?.name || selectedChatId}</h3>
                        {isCurrentClientVip && (
                            <Badge variant="secondary" className="bg-emerald-100 text-emerald-700 border-emerald-200 gap-1 text-[9px] font-black h-5 py-0 px-2 uppercase tracking-tighter">
                                <Star className="h-2.5 w-2.5 fill-current" /> Enlazado
                            </Badge>
                        )}
                    </div>
                    {contacts[selectedChatId]?.isTyping && <p className="text-[11px] text-green-500 italic animate-pulse font-medium">escribiendo...</p>}
                </div>
              </div>
              
              {/* --- PANEL DE CONTROL IA --- */}
              <div className="flex items-center gap-4 bg-slate-100 p-1.5 px-4 rounded-full border shadow-sm">
                <div className="flex items-center gap-2 border-r pr-4 border-slate-300">
                    <Button 
                        size="sm" 
                        variant={isCurrentClientVip ? "outline" : "ghost"} 
                        className={cn(
                            "h-7 text-[10px] font-black uppercase gap-1.5", 
                            isCurrentClientVip ? "bg-emerald-50 text-emerald-600 border-emerald-200 cursor-default hover:bg-emerald-50" : "text-primary hover:bg-white"
                        )}
                        onClick={isCurrentClientVip ? undefined : registrarClienteVIP}
                        disabled={isVipLoading}
                    >
                        {isVipLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : isCurrentClientVip ? <Shield className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                        {isCurrentClientVip ? 'Pase VIP Activo' : 'Crear Pase VIP'}
                    </Button>
                </div>
                <div className="flex items-center gap-3">
                    <div className="flex flex-col items-end">
                        <Label htmlFor="human-mode" className="text-[9px] font-black uppercase text-slate-500 leading-none">Modo Humano</Label>
                        <span className="text-[8px] text-muted-foreground uppercase tracking-tighter">Silenciar IA</span>
                    </div>
                    <Switch 
                        id="human-mode"
                        checked={isHumanMode}
                        onCheckedChange={handleToggleHumanMode}
                        className="data-[state=checked]:bg-destructive"
                    />
                    <Headset className={cn("h-4 w-4 transition-colors", isHumanMode ? "text-destructive" : "text-slate-300")} />
                </div>
              </div>
            </div>

            <ScrollArea className="flex-1 p-4">
              <div className="flex flex-col gap-3 min-h-full">
                {activeChatMessages.map((msg) => (
                  <div key={msg.id} className={cn("group flex flex-col max-w-[75%] rounded-lg px-3 py-2 text-sm shadow-sm relative", msg.fromMe ? "ml-auto bg-[#d9fdd3] text-slate-800 rounded-tr-none" : "mr-auto bg-white text-slate-800 rounded-tl-none")}>
                    {!msg.fromMe && (<button onClick={() => setReplyingTo({ messageId: msg.messageId || msg.id, body: msg.body })} className="absolute -right-8 top-1/2 -translate-y-1/2 p-1.5 bg-white rounded-full shadow-md opacity-0 group-hover:opacity-100 transition-opacity text-slate-400 hover:text-primary z-20" title="Responder"><CornerUpLeft className="h-4 w-4" /></button>)}
                    {msg.quotedBody && (<div className={cn("mb-1.5 p-2 rounded border-l-4 bg-black/5 text-[11px] line-clamp-2 italic", msg.fromMe ? "border-green-500" : "border-primary")}><p className="font-bold uppercase text-[9px] mb-0.5 opacity-60">En respuesta a:</p>{msg.quotedBody}</div>)}
                    {msg.mediaUrl && (<div className="mb-2 rounded overflow-hidden border bg-black/5">{msg.type === 'imageMessage' ? (<a href={msg.mediaUrl} target="_blank" rel="noreferrer"><img src={msg.mediaUrl} alt="WhatsApp Media" className="max-w-full h-auto rounded cursor-pointer hover:opacity-90 transition-opacity" /></a>) : (<a href={msg.mediaUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 p-3 hover:bg-black/10 transition-colors"><FileIcon className="h-8 w-8 text-primary" /><div className="flex flex-col overflow-hidden"><span className="text-[10px] font-bold uppercase truncate">Documento</span><span className="text-[9px] opacity-60 truncate">Ver archivo</span></div></a>)}</div>)}
                    <p className="whitespace-pre-wrap">{msg.body}</p>
                    <span className="mt-1 self-end text-[10px] text-slate-500 flex items-center gap-1 opacity-80">{format(msg.timestamp * 1000, 'HH:mm')}{msg.fromMe && (<span className="flex items-center">{(!msg.ack || msg.ack === 0) && <Clock className="h-3.5 w-3.5 text-slate-400" />}{msg.ack === 1 && <Check className="h-3.5 w-3.5 text-slate-400" />}{msg.ack === 2 && <CheckCheck className="h-3.5 w-3.5 text-slate-400" />}{msg.ack >= 3 && <CheckCheck className="h-3.5 w-3.5 text-blue-500" />}</span>)}</span>
                  </div>
                ))}
                <div ref={messagesEndRef} className="h-4 shrink-0" />
              </div>
            </ScrollArea>

            <div className="bg-white p-4 border-t space-y-3 shadow-lg shrink-0">
              {replyingTo && (<div className="bg-slate-50 border-l-4 border-primary p-2 rounded-r-md flex justify-between items-start animate-in slide-in-from-bottom-2"><div className="flex-1 min-w-0"><p className="text-[10px] font-bold text-primary uppercase mb-0.5">Respondiendo a:</p><p className="text-xs text-slate-600 truncate italic">{replyingTo.body}</p></div><button onClick={() => setReplyingTo(null)} className="text-slate-400 hover:text-destructive p-0.5"><X className="h-4 w-4" /></button></div>)}
              {attachedFile && (<div className="bg-slate-50 border-l-4 border-blue-500 p-3 rounded-r-md flex justify-between items-center animate-in zoom-in-95 duration-200"><div className="flex items-center gap-3 overflow-hidden">{filePreview ? (<div className="relative h-12 w-12 rounded border overflow-hidden shrink-0"><img src={filePreview} alt="Preview" className="h-full w-full object-cover" /></div>) : (<div className="h-12 w-12 rounded border bg-white flex items-center justify-center shrink-0"><FileIcon className="h-6 w-6 text-blue-500" /></div>)}<div className="min-w-0"><p className="text-[10px] font-bold text-blue-500 uppercase mb-0.5">Adjunto:</p><p className="text-xs text-slate-600 truncate font-medium">{attachedFile.name}</p></div></div><Button variant="ghost" size="icon" className="h-8 w-8 text-slate-400 hover:text-destructive" onClick={handleRemoveAttachment}><X className="h-4 w-4" /></Button></div>)}
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-1"><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => applyFormat('*')} title="Negrita"><Bold className="h-4 w-4" /></Button><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => applyFormat('_')} title="Cursiva"><Italic className="h-4 w-4" /></Button><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => applyFormat('~')} title="Tachado"><Strikethrough className="h-4 w-4" /></Button><Separator orientation="vertical" className="h-4 mx-1" /><Popover><PopoverTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" title="Emojis"><Smile className="h-4 w-4" /></Button></PopoverTrigger><PopoverContent className="w-auto p-0 border-0" side="top" align="start"><EmojiPicker onEmojiClick={onEmojiClick} /></PopoverContent></Popover><Separator orientation="vertical" className="h-4 mx-1" /><Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => fileInputRef.current?.click()} title="Adjuntar"><Paperclip className="h-4 w-4" /></Button><input type="file" ref={fileInputRef} onChange={handleFileSelect} className="hidden" /></div>
                <div className="flex items-center gap-2"><Zap className="h-3.5 w-3.5 text-amber-500 animate-pulse" /><Select onValueChange={handleQuickResponseSelect}><SelectTrigger className="h-8 w-48 text-[10px] uppercase font-bold bg-amber-50 border-amber-200 text-amber-700"><SelectValue placeholder="Respuestas Rápidas" /></SelectTrigger><SelectContent>{quickResponses.map((qr) => (<SelectItem key={qr.id} value={qr.id} className="text-xs uppercase font-medium">{qr.titulo}</SelectItem>))}</SelectContent></Select></div>
              </div>
              <div className="flex gap-2">
                <textarea ref={inputRef} placeholder={replyingTo ? "Respuesta..." : "Mensaje..."} className="flex-1 min-h-[44px] max-h-[150px] p-3 rounded-md border border-slate-200 focus:outline-none focus:ring-2 focus:ring-primary/20 bg-white resize-none text-sm normal-case placeholder:normal-case" value={outboundText} onChange={(e) => setOutboundText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } }} onPaste={handlePaste} disabled={isSending || isUploading} />
                <Button size="icon" className="h-11 w-11 shrink-0" onClick={handleSendMessage} disabled={(!outboundText.trim() && !attachedFile) || isSending || isUploading}>{isSending || isUploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}</Button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center text-slate-400"><MessageSquare className="mb-4 h-16 w-16 opacity-20" /><p>Selecciona una conversación</p></div>
        )}
      </div>

      {/* --- PANEL DERECHO: FICHA CLIENTE (Sincronizada con Directorio) --- */}
      <div className={cn("w-1/4 flex flex-col border-l bg-slate-50 transition-all min-w-[280px]", !selectedChatId && "hidden")}>
        <div className="p-4 border-b bg-white shrink-0">
          <h2 className="text-lg font-bold flex items-center gap-2 text-slate-800">
            <User className="h-5 w-5 text-primary" />
            Ficha Cliente
          </h2>
        </div>
        <ScrollArea className="flex-1 p-6">
          <div className="space-y-6">
            <div className="space-y-2">
              <Label className="text-[10px] uppercase text-slate-500 font-bold ml-1">Nombre Completo</Label>
              <Input 
                placeholder="JUAN PEREZ" 
                className="bg-white font-bold uppercase" 
                value={contactForm.name || ''} 
                onChange={(e) => setContactForm({...contactForm, name: e.target.value.toUpperCase()})} 
              />
            </div>
            <div className="space-y-2">
              <Label className="text-[10px] uppercase text-slate-500 font-bold ml-1">Teléfono Real</Label>
              <Input 
                placeholder="Ej: 56912345678" 
                className="bg-white font-mono" 
                value={contactForm.phone || ''} 
                onChange={(e) => setContactForm({...contactForm, phone: e.target.value})} 
              />
            </div>
            <div className="space-y-2">
              <Label className="text-[10px] uppercase text-slate-500 font-bold ml-1">Correo Electrónico</Label>
              <Input 
                placeholder="cliente@ejemplo.com" 
                className="bg-white lowercase" 
                value={contactForm.email || ''} 
                onChange={(e) => setContactForm({...contactForm, email: e.target.value.toLowerCase()})} 
              />
            </div>
            <Separator />
            <div className="p-4 bg-blue-50 rounded-lg border border-blue-100">
              <h4 className="text-[10px] font-black text-blue-700 flex items-center gap-1 mb-2 uppercase tracking-widest">
                <Clock className="h-3 w-3" />
                ID de Chat (LID)
              </h4>
              <p className="text-[10px] text-blue-600 font-mono break-all leading-tight">
                {selectedChatId}
              </p>
            </div>
          </div>
        </ScrollArea>
        <div className="p-4 bg-white border-t mt-auto shrink-0">
          <Button 
            className="w-full h-12 text-base font-bold shadow-md gap-2" 
            onClick={handleSaveContact} 
            disabled={isSavingContact || !contactForm.name || !contactForm.phone}
          >
            {isSavingContact ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Sincronizar Ficha
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function WhatsAppCRMPage() {
  return (
    <Suspense fallback={<div className="flex h-full w-full items-center justify-center bg-white"><Loader2 className="h-10 w-10 animate-spin text-primary" /></div>}>
        <ChatPageContent />
    </Suspense>
  );
}
