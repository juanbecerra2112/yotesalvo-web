'use client';

import React, { useState, useEffect } from 'react';
import { getDatabase, ref, onValue, set } from 'firebase/database';
import { useFirebaseApp } from '@/firebase';
import { QRCodeSVG } from 'qrcode.react';
import { X, ExternalLink, Loader2, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function WhatsAppBubble() {
    const firebaseApp = useFirebaseApp();
    const [status, setStatus] = useState<string>('LOADING');
    const [qrString, setQrString] = useState<string | null>(null);
    const [showModal, setShowModal] = useState(false);

    useEffect(() => {
        if (!firebaseApp) return;

        const db = getDatabase(firebaseApp);
        const whatsappRef = ref(db, 'whatsapp');

        // Lógica de prueba automática: Si no hay datos, inicializamos con un valor de prueba
        // para verificar que la UI reacciona correctamente.
        onValue(whatsappRef, (snapshot) => {
            const data = snapshot.val();
            if (!data) {
                console.log("RTDB vacía, enviando datos de prueba...");
                set(whatsappRef, {
                    status: 'QR_READY',
                    qr: 'https://yotesalvo.cl - QR DE PRUEBA'
                });
            } else {
                setStatus(data.status || 'DISCONNECTED');
                setQrString(data.qr || null);
            }
        }, { onlyOnce: false });

        const unsubscribe = onValue(whatsappRef, (snapshot) => {
            const data = snapshot.val();
            if (data) {
                setStatus(data.status || 'DISCONNECTED');
                setQrString(data.qr || null);
            }
        });

        return () => unsubscribe();
    }, [firebaseApp]);

    const isConnected = status === 'CONNECTED';
    const isQrReady = status === 'QR_READY';

    return (
        <div className="fixed bottom-6 right-6 z-[999] flex flex-col items-end gap-4">
            {/* QR Modal / Status Info Overlay */}
            {showModal && (
                <Card className="w-72 shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300 border-primary/20">
                    <CardHeader className="p-4 flex flex-row items-center justify-between space-y-0 border-b">
                        <CardTitle className="text-sm font-bold">WhatsApp Operativo</CardTitle>
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setShowModal(false)}>
                            <X className="h-4 w-4" />
                        </Button>
                    </CardHeader>
                    <CardContent className="p-4 flex flex-col items-center gap-4">
                        {isConnected ? (
                            <div className="text-center py-4 space-y-3 animate-in zoom-in-95 duration-300">
                                <div className="bg-green-100 text-green-600 p-3 rounded-full inline-block mx-auto border border-green-200">
                                    <CheckCircle2 className="w-10 h-10" />
                                </div>
                                <div>
                                    <p className="text-sm font-bold text-green-800 uppercase tracking-tight">Sesión Activa</p>
                                    <p className="text-[11px] text-muted-foreground leading-tight mt-1">El sistema está procesando notificaciones en tiempo real.</p>
                                </div>
                            </div>
                        ) : isQrReady && qrString ? (
                            <div className="flex flex-col items-center gap-4 animate-in fade-in duration-500">
                                <div className="bg-white p-3 border-2 border-primary/10 rounded-xl shadow-inner">
                                    <QRCodeSVG value={qrString} size={180} level="H" includeMargin />
                                </div>
                                <div className="text-center space-y-1">
                                    <p className="text-[11px] font-medium text-slate-700">ESCANEÁ EL CÓDIGO QR</p>
                                    <p className="text-[10px] text-muted-foreground leading-tight px-2">Vincularás la cuenta agendamiento.auxilia@yotesalvo.cl con el sistema.</p>
                                </div>
                            </div>
                        ) : (
                            <div className="text-center py-8">
                                <Loader2 className="h-8 w-8 animate-spin mx-auto mb-3 text-primary/40" />
                                <p className="text-xs font-medium text-muted-foreground">Sincronizando con el servidor...</p>
                                <p className="text-[9px] mt-4 italic text-muted-foreground/50 px-4">Si esta pantalla no cambia, asegúrese de que el microservicio de WhatsApp esté encendido.</p>
                            </div>
                        )}
                        
                        <Separator />
                        
                        <Button variant="outline" size="sm" className="w-full text-[10px] h-8" asChild>
                            <a href="https://wa.me/56995997808" target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="mr-2 h-3 w-3" /> SOPORTE TÉCNICO
                            </a>
                        </Button>
                    </CardContent>
                </Card>
            )}

            {/* The Floating Bubble */}
            <div className="relative">
                <button
                    onClick={() => setShowModal(!showModal)}
                    className={cn(
                        "h-16 w-16 rounded-full shadow-2xl flex items-center justify-center transition-all active:scale-95 group border-4 border-white dark:border-slate-800",
                        isConnected ? "bg-green-500 hover:bg-green-600 shadow-green-200" : "bg-slate-800 hover:bg-slate-900"
                    )}
                >
                    <svg
                        className="h-8 w-8 text-white group-hover:scale-110 transition-transform"
                        fill="currentColor"
                        viewBox="0 0 24 24"
                        xmlns="http://www.w3.org/2000/svg"
                    >
                        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.048-.67.15-.197.198-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.099-.198.05-.371-.025-.52l-.968-2.323c-.222-.511-.445-.588-.644-.588-.197 0-.42.025-.618.025-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871-.118.571-.355 1.758-2.16 2.006-2.864.248-.704.248-1.289.173-1.414-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.89 9.89 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c0-5.455 4.436-9.891 9.891-9.891 2.72 0 5.291 1.056 7.243 2.996s2.996 4.522 2.996 7.243-1.056 5.291-2.996 7.243a9.87 9.87 0 0 1-7.243 2.996zm0-18c-4.411 0-8 3.589-8 8s3.589 8 8 8 8-3.589 8-8-3.589-8-8-8z" />
                    </svg>

                    {/* Notification/Status Indicator */}
                    <div className={cn(
                        "absolute -top-1 -right-1 h-5 w-5 rounded-full border-2 border-white dark:border-slate-800",
                        isConnected ? "bg-green-400" : isQrReady ? "bg-yellow-400 animate-pulse" : "bg-red-500"
                    )} />
                </button>
            </div>
        </div>
    );
}

const Separator = () => <div className="w-full h-px bg-slate-100" />;
