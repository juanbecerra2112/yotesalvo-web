'use client';

import React, { useState, useMemo, useRef } from 'react';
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
import { Sparkles, Loader2, Inbox, MailOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { extractServiceFromImage } from '@/ai/flows/extract-service-from-image-flow';
import type { Company, ServiceType } from '@/lib/types';
import { mockEmails } from './mock-emails'; // Using mock data as per plan

export default function CorreoAuxiliaPage() {
    const firestore = useFirestore();
    const router = useRouter();
    const { toast } = useToast();
    
    // For now, we use mock data. In a real scenario, this would be a useEffect fetching from a server action.
    const [emails, setEmails] = useState(mockEmails);
    const [selectedEmail, setSelectedEmail] = useState(mockEmails[0] || null);
    const [isLoading, setIsLoading] = useState(false);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const emailContentRef = useRef<HTMLDivElement>(null);

    const companiesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'companies') : null, [firestore]);
    const { data: companies } = useCollection<Company>(companiesQuery);

    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const handleGenerateWithAI = async () => {
        if (!emailContentRef.current || !serviceTypes || !companies) {
            toast({ variant: 'destructive', title: 'Error', description: 'No se puede procesar el correo o faltan datos maestros.' });
            return;
        }

        setIsAnalyzing(true);
        toast({ title: 'Análisis en progreso', description: 'Generando imagen del correo y enviando a la IA...' });

        try {
            const canvas = await html2canvas(emailContentRef.current, { 
                useCORS: true,
                backgroundColor: '#ffffff'
            });
            const photoDataUri = canvas.toDataURL('image/jpeg', 0.9);

            const aiInput = {
                photoDataUri,
                serviceTypes: serviceTypes.map(st => ({ id: st.id, name: st.name })),
                companies: companies.map(c => ({ id: c.id, name: c.name })),
            };
            
            const result = await extractServiceFromImage(aiInput);
            
            // Store result in session storage and redirect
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
                    <CardHeader>
                        <CardTitle>Bandeja de Entrada</CardTitle>
                    </CardHeader>
                    <CardContent className="p-2 flex-1 min-h-0">
                        <ScrollArea className="h-full">
                            {isLoading ? (
                                <div className="space-y-2 p-2">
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
                            <CardContent className="p-0 flex-1 min-h-0">
                                <ScrollArea className="h-full">
                                    <div ref={emailContentRef} className="p-6">
                                         <div dangerouslySetInnerHTML={{ __html: selectedEmail.body }} />
                                    </div>
                                </ScrollArea>
                            </CardContent>
                        </>
                    ) : (
                        <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
                            {isLoading ? (
                                <Loader2 className="h-8 w-8 animate-spin" />
                            ) : (
                                <>
                                    <MailOpen className="h-12 w-12" />
                                    <p className="mt-4">Selecciona un correo para verlo.</p>
                                </>
                            )}
                        </div>
                    )}
                </Card>
            </div>
        </div>
    );
}
