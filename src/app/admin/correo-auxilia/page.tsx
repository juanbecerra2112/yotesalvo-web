'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, doc } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Mail, Loader2, Send, Sparkles, LogIn, LogOut, RefreshCw, Inbox, Search, AlertCircle, FileText, Trash2, ChevronLeft, ChevronRight, Paperclip, CornerDownRight, Users, Check, Plus, Folder, Tag, X, Reply } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { format, isToday } from 'date-fns';
import { es } from 'date-fns/locale';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { useRouter, useSearchParams } from 'next/navigation';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from '@/components/ui/badge';
import type { Service } from '@/lib/types';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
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
import { handoffState } from '@/lib/handoff';
import { getGoogleAuthUrl, exchangeCodeForTokens, getGmailAccessToken, disconnectGmail } from '@/services/gmail-auth';
import { getGmailLabels, ensureGmailLabel, modifyGmailMessageLabels, sendGmailMessage } from '@/services/gmail';

// Importación dinámica de ReactQuill para evitar errores de SSR
const ReactQuill = dynamic(() => import('react-quill-new'), { ssr: false });
import 'react-quill-new/dist/quill.snow.css';

interface DecodedEmail {
  id: string;
  threadId: string;
  from: string;
  to: string;
  cc: string;
  subject: string;
  date: string;
  snippet: string;
  body: string;
  messageId: string;
  references?: string;
  labelIds: string[];
}

/**
 * Función para limpiar el HTML del correo y extraer texto útil para la IA.
 */
function cleanEmailText(subject: string, from: string, date: string, htmlBody: string): string {
    // Header informativo
    let text = `ASUNTO: ${subject}\nDE: ${from}\nFECHA: ${date}\n\nCONTENIDO DEL CORREO:\n`;
    
    // Procesar saltos de línea del HTML antes de limpiar tags
    let body = htmlBody.replace(/<br\s*\/?>/gi, '\n');
    body = body.replace(/<\/p>/gi, '\n');
    body = body.replace(/<\/div>/gi, '\n');
    body = body.replace(/<\/tr>/gi, '\n');
    
    // Eliminar etiquetas restantes
    body = body.replace(/<[^>]*>?/gm, '');
    
    // Decodificar entidades comunes
    body = body.replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&');

    // Listado de marcadores para cortar firmas y avisos legales (Limpieza)
    const markers = [
        "NOTA DE CONFIDENCIALIDAD:",
        "Nota de confidencialidad",
        "Quedamos atentos",
        "Quedo atento",
        "Cordialmente",
        "Saludos cordiales",
        "Atentamente",
        "Atentamente,",
        "Consulte nuestra política",
        "--", // Separador de firma estándar
    ];

    let cutIndex = body.length;
    for (const marker of markers) {
        const index = body.indexOf(marker);
        if (index !== -1 && index < cutIndex) {
            cutIndex = index;
        }
    }
    
    body = body.substring(0, cutIndex).trim();

    return text + body;
}

export default function CorreoAuxiliaPage() {
    const { toast } = useToast();
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user: adminUser } = useUser();
    const firestore = useFirestore();

    const [accessToken, setAccessToken] = useState<string | null>(null);
    const [emails, setEmails] = useState<DecodedEmail[]>([]);
    const [selectedEmail, setSelectedEmail] = useState<DecodedEmail | null>(null);
    const [selectedEmailDetail, setSelectedEmailDetail] = useState<DecodedEmail | null>(null);
    const [isLoadingList, setIsLoadingList] = useState(false);
    const [isLoadingDetail, setIsLoadingDetail] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [currentFolder, setCurrentFolder] = useState('INBOX');
    const [searchQuery, setSearchQuery] = useState('');
    const [processedMessageIds, setProcessedMessageIds] = useState<Set<string>>(new Set());
    const [reviewedMessageIds, setReviewedMessageIds] = useState<Set<string>>(new Set());
    const [labels, setLabels] = useState<any[]>([]);

    // Compose/Reply State
    const [isComposeOpen, setIsComposeOpen] = useState(false);
    const [isReplying, setIsReplying] = useState(false);
    const [composeData, setComposeData] = useState({ to: '', cc: '', bcc: '', subject: '', body: '' });
    const [composeAttachments, setComposeAttachments] = useState<File[]>([]);
    const [isSending, setIsSending] = useState(false);

    const [isReprocessDialogOpen, setIsReprocessDialogOpen] = useState(false);
    const [isProcessingAI, setIsProcessingAI] = useState(false);

    // Sync processed IDs from Firestore services
    const servicesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'services'), where('gmailMessageId', '!=', null)) : null, [firestore]);
    const { data: allServices } = useCollection<Service & { gmailMessageId?: string }>(servicesQuery);
    
    useEffect(() => {
        if (allServices) {
          const ids = new Set<string>();
          allServices.forEach(service => { if (service.gmailMessageId) ids.add(service.gmailMessageId); });
          setProcessedMessageIds(ids);
        }
    }, [allServices]);

    // Mapeo dinámico de IDs de etiquetas para validaciones
    const processedLabelId = useMemo(() => labels.find(l => l.name === 'PROCESADO_AUXILIA')?.id, [labels]);
    const reviewedLabelId = useMemo(() => labels.find(l => l.name === 'REVISADO_AUXILIA')?.id, [labels]);

    const loadLabels = useCallback(async () => {
        const res = await getGmailLabels();
        if (res.success) {
            setLabels(res.labels || []);
        }
    }, []);

    const loadPersistedToken = useCallback(async () => {
        try {
            const token = await getGmailAccessToken();
            if (token) {
                setAccessToken(token);
                await loadLabels();
            }
        } catch (e) {
            console.error("Error al cargar token de Gmail:", e);
        }
    }, [loadLabels]);

    useEffect(() => {
        const code = searchParams?.get('code');
        if (code) {
            const processCode = async () => {
                setIsLoadingList(true);
                try {
                    const res = await exchangeCodeForTokens(code);
                    if (!res.success) throw new Error(res.error || "Fallo desconocido en el intercambio de tokens.");
                    toast({ title: 'Cuenta Vinculada', description: 'Gmail sincronizado correctamente.' });
                    router.replace('/admin/correo-auxilia');
                    await loadPersistedToken();
                } catch (e: any) {
                    setError(e.message);
                } finally {
                    setIsLoadingList(false);
                }
            };
            processCode();
        } else {
            loadPersistedToken();
        }
    }, [searchParams, router, loadPersistedToken, toast]);

    const fetchEmailList = useCallback(async (token: string, folder: string, customQuery: string, isSilent = false) => {
        if (!isSilent) setIsLoadingList(true);
        try {
            const queryParts = [];
            if (customQuery?.trim()) {
                queryParts.push(`(${customQuery.trim()})`);
            } else {
                queryParts.push(`label:${folder.toLowerCase()}`);
            }
            
            const finalQuery = queryParts.join(' ');
            let url = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=20&q=${encodeURIComponent(finalQuery)}`;

            const res = await fetch(url, { headers: { 'Authorization': `Bearer ${token}` } });
            if (res.status === 401) {
                const newToken = await getGmailAccessToken();
                if (newToken) {
                    setAccessToken(newToken);
                    return fetchEmailList(newToken, folder, customQuery, isSilent);
                }
                throw new Error("Sesión expirada.");
            }
            
            const data = await res.json();
            const messageIds = data?.messages?.map((msg: any) => msg.id) || [];
            
            const decodedEmails = [];
            for (const id of messageIds) {
                const msgRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID&metadataHeaders=References`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (msgRes.ok) {
                    const msg = await msgRes.json();
                    const getHeader = (name: string) => msg?.payload?.headers?.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
                    decodedEmails.push({
                        id: msg.id, 
                        threadId: msg.threadId, 
                        from: getHeader('From'), 
                        to: getHeader('To'), 
                        cc: getHeader('Cc'),
                        subject: getHeader('Subject'), 
                        date: getHeader('Date'), 
                        snippet: msg.snippet || '', 
                        body: '',
                        messageId: getHeader('Message-ID'), 
                        references: getHeader('References'), 
                        labelIds: msg.labelIds || [],
                    });
                }
            }

            setEmails(decodedEmails);
            if (decodedEmails.length > 0 && !selectedEmail) setSelectedEmail(decodedEmails[0]);
        } catch (e: any) {
            setError(e.message);
        } finally {
            setIsLoadingList(false);
        }
    }, [selectedEmail]);

    const fetchEmailDetail = useCallback(async (messageId: string) => {
        if (!accessToken) return;
        setIsLoadingDetail(true);
        try {
            const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`, {
                headers: { 'Authorization': `Bearer ${accessToken}` }
            });
            const fullMessage = await res.json();

            const decodeBase64 = (data: string) => {
                try {
                    const byteString = atob(data.replace(/-/g, '+').replace(/_/g, '/'));
                    return new TextDecoder('utf-8').decode(new Uint8Array(byteString.split('').map(c => c.charCodeAt(0))));
                } catch (e) { return "Error decodificando."; }
            };
            
            const getEmailBody = (message: any): string => {
                const findBody = (parts: any[]): string | undefined => {
                    if (!parts || !Array.isArray(parts)) return undefined;
                    for (const part of parts) {
                        if (part.mimeType === 'text/html' && part.body?.data) return part.body.data;
                        if (part.parts) { const b = findBody(part.parts); if (b) return b; }
                    }
                };
                const encoded = message?.payload?.parts ? findBody(message.payload.parts) : message?.payload?.body?.data;
                return encoded ? decodeBase64(encoded).replace(/<img[^>]*src=["']cid:[^"']*["'][^>]*>/gi, '') : "Sin contenido.";
            };

            const getHeader = (name: string) => fullMessage?.payload?.headers?.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

            setSelectedEmailDetail({
                id: fullMessage.id, 
                threadId: fullMessage.threadId, 
                from: getHeader('From'), 
                to: getHeader('To'), 
                cc: getHeader('Cc'),
                subject: getHeader('Subject'), 
                date: getHeader('Date'), 
                snippet: fullMessage.snippet || '', 
                body: getEmailBody(fullMessage),
                messageId: getHeader('Message-ID'), 
                references: getHeader('References'), 
                labelIds: fullMessage.labelIds || [],
            });
        } catch (e: any) {
            toast({ variant: 'destructive', title: "Error", description: e.message });
        } finally {
            setIsLoadingDetail(false);
        }
    }, [accessToken, toast]);

    useEffect(() => {
        if (selectedEmail?.id) fetchEmailDetail(selectedEmail.id);
    }, [selectedEmail, fetchEmailDetail]);

    useEffect(() => {
        if (accessToken) fetchEmailList(accessToken, currentFolder, searchQuery);
    }, [accessToken, currentFolder]);

    const handleMarkAsReviewed = async () => {
        if (!selectedEmailDetail) return;
        const labelId = await ensureGmailLabel('REVISADO_AUXILIA');
        if (labelId) {
            const res = await modifyGmailMessageLabels(selectedEmailDetail.id, [labelId], ['UNREAD']);
            if (res.success) {
                setReviewedMessageIds(prev => new Set(prev).add(selectedEmailDetail.id));
                toast({ title: 'Marcado como Revisado' });
            }
        }
    };

    const handleGenerateExpediente = async () => {
        if (!selectedEmailDetail) return;
        if (processedMessageIds.has(selectedEmailDetail.id)) {
            setIsReprocessDialogOpen(true);
        } else {
            proceedWithGeneration();
        }
    };

    /**
     * Lógica de generación de expediente optimizada: Extracción de texto y limpieza.
     */
    const proceedWithGeneration = async () => {
        if (!selectedEmailDetail) return;
        setIsProcessingAI(true);
        try {
            // 1. Limpieza y extracción del texto del correo
            const cleanedText = cleanEmailText(
                selectedEmailDetail.subject,
                selectedEmailDetail.from,
                selectedEmailDetail.date,
                selectedEmailDetail.body
            );

            // 2. Almacenamiento en el estado de handoff (como texto)
            handoffState.emailText = cleanedText;
            localStorage.setItem('aiExpedienteGmailId', selectedEmailDetail.id);
            
            // 3. Etiquetado automático PROCESADO en Gmail
            const labelId = await ensureGmailLabel('PROCESADO_AUXILIA');
            if (labelId) {
                await modifyGmailMessageLabels(selectedEmailDetail.id, [labelId], ['UNREAD']);
            }

            // 4. Redirección al formulario de creación
            router.push('/admin/services/new');
        } catch (error: any) {
            toast({ variant: "destructive", title: "Error", description: "No se pudo procesar el contenido del correo." });
        } finally {
            setIsProcessingAI(false);
        }
    };

    const handleSendEmail = async () => {
        setIsSending(true);
        try {
            const attachments = await Promise.all(composeAttachments.map(async file => {
                const buffer = await file.arrayBuffer();
                return {
                    name: file.name,
                    content: Buffer.from(buffer).toString('base64'),
                    type: file.type
                };
            }));

            const res = await sendGmailMessage({
                ...composeData,
                attachments,
                threadId: isReplying ? selectedEmailDetail?.threadId : undefined,
                inReplyTo: isReplying ? selectedEmailDetail?.messageId : undefined,
                references: isReplying ? selectedEmailDetail?.references : undefined,
            });

            if (res.success) {
                toast({ title: 'Correo Enviado' });
                setIsComposeOpen(false);
                resetCompose();
            } else {
                throw new Error(res.error || "Fallo al enviar.");
            }
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        } finally {
            setIsSending(false);
        }
    };

    const resetCompose = () => {
        setComposeData({ to: '', cc: '', bcc: '', subject: '', body: '' });
        setComposeAttachments([]);
        setIsReplying(false);
    };

    const handleReply = () => {
        if (!selectedEmailDetail) return;
        const fromMatch = selectedEmailDetail.from.match(/<(.+)>/);
        const fromEmail = fromMatch ? fromMatch[1] : selectedEmailDetail.from;
        
        setIsReplying(true);
        setComposeData({
            to: fromEmail,
            cc: selectedEmailDetail.cc || '',
            bcc: '',
            subject: selectedEmailDetail.subject.startsWith('Re:') ? selectedEmailDetail.subject : `Re: ${selectedEmailDetail.subject}`,
            body: `<br><br>---<br>Respuesta a: ${selectedEmailDetail.from}<br>${selectedEmailDetail.body}`
        });
        setIsComposeOpen(true);
    };

    // Separación de etiquetas del sistema vs usuario
    const systemLabels = labels.filter(l => l.type === 'system');
    const userLabels = labels.filter(l => l.type === 'user');

    // Validación de procesamiento actual
    const isCurrentProcessed = useMemo(() => {
        if (!selectedEmailDetail) return false;
        return processedMessageIds.has(selectedEmailDetail.id) || (processedLabelId && selectedEmailDetail.labelIds.includes(processedLabelId));
    }, [selectedEmailDetail, processedMessageIds, processedLabelId]);

    if (!accessToken) {
        return (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                 <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight"><Mail /> Correo Auxilia</h1>
                 <p className="mt-2 mb-6 text-muted-foreground">Sesión Administrativa: <span className="font-bold text-primary">{adminUser?.email}</span></p>
                <Card className="w-full max-w-sm">
                    <CardHeader><CardTitle>Conectar Gmail Auxilia</CardTitle><CardDescription>Conecta la cuenta operativa sin cerrar tu sesión actual.</CardDescription></CardHeader>
                    <CardContent>
                        {error && <Alert variant="destructive" className="mb-4"><AlertCircle className="h-4 w-4" /><AlertDescription>{error}</AlertDescription></Alert>}
                        <Button className="w-full" onClick={() => getGoogleAuthUrl().then(res => { if(res.url) window.location.href = res.url; })}>
                            Vincular agendamiento.auxilia@yotesalvo.cl
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    return (
        <div className="flex h-full flex-col overflow-hidden bg-background">
             <header className="flex items-center justify-between border-b px-6 py-3 shrink-0">
                <div className="flex items-center gap-4">
                    <h1 className="flex items-center gap-2 text-xl font-bold"><Mail className="text-primary" /> Gmail Auxilia</h1>
                    <Badge variant="secondary" className="font-normal">agendamiento.auxilia@yotesalvo.cl</Badge>
                </div>
                <div className="flex items-center gap-2">
                    <Button onClick={() => { resetCompose(); setIsComposeOpen(true); }}><Plus className="mr-2 h-4 w-4" /> Redactar</Button>
                    <Button variant="outline" size="icon" onClick={() => fetchEmailList(accessToken, currentFolder, searchQuery)} disabled={isLoadingList}><RefreshCw className={cn("h-4 w-4", isLoadingList && "animate-spin")} /></Button>
                    <Button variant="ghost" size="icon" onClick={() => disconnectGmail().then(() => window.location.reload())}><LogOut className="h-4 w-4" /></Button>
                </div>
            </header>

            <div className="flex flex-1 min-h-0 overflow-hidden">
                {/* SIDEBAR DINAMICO */}
                <div className="w-[240px] border-r bg-muted/20 p-4 space-y-6 overflow-y-auto shrink-0">
                    <div className="space-y-1">
                        <Label className="text-[10px] uppercase text-muted-foreground px-2">Sistema</Label>
                        {['INBOX', 'SENT', 'DRAFT', 'TRASH', 'SPAM'].map(sys => {
                            const label = systemLabels.find(l => l.id === sys);
                            return (
                                <Button 
                                    key={sys} 
                                    variant={currentFolder === sys ? 'secondary' : 'ghost'} 
                                    className="w-full justify-start h-9" 
                                    onClick={() => setCurrentFolder(sys)}
                                >
                                    <Folder className="mr-3 h-4 w-4 opacity-70" /> {sys === 'INBOX' ? 'Recibidos' : sys === 'SENT' ? 'Enviados' : sys}
                                </Button>
                            )
                        })}
                    </div>
                    
                    <div className="space-y-1">
                        <Label className="text-[10px] uppercase text-muted-foreground px-2">Mis Etiquetas</Label>
                        {userLabels.map(l => (
                            <Button 
                                key={l.id} 
                                variant={currentFolder === l.id ? 'secondary' : 'ghost'} 
                                className="w-full justify-start h-9 text-xs" 
                                onClick={() => setCurrentFolder(l.id)}
                            >
                                <Tag className="mr-3 h-3 w-3 opacity-70" /> {l.name}
                            </Button>
                        ))}
                    </div>
                </div>
                
                {/* LISTA DE CORREOS */}
                 <div className="w-[380px] flex flex-col min-h-0 border-r shrink-0">
                    <div className="p-3 border-b shrink-0">
                        <div className="relative">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input placeholder="Buscar..." className="pl-8 h-9" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') fetchEmailList(accessToken, currentFolder, searchQuery); }} />
                        </div>
                    </div>
                    <ScrollArea className="flex-1">
                        {isLoadingList && emails.length === 0 ? <div className="p-4 space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div> :
                            emails.length > 0 ? emails.map(email => {
                                const isProcessed = processedMessageIds.has(email.id) || (processedLabelId && email.labelIds.includes(processedLabelId));
                                const isReviewed = reviewedMessageIds.has(email.id) || (reviewedLabelId && email.labelIds.includes(reviewedLabelId));
                                const isUnread = email.labelIds?.includes('UNREAD');
                                return (
                                    <div 
                                        key={email.id} 
                                        className={cn(
                                            "cursor-pointer border-b p-4 hover:bg-muted/50 transition-colors", 
                                            selectedEmail?.id === email.id && "bg-muted",
                                            isUnread && "bg-primary/5 border-l-4 border-l-primary"
                                        )} 
                                        onClick={() => setSelectedEmail(email)}
                                    >
                                        <div className="flex justify-between items-center mb-1">
                                            <p className={cn("truncate text-sm", isUnread ? "font-bold text-primary" : "font-semibold")}>{(email.from || '---').split('<')[0].replace(/"/g, '').trim()}</p>
                                            <p className="text-[10px] text-muted-foreground">{email.date ? format(new Date(email.date), "d MMM", { locale: es }) : ''}</p>
                                        </div>
                                        <p className={cn("truncate text-sm mb-1", isUnread && "font-medium")}>{email.subject || '(Sin Asunto)'}</p>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            {isProcessed && <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200 text-[9px] h-4">PROCESADO</Badge>}
                                            {isReviewed && <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-[9px] h-4">REVISADO</Badge>}
                                            <p className="truncate text-[11px] text-muted-foreground">{email.snippet}</p>
                                        </div>
                                    </div>
                                )
                            }) : <p className="p-8 text-center text-sm text-muted-foreground italic">No hay mensajes en esta carpeta.</p>
                        }
                    </ScrollArea>
                </div>

                {/* DETALLE DEL CORREO */}
                <div className="flex-1 flex flex-col bg-muted/5 min-h-0">
                    {isLoadingDetail ? <div className="flex-1 p-4"><Card className="h-full p-8"><div className="space-y-4"><Skeleton className="h-8 w-3/4" /><Skeleton className="h-4 w-1/4" /><Separator /><Skeleton className="h-[400px] w-full" /></div></Card></div> : selectedEmailDetail ? (
                        <div className="flex flex-1 flex-col min-h-0 p-4">
                            <Card className="flex flex-1 flex-col min-h-0 shadow-sm overflow-hidden">
                                <CardHeader className="border-b p-6 space-y-4 shrink-0">
                                    <div className="flex items-start justify-between">
                                        <div className="space-y-1">
                                            <CardTitle className="text-xl">{selectedEmailDetail.subject || 'Sin Asunto'}</CardTitle>
                                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                                <span className="font-semibold text-foreground">{selectedEmailDetail.from}</span>
                                                <span>&bull;</span>
                                                <span>Para: {selectedEmailDetail.to}</span>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <Button size="sm" variant="outline" onClick={handleReply}><Reply className="mr-2 h-4 w-4" /> Responder</Button>
                                            <Button size="sm" variant="secondary" onClick={handleMarkAsReviewed}><Check className="mr-2 h-4 w-4" /> Revisado</Button>
                                            <Button 
                                                size="sm" 
                                                onClick={handleGenerateExpediente} 
                                                disabled={isProcessingAI || !!isCurrentProcessed}
                                            >
                                                {isProcessingAI ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />} 
                                                {isCurrentProcessed ? 'Expediente Ya Generado' : 'Generar Expediente'}
                                            </Button>
                                        </div>
                                    </div>
                                </CardHeader>
                                <CardContent className="flex-1 p-0 overflow-hidden bg-white">
                                    <iframe 
                                        key={selectedEmailDetail.id}
                                        id="email-body-iframe" 
                                        srcDoc={selectedEmailDetail.body || ''} 
                                        className="h-full w-full border-0" 
                                    />
                                </CardContent>
                            </Card>
                        </div>
                    ) : <div className="flex-1 flex items-center justify-center text-muted-foreground italic">Selecciona un mensaje para leer.</div>}
                </div>
            </div>

            {/* MODAL REDACTAR / RESPONDER */}
            <Dialog open={isComposeOpen} onOpenChange={setIsComposeOpen}>
                <DialogContent className="max-w-4xl h-[85vh] flex flex-col p-0 overflow-hidden">
                    <DialogHeader className="p-6 border-b">
                        <DialogTitle className="flex items-center gap-2">
                            {isReplying ? <Reply className="h-5 w-5" /> : <Mail className="h-5 w-5" />}
                            {isReplying ? 'Responder Correo' : 'Nuevo Mensaje'}
                        </DialogTitle>
                    </DialogHeader>
                    
                    <div className="flex-1 overflow-y-auto p-6 space-y-4">
                        <div className="grid grid-cols-[80px_1fr] items-center gap-2 border-b pb-2">
                            <Label className="text-muted-foreground">Para:</Label>
                            <Input variant="ghost" className="border-0 shadow-none focus-visible:ring-0" value={composeData.to} onChange={e => setComposeData({...composeData, to: e.target.value})} />
                        </div>
                        <div className="grid grid-cols-[80px_1fr] items-center gap-2 border-b pb-2">
                            <Label className="text-muted-foreground">CC:</Label>
                            <Input variant="ghost" className="border-0 shadow-none focus-visible:ring-0" value={composeData.cc} onChange={e => setComposeData({...composeData, cc: e.target.value})} />
                        </div>
                        <div className="grid grid-cols-[80px_1fr] items-center gap-2 border-b pb-2">
                            <Label className="text-muted-foreground">Asunto:</Label>
                            <Input variant="ghost" className="border-0 shadow-none focus-visible:ring-0 font-semibold" value={composeData.subject} onChange={e => setComposeData({...composeData, subject: e.target.value})} />
                        </div>

                        <div className="min-h-[300px] border rounded-md">
                            <ReactQuill 
                                theme="snow" 
                                value={composeData.body} 
                                onChange={val => setComposeData({...composeData, body: val})}
                                className="h-[250px]"
                                modules={{
                                    toolbar: [
                                        [{ 'header': [1, 2, false] }],
                                        ['bold', 'italic', 'underline', 'strike'],
                                        [{ 'list': 'ordered'}, { 'list': 'bullet' }],
                                        ['link', 'clean']
                                    ]
                                }}
                            />
                        </div>

                        <div className="space-y-2">
                            <Label className="flex items-center gap-2"><Paperclip className="h-4 w-4" /> Adjuntos</Label>
                            <Input type="file" multiple onChange={e => { if(e.target.files) setComposeAttachments(prev => [...prev, ...Array.from(e.target.files!)]) }} />
                            <div className="flex flex-wrap gap-2 mt-2">
                                {composeAttachments.map((f, i) => (
                                    <Badge key={i} variant="secondary" className="gap-2">
                                        {f.name} <X className="h-3 w-3 cursor-pointer" onClick={() => setComposeAttachments(prev => prev.filter((_, idx) => idx !== i))} />
                                    </Badge>
                                ))}
                            </div>
                        </div>
                    </div>

                    <DialogFooter className="p-6 border-t bg-muted/10 shrink-0">
                        <Button variant="outline" onClick={() => setIsComposeOpen(false)}>Cancelar</Button>
                        <Button onClick={handleSendEmail} disabled={isSending || !composeData.to}>
                            {isSending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                            Enviar Correo
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={isReprocessDialogOpen} onOpenChange={setIsReprocessDialogOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader><AlertDialogTitle>¿Reprocesar Correo?</AlertDialogTitle><AlertDialogDescription>Este mensaje ya tiene un expediente asociado. ¿Deseas generar uno nuevo de todas formas?</AlertDialogDescription></AlertDialogHeader>
                    <AlertDialogFooter><AlertDialogCancel>No, cancelar</AlertDialogCancel><AlertDialogAction onClick={proceedWithGeneration}>Sí, generar nuevo</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
