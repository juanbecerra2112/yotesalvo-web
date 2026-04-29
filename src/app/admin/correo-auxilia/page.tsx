

'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useAuth } from '@/firebase';
import { GoogleAuthProvider, signInWithPopup, type User } from 'firebase/auth';
import { collection, query, where } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Mail, Loader2, Send, Sparkles, LogIn, LogOut, RefreshCw, Inbox, Search, AlertCircle, FileText, Trash2, ChevronLeft, ChevronRight, Paperclip, CornerDownRight, Users, Check } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { format, parseISO, isToday } from 'date-fns';
import { es } from 'date-fns/locale';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import html2canvas from 'html2canvas';
import { useRouter } from 'next/navigation';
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
    const auth = useAuth();
    const firestore = useFirestore();

    const [user, setUser] = useState<User | null>(null);
    const [accessToken, setAccessToken] = useState<string | null>(null);
    const [emails, setEmails] = useState<DecodedEmail[]>([]);
    const [selectedEmail, setSelectedEmail] = useState<DecodedEmail | null>(null);
    const [selectedEmailDetail, setSelectedEmailDetail] = useState<DecodedEmail | null>(null);
    const [isLoadingList, setIsLoadingList] = useState(false);
    const [isLoadingDetail, setIsLoadingDetail] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [permissionError, setPermissionError] = useState<string | null>(null);
    const [isSending, setIsSending] = useState(false);
    const [currentFolder, setCurrentFolder] = useState('INBOX');
    const [searchQuery, setSearchQuery] = useState('');
    const [processedMessageIds, setProcessedMessageIds] = useState<Set<string>>(new Set());
    const [reviewedMessageIds, setReviewedMessageIds] = useState<Set<string>>(new Set());
    const [processedLabelId, setProcessedLabelId] = useState<string | null>(null);
    const [reviewedLabelId, setReviewedLabelId] = useState<string | null>(null);
    const [labels, setLabels] = useState<any[]>([]);
    const [lastUpdate, setLastUpdate] = useState<Date | null>(null);

    // Refs for new features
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
    
    const handleDisconnect = useCallback(() => {
        setUser(null);
        setAccessToken(null);
        setEmails([]);
        setSelectedEmail(null);
        setSelectedEmailDetail(null);
        setPermissionError(null);
        setLastUpdate(null);
        if (typeof window !== 'undefined') {
            localStorage.removeItem('google_access_token');
            localStorage.removeItem('google_token_timestamp');
        }
        toast({ title: 'Desconectado', description: 'Se ha cerrado la sesión de la bandeja de entrada.' });
    }, [toast]);

    const playNotificationSound = useCallback(() => {
        audioRef.current?.play().catch(error => console.error("Audio playback failed:", error));
    }, []);
    
    const ensureLabels = useCallback(async (token: string) => {
        try {
            const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) {
                 const errorData = await res.json();
                 console.error("Error al listar etiquetas:", errorData);
                 throw new Error(`Error al listar etiquetas: ${errorData.error.message}`);
            }
            
            const data = await res.json();
            const fetchedLabels = data.labels || [];
            setLabels(fetchedLabels);

            const labelsToEnsure = {
                'PROCESADO_AUXILIA': setProcessedLabelId,
                'REVISADO_AUXILIA': setReviewedLabelId
            };

            for (const [labelName, setter] of Object.entries(labelsToEnsure)) {
                let label = fetchedLabels.find((l: any) => l.name.toLowerCase() === labelName.toLowerCase());
                if (!label) {
                    console.log(`Etiqueta ${labelName} no encontrada, creando...`);
                    const createRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                        body: JSON.stringify({ name: labelName, labelListVisibility: 'labelShow', messageListVisibility: 'show' })
                    });
                    if (createRes.status === 409) { // 409 Conflict means it already exists
                        console.log(`La etiqueta ${labelName} ya existe (conflicto 409), re-buscando...`);
                        // Re-fetch labels to get the ID of the existing one
                        const refetchRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', { headers: { 'Authorization': `Bearer ${token}` }});
                        const refetchData = await refetchRes.json();
                        label = refetchData.labels.find((l: any) => l.name.toLowerCase() === labelName.toLowerCase());
                    } else if (!createRes.ok) {
                        const createData = await createRes.json();
                        throw new Error(`Error al crear etiqueta ${labelName}: ${createData.error.message}`);
                    } else {
                        label = await createRes.json();
                    }
                    console.log(`✅ Etiqueta ${labelName} configurada. ID:`, label.id);
                } else {
                    console.log(`✅ Etiqueta ${labelName} encontrada. ID:`, label.id);
                }
                setter(label.id);
            }
        } catch (e: any) {
            console.error("ERROR_TECNICO_GMAIL: Error en ensureLabels:", e.message, e.stack);
            toast({ variant: 'destructive', title: "Error de Etiquetas de Gmail", description: e.message });
        }
    }, [toast]);


    const handleConnect = async () => {
        setIsLoadingList(true);
        setError(null);
        setPermissionError(null);
        try {
            const provider = new GoogleAuthProvider();
            provider.addScope('https://www.googleapis.com/auth/gmail.readonly');
            provider.addScope('https://www.googleapis.com/auth/gmail.send');
            provider.addScope('https://www.googleapis.com/auth/gmail.modify');
            provider.setCustomParameters({ 
                prompt: 'select_account consent',
                access_type: 'offline' // Request refresh token
            });
            
            const result = await signInWithPopup(auth, provider);
            const credential = GoogleAuthProvider.credentialFromResult(result);
            
            if (!credential?.accessToken) {
                throw new Error('No se pudo obtener el token de acceso de Google.');
            }

            const token = credential.accessToken;
            setUser(result.user);
            setAccessToken(token);
            localStorage.setItem('google_access_token', token);
            localStorage.setItem('google_token_timestamp', Date.now().toString());

            toast({ title: 'Conectado', description: 'Bandeja de entrada sincronizada.' });
            
            await ensureLabels(token);
            await fetchEmailList(token, currentFolder, searchQuery, '');


        } catch (e: any) {
            console.error("Error de autenticación:", e);
            if (e.code === 'auth/operation-not-allowed') {
                setError("El inicio de sesión con Google no está habilitado en tu proyecto de Firebase. Contacta al administrador.");
            } else {
                setError(`Error de conexión: ${e.message}`);
            }
            toast({ variant: 'destructive', title: "Error de Conexión", description: e.message });
        } finally {
            setIsLoadingList(false);
        }
    };
    
    useEffect(() => {
        if (typeof window !== 'undefined' && "Notification" in window) {
            if (Notification.permission !== 'granted' && Notification.permission !== 'denied') {
                Notification.requestPermission();
            }
        }
    }, []);

    useEffect(() => {
        const checkStoredToken = async () => {
            try {
                const token = localStorage.getItem('google_access_token');
                const timestamp = localStorage.getItem('google_token_timestamp');
                if (token && timestamp) {
                    const tokenAge = Date.now() - parseInt(timestamp, 10);
                    if (tokenAge < 3600 * 1000) { // 1 hour
                        setAccessToken(token);
                        setUser(auth.currentUser);
                        await ensureLabels(token);
                    } else {
                        handleDisconnect();
                    }
                }
            } catch(e) {
                console.error("Could not access localStorage:", e);
            }
        };
        checkStoredToken();
    }, [auth, handleDisconnect, ensureLabels]);

    const fetchEmailList = useCallback(async (token: string, folder: string, customQuery: string, pageToken?: string, isSilent = false) => {
        if (!isSilent) {
          setIsLoadingList(true);
          setError(null);
        }
        try {
            const queryParts = [`in:${folder.toLowerCase()}`];
            if (customQuery.trim()) {
                queryParts.push(`(${customQuery.trim()})`);
            }
            const finalQuery = queryParts.join(' ');
            
            let url = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=20&q=${encodeURIComponent(finalQuery)}`;
            if (pageToken && pageToken !== '') {
                url += `&pageToken=${pageToken}`;
            }

            const res = await fetch(url, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (res.status === 401 || res.status === 403) {
                 const errorBody = await res.json();
                 console.error("Google API Permission Error:", errorBody);
                 handleDisconnect();
                 setPermissionError("Permisos insuficientes. Por favor, vuelve a iniciar sesión marcando todas las casillas.");
                 throw new Error(`Token de acceso inválido.`);
            }
            if (!res.ok) {
                const errorData = await res.json();
                console.error("Google API Error:", errorData);
                throw new Error(`Error ${res.status}: ${errorData?.error?.message || 'Error desconocido'}`);
            }

            const data = await res.json();
            setNextPageToken(data.nextPageToken || null);
            const messageIds = data.messages?.map((msg: any) => msg.id) || [];
            
            const metadataMessages: (GmailMessage | null)[] = [];
            for (const id of messageIds) {
                try {
                    const msgRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=Message-ID&metadataHeaders=References`, {
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    if (msgRes.ok) {
                        metadataMessages.push(await msgRes.json());
                    } else {
                        metadataMessages.push(null);
                        console.warn(`Failed to fetch metadata for message ${id}, status: ${msgRes.status}`);
                    }
                } catch (e) {
                    console.error(`Error fetching individual message metadata ${id}:`, e);
                    metadataMessages.push(null);
                }
            }

            const decodedEmails = metadataMessages
                .filter((msg): msg is GmailMessage => msg !== null)
                .map(msg => {
                    const getHeader = (name: string) => msg.payload.headers.find(h => h.name.toLowerCase() === name.toLowerCase())?.value || '';
                    return {
                        id: msg.id,
                        threadId: msg.threadId,
                        from: getHeader('From'),
                        to: getHeader('To'),
                        cc: getHeader('Cc'),
                        subject: getHeader('Subject'),
                        date: getHeader('Date'),
                        snippet: msg.snippet,
                        body: '', // Body is empty for list view
                        messageId: getHeader('Message-ID'),
                        references: getHeader('References'),
                        labelIds: msg.labelIds || [],
                    };
                });
            
             if (isSilent && decodedEmails.length > 0 && decodedEmails[0].id !== lastEmailIdRef.current) {
                console.log("New email detected:", decodedEmails[0].subject);
                const newEmail = decodedEmails[0];
                if (typeof window !== 'undefined' && "Notification" in window && Notification.permission === "granted") {
                    new Notification("🔔 Nuevo Requerimiento Auxilia", {
                        body: newEmail.subject,
                    });
                }
                playNotificationSound();
            }

            setEmails(decodedEmails);

            if (decodedEmails.length > 0) {
                if (!isSilent || !selectedEmail) {
                    setSelectedEmail(decodedEmails[0]);
                }
                lastEmailIdRef.current = decodedEmails[0].id;
            } else if (!isSilent) {
                setSelectedEmail(null);
                setSelectedEmailDetail(null);
            }

            setLastUpdate(new Date());

        } catch (e: any) {
            if (!e.message.includes('Token de acceso inválido')) {
                setError(`Error al cargar correos: ${e.message}`);
                toast({ variant: 'destructive', title: "Error al Cargar Correos", description: e.message });
            }
        } finally {
            if (!isSilent) {
                setIsLoadingList(false);
            }
        }
    }, [handleDisconnect, toast, selectedEmail, playNotificationSound]);

    const fetchEmailDetail = useCallback(async (messageId: string) => {
        if (!accessToken) return;
        setIsLoadingDetail(true);
        setSelectedEmailDetail(null);

        try {
            const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`, {
                headers: { 'Authorization': `Bearer ${accessToken}` }
            });

            if (!res.ok) {
                const errorData = await res.json();
                throw new Error(errorData?.error?.message || `Error ${res.status}`);
            }
            
            const fullMessage: GmailMessage = await res.json();

            const decodeBase64 = (data: string) => {
                try {
                    const byteString = atob(data.replace(/-/g, '+').replace(/_/g, '/'));
                    const bytes = new Uint8Array(byteString.length);
                    for (let i = 0; i < byteString.length; i++) {
                        bytes[i] = byteString.charCodeAt(i);
                    }
                    return new TextDecoder('utf-8').decode(bytes);
                } catch (e) {
                    console.error("Base64 decoding error:", e);
                    return "Error al decodificar el contenido.";
                }
            };
            
            const getEmailBody = (message: GmailMessage): string => {
                let encodedBody = '';
                const findBody = (parts: any[]): string | undefined => {
                    for (const part of parts) {
                        if (part.mimeType === 'text/html' && part.body.data) {
                            return part.body.data;
                        }
                        if (part.parts) {
                            const nestedBody = findBody(part.parts);
                            if (nestedBody) return nestedBody;
                        }
                    }
                };
        
                if (message.payload.parts) {
                    encodedBody = findBody(message.payload.parts) || message.payload.body.data || '';
                } else if (message.payload.body.data) {
                    encodedBody = message.payload.body.data;
                }
                
                if (encodedBody) {
                    const decodedHtml = decodeBase64(encodedBody);
                    // Sanitize the HTML to remove cid: images, which cause rendering errors.
                    return decodedHtml.replace(/<img[^>]*src=["']cid:[^"']*["'][^>]*>/gi, '');
                }
                
                const plainPart = message.payload.parts?.find(part => part.mimeType === 'text/plain');
                if (plainPart?.body.data) {
                    const decodedText = decodeBase64(plainPart.body.data);
                    return `<pre style="white-space: pre-wrap; font-family: sans-serif; font-size: 14px;">${decodedText}</pre>`;
                }
                
                return "Contenido no disponible.";
            };

            const getHeader = (name: string) => fullMessage.payload.headers.find(h => h.name.toLowerCase() === name.toLowerCase())?.value || '';

            setSelectedEmailDetail({
                id: fullMessage.id,
                threadId: fullMessage.threadId,
                from: getHeader('From'),
                to: getHeader('To'),
                cc: getHeader('Cc'),
                subject: getHeader('Subject'),
                date: getHeader('Date'),
                snippet: fullMessage.snippet,
                body: getEmailBody(fullMessage),
                messageId: getHeader('Message-ID'),
                references: getHeader('References'),
                labelIds: fullMessage.labelIds || [],
            });

        } catch (e: any) {
            console.error("Error fetching email detail:", e);
            toast({ variant: 'destructive', title: "Error al Cargar Detalle", description: e.message });
        } finally {
            setIsLoadingDetail(false);
        }
    }, [accessToken, toast]);

    useEffect(() => {
        if (selectedEmail) {
            fetchEmailDetail(selectedEmail.id);
        }
    }, [selectedEmail, fetchEmailDetail]);


    useEffect(() => {
        if (!accessToken || !user) return;

        const intervalId = setInterval(() => {
            if (document.visibilityState === 'visible') { // Only fetch if page is active
                console.log(`[${new Date().toLocaleTimeString()}] Checking for new emails...`);
                fetchEmailList(accessToken, currentFolder, searchQuery, '', true);
            }
        }, 300000); // 5 minutes

        return () => clearInterval(intervalId);

    }, [accessToken, user, currentFolder, searchQuery, fetchEmailList]);

    const handleSearch = () => {
        if (!accessToken) return;
        setPageTokenStack(['']);
        setNextPageToken(null);
        fetchEmailList(accessToken, currentFolder, searchQuery, '');
    }

    const handleFolderChange = (folder: string) => {
        setPageTokenStack(['']);
        setNextPageToken(null);
        setCurrentFolder(folder);
        setSelectedEmail(null);
        setSelectedEmailDetail(null);
        setEmails([]);
    };

    useEffect(() => {
        if (accessToken && user) {
            fetchEmailList(accessToken, currentFolder, searchQuery, pageTokenStack[pageTokenStack.length - 1]);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [accessToken, user, currentFolder]);
    
    const handleMarkAsProcessed = useCallback(async (messageId: string) => {
        if (!accessToken || !processedLabelId) {
            toast({ variant: 'destructive', title: 'Error', description: 'No se ha podido marcar como procesado. Falta el token o el ID de la etiqueta.' });
            return;
        }
        try {
            const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ addLabelIds: [processedLabelId] })
            });

            if (!res.ok) {
                const errorData = await res.json();
                throw new Error(`Error al marcar como procesado: ${errorData.error.message}`);
            }

            setProcessedMessageIds(prev => new Set(prev).add(messageId));
            setEmails(prev => prev.map(email => email.id === messageId ? { ...email, labelIds: [...email.labelIds, processedLabelId] } : email));
            toast({ title: 'Correo Marcado', description: 'El correo ha sido marcado como procesado en Gmail.' });

        } catch(e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        }
    }, [accessToken, processedLabelId, toast]);
    
    const handleMarkAsReviewed = useCallback(async (messageId: string) => {
        if (!accessToken || !reviewedLabelId) {
            toast({ variant: 'destructive', title: 'Error', description: 'No se ha podido marcar como revisado. Falta el token o el ID de la etiqueta.' });
            return;
        }
        try {
            const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    addLabelIds: [reviewedLabelId],
                    removeLabelIds: ['UNREAD'] 
                })
            });

            if (!res.ok) {
                const errorData = await res.json();
                throw new Error(`Error al marcar como revisado: ${errorData.error.message}`);
            }
            
            setReviewedMessageIds(prev => new Set(prev).add(messageId));
            setEmails(prev => prev.map(email => 
                email.id === messageId 
                    ? { ...email, labelIds: [...email.labelIds.filter(l => l !== 'UNREAD'), reviewedLabelId] } 
                    : email
            ));

            toast({ title: 'Correo Revisado', description: 'El correo ha sido marcado como revisado y ya no se considera no leído.' });
            
            const currentIndex = emails.findIndex(e => e.id === messageId);
            if (currentIndex > -1 && currentIndex < emails.length - 1) {
                setSelectedEmail(emails[currentIndex + 1]);
            } else {
                setSelectedEmail(null);
                setSelectedEmailDetail(null);
            }

        } catch(e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        }
    }, [accessToken, reviewedLabelId, toast, emails]);

    const proceedWithGeneration = async () => {
        if (!selectedEmailDetail) {
            toast({ variant: "destructive", title: "Error", description: "No hay un correo seleccionado para procesar." });
            return;
        }

        setIsCapturing(true);
        toast({ title: "Generando imagen de alta resolución...", description: "Asunto + Cuerpo." });
        
        try {
            const headerEl = document.getElementById('email-header-capture-area');
            const iframe = document.getElementById('email-body-iframe') as HTMLIFrameElement;
            const bodyEl = iframe?.contentWindow?.document.body;

            if (!headerEl || !bodyEl) {
                throw new Error("No se pudo encontrar el contenido del correo para capturar.");
            }

            const canvasOptions = {
                scale: 4,
                useCORS: true,
                logging: false,
                backgroundColor: '#ffffff',
                width: 1200,
                windowWidth: 1200,
            };

            const headerCanvas = await html2canvas(headerEl, {
                ...canvasOptions,
                onclone: (doc) => {
                    const clonedEl = doc.getElementById('email-header-capture-area');
                    if (clonedEl) {
                        clonedEl.style.width = '1200px';
                        clonedEl.style.padding = '20px';
                        clonedEl.style.boxSizing = 'border-box';
                        clonedEl.style.background = 'white';
                    }
                }
            });

            const bodyCanvas = await html2canvas(bodyEl, {
                ...canvasOptions,
                onclone: (doc) => {
                    doc.body.style.width = '1200px';
                    doc.body.style.fontSize = '20px'; 
                    doc.body.style.margin = '0';
                    doc.body.style.padding = '20px';
                    doc.body.style.boxSizing = 'border-box';
                    doc.body.style.background = 'white';
                    doc.body.querySelectorAll('img[src^="cid:"]').forEach(img => {
                        (img as HTMLImageElement).style.display = 'none';
                    });
                }
            });

            const combinedCanvas = document.createElement('canvas');
            const ctx = combinedCanvas.getContext('2d');
            if (!ctx) {
                throw new Error("No se pudo crear el contexto del canvas para combinar imágenes.");
            }

            const padding = 20;
            combinedCanvas.width = headerCanvas.width + padding * 2;
            combinedCanvas.height = headerCanvas.height + bodyCanvas.height + padding * 2;

            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, combinedCanvas.width, combinedCanvas.height);
            
            ctx.drawImage(headerCanvas, padding, padding);
            ctx.drawImage(bodyCanvas, padding, headerCanvas.height + padding * 2);

            const dataUrl = combinedCanvas.toDataURL('image/png');
            
            handoffState.screenshotDataUrl = dataUrl;
            localStorage.setItem('aiExpedienteGmailId', selectedEmailDetail.id);
            
            await handleMarkAsProcessed(selectedEmailDetail.id);

            router.push('/admin/services/new');

        } catch (error: any) {
            console.error("Error generating canvas:", error);
            toast({ variant: "destructive", title: "Error de Captura", description: `No se pudo generar la imagen del correo: ${error.message}` });
        } finally {
            setIsCapturing(false);
        }
    };
    
    const handleGenerateExpediente = async () => {
        if (!selectedEmailDetail) return;

        const isProcessed = processedMessageIds.has(selectedEmailDetail.id) || (processedLabelId && selectedEmailDetail.labelIds.includes(processedLabelId));
    
        if (isProcessed) {
            setIsReprocessDialogOpen(true);
        } else {
            await proceedWithGeneration();
        }
    };
    
    const handleSendReply = async () => {
        if (!replyBody || !selectedEmailDetail || !accessToken || !user?.email) return;
        setIsSending(true);
        
        const subject = `Re: ${selectedEmailDetail.subject}`;
        const inReplyTo = selectedEmailDetail.messageId;
        const references = `${selectedEmailDetail.references || ''} ${selectedEmailDetail.messageId}`.trim();
        
        const emailBody = `
            ${replyBody.replace(/\n/g, '<br>')}
            <br><br>
            <hr>
            <div style="color: #666; font-size: 12px;">
                <p>El ${format(new Date(selectedEmailDetail.date), "d 'de' MMMM, yyyy", { locale: es })}, ${selectedEmailDetail.from} escribió:</p>
                <blockquote style="border-left: 1px solid #ccc; padding-left: 1em; margin-left: 0.5em;">
                    ${selectedEmailDetail.body}
                </blockquote>
            </div>
        `;

        const emailLines = [
            `Content-Type: text/html; charset="UTF-8"`,
            `To: ${replyTo}`,
            replyCc ? `Cc: ${replyCc}` : '',
            replyBcc ? `Bcc: ${replyBcc}` : '',
            `From: ${user.email}`,
            `Subject: ${subject}`,
            `In-Reply-To: ${inReplyTo}`,
            `References: ${references}`,
            '',
            emailBody
        ].filter(Boolean);
        const email = emailLines.join('\r\n');
        
        const base64EncodedEmail = btoa(unescape(encodeURIComponent(email))).replace(/\+/g, '-').replace(/\//g, '_');

        try {
            const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    raw: base64EncodedEmail,
                    threadId: selectedEmailDetail.threadId,
                })
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error.message || 'Error desconocido al enviar.');
            }

            toast({ title: "Respuesta Enviada", description: `Correo enviado a ${replyTo}.` });
            setReplyBody('');
            setIsReplyOpen(false);

        } catch (e: any) {
            toast({ variant: 'destructive', title: "Error al Enviar", description: e.message });
        } finally {
            setIsSending(false);
        }
    };

    const formatDate = (dateString: string) => {
        try {
            return format(new Date(dateString), "d MMM", { locale: es });
        } catch {
            return 'Fecha inválida';
        }
    };

    const handleNextPage = () => {
        if (nextPageToken && accessToken) {
            setPageTokenStack(prev => [...prev, nextPageToken]);
            fetchEmailList(accessToken, currentFolder, searchQuery, nextPageToken);
        }
    };

    const handlePrevPage = () => {
        if (pageTokenStack.length <= 1 || !accessToken) return;

        const newStack = pageTokenStack.slice(0, -1);
        const prevToken = newStack[newStack.length - 1];
        setPageTokenStack(newStack);
        fetchEmailList(accessToken, currentFolder, searchQuery, prevToken);
    };

    const handleOpenReplyModal = (mode: 'reply' | 'reply-all') => {
        if (!selectedEmailDetail || !user?.email) return;

        const fromAddress = selectedEmailDetail.from;
        setReplyTo(fromAddress);

        if (mode === 'reply-all') {
            const currentUserEmail = user.email.toLowerCase();

            // Function to extract email from "Name <email@example.com>" format
            const extractEmail = (fullAddress: string): string => {
                const match = fullAddress.match(/<(.+)>/);
                return (match ? match[1] : fullAddress).trim().toLowerCase();
            };

            const toAddresses = selectedEmailDetail.to.split(',').map(extractEmail).filter(e => e && e !== currentUserEmail);
            const ccAddresses = selectedEmailDetail.cc.split(',').map(extractEmail).filter(e => e && e !== currentUserEmail);
            const fromAddressClean = extractEmail(fromAddress);

            // Use a Set to handle duplicates automatically
            const allRecipients = new Set([...toAddresses, ...ccAddresses]);
            allRecipients.delete(fromAddressClean); // Remove sender

            setReplyCc(Array.from(allRecipients).join(', '));
            setShowCcBcc(true); // Show CC field if there are recipients
        } else {
            setReplyCc('');
            setShowCcBcc(false);
        }
        
        setReplyBcc('');
        setReplyMode(mode);
        setIsReplyOpen(true);
    };
    
    if (permissionError) {
        return (
             <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                 <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight"><Mail /> Correo Auxilia</h1>
                 <p className="mt-2 mb-6 text-muted-foreground">
                    Conecta la bandeja de entrada de <span className="font-mono text-primary">agendamiento.auxilia@yotesalvo.cl</span>.
                </p>
                <Card className="w-full max-w-sm">
                    <CardHeader>
                        <CardTitle>Error de Permisos</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <Alert variant="destructive" className="mb-4 text-left">
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>Se requieren más permisos</AlertTitle>
                            <AlertDescription>{permissionError}</AlertDescription>
                        </Alert>
                        <Button className="w-full" onClick={handleConnect}>
                            <LogIn className="mr-2 h-4 w-4" />
                            Re-autorizar con Google
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    if (!accessToken) {
        return (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                 <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight"><Mail /> Correo Auxilia</h1>
                 <p className="mt-2 mb-6 text-muted-foreground">
                    Conecta la bandeja de entrada de <span className="font-mono text-primary">agendamiento.auxilia@yotesalvo.cl</span>.
                </p>
                <Card className="w-full max-w-sm">
                    <CardHeader>
                        <CardTitle>Conectar a Gmail</CardTitle>
                        <CardDescription>Necesitas autorizar a la aplicación para leer y enviar correos en tu nombre.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {error && <Alert variant="destructive" className="mb-4"><AlertCircle className="h-4 w-4" /><AlertTitle>Error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
                        <Button className="w-full" onClick={handleConnect} disabled={isLoadingList}>
                            {isLoadingList ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogIn className="mr-2 h-4 w-4" />}
                            Conectar con Google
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
                    <p className="text-xs text-muted-foreground">
                        Conectado como <span className="font-mono">{user?.email}</span>.
                    </p>
                </div>
                <div className="flex items-center gap-4">
                     <Button variant="outline" onClick={() => handleDisconnect()} disabled={isLoadingList}>
                        <LogOut className="mr-2 h-4 w-4" />
                        Desconectar
                    </Button>
                </div>
            </header>

            <div className="grid flex-1 grid-cols-[240px_minmax(320px,1fr)_2fr] gap-4 min-h-0">
                <div className="overflow-y-auto border-r border-border p-4">
                    <div className="space-y-1">
                        <Button variant={currentFolder === 'INBOX' ? 'secondary' : 'ghost'} className="w-full justify-start" onClick={() => handleFolderChange('INBOX')}>
                            <Inbox className="mr-3 h-5 w-5" /> Recibidos
                        </Button>
                        <Button variant={currentFolder === 'SENT' ? 'secondary' : 'ghost'} className="w-full justify-start" onClick={() => handleFolderChange('SENT')}>
                            <Send className="mr-3 h-5 w-5" /> Enviados
                        </Button>
                        <Button variant={currentFolder === 'DRAFT' ? 'secondary' : 'ghost'} className="w-full justify-start" onClick={() => handleFolderChange('DRAFT')}>
                            <FileText className="mr-3 h-5 w-5" /> Borradores
                        </Button>
                        <Button variant={currentFolder === 'TRASH' ? 'secondary' : 'ghost'} className="w-full justify-start" onClick={() => handleFolderChange('TRASH')}>
                            <Trash2 className="mr-3 h-5 w-5" /> Papelera
                        </Button>
                    </div>
                     <Separator className="my-4" />
                    {labels && labels.length > 0 ? (
                        <div className="space-y-1">
                            <h3 className="px-2 text-xs font-semibold text-muted-foreground tracking-wider">Etiquetas</h3>
                            {labels.filter(l => l.type === 'user').map(label => (
                                <Button key={label.id} variant={currentFolder === label.id ? 'secondary' : 'ghost'} className="w-full justify-start truncate" onClick={() => handleFolderChange(label.id)}>
                                    <div className="mr-3 h-2 w-2 rounded-full" style={{ backgroundColor: label.color?.backgroundColor || '#ccc' }}></div>
                                    {label.name}
                                </Button>
                            ))}
                        </div>
                    ) : (
                        <div className="text-xs text-muted-foreground px-2">Sin etiquetas personalizadas.</div>
                    )}
                </div>
                
                 <div className="flex flex-col min-h-0 my-4">
                    <div className="flex-shrink-0 flex items-center justify-between gap-2 border-b p-2">
                        <div className="relative flex-1">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input
                                placeholder="Buscar en correos..."
                                className="pl-8"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
                            />
                        </div>
                        <div className="flex items-center gap-2">
                           {lastUpdate && (
                                <p className="text-xs text-muted-foreground whitespace-nowrap">
                                    Sincronizado: {isToday(lastUpdate) ? format(lastUpdate, 'HH:mm:ss') : format(lastUpdate, "d MMM, HH:mm", { locale: es })}
                                </p>
                            )}
                            <Button variant="ghost" size="icon" onClick={handleSearch} disabled={isLoadingList}>
                                <RefreshCw className={cn("h-4 w-4", isLoadingList && "animate-spin")} />
                            </Button>
                        </div>
                    </div>
                    <ScrollArea className="flex-1">
                      <div className="pr-2">
                        {isLoadingList && emails.length === 0 ? (
                            <div className="p-4 space-y-3">
                              {Array.from({ length: 10 }).map((_, i) => (
                                <div key={i} className="space-y-1">
                                  <Skeleton className="h-4 w-3/4" />
                                  <Skeleton className="h-4 w-1/2" />
                                  <Skeleton className="h-3 w-5/6" />
                                </div>
                              ))}
                            </div>
                        ) : error ? (
                            <div className="p-4 text-center text-destructive">
                                <AlertCircle className="mx-auto mb-2"/>
                                <p className="text-sm">{error}</p>
                            </div>
                        ) : emails.length > 0 ? (
                            emails.map(email => {
                                const isProcessed = processedMessageIds.has(email.id) || (processedLabelId && email.labelIds.includes(processedLabelId));
                                const isReviewed = reviewedMessageIds.has(email.id) || (reviewedLabelId && email.labelIds.includes(reviewedLabelId));
                                const isUnread = email.labelIds.includes('UNREAD');
                                return (
                                    <div
                                        key={email.id}
                                        className={cn(
                                            "cursor-pointer border-b p-3 transition-colors hover:bg-muted/50",
                                            selectedEmail?.id === email.id && "bg-muted"
                                        )}
                                        onClick={() => setSelectedEmail(email)}
                                    >
                                        <div className="flex items-start justify-between">
                                            <p className={cn("truncate pr-2 text-sm", isUnread ? "font-bold" : "font-semibold")}>{email.from.split('<')[0].replace(/"/g, '').trim()}</p>
                                            <div className="flex flex-shrink-0 items-center gap-2">
                                                {isUnread && <div className="h-2 w-2 flex-shrink-0 rounded-full bg-blue-500"></div>}
                                                <p className="flex-shrink-0 text-xs text-muted-foreground">{formatDate(email.date)}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {isProcessed && (
                                                <Badge variant="secondary" className="bg-green-100 px-1.5 py-0 text-xs text-green-800 dark:bg-green-900/40 dark:text-green-300">
                                                    PROCESADO
                                                </Badge>
                                            )}
                                             {isReviewed && !isProcessed && (
                                                <Badge variant="outline" className="px-1.5 py-0 text-xs border-blue-400 text-blue-600">
                                                    REVISADO
                                                </Badge>
                                            )}
                                            <p className={cn("truncate text-sm", isUnread ? "font-bold" : "font-medium")}>{email.subject}</p>
                                        </div>
                                        <p className="truncate text-xs text-muted-foreground">{email.snippet}</p>
                                    </div>
                                )
                            })
                        ) : (
                            <p className="p-4 text-center text-sm text-muted-foreground">Bandeja de entrada vacía.</p>
                        )}
                      </div>
                    </ScrollArea>
                    <div className="flex-shrink-0 flex items-center justify-center gap-2 border-t p-2">
                        <Button variant="outline" size="sm" onClick={handlePrevPage} disabled={pageTokenStack.length <= 1 || isLoadingList}>
                            <ChevronLeft className="mr-1 h-4 w-4" />
                            Anterior
                        </Button>
                        <Button variant="outline" size="sm" onClick={handleNextPage} disabled={!nextPageToken || isLoadingList}>
                            Siguiente
                            <ChevronRight className="ml-1 h-4 w-4" />
                        </Button>
                    </div>
                </div>

                <div className="flex min-h-0 flex-col gap-4 py-4">
                    {isLoadingDetail ? (
                        <Card className="flex flex-1 flex-col min-h-0">
                            <CardHeader className="p-4"><Skeleton className="h-6 w-3/4" /></CardHeader>
                            <CardContent className="flex-1 p-4"><Skeleton className="h-full w-full" /></CardContent>
                        </Card>
                    ) : selectedEmailDetail ? (
                        <Card className="flex flex-1 flex-col min-h-0">
                            <CardHeader id="email-header-capture-area" className="border-b p-4">
                                <div className="flex items-center justify-between">
                                    <div className="flex-1 overflow-hidden">
                                        <CardTitle className="truncate text-base">{selectedEmailDetail.subject}</CardTitle>
                                        <CardDescription className="truncate text-xs">De: {selectedEmailDetail.from}</CardDescription>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button variant="secondary" size="sm">
                                                    <CornerDownRight className="mr-2 h-4 w-4" />
                                                    Responder
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent>
                                                <DropdownMenuItem onSelect={() => handleOpenReplyModal('reply')}>
                                                    <CornerDownRight className="mr-2 h-4 w-4" />
                                                    Responder
                                                </DropdownMenuItem>
                                                <DropdownMenuItem onSelect={() => handleOpenReplyModal('reply-all')}>
                                                    <Users className="mr-2 h-4 w-4" />
                                                    Responder a todos
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                        <Button size="sm" variant="secondary" onClick={() => selectedEmailDetail && handleMarkAsReviewed(selectedEmailDetail.id)}>
                                            <Check className="mr-2 h-4 w-4" />
                                            Marcar como Revisado
                                        </Button>
                                        <Button size="sm" onClick={handleGenerateExpediente} disabled={isCapturing}>
                                            {isCapturing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                                            Generar Expediente
                                        </Button>
                                    </div>
                                </div>
                            </CardHeader>
                            <CardContent className="relative flex-1 p-0">
                                <iframe
                                    id="email-body-iframe"
                                    srcDoc={selectedEmailDetail.body}
                                    className="h-full w-full border-0"
                                    sandbox="allow-same-origin allow-scripts"
                                />
                            </CardContent>
                        </Card>
                    ) : !isLoadingList && (
                        <Card className="flex flex-1 items-center justify-center">
                            <p className="text-muted-foreground">Selecciona un correo para leerlo.</p>
                        </Card>
                    )}
                </div>
            </div>

            <Dialog open={isReplyOpen} onOpenChange={setIsReplyOpen}>
                <DialogContent className="flex h-[80vh] max-w-4xl flex-col">
                    <DialogHeader>
                        <DialogTitle>Responder: {selectedEmailDetail?.subject}</DialogTitle>
                         <div className="flex items-center gap-4 pt-2 text-sm text-muted-foreground">
                            <span>De: {user?.email}</span>
                            <button type="button" onClick={() => setShowCcBcc(!showCcBcc)} className="text-xs hover:underline">
                                {showCcBcc ? '- Ocultar CC / CCO' : '+ CC / CCO'}
                            </button>
                        </div>
                        <div className="mt-2 space-y-2 text-sm">
                             <div className="flex items-center gap-2">
                                <Label htmlFor="reply-to" className="w-12 text-right text-muted-foreground">Para:</Label>
                                <Input id="reply-to" value={replyTo} onChange={e => setReplyTo(e.target.value)} className="h-8 normal-case"/>
                            </div>
                            {showCcBcc && (
                                <>
                                    <div className="flex items-center gap-2">
                                        <Label htmlFor="reply-cc" className="w-12 text-right text-muted-foreground">CC:</Label>
                                        <Input id="reply-cc" value={replyCc} onChange={e => setReplyCc(e.target.value)} className="h-8 normal-case"/>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Label htmlFor="reply-bcc" className="w-12 text-right text-muted-foreground">CCO:</Label>
                                        <Input id="reply-bcc" value={replyBcc} onChange={e => setReplyBcc(e.target.value)} className="h-8 normal-case"/>
                                    </div>
                                </>
                            )}
                        </div>
                    </DialogHeader>
                    <div className="flex-1 pt-4 min-h-0">
                        <Textarea
                            value={replyBody}
                            onChange={e => setReplyBody(e.target.value)}
                            placeholder="Escribe tu respuesta aquí..."
                            className="h-full w-full resize-none"
                        />
                    </div>
                    <DialogFooter>
                         <Button variant="ghost"><Paperclip className="mr-2 h-4 w-4" />Adjuntar</Button>
                         <div className="flex-grow" />
                         <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
                         <Button onClick={handleSendReply} disabled={isSending || !replyBody}>
                            {isSending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                            {isSending ? 'Enviando...' : 'Enviar Respuesta'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={isReprocessDialogOpen} onOpenChange={setIsReprocessDialogOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>¿Reprocesar Correo?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Este correo ya ha sido marcado como procesado. Reprocesarlo podría crear un expediente duplicado. ¿Estás seguro de que deseas continuar?
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={proceedWithGeneration}>
                            Sí, Reprocesar
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}

  
