'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Mail, Loader2, Send, RefreshCcw, AlertCircle, Sparkles } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { sendComposedEmail, fetchEmails } from './actions';
import { Skeleton } from '@/components/ui/skeleton';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import html2canvas from 'html2canvas';
import { useRouter } from 'next/navigation';

interface Email {
  id: string | null | undefined;
  snippet: string | null | undefined;
  subject: string;
  from: string;
  date: string;
  body: string;
}

const replySchema = z.object({
  body: z.string().min(1, 'El cuerpo de la respuesta es requerido.'),
});
type ReplyFormData = z.infer<typeof replySchema>;

export default function CorreoAuxiliaPage() {
    const { toast } = useToast();
    const router = useRouter();
    const { register, handleSubmit, formState: { errors, isSubmitting }, reset } = useForm<ReplyFormData>({
        resolver: zodResolver(replySchema),
    });

    const [emails, setEmails] = useState<Email[]>([]);
    const [selectedEmail, setSelectedEmail] = useState<Email | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const getEmails = useCallback(async () => {
        setIsLoading(true);
        setError(null);
        try {
            const result = await fetchEmails();
            if (result.success) {
                const sortedEmails = (result.emails || []).sort((a, b) => {
                    return new Date(b.date).getTime() - new Date(a.date).getTime();
                });
                setEmails(sortedEmails);
                if (sortedEmails.length > 0 && !selectedEmail) {
                    setSelectedEmail(sortedEmails[0]);
                }
            } else {
                throw new Error(result.error);
            }
        } catch (e: any) {
            setError(e.message || 'Error desconocido al cargar correos.');
            toast({ variant: 'destructive', title: "Error al Cargar Correos", description: e.message });
        } finally {
            setIsLoading(false);
        }
    }, [toast, selectedEmail]);

    useEffect(() => {
        getEmails();
    }, []);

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
            
            router.push('/admin/services/new?source=ai_email');

        } catch (error) {
            console.error("Error generating canvas:", error);
            toast({ variant: "destructive", title: "Error de Captura", description: "No se pudo generar la imagen del correo." });
        }
    };

    const onReplySubmit = async (data: ReplyFormData) => {
        if (!selectedEmail) return;

        const result = await sendComposedEmail({
            to: selectedEmail.from,
            subject: `Re: ${selectedEmail.subject}`,
            body: data.body.replace(/\n/g, '<br>'),
        });

        if (result.success) {
            toast({ title: "Éxito", description: "Respuesta enviada." });
            reset();
        } else {
            toast({ variant: 'destructive', title: "Error al Enviar", description: result.message });
        }
    };
    
    const formatDate = (dateString: string) => {
        try {
            return format(new Date(dateString), "d MMM", { locale: es });
        } catch {
            return 'Fecha inválida';
        }
    }

    return (
        <div className="h-full flex flex-col gap-6">
            <header>
                <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2"><Mail /> Correo Auxilia</h1>
                <p className="text-muted-foreground">
                    Bandeja de entrada de <span className="font-mono text-primary">agendamiento.auxilia@yotesalvo.cl</span>.
                </p>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6 flex-1">
                <Card className="md:col-span-1 lg:col-span-1 flex flex-col">
                    <CardHeader className="flex flex-row items-center justify-between p-4 border-b">
                        <CardTitle className="text-lg">Bandeja de Entrada</CardTitle>
                        <Button variant="ghost" size="icon" onClick={getEmails} disabled={isLoading}>
                            <RefreshCcw className={cn("h-4 w-4", isLoading && "animate-spin")} />
                        </Button>
                    </CardHeader>
                    <ScrollArea className="flex-1">
                        <CardContent className="p-0">
                            {isLoading ? (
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
                                            "cursor-pointer p-3 border-b hover:bg-muted/50",
                                            selectedEmail?.id === email.id && "bg-muted"
                                        )}
                                        onClick={() => setSelectedEmail(email)}
                                    >
                                        <div className="flex justify-between items-start">
                                            <p className="font-semibold text-sm truncate pr-2">{email.from.split('<')[0].replace(/"/g, '').trim()}</p>
                                            <p className="text-xs text-muted-foreground flex-shrink-0">{formatDate(email.date)}</p>
                                        </div>
                                        <p className="text-sm font-medium truncate">{email.subject}</p>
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
                        <form onSubmit={handleSubmit(onReplySubmit)}>
                             <Card>
                                <CardHeader>
                                    <CardTitle className="text-lg">Responder</CardTitle>
                                </CardHeader>
                                <CardContent>
                                    <Textarea {...register('body')} rows={5} placeholder="Escribe tu respuesta..." />
                                    {errors.body && <p className="text-sm font-medium text-destructive mt-2">{errors.body.message}</p>}
                                </CardContent>
                                <CardContent className="flex justify-end">
                                     <Button type="submit" disabled={isSubmitting}>
                                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                                        Enviar Respuesta
                                    </Button>
                                </CardContent>
                            </Card>
                        </form>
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
