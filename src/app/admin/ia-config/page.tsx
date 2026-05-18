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
import { Brain, Save, Loader2, Info, AlertCircle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function IAConfigPage() {
    const { toast } = useToast();
    const firebaseApp = useFirebaseApp();
    const db = useMemo(() => getDatabase(firebaseApp), [firebaseApp]);

    // --- ESTADOS DE CONFIGURACIÓN ---
    const [estadoGlobal, setEstadoGlobal] = useState(false);
    const [promptMaestro, setPromptMaestro] = useState('');
    const [temperatura, setTemperatura] = useState([0.5]); // Slider usa arrays en Radix

    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);

    // --- CARGA DE DATOS DESDE FIREBASE ---
    useEffect(() => {
        if (!db) return;

        const configRef = ref(db, 'configuracion_ia');
        const unsubscribe = onSnapshot(configRef, (snapshot) => {
            const data = snapshot.val();
            if (data) {
                setEstadoGlobal(data.estado_global ?? false);
                setPromptMaestro(data.prompt_maestro ?? '');
                setTemperatura([data.temperatura ?? 0.5]);
            }
            setIsLoading(false);
        });

        function onSnapshot(reference: any, callback: (s: any) => void) {
            return onValue(reference, callback);
        }

        return () => unsubscribe();
    }, [db]);

    // --- ACCIÓN DE GUARDADO ---
    const handleSave = async () => {
        if (!db) return;

        setIsSaving(true);
        try {
            await set(ref(db, 'configuracion_ia'), {
                estado_global: estadoGlobal,
                prompt_maestro: promptMaestro,
                temperatura: temperatura[0],
                ultimaActualizacion: Date.now()
            });

            toast({
                title: "Configuración Guardada",
                description: "Los cambios en el Ejecutivo Virtual se han aplicado correctamente.",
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
                    <p className="text-sm font-medium text-muted-foreground uppercase tracking-widest">Cargando Cerebro IA...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-6 max-w-4xl mx-auto p-4">
            <header className="flex flex-col gap-1">
                <h1 className="text-3xl font-black tracking-tighter flex items-center gap-2 uppercase">
                    <Brain className="text-primary h-8 w-8" /> 
                    Centro de Control IA
                </h1>
                <p className="text-muted-foreground">Configura el comportamiento y las reglas de negocio del Ejecutivo Virtual.</p>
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
                                    La IA responderá a todos los mensajes entrantes de clientes no identificados o que soliciten información general.
                                </AlertDescription>
                            </Alert>
                        </CardContent>
                    )}
                </Card>

                {/* TARJETA 2: PROMPT MAESTRO */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg uppercase font-bold tracking-tight flex items-center gap-2">
                            Instrucciones del Sistema
                        </CardTitle>
                        <CardDescription>Define la personalidad, el tono y las reglas de oro para las respuestas.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="space-y-2">
                            <Label className="text-[10px] font-black uppercase text-slate-500">Prompt Maestro (System Instructions)</Label>
                            <Textarea 
                                placeholder="Ej: Eres un ejecutivo experto de Yotesalvo.cl. Tu tono es profesional y servicial..."
                                className="min-h-[300px] font-mono text-sm leading-relaxed bg-slate-50 focus:bg-white transition-colors uppercase"
                                value={promptMaestro}
                                onChange={(e) => setPromptMaestro(e.target.value)}
                            />
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="p-3 rounded-lg border bg-muted/20 space-y-1">
                                <p className="text-[10px] font-bold text-primary uppercase">Reglas recomendadas:</p>
                                <ul className="text-[10px] text-muted-foreground list-disc pl-4 space-y-0.5 uppercase">
                                    <li>No inventar precios no configurados.</li>
                                    <li>Siempre saludar con el nombre del cliente si existe.</li>
                                    <li>Pedir número de teléfono si el chat no está vinculado.</li>
                                </ul>
                            </div>
                            <div className="p-3 rounded-lg border bg-muted/20 space-y-1">
                                <p className="text-[10px] font-bold text-primary uppercase">Variables de contexto:</p>
                                <ul className="text-[10px] text-muted-foreground list-disc pl-4 space-y-0.5 uppercase">
                                    <li>{"{{cliente_nombre}}"} - Nombre detectado.</li>
                                    <li>{"{{prestaciones}}"} - Lista de servicios disponibles.</li>
                                </ul>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* TARJETA 3: PARÁMETROS TÉCNICOS */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg uppercase font-bold tracking-tight">Nivel de Creatividad</CardTitle>
                        <CardDescription>Controla qué tan "libre" es la IA al redactar las respuestas.</CardDescription>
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
                                {temperatura[0] <= 0.3 ? 'Ideal para respuestas técnicas y procesos rígidos.' : 
                                 temperatura[0] <= 0.7 ? 'Balance óptimo entre naturalidad y precisión.' : 
                                 'Altamente conversacional, puede variar mucho las respuestas.'}
                            </p>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* BOTÓN DE GUARDADO FLOTANTE O FIJO */}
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
