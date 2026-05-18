'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useFirebaseApp } from '@/firebase';
import { getDatabase, ref, onValue, set } from 'firebase/database';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Slider } from '@/components/ui/slider';
import { useToast } from '@/hooks/use-toast';
import { Brain, Save, Loader2, Info, ShieldCheck, Database, Fingerprint } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from '@/components/ui/badge';

export default function IAConfigPage() {
    const { toast } = useToast();
    const firebaseApp = useFirebaseApp();
    const db = useMemo(() => getDatabase(firebaseApp), [firebaseApp]);

    // --- ESTADOS DE CONFIGURACIÓN ---
    const [estadoGlobal, setEstadoGlobal] = useState(false);
    const [promptIdentidad, setPromptIdentidad] = useState('');
    const [promptConocimiento, setPromptConocimiento] = useState('');
    const [promptReglas, setPromptReglas] = useState('');
    const [temperatura, setTemperatura] = useState([0.5]); 

    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);

    // --- CARGA DE DATOS DESDE FIREBASE ---
    useEffect(() => {
        if (!db) return;

        const configRef = ref(db, 'configuracion_ia');
        const unsubscribe = onValue(configRef, (snapshot) => {
            const data = snapshot.val();
            if (data) {
                setEstadoGlobal(data.estado_global ?? false);
                setPromptIdentidad(data.prompt_identidad ?? '');
                setPromptConocimiento(data.prompt_conocimiento ?? '');
                setPromptReglas(data.prompt_reglas ?? '');
                setTemperatura([data.temperatura ?? 0.5]);
            }
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [db]);

    // --- ACCIÓN DE GUARDADO ---
    const handleSave = async () => {
        if (!db) return;

        setIsSaving(true);
        try {
            await set(ref(db, 'configuracion_ia'), {
                estado_global: estadoGlobal,
                prompt_identidad: promptIdentidad,
                prompt_conocimiento: promptConocimiento,
                prompt_reglas: promptReglas,
                temperatura: temperatura[0],
                ultimaActualizacion: Date.now()
            });

            toast({
                title: "Configuración Guardada",
                description: "La arquitectura de prompting ha sido actualizada correctamente.",
                variant: "default",
            });
        } catch (error: any) {
            console.error("Error al guardar config IA:", error);
            toast({
                variant: "destructive",
                title: "Error al guardar",
                description: "No se pudo actualizar la configuración en la base de datos.",
            });
        } finally {
            setIsSaving(false);
        }
    };

    if (isLoading) {
        return (
            <div className="flex h-full w-full items-center justify-center p-12">
                <div className="flex flex-col items-center gap-4">
                    <Loader2 className="h-10 w-10 animate-spin text-primary" />
                    <p className="text-sm font-medium text-muted-foreground uppercase tracking-widest">Cargando Módulos IA...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-6 max-w-5xl mx-auto p-4">
            <header className="flex flex-col gap-1">
                <h1 className="text-3xl font-black tracking-tighter flex items-center gap-2 uppercase text-slate-800">
                    <Brain className="text-primary h-8 w-8" /> 
                    Centro de Control IA
                </h1>
                <p className="text-muted-foreground">Configuración avanzada del motor cognitivo de YoTeSalvo.cl</p>
            </header>

            <div className="grid grid-cols-1 gap-6">
                {/* TARJETA 1: ESTADO OPERATIVO */}
                <Card className={cn("transition-all duration-500", estadoGlobal ? "border-primary/50 shadow-md" : "border-slate-200")}>
                    <CardHeader className="pb-4">
                        <div className="flex items-center justify-between">
                            <div className="space-y-1">
                                <CardTitle className="text-lg uppercase font-bold tracking-tight">Estado del Sistema</CardTitle>
                                <CardDescription>Activa o desactiva la respuesta automática del bot.</CardDescription>
                            </div>
                            <div className="flex items-center gap-3 bg-muted/30 p-2 px-4 rounded-full border">
                                <span className={cn("text-[10px] font-black uppercase tracking-widest", estadoGlobal ? "text-green-600" : "text-slate-400")}>
                                    {estadoGlobal ? 'En Línea' : 'Desactivado'}
                                </span>
                                <Switch 
                                    checked={estadoGlobal} 
                                    onCheckedChange={setEstadoGlobal} 
                                    className="data-[state=checked]:bg-green-500"
                                />
                            </div>
                        </div>
                    </CardHeader>
                    {estadoGlobal && (
                        <CardContent>
                            <Alert className="bg-blue-50 border-blue-200 text-blue-800">
                                <Info className="h-4 w-4 text-blue-600" />
                                <AlertTitle className="text-xs font-bold uppercase">Modo Autopilot Activo</AlertTitle>
                                <AlertDescription className="text-[11px] leading-relaxed">
                                    La IA procesará los mensajes entrantes utilizando la arquitectura de prompts definida a continuación.
                                </AlertDescription>
                            </Alert>
                        </CardContent>
                    )}
                </Card>

                {/* TARJETA 2: ARQUITECTURA DE PROMPTING */}
                <div className="grid grid-cols-1 gap-6">
                    <Card>
                        <CardHeader className="border-b bg-slate-50/50">
                            <CardTitle className="text-lg uppercase font-bold tracking-tight flex items-center gap-2">
                                <Fingerprint className="h-5 w-5 text-primary" />
                                1. Identidad y Rol (System Persona)
                            </CardTitle>
                            <CardDescription>Define quién es la IA, su nombre, tono y objetivo principal en la conversación.</CardDescription>
                        </CardHeader>
                        <CardContent className="pt-6">
                            <Textarea 
                                placeholder="Ej: Eres un ejecutivo experto de YoTeSalvo.cl. Tu nombre es 'Génesis'. Tu tono es profesional, cercano y resolutivo..."
                                className="min-h-[150px] font-mono text-sm leading-relaxed bg-slate-50/30 focus:bg-white transition-colors uppercase"
                                value={promptIdentidad}
                                onChange={(e) => setPromptIdentidad(e.target.value)}
                            />
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="border-b bg-slate-50/50">
                            <CardTitle className="text-lg uppercase font-bold tracking-tight flex items-center gap-2">
                                <Database className="h-5 w-5 text-primary" />
                                2. Base de Conocimiento (Knowledge Base)
                            </CardTitle>
                            <CardDescription>Ingresa en formato de lista los servicios, precios, tiempos de respuesta y enlaces importantes.</CardDescription>
                        </CardHeader>
                        <CardContent className="pt-6">
                            <Textarea 
                                placeholder="Ej: - Custodia Aeropuerto: $40.000 neto. - Tiempo de presentación: 1 hora antes. - Link Reservas: yotesalvo.cl/reservar"
                                className="min-h-[150px] font-mono text-sm leading-relaxed bg-slate-50/30 focus:bg-white transition-colors uppercase"
                                value={promptConocimiento}
                                onChange={(e) => setPromptConocimiento(e.target.value)}
                            />
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="border-b bg-slate-50/50">
                            <CardTitle className="text-lg uppercase font-bold tracking-tight flex items-center gap-2">
                                <ShieldCheck className="h-5 w-5 text-primary" />
                                3. Reglas de Oro (Guardrails)
                            </CardTitle>
                            <CardDescription>Define las prohibiciones, límites éticos y protocolos de escalamiento a humanos.</CardDescription>
                        </CardHeader>
                        <CardContent className="pt-6">
                            <Textarea 
                                placeholder="Ej: - NUNCA inventes precios que no estén en la base de conocimiento. - Si el cliente pide hablar con un humano, di 'Entiendo, te transfiero con un ejecutivo...'"
                                className="min-h-[150px] font-mono text-sm leading-relaxed bg-slate-50/30 focus:bg-white transition-colors uppercase"
                                value={promptReglas}
                                onChange={(e) => setPromptReglas(e.target.value)}
                            />
                        </CardContent>
                    </Card>
                </div>

                {/* TARJETA 3: PARÁMETROS TÉCNICOS */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg uppercase font-bold tracking-tight">Nivel de Creatividad (Temperatura)</CardTitle>
                        <CardDescription>Controla la variabilidad de las respuestas del modelo lingüístico.</CardDescription>
                    </CardHeader>
                    <CardContent className="pt-2">
                        <div className="space-y-8 py-4">
                            <div className="flex justify-between items-center">
                                <span className="text-xs font-bold text-slate-500 uppercase">Estricto (0.0)</span>
                                <Badge variant="secondary" className="font-mono text-sm px-4 py-1">
                                    {temperatura[0].toFixed(1)}
                                </Badge>
                                <span className="text-xs font-bold text-slate-500 uppercase">Creativo (1.0)</span>
                            </div>
                            <Slider 
                                value={temperatura} 
                                onValueChange={setTemperatura} 
                                max={1} 
                                step={0.1}
                                className="cursor-pointer"
                            />
                            <p className="text-[10px] text-center text-muted-foreground italic uppercase">
                                {temperatura[0] <= 0.3 ? 'Respuestas precisas y deterministas.' : 
                                 temperatura[0] <= 0.7 ? 'Equilibrio entre fluidez y exactitud.' : 
                                 'Alta variabilidad y tono conversacional libre.'}
                            </p>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* BOTÓN DE GUARDADO */}
            <div className="sticky bottom-6 flex justify-end">
                <Button 
                    size="lg" 
                    className="h-14 px-10 shadow-2xl font-black text-lg gap-3 uppercase tracking-tighter"
                    onClick={handleSave}
                    disabled={isSaving}
                >
                    {isSaving ? <Loader2 className="h-6 w-6 animate-spin" /> : <Save className="h-6 w-6" />}
                    Guardar Configuración
                </Button>
            </div>
        </div>
    );
}
