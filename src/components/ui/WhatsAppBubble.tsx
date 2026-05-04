'use client';

import React, { useState, useEffect, useRef } from 'react';
import { getDatabase, ref, onValue, push, query, limitToLast } from 'firebase/database';
import { useFirebaseApp } from '@/firebase';
import { QRCodeSVG } from 'qrcode.react';
import { X, Loader2, Send, MessageCircle, User } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

// Función para limpiar el ID interno de WhatsApp y dejar el número legible
const cleanPhoneNumber = (id: string) => {
    if (!id) return 'Desconocido';
    return id.split('@')[0]; // Corta todo lo que esté después del "@" (ej: @c.us o @lid)
};

export default function WhatsAppBubble() {
    const firebaseApp = useFirebaseApp();
    const [status, setStatus] = useState<string>('LOADING');
    const [qrString, setQrString] = useState<string | null>(null);
    const [showModal, setShowModal] = useState(false);
    
    const [messages, setMessages] = useState<any[]>([]);
    const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
    const [outMsg, setOutMsg] = useState('');
    const messagesEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!firebaseApp) return;

        const db = getDatabase(firebaseApp);
        const whatsappRef = ref(db, 'whatsapp/status');
        const qrRef = ref(db, 'whatsapp/qr');

        const unsubStatus = onValue(whatsappRef, (snapshot) => setStatus(snapshot.val() || 'DISCONNECTED'));
        const unsubQr = onValue(qrRef, (snapshot) => setQrString(snapshot.val() || null));

        // Escuchar los últimos 100 mensajes para agrupar
        const msgsQuery = query(ref(db, 'whatsapp/messages'), limitToLast(100));
        const unsubMsgs = onValue(msgsQuery, (snapshot) => {
            const arr: any[] = [];
            snapshot.forEach((child) => {
                arr.push({ id: child.key, ...child.val() });
            });
            setMessages(arr);
            setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
        });

        return () => { unsubStatus(); unsubQr(); unsubMsgs(); };
    }, [firebaseApp]);

    const isConnected = status === 'CONNECTED';

    // Agrupar mensajes por conversación
    const chatGroups = messages.reduce((acc, msg) => {
        const contactId = msg.fromMe ? msg.to : msg.from;
        if (!contactId) return acc;
        if (!acc[contactId]) acc[contactId] = [];
        acc[contactId].push(msg);
        return acc;
    }, {} as Record<string, any[]>);

    // Ordenar chats por el más reciente
    const chatList = Object.keys(chatGroups).sort((a, b) => {
        const lastA = chatGroups[a][chatGroups[a].length - 1];
        const lastB = chatGroups[b][chatGroups[b].length - 1];
        return (lastB?.timestamp || 0) - (lastA?.timestamp || 0);
    });

    // Autoseleccionar el primer chat al abrir
    useEffect(() => {
        if (!selectedChatId && chatList.length > 0) {
            setSelectedChatId(chatList[0]);
        }
    }, [chatList, selectedChatId]);

    const handleSendMessage = () => {
        if (!selectedChatId || !outMsg.trim() || !firebaseApp) return;
        
        const db = getDatabase(firebaseApp);
        const outboxRef = ref(db, 'whatsapp/outbox');
        
        push(outboxRef, {
            phone: selectedChatId, // Enviamos al ID original intacto para que no falle
            message: outMsg
        });
        
        setOutMsg('');
    };

    return (
        <div className="fixed bottom-6 right-6 z-[999] flex flex-col items-end gap-4">
            {showModal && (
                <Card className={cn(
                    "shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300 border-primary/20 overflow-hidden",
                    isConnected ? "w-[600px] h-[450px] flex flex-col" : "w-72"
                )}>
                    <CardHeader className="p-3 flex flex-row items-center justify-between border-b bg-slate-900 text-white m-0">
                        <CardTitle className="text-sm font-bold flex items-center gap-2">
                            {isConnected && <MessageCircle className="w-4 h-4 text-green-400" />}
                            {isConnected ? 'Central de Mensajes' : 'WhatsApp Operativo'}
                        </CardTitle>
                        <Button variant="ghost" size="icon" className="h-6 w-6 text-white hover:bg-slate-800" onClick={() => setShowModal(false)}>
                            <X className="h-4 w-4" />
                        </Button>
                    </CardHeader>
                    
                    <CardContent className="p-0 flex-1 flex overflow-hidden">
                        {isConnected ? (
                            <div className="flex w-full h-full">
                                {/* COLUMNA IZQUIERDA: Lista de Contactos */}
                                <div className="w-1/3 border-r bg-slate-50 overflow-y-auto">
                                    {chatList.length === 0 ? (
                                        <p className="text-xs text-center text-slate-400 p-4">No hay chats recientes</p>
                                    ) : (
                                        chatList.map((chatId) => (
                                            <button
                                                key={chatId}
                                                onClick={() => setSelectedChatId(chatId)}
                                                className={cn(
                                                    "w-full text-left p-3 border-b hover:bg-slate-100 transition-colors flex items-center gap-3",
                                                    selectedChatId === chatId ? "bg-green-50 border-l-4 border-l-green-500" : ""
                                                )}
                                            >
                                                <div className="bg-slate-200 p-2 rounded-full">
                                                    <User className="w-4 h-4 text-slate-500" />
                                                </div>
                                                <div className="overflow-hidden">
                                                    <p className="text-xs font-bold text-slate-700 truncate">
                                                        +{cleanPhoneNumber(chatId)}
                                                    </p>
                                                    <p className="text-[10px] text-slate-500 truncate mt-0.5">
                                                        {chatGroups[chatId][chatGroups[chatId].length - 1].body}
                                                    </p>
                                                </div>
                                            </button>
                                        ))
                                    )}
                                </div>

                                {/* COLUMNA DERECHA: Historial y Envío */}
                                <div className="w-2/3 flex flex-col bg-[#efeae2]">
                                    {/* Historial */}
                                    <div className="flex-1 overflow-y-auto p-4 space-y-3">
                                        {!selectedChatId ? (
                                            <div className="h-full flex items-center justify-center text-slate-400 text-xs">
                                                Selecciona un chat para conversar
                                            </div>
                                        ) : (
                                            chatGroups[selectedChatId]?.map((msg) => (
                                                <div key={msg.id} className={cn("flex flex-col max-w-[85%]", msg.fromMe ? "ml-auto items-end" : "mr-auto items-start")}>
                                                    <div className={cn("px-3 py-1.5 rounded-lg text-sm shadow-sm relative", msg.fromMe ? "bg-[#d9fdd3] text-slate-800" : "bg-white text-slate-800")}>
                                                        {msg.body}
                                                    </div>
                                                </div>
                                            ))
                                        )}
                                        <div ref={messagesEndRef} />
                                    </div>

                                    {/* Input de Envío */}
                                    {selectedChatId && (
                                        <div className="p-3 bg-slate-100 flex gap-2 border-t border-slate-200">
                                            <Input 
                                                placeholder="Escribe un mensaje..." 
                                                className="flex-1 h-10 border-none shadow-sm text-sm rounded-full px-4" 
                                                value={outMsg}
                                                onChange={(e) => setOutMsg(e.target.value)}
                                                onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                                            />
                                            <Button size="icon" className="h-10 w-10 rounded-full bg-green-500 hover:bg-green-600 shrink-0 shadow-sm" onClick={handleSendMessage}>
                                                <Send className="h-4 w-4 text-white ml-0.5" />
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : status === 'QR_READY' && qrString ? (
                            <div className="flex-1 p-6 flex flex-col items-center justify-center animate-in fade-in">
                                <div className="bg-white p-3 border-2 border-primary/10 rounded-xl shadow-inner mb-4">
                                    <QRCodeSVG value={qrString} size={180} level="H" includeMargin />
                                </div>
                                <p className="text-[11px] font-bold text-slate-700">ESCANEÁ EL CÓDIGO QR</p>
                            </div>
                        ) : (
                            <div className="flex-1 flex flex-col items-center justify-center">
                                <Loader2 className="h-8 w-8 animate-spin mb-3 text-slate-400" />
                                <p className="text-xs font-medium text-slate-500">Sincronizando...</p>
                            </div>
                        )}
                    </CardContent>
                </Card>
            )}

            <div className="relative">
                <button
                    onClick={() => setShowModal(!showModal)}
                    className={cn(
                        "h-16 w-16 rounded-full shadow-2xl flex items-center justify-center transition-all hover:scale-105 active:scale-95 group",
                        isConnected ? "bg-[#25D366] text-white" : "bg-slate-800 text-white"
                    )}
                >
                    <MessageCircle className="h-7 w-7" fill="currentColor" />
                    <div className={cn("absolute top-0 right-0 h-4 w-4 rounded-full border-2 border-white", isConnected ? "bg-green-300" : "bg-yellow-400")} />
                </button>
            </div>
        </div>
    );
}