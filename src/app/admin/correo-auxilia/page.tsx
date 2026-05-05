'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, doc } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Mail, Loader2, Send, Sparkles, LogIn, LogOut, RefreshCw, Inbox, Search, AlertCircle, FileText, Trash2, ChevronLeft, ChevronRight, Paperclip, CornerDownRight, Users, Check } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { format, isToday } from 'date-fns';
import { es } from 'date-fns/locale';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import html2canvas from 'html2canvas';
import { useRouter, useSearchParams } from 'next/navigation';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from '@/components/ui/badge';
import type { Service } from '@/lib/types';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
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


interface GmailMessage {
  id: string;
  threadId: string;
  snippet: string;
  labelIds: string[];
  payload: {
    headers: { name: string; value: string }[];
    body: {
      size: number;
      data?: string;
    };
    parts?: {
        mimeType: string;
        body: {
            size: number;
            data?: string;
        }
    }[];
  };
}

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
    const [processedLabelId, setProcessedLabelId] = useState<string | null>(null);
    const [reviewedLabelId, setReviewedLabelId] = useState<string | null>(null);
    const [labels, setLabels] = useState<any[]>([]);
    const [lastUpdate, setLastUpdate] = useState<Date | null>(null);

    const lastEmailIdRef = useRef<string | null>(null);
    const audioRef = useRef<HTMLAudioElement>(null);

    // Pagination state
    const [nextPageToken, setNextPageToken] = useState<string | null>(null);
    const [pageTokenStack, setPageTokenStack] = useState<string[]>(['']);

    // Reply Modal State
    const [isReplyOpen, setIsReplyOpen] = useState(false);
    const [replyMode, setReplyMode] = useState<'reply' | 'reply-all'>('reply');
    const [replyTo, setReplyTo] = useState('');
    const [replyCc, setReplyCc] = useState('');
    const [replyBcc, setReplyBcc] = useState('');
    const [replyBody, setReplyBody] = useState('');
    const [showCcBcc, setShowCcBcc] = useState(false);
    const [isReprocessDialogOpen, setIsReprocessDialogOpen] = useState(false);
    const [isCapturing, setIsCapturing] = useState(false);

    const servicesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'services'), where('gmailMessageId', '!=', null)) : null, [firestore]);
    const { data: allServices } = useCollection<Service & { gmailMessageId?: string }>(servicesQuery);
    
    useEffect(() => {
        if (allServices) {
          const ids = new Set<string>();
          allServices.forEach(service => {
            if (service.gmailMessageId) {
              ids.add(service.gmailMessageId);
            }
          });
          setProcessedMessageIds(ids);
        }
    }, [allServices]);

    /**
     * Carga inicial del token persistente en Firestore.
     */
    const loadPersistedToken = useCallback(async () => {
        try {
            const token = await getGmailAccessToken();
            if (token) {
                setAccessToken(token);
                await ensureLabels(token);
            }
        } catch (e) {
            console.error("Error al cargar token de Gmail:", e);
        }
    }, []);

    /**
     * Manejo del callback de Google OAuth2.
     */
    useEffect(() => {
        const code = searchParams?.get('code');
        if (code) {
            const processCode = async () => {
                setIsLoadingList(true);
                try {
                    await exchangeCodeForTokens(code);
                    toast({ title: 'Cuenta Vinculada', description: 'Gmail sincronizado correctamente.' });
                    // Limpiar la URL y cargar el token
                    router.replace('/admin/correo-auxilia');
                    await loadPersistedToken();
                } catch (e: any) {
                    toast({ variant: 'destructive', title: 'Error de Sincronización', description: e.message });
                } finally {
                    setIsLoadingList(false);
                }
            };
            processCode();
        } else {
            loadPersistedToken();
        }
    }, [searchParams, router, loadPersistedToken, toast]);

    const handleDisconnect = async () => {
        await disconnectGmail();
        setAccessToken(null);
        setEmails([]);
        setSelectedEmail(null);
        setSelectedEmailDetail(null);
        toast({ title: 'Desconectado', description: 'Se ha eliminado el acceso a la cuenta de Gmail.' });
    };

    const playNotificationSound = useCallback(() => {
        audioRef.current?.play().catch(error => console.error("Audio playback failed:", error));
    }, []);
    
    const ensureLabels = useCallback(async (token: string) => {
        try {
            const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) throw new Error(`Status ${res.status}`);
            
            const data = await res.json();
            const fetchedLabels = data.labels || [];
            setLabels(fetchedLabels);

            const labelsToEnsure = ['PROCESADO_AUXILIA', 'REVISADO_AUXILIA'];
            for (const labelName of labelsToEnsure) {
                let label = fetchedLabels.find((l: any) => l.name.toLowerCase() === labelName.toLowerCase());
                if (!label) {
                    const createRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                        body: JSON.stringify({ name: labelName, labelListVisibility: 'labelShow', messageListVisibility: 'show' })
                    });
                    if (createRes.ok) label = await createRes.json();
                }
                if (labelName === 'PROCESADO_AUXILIA') setProcessedLabelId(label?.id);
                if (labelName === 'REVISADO_AUXILIA') setReviewedLabelId(label?.id);
            }
        } catch (e: any) {
            console.error("Error en ensureLabels:", e.message);
        }
    }, []);


    const handleConnect = async () => {
        try {
            const url = await getGoogleAuthUrl();
            window.location.href = url; // Redirigir a Google sin afectar Firebase Auth
        } catch (e: any) {
            toast({ variant: 'destructive', title: "Error", description: "No se pudo generar la URL de conexión." });
        }
    };

    const fetchEmailList = useCallback(async (token: string, folder: string, customQuery: string, pageToken?: string, isSilent = false) => {
        if (!isSilent) setIsLoadingList(true);
        try {
            const queryParts = [`in:${folder.toLowerCase()}`];
            if (customQuery?.trim()) queryParts.push(`(${customQuery.trim()})`);
            const finalQuery = queryParts.join(' ');
            
            let url = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=20&q=${encodeURIComponent(finalQuery)}`;
            if (pageToken) url += `&pageToken=${pageToken}`;

            const res = await fetch(url, { headers: { 'Authorization': `Bearer ${token}` } });
            if (res.status === 401) {
                // Token expirado interactivamente, intentar refrescar
                const newToken = await getGmailAccessToken();
                if (newToken) {
                    setAccessToken(newToken);
                    return fetchEmailList(newToken, folder, customQuery, pageToken, isSilent);
                }
                throw new Error("Sesión de Gmail expirada.");
            }
            
            const data = await res.json();
            setNextPageToken(data?.nextPageToken || null);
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

            if (isSilent && decodedEmails.length > 0 && decodedEmails[0].id !== lastEmailIdRef.current) {
                playNotificationSound();
            }

            setEmails(decodedEmails);
            if (decodedEmails.length > 0 && !selectedEmail) setSelectedEmail(decodedEmails[0]);
            lastEmailIdRef.current = decodedEmails[0]?.id || null;
            setLastUpdate(new Date());
        } catch (e: any) {
            setError(e.message);
        } finally {
            setIsLoadingList(false);
        }
    }, [selectedEmail, playNotificationSound]);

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
                } catch (e) {
                    console.error("Error decoding base64:", e);
                    return "Error al decodificar contenido.";
                }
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
                return encoded ? decodeBase64(encoded).replace(/<img[^>]*src=["']cid:[^"']*["'][^>]*>/gi, '') : "Sin contenido disponible.";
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
        if (!accessToken) return;
        const intervalId = setInterval(() => {
            if (document.visibilityState === 'visible') fetchEmailList(accessToken, currentFolder, searchQuery, '', true);
        }, 300000);
        return () => clearInterval(intervalId);
    }, [accessToken, currentFolder, searchQuery, fetchEmailList]);

    const handleSearch = () => {
        if (!accessToken) return;
        setPageTokenStack(['']);
        fetchEmailList(accessToken, currentFolder, searchQuery, '');
    }

    const handleFolderChange = (folder: string) => {
        setPageTokenStack(['']);
        setCurrentFolder(folder);
        setSelectedEmail(null);
        setSelectedEmailDetail(null);
    };

    useEffect(() => {
        if (accessToken) fetchEmailList(accessToken, currentFolder, searchQuery, pageTokenStack[pageTokenStack.length - 1]);
    }, [accessToken, currentFolder]);
    
    const handleMarkAsProcessed = async (messageId: string) => {
        if (!accessToken || !processedLabelId) return;
        try {
            await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ addLabelIds: [processedLabelId] })
            });
            setProcessedMessageIds(prev => new Set(prev).add(messageId));
            toast({ title: 'Marcado como Procesado' });
        } catch(e) {}
    };
    
    const handleMarkAsReviewed = async (messageId: string) => {
        if (!accessToken || !reviewedLabelId) return;
        try {
            await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ addLabelIds: [reviewedLabelId], removeLabelIds: ['UNREAD'] })
            });
            setReviewedMessageIds(prev => new Set(prev).add(messageId));
            toast({ title: 'Marcado como Revisado' });
        } catch(e) {}
    };

    const proceedWithGeneration = async () => {
        if (!selectedEmailDetail) return;
        setIsCapturing(true);
        try {
            const headerEl = document.getElementById('email-header-capture-area');
            const iframe = document.getElementById('email-body-iframe') as HTMLIFrameElement;
            const bodyEl = iframe?.contentWindow?.document.body;
            if (!headerEl || !bodyEl) throw new Error("Error de renderizado de la interfaz.");

            const canvasOptions = { scale: 4, useCORS: true, backgroundColor: '#ffffff', width: 1200 };
            const headerCanvas = await html2canvas(headerEl, canvasOptions);
            const bodyCanvas = await html2canvas(bodyEl, canvasOptions);

            const combinedCanvas = document.createElement('canvas');
            const ctx = combinedCanvas.getContext('2d')!;
            combinedCanvas.width = 1240;
            combinedCanvas.height = headerCanvas.height + bodyCanvas.height + 40;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, combinedCanvas.width, combinedCanvas.height);
            ctx.drawImage(headerCanvas, 20, 20);
            ctx.drawImage(bodyCanvas, 20, headerCanvas.height + 40);

            handoffState.screenshotDataUrl = combinedCanvas.toDataURL('image/png');
            localStorage.setItem('aiExpedienteGmailId', selectedEmailDetail.id);
            await handleMarkAsProcessed(selectedEmailDetail.id);
            router.push('/admin/services/new');
        } catch (error: any) {
            toast({ variant: "destructive", title: "Error de Captura", description: error.message });
        } finally {
            setIsCapturing(false);
        }
    };
    
    const handleGenerateExpediente = () => {
        if (!selectedEmailDetail) return;
        const isProcessed = processedMessageIds.has(selectedEmailDetail.id);
        if (isProcessed) setIsReprocessDialogOpen(true);
        else proceedWithGeneration();
    };
    
    const handleSendReply = async () => {
        if (!replyBody || !selectedEmailDetail || !accessToken) return;
        setIsSubmittingLog(true);
        try {
            const subject = `Re: ${selectedEmailDetail.subject || 'Sin Asunto'}`;
            const inReplyTo = selectedEmailDetail.messageId;
            const references = `${selectedEmailDetail.references || ''} ${selectedEmailDetail.messageId}`.trim();
            const emailBody = `${replyBody.replace(/\n/g, '<br>')}<br><br>---<br>${selectedEmailDetail.body || ''}`;
            const email = [`Content-Type: text/html; charset="UTF-8"`, `To: ${replyTo}`, replyCc ? `Cc: ${replyCc}` : '', `Subject: ${subject}`, `In-Reply-To: ${inReplyTo}`, `References: ${references}`, '', emailBody].filter(Boolean).join('\r\n');
            const raw = btoa(unescape(encodeURIComponent(email))).replace(/\+/g, '-').replace(/\//g, '_');

            await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ raw, threadId: selectedEmailDetail.threadId })
            });

            toast({ title: "Respuesta Enviada" });
            setIsReplyOpen(false);
        } catch (e: any) {
            toast({ variant: 'destructive', title: "Error", description: e.message });
        } finally {
            setIsSubmittingLog(false);
        }
    };

    if (!accessToken) {
        return (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                 <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight"><Mail /> Correo Auxilia</h1>
                 <p className="mt-2 mb-6 text-muted-foreground">Sesión Administrativa: <span className="font-bold text-primary">{adminUser?.email}</span></p>
                <Card className="w-full max-w-sm">
                    <CardHeader><CardTitle>Conectar Gmail Auxilia</CardTitle><CardDescription>Conecta la cuenta operativa sin cerrar tu sesión actual.</CardDescription></CardHeader>
                    <CardContent>
                        {error && <Alert variant="destructive" className="mb-4"><AlertCircle className="h-4 w-4" /><AlertDescription>{error}</AlertDescription></Alert>}
                        <Button className="w-full" onClick={handleConnect} disabled={isLoadingList}>
                            {isLoadingList ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogIn className="mr-2 h-4 w-4" />}
                            Vincular agendamiento.auxilia@yotesalvo.cl
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }
    
    return (
        <div className="flex h-full flex-col overflow-hidden">
            <audio ref={audioRef} src="data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=" />
             <header className="flex items-center justify-between border-b px-4 py-2">
                <div>
                    <h1 className="flex items-center gap-2 text-xl font-semibold"><Mail /> Correo Auxilia</h1>
                    <p className="text-xs text-muted-foreground">Sesión Admin: {adminUser?.email} | Gmail: agendamiento.auxilia@yotesalvo.cl</p>
                </div>
                <Button variant="outline" onClick={handleDisconnect} disabled={isLoadingList}><LogOut className="mr-2 h-4 w-4" /> Desvincular</Button>
            </header>

            <div className="grid flex-1 grid-cols-[240px_minmax(320px,1fr)_2fr] gap-4 min-h-0">
                <div className="overflow-y-auto border-r border-border p-4">
                    <div className="space-y-1">
                        <Button variant={currentFolder === 'INBOX' ? 'secondary' : 'ghost'} className="w-full justify-start" onClick={() => handleFolderChange('INBOX')}><Inbox className="mr-3 h-5 w-5" /> Recibidos</Button>
                        <Button variant={currentFolder === 'SENT' ? 'secondary' : 'ghost'} className="w-full justify-start" onClick={() => handleFolderChange('SENT')}><Send className="mr-3 h-5 w-5" /> Enviados</Button>
                    </div>
                </div>
                
                 <div className="flex flex-col min-h-0 my-4">
                    <div className="flex-shrink-0 flex items-center justify-between gap-2 border-b p-2">
                        <div className="relative flex-1">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input placeholder="Buscar..." className="pl-8" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }} />
                        </div>
                        <Button variant="ghost" size="icon" onClick={handleSearch} disabled={isLoadingList}><RefreshCw className={cn("h-4 w-4", isLoadingList && "animate-spin")} /></Button>
                    </div>
                    <ScrollArea className="flex-1">
                        <div className="pr-2">
                        {isLoadingList && emails.length === 0 ? <div className="p-4 space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div> :
                            emails.length > 0 ? emails.map(email => {
                                const isProcessed = processedMessageIds.has(email.id);
                                const isUnread = email.labelIds?.includes('UNREAD');
                                return (
                                    <div key={email.id} className={cn("cursor-pointer border-b p-3 hover:bg-muted/50", selectedEmail?.id === email.id && "bg-muted")} onClick={() => setSelectedEmail(email)}>
                                        <div className="flex justify-between items-center mb-1">
                                            <p className={cn("truncate text-sm", isUnread ? "font-bold" : "font-semibold")}>{(email.from || 'Sin Remitente').split('<')[0].replace(/"/g, '').trim()}</p>
                                            <p className="text-xs text-muted-foreground">{email.date ? format(new Date(email.date), "d MMM", { locale: es }) : '---'}</p>
                                        </div>
                                        <p className="truncate text-sm font-medium">{email.subject || 'Sin Asunto'}</p>
                                        <div className="flex items-center gap-2 mt-1">
                                            {isProcessed && <Badge variant="secondary" className="bg-green-100 text-green-800 text-[10px] h-4">PROCESADO</Badge>}
                                            <p className="truncate text-xs text-muted-foreground">{email.snippet || ''}</p>
                                        </div>
                                    </div>
                                )
                            }) : <p className="p-4 text-center text-sm text-muted-foreground">Sin correos.</p>
                        }
                        </div>
                    </ScrollArea>
                </div>

                <div className="flex min-h-0 flex-col gap-4 py-4 pr-4">
                    {isLoadingDetail ? <Card className="flex-1 p-4"><Skeleton className="h-full w-full" /></Card> : selectedEmailDetail ? (
                        <Card className="flex flex-1 flex-col min-h-0">
                            <CardHeader id="email-header-capture-area" className="border-b p-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex-1 overflow-hidden">
                                        <CardTitle className="truncate text-base">{selectedEmailDetail.subject || 'Sin Asunto'}</CardTitle>
                                        <CardDescription className="truncate text-xs">De: {selectedEmailDetail.from || 'Desconocido'}</CardDescription>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button size="sm" variant="secondary" onClick={() => handleMarkAsReviewed(selectedEmailDetail.id)}><Check className="mr-2 h-4 w-4" /> Revisado</Button>
                                        <Button size="sm" onClick={handleGenerateExpediente} disabled={isCapturing}>{isCapturing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />} Generar Expediente</Button>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="flex-1 p-0 overflow-hidden"><iframe id="email-body-iframe" srcDoc={selectedEmailDetail.body || ''} className="h-full w-full border-0" /></CardContent>
                        </Card>
                    ) : <Card className="flex flex-1 items-center justify-center text-muted-foreground">Selecciona un correo.</Card>}
                </div>
            </div>

            <AlertDialog open={isReprocessDialogOpen} onOpenChange={setIsReprocessDialogOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader><AlertDialogTitle>¿Reprocesar?</AlertDialogTitle><AlertDialogDescription>Este correo ya fue procesado. ¿Continuar?</AlertDialogDescription></AlertDialogHeader>
                    <AlertDialogFooter><AlertDialogCancel>No</AlertDialogCancel><AlertDialogAction onClick={proceedWithGeneration}>Sí, Generar</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
