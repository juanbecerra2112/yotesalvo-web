'use client';

import React, { useState, useEffect } from 'react';
import { getDatabase, ref, onValue } from 'firebase/database';
import { useFirebaseApp } from '@/firebase';
import { QRCodeSVG } from 'qrcode.react';
import { X, ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function WhatsAppBubble() {
    const firebaseApp = useFirebaseApp();
    const [status, setStatus] = useState<string>('DISCONNECTED');
    const [qrString, setQrString] = useState<string | null>(null);
    const [showModal, setShowModal] = useState(false);

    useEffect(() => {
        if (!firebaseApp) return;

        const db = getDatabase(firebaseApp);
        const statusRef = ref(db, 'whatsapp/status');
        const qrRef = ref(db, 'whatsapp/qr');

        const unsubscribeStatus = onValue(statusRef, (snapshot) => {
            const val = snapshot.val();
            setStatus(val || 'DISCONNECTED');
        });

        const unsubscribeQr = onValue(qrRef, (snapshot) => {
            setQrString(snapshot.val());
        });

        return () => {
            unsubscribeStatus();
            unsubscribeQr();
        };
    }, [firebaseApp]);

    const isConnected = status === 'CONNECTED';
    const isQrReady = status === 'QR_READY';

    return (
        <div className="fixed bottom-6 right-6 z-[100] flex flex-col items-end gap-4">
            {/* QR Modal / Status Info Overlay */}
            {showModal && (
                <Card className="w-72 shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300">
                    <CardHeader className="p-4 flex flex-row items-center justify-between space-y-0">
                        <CardTitle className="text-sm font-bold">Estado de WhatsApp</CardTitle>
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setShowModal(false)}>
                            <X className="h-4 w-4" />
                        </Button>
                    </CardHeader>
                    <CardContent className="p-4 pt-0 flex flex-col items-center gap-4">
                        {isConnected ? (
                            <div className="text-center py-4 space-y-2">
                                <div className="bg-green-100 text-green-700 p-3 rounded-full inline-block mx-auto">
                                    <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                                        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                                    </svg>
                                </div>
                                <p className="text-sm font-medium text-green-800">Vinculación Exitosa</p>
                                <p className="text-xs text-muted-foreground">El sistema está enviando notificaciones correctamente.</p>
                            </div>
                        ) : isQrReady && qrString ? (
                            <div className="flex flex-col items-center gap-3">
                                <div className="bg-white p-2 border rounded-lg shadow-sm">
                                    <QRCodeSVG value={qrString} size={180} />
                                </div>
                                <p className="text-xs text-center text-muted-foreground">Escanea este código con tu WhatsApp para vincular la cuenta operativa.</p>
                            </div>
                        ) : (
                            <div className="text-center py-4 text-muted-foreground">
                                <Loader2 className="h-8 w-8 animate-spin mx-auto mb-2 opacity-50" />
                                <p className="text-xs">Sincronizando estado...</p>
                            </div>
                        )}
                        <Button variant="outline" size="sm" className="w-full text-xs" asChild>
                            <a href="https://wa.me/56995997808" target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="mr-2 h-3 w-3" /> Soporte Técnico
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
                        "h-16 w-16 rounded-full shadow-lg flex items-center justify-center transition-all active:scale-95 group",
                        isConnected ? "bg-green-600 hover:bg-green-700" : "bg-slate-800 hover:bg-slate-900"
                    )}
                >
                    {/* Custom WhatsApp SVG Icon */}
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
                        "absolute -top-1 -right-1 h-5 w-5 rounded-full border-2 border-slate-50",
                        isConnected ? "bg-green-400" : isQrReady ? "bg-yellow-400 animate-pulse" : "bg-red-500"
                    )} />
                </button>
            </div>
        </div>
    );
}

function Loader2(props: any) {
    return (
        <svg
            {...props}
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
        </svg>
    );
}
