'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { GoogleAuthProvider, signInWithPopup, type User } from 'firebase/auth';
import { collection } from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Mail, Loader2, Send, AlertCircle, Sparkles, LogIn, LogOut, RefreshCw, Check } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import html2canvas from 'html2canvas';
import { useRouter } from 'next/navigation';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from '@/components/ui/badge';
import type { Service } from '@/lib/types';

interface GmailMessage {
  id: string;
  threadId: string;
  snippet: string;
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
  subject: string;
  date: string;
  snippet: string;
  body: string;
  messageId: string;
  references?: string;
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
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [replyBody, setReplyBody] = useState('');
    const [isSending, setIsSending] = useState(false);

    const [processedMessageIds, setProcessedMessageIds] = useState<Set<string>>(new Set());
    const servicesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'services') : null, [firestore]);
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

    useEffect(() => {
        try {
            const token = localStorage.getItem('google_access_token');
            const timestamp = localStorage.getItem('google_token_timestamp');
            if (token && timestamp) {
                const tokenAge = Date.now() - parseInt(timestamp, 10);
                if (tokenAge < 3600 * 1000) { // 1 hour in milliseconds
                    setAccessToken(token);
                    setUser(auth.currentUser);
                } else {
                    localStorage.removeItem('google_access_token');
                    localStorage.removeItem('google_token_timestamp');
                }
            }
        } catch(e) {
            console.error("Could not access localStorage:", e);
        }
    }, [auth]);

    const fetchAndSetEmails = useCallback(async (token: string) => {
        setIsLoading(true);
        setError(null);
        try {
            const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=50&q=is:inbox', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) {
                 if (res.status === 401) {
                    // Token expired or invalid, clear it
                    localStorage.removeItem('google_access_token');
                    localStorage.removeItem('google_token_timestamp');
                    setAccessToken(null);
                    setUser(null);
                    throw new Error(`Token de acceso inválido. Por favor, vuelve a conectar.`);
                }
                throw new Error(`Error ${res.status}: ${await res.text()}`);
            }
            const data = await res.json();
            const messageIds = data.messages?.map((msg: any) => msg.id) || [];
            
            const emailPromises = messageIds.map(async (id: string) => {
                const msgRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                return msgRes.json();
            });

            const fullMessages: GmailMessage[] = await Promise.all(emailPromises);

            const decodedEmails = fullMessages.map(msg => {
                const getHeader = (name: string) => msg.payload.headers.find(h => h.name.toLowerCase() === name.toLowerCase())?.value || '';
                return {
                    id: msg.id,
                    threadId: msg.threadId,
                    from: getHeader('From'),
                    subject: getHeader('Subject'),
                    date: getHeader('Date'),
                    snippet: msg.snippet,
                    body: getEmailBody(msg),
                    messageId: getHeader('Message-ID'),
                    references: getHeader('References'),
                };
            });
            
            decodedEmails.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

            setEmails(decodedEmails);
            if (decodedEmails.length > 0 && !selectedEmail) {
                setSelectedEmail(decodedEmails[0]);
            }
        } catch (e: any) {
            setError(`Error al cargar correos: ${e.message}`);
            toast({ variant: 'destructive', title: "Error al Cargar Correos", description: e.message });
        } finally {
            setIsLoading(false);
        }
    }, [toast, selectedEmail]);

    useEffect(() => {
        if (accessToken && user) {
            fetchAndSetEmails(accessToken);
        }
    }, [accessToken, user, fetchAndSetEmails]);


    const handleConnect = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            const provider = new GoogleAuthProvider();
            provider.addScope('https://www.googleapis.com/auth/gmail.readonly');
            provider.addScope('https://www.googleapis.com/auth/gmail.send');
            
            const result = await signInWithPopup(auth, provider);
            const credential = GoogleAuthProvider.credentialFromResult(result);
            
            if (!credential?.accessToken) {
                throw new Error('No se pudo obtener el token de acceso de Google.');
            }

            setUser(result.user);
            setAccessToken(credential.accessToken);
            localStorage.setItem('google_access_token', credential.accessToken);
            localStorage.setItem('google_token_timestamp', Date.now().toString());

            toast({ title: 'Conectado', description: 'Bandeja de entrada sincronizada.' });
        } catch (e: any) {
            console.error("Error de autenticación:", e);
            setError(`Error de conexión: ${e.message}`);
            toast({ variant: 'destructive', title: "Error de Conexión", description: e.message });
        } finally {
            setIsLoading(false);
        }
    }, [auth, toast]);

    const handleDisconnect = () => {
        setUser(null);
        setAccessToken(null);
        setEmails([]);
        setSelectedEmail(null);
        localStorage.removeItem('google_access_token');
        localStorage.removeItem('google_token_timestamp');
        toast({ title: 'Desconectado', description: 'Se ha cerrado la sesión de la bandeja de entrada.' });
    };

    const decodeBase64Utf8 = (base64Str: string) => {
        try {
            const standardBase64 = base64Str.replace(/-/g, '+').replace(/_/g, '/');
            const binaryString = atob(standardBase64);
            const bytes = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
                bytes[i] = binaryString.charCodeAt(i);
            }
            return new TextDecoder('utf-8').decode(bytes);
        } catch (e) {
            console.error("Base64 decoding error:", e);
            return "Error al decodificar el contenido.";
        }
    };
    
    const getEmailBody = (message: GmailMessage): string => {
        let encodedBody = '';
        const htmlPart = message.payload.parts?.find(part => part.mimeType === 'text/html');
        if (htmlPart?.body.data) {
            encodedBody = htmlPart.body.data;
        } else {
            const plainPart = message.payload.parts?.find(part => part.mimeType === 'text/plain');
            if (plainPart?.body.data) {
                const decodedText = decodeBase64Utf8(plainPart.body.data);
                return `<pre style="white-space: pre-wrap; font-family: sans-serif; font-size: 14px;">${decodedText}</pre>`;
            } else if (message.payload.body.data) {
                encodedBody = message.payload.body.data;
            }
        }
        
        if (encodedBody) {
            return decodeBase64Utf8(encodedBody);
        }
        
        return "Contenido no disponible.";
    };
    
    const handleGenerateExpediente = async () => {
        const iframe = document.getElementById('email-body-iframe') as HTMLIFrameElement;
        const element = iframe?.contentWindow?.document.body;

        if (!element) {
            toast({ variant: "destructive", title: "Error", description: "No se pudo encontrar el contenido del correo para capturar." });
            return;
        }

        toast({ title: "Generando Imagen...", description: "Preparando el contenido del correo para el análisis de IA." });
        
        try {
            const canvas = await html2canvas(element, { 
                scale: 2,
                useCORS: true,
                backgroundColor: '#ffffff',
                height: element.scrollHeight,
                width: element.scrollWidth,
            });
            const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
            
            sessionStorage.setItem('aiExpedienteDataUrl', dataUrl);
            sessionStorage.setItem('aiExpedienteGmailId', selectedEmail?.id || '');
            
            router.push('/admin/services/new?source=ai_email');

        } catch (error) {
            console.error("Error generating canvas:", error);
            toast({ variant: "destructive", title: "Error de Captura", description: "No se pudo generar la imagen del correo." });
        }
    };
    
    const handleSendReply = async () => {
        if (!replyBody || !selectedEmail || !accessToken || !user?.email) return;
        setIsSending(true);

        const to = selectedEmail.from;
        const subject = `Re: ${selectedEmail.subject}`;
        const inReplyTo = selectedEmail.messageId;
        const references = `${selectedEmail.references || ''} ${selectedEmail.messageId}`.trim();

        const emailLines = [
            `Content-Type: text/plain; charset="UTF-8"`,
            `To: ${to}`,
            `From: ${user.email}`,
            `Subject: ${subject}`,
            `In-Reply-To: ${inReplyTo}`,
            `References: ${references}`,
            '',
            replyBody
        ];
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
                    threadId: selectedEmail.threadId,
                })
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error.message || 'Error desconocido al enviar.');
            }

            toast({ title: "Respuesta Enviada", description: `Correo enviado a ${to}.` });
            setReplyBody('');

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

    if (!accessToken) {
        return (
            <div className="flex flex-col items-center justify-center h-full text-center p-8">
                 <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2"><Mail /> Correo Auxilia</h1>
                 <p className="text-muted-foreground mt-2 mb-6">
                    Conecta la bandeja de entrada de <span className="font-mono text-primary">agendamiento.auxilia@yotesalvo.cl</span>.
                </p>
                <Card className="w-full max-w-sm">
                    <CardHeader>
                        <CardTitle>Conectar a Gmail</CardTitle>
                        <CardDescription>Necesitas autorizar a la aplicación para leer y enviar correos en tu nombre.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {error && <Alert variant="destructive" className="mb-4"><AlertCircle className="h-4 w-4" /><AlertTitle>Error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
                        <Button className="w-full" onClick={handleConnect} disabled={isLoading}>
                            {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogIn className="mr-2 h-4 w-4" />}
                            Conectar con Google
                        </Button>
                    </CardContent>
                </Card>
            </div>
        );
    }
    
    return (
        <div className="h-[calc(100vh-8rem)] flex flex-col gap-6">
            <header className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2"><Mail /> Correo Auxilia</h1>
                    <p className="text-muted-foreground">
                        Bandeja de entrada de <span className="font-mono text-primary">{user?.email}</span>.
                    </p>
                </div>
                 <Button variant="outline" onClick={handleDisconnect} disabled={isLoading}>
                    <LogOut className="mr-2 h-4 w-4" />
                    Desconectar
                </Button>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6 flex-1 min-h-0">
                <Card className="md:col-span-1 lg:col-span-1 flex flex-col">
                    <CardHeader className="p-4 border-b flex flex-row items-center justify-between">
                        <CardTitle className="text-lg">Bandeja de Entrada</CardTitle>
                        <Button variant="ghost" size="icon" onClick={() => accessToken && fetchAndSetEmails(accessToken)} disabled={isLoading}>
                            <RefreshCw className={cn("h-4 w-4", isLoading && "animate-spin")} />
                        </Button>
                    </CardHeader>
                    <ScrollArea className="flex-1">
                        <CardContent className="p-0">
                            {isLoading && emails.length === 0 ? (
                                <div className="space-y-2 p-2">
                                    {Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}
                                </div>
                            ) : error ? (
                                <div className="p-4 text-center text-destructive">
                                    <AlertCircle className="mx-auto mb-2"/>
                                    <p className="text-sm">{error}</p>
                                </div>
                            ) : emails.length > 0 ? (
                                emails.map(email => (
                                    <div
                                        key={email.id}
                                        className={cn(
                                            "cursor-pointer p-3 border-b hover:bg-muted/50 transition-colors",
                                            selectedEmail?.id === email.id && "bg-muted"
                                        )}
                                        onClick={() => setSelectedEmail(email)}
                                    >
                                        <div className="flex justify-between items-start">
                                            <p className="font-semibold text-sm truncate pr-2">{email.from.split('<')[0].replace(/"/g, '').trim()}</p>
                                            <p className="text-xs text-muted-foreground flex-shrink-0">{formatDate(email.date)}</p>
                                        </div>
                                         <div className="flex items-center gap-2">
                                            {processedMessageIds.has(email.id) && (
                                                <Badge variant="secondary" className="bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300 text-xs px-1.5 py-0">
                                                    <Check className="h-3 w-3 mr-1"/>
                                                    PROCESADO
                                                </Badge>
                                            )}
                                            <p className="text-sm font-medium truncate">{email.subject}</p>
                                        </div>
                                        <p className="text-xs text-muted-foreground truncate">{email.snippet}</p>
                                    </div>
                                ))
                            ) : (
                                <p className="p-4 text-center text-sm text-muted-foreground">Bandeja de entrada vacía.</p>
                            )}
                        </CardContent>
                    </ScrollArea>
                </Card>

                <div className="md:col-span-2 lg:col-span-3 flex flex-col gap-6">
                    {selectedEmail ? (
                        <>
                        <Card className="flex flex-col flex-1">
                            <CardHeader className="p-4 border-b">
                                 <div className="flex justify-between items-center">
                                    <div className="flex-1 overflow-hidden">
                                        <CardTitle className="text-lg truncate">{selectedEmail.subject}</CardTitle>
                                        <CardDescription className="text-xs truncate">De: {selectedEmail.from}</CardDescription>
                                    </div>
                                    <Button onClick={handleGenerateExpediente}>
                                      <Sparkles className="mr-2 h-4 w-4" />
                                      Generar Expediente con IA
                                    </Button>
                                </div>
                            </CardHeader>
                            <CardContent className="flex-1 p-0 relative">
                                <iframe
                                    id="email-body-iframe"
                                    srcDoc={selectedEmail.body}
                                    className="w-full h-full border-0 absolute"
                                    sandbox="allow-same-origin"
                                />
                            </CardContent>
                        </Card>
                        <div className="space-y-4">
                             <Textarea value={replyBody} onChange={e => setReplyBody(e.target.value)} rows={5} placeholder="Escribe tu respuesta..." />
                             <div className="flex justify-end">
                                 <Button onClick={handleSendReply} disabled={isSending || !replyBody}>
                                    {isSending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                                    Enviar Respuesta
                                </Button>
                             </div>
                        </div>
                        </>
                    ) : !isLoading && (
                        <Card className="flex items-center justify-center flex-1">
                            <p className="text-muted-foreground">Selecciona un correo para leerlo.</p>
                        </Card>
                    )}
                </div>
            </div>
        </div>
    );
}
