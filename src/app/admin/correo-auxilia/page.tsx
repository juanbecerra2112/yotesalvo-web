'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection } from 'firebase/firestore';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import html2canvas from 'html2canvas';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { Sparkles, Loader2, Inbox, MailOpen, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { extractServiceFromImage } from '@/ai/flows/extract-service-from-image-flow';
import type { Company, ServiceType } from '@/lib/types';
import { fetchEmails } from './actions';

interface GmailMessage {
    id: string;
    from: string;
    subject: string;
    date: string;
    body: string;
}

export default function CorreoAuxiliaPage() {
    const firestore = useFirestore();
    const router = useRouter();
    const { toast } = useToast();
    
    // State
    const [emails, setEmails] = useState<GmailMessage[]>([]);
    const [selectedEmail, setSelectedEmail] = useState<GmailMessage | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const emailRenderRef = useRef<HTMLDivElement>(null); // For html2canvas

    // Firestore data
    const companiesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'companies') : null, [firestore]);
    const { data: companies } = useCollection<Company>(companiesQuery);
    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const getAndSetEmails = useCallback(async () => {
        setIsLoading(true);
        try {
            const fetchedEmails = await fetchEmails();
            // The API should already return them sorted, but we can re-sort just in case.
            const sorted = [...fetchedEmails].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
            setEmails(sorted);
            
            // If nothing is selected, or the selected email is not in the new list, select the first one.
            if (!selectedEmail || !sorted.some(e => e.id === selectedEmail.id)) {
                setSelectedEmail(sorted[0] || null);
            }
        } catch (e: any) {
            toast({
                variant: 'destructive',
                title: "Error al cargar correos",
                description: e.message || "No se pudo conectar con Gmail."
            });
            setEmails([]);
        } finally {
            setIsLoading(false);
            setIsRefreshing(false);
        }
    }, [toast, selectedEmail]);

    useEffect(() => {
        getAndSetEmails();
        // We only want this to run once on mount. getAndSetEmails is memoized.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleRefresh = async () => {
        setIsRefreshing(true);
        toast({ title: 'Actualizando bandeja de entrada...' });
        await getAndSetEmails();
        toast({ title: 'Bandeja de entrada actualizada.' });
    };

    const handleGenerateWithAI = async () => {
        if (!emailRenderRef.current || !serviceTypes || !companies) {
            toast({ variant: 'destructive', title: 'Error', description: 'No se puede procesar el correo o faltan datos maestros.' });
            return;
        }

        setIsAnalyzing(true);
        toast({ title: 'Análisis en progreso', description: 'Generando imagen del correo y enviando a la IA...' });

        try {
            // Using the hidden div for a stable canvas capture
            const canvas = await html2canvas(emailRenderRef.current, { 
                useCORS: true,
                backgroundColor: '#ffffff',
                windowWidth: 800, // Fixed width for consistency
            });
            const photoDataUri = canvas.toDataURL('image/jpeg', 0.9);

            const aiInput = {
                photoDataUri,
                serviceTypes: serviceTypes.map(st => ({ id: st.id, name: st.name })),
                companies: companies.map(c => ({ id: c.id, name: c.name })),
            };
            
            const result = await extractServiceFromImage(aiInput);
            
            sessionStorage.setItem('aiExpedienteData', JSON.stringify(result));
            router.push('/admin/services/new');

        } catch (error: any) {
            console.error("Error generating expediente with AI:", error);
            toast({ variant: 'destructive', title: 'Error de IA', description: `No se pudo procesar la solicitud: ${error.message}` });
        } finally {
            setIsAnalyzing(false);
        }
    };


    return (
        <div className="h-[calc(100vh-theme(spacing.20))] flex flex-col gap-6">
            <header>
                <h1 className="text-3xl font-bold tracking-tight">Correo Auxilia</h1>
                <p className="text-muted-foreground">
                    Bandeja de entrada de <span className="font-mono text-primary">agendamiento.auxilia@yotesalvo.cl</span>.
                </p>
            </header>
            
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 flex-1 min-h-0">
                <Card className="md:col-span-1 flex flex-col">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle>Bandeja de Entrada</CardTitle>
                        <Button variant="ghost" size="icon" onClick={handleRefresh} disabled={isRefreshing || isLoading}>
                            <RefreshCw className={cn("h-4 w-4", (isRefreshing || isLoading) && "animate-spin")} />
                        </Button>
                    </CardHeader>
                    <CardContent className="p-2 flex-1 min-h-0">
                        <ScrollArea className="h-full">
                            {isLoading ? (
                                <div className="space-y-2 p-2">
                                    <Skeleton className="h-16 w-full" />
                                    <Skeleton className="h-16 w-full" />
                                    <Skeleton className="h-16 w-full" />
                                    <Skeleton className="h-16 w-full" />
                                </div>
                            ) : (
                                emails.map(email => (
                                    <button
                                        key={email.id}
                                        onClick={() => setSelectedEmail(email)}
                                        className={cn(
                                            "w-full text-left p-3 rounded-lg border-b transition-colors",
                                            selectedEmail?.id === email.id ? "bg-muted" : "hover:bg-muted/50"
                                        )}
                                    >
                                        <div className="flex justify-between items-center text-sm font-semibold">
                                            <p className="truncate">{email.from}</p>
                                            <p className="text-xs text-muted-foreground shrink-0">{format(new Date(email.date), 'dd MMM', {locale: es})}</p>
                                        </div>
                                        <p className="text-sm truncate mt-1">{email.subject}</p>
                                    </button>
                                ))
                            )}
                        </ScrollArea>
                    </CardContent>
                </Card>

                <Card className="md:col-span-3 flex flex-col">
                    {selectedEmail ? (
                        <>
                            {/* Hidden element for html2canvas to capture */}
                            <div style={{ position: 'fixed', left: '-9999px', top: 0, width: '800px', backgroundColor: 'white', padding: '16px' }} ref={emailRenderRef}>
                                <div dangerouslySetInnerHTML={{ __html: selectedEmail.body }} />
                            </div>

                            <CardHeader className="border-b">
                                <CardTitle className="text-xl">{selectedEmail.subject}</CardTitle>
                                <CardDescription>De: {selectedEmail.from} | {format(new Date(selectedEmail.date), 'PPpp', { locale: es })}</CardDescription>
                                <div className="pt-4">
                                     <Button onClick={handleGenerateWithAI} disabled={isAnalyzing}>
                                        {isAnalyzing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                                        {isAnalyzing ? 'Procesando...' : 'Generar Expediente con IA'}
                                    </Button>
                                </div>
                            </CardHeader>
                            <CardContent className="p-0 flex-1 min-h-0 relative">
                                <iframe
                                    srcDoc={`
                                        <!DOCTYPE html>
                                        <html>
                                            <head>
                                                <base target="_blank">
                                                <style>
                                                    body { 
                                                        margin: 0; 
                                                        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
                                                        background-color: transparent !important;
                                                        color: hsl(var(--foreground));
                                                    } 
                                                    a { color: hsl(var(--primary)); }
                                                </style>
                                            </head>
                                            <body>
                                                <div style="padding: 1.5rem;">
                                                    ${selectedEmail.body}
                                                </div>
                                            </body>
                                        </html>
                                    `}
                                    title="Contenido del Correo"
                                    className="absolute inset-0 w-full h-full border-none bg-transparent"
                                    sandbox="allow-same-origin"
                                />
                            </CardContent>
                        </>
                    ) : (
                        <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
                            {isLoading ? (
                                <Loader2 className="h-8 w-8 animate-spin" />
                            ) : emails.length > 0 ? (
                                <>
                                    <MailOpen className="h-12 w-12" />
                                    <p className="mt-4">Selecciona un correo para verlo.</p>
                                </>
                            ) : (
                                <>
                                     <Inbox className="h-12 w-12" />
                                    <p className="mt-4">No se encontraron correos.</p>
                                </>
                            )}
                        </div>
                    )}
                </Card>
            </div>
        </div>
    );
}
