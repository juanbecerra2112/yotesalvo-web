'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getDatabase, ref, onValue, push, query, limitToLast } from 'firebase/database';
import { useFirebaseApp } from '@/firebase';
import { QRCodeSVG } from 'qrcode.react';
import { X, Loader2, Send, MessageCircle, User, Plus, ArrowLeft, CornerUpLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const cleanPhoneNumber = (id: string) => {
    if (!id) return 'Desconocido';
    return id.split('@')[0]; 
};

export default function WhatsAppBubble() {
    const firebaseApp = useFirebaseApp();
    const [status, setStatus] = useState<string>('LOADING');
    const [qrString, setQrString] = useState<string | null>(null);
    const [showModal, setShowModal] = useState(false);
    
    const [messages, setMessages] = useState<any[]>([]);
    const [contacts, setContacts] = useState<Record<string, any>>({}); 
    const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
    const [outMsg, setOutMsg] = useState('');
    const [isNewChatMode, setIsNewChatMode] = useState(false);
    const [newPhone, setNewPhone] = useState('');

    // --- ESTADO PARA RESPUESTAS ---
    const [replyingTo, setReplyingTo] = useState<{ messageId: string, body: string } | null>(null);
    
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // --- LÓGICA DE ARRASTRE ---
    const [position, setPosition] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
    const [hasMoved, setHasMoved] = useState(false);
    const bubbleRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const updateInitialPos = () => {
            setPosition({
                x: window.innerWidth - 80,
                y: window.innerHeight - 80
            });
        };
        updateInitialPos();
        window.addEventListener('resize', updateInitialPos);
        return () => window.removeEventListener('resize', updateInitialPos);
    }, []);

    const handleMouseDown = (e: React.MouseEvent | React.TouchEvent) => {
        const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
        const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
        setIsDragging(true);
        setHasMoved(false);
        setDragStart({ x: clientX - position.x, y: clientY - position.y });
    };

    const handleMouseMove = useCallback((e: MouseEvent | TouchEvent) => {
        if (!isDragging) return;
        const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
        const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
        let newX = clientX - dragStart.x;
        let newY = clientY - dragStart.y;
        const margin = 20;
        newX = Math.max(margin, Math.min(newX, window.innerWidth - 80));
        newY = Math.max(margin, Math.min(newY, window.innerHeight - 80));
        if (Math.abs(newX - position.x) > 5 || Math.abs(newY - position.y) > 5) setHasMoved(true);
        setPosition({ x: newX, y: newY });
    }, [isDragging, dragStart, position]);

    const handleMouseUp = () => setIsDragging(false);

    useEffect(() => {
        if (isDragging) {
            window.addEventListener('mousemove', handleMouseMove);
            window.addEventListener('mouseup', handleMouseUp);
            window.addEventListener('touchmove', handleMouseMove);
            window.addEventListener('touchend', handleMouseUp);
        }
        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
            window.removeEventListener('touchmove', handleMouseMove);
            window.removeEventListener('touchend', handleMouseUp);
        };
    }, [isDragging, handleMouseMove]);

    const handleBubbleClick = () => {
        if (!hasMoved) setShowModal(!showModal);
    };

    // --- CONEXIÓN FIREBASE ---
    useEffect(() => {
        if (!firebaseApp) return;
        const db = getDatabase(firebaseApp);
        onValue(ref(db, 'whatsapp/status'), (s) => setStatus(s.val() || 'DISCONNECTED'));
        onValue(ref(db, 'whatsapp/qr'), (s) => setQrString(s.val() || null));
        onValue(ref(db, 'whatsapp/contacts'), (s) => setContacts(s.val() || {}));
        const msgsQuery = query(ref(db, 'whatsapp/messages'), limitToLast(100));
        onValue(msgsQuery, (s) => {
            const arr: any[] = [];
            s.forEach((c) => { arr.push({ id: c.key, ...c.val() }); });
            setMessages(arr);
        });
    }, [firebaseApp]);

    useEffect(() => {
        if (showModal && (selectedChatId || isNewChatMode)) {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }
    }, [messages, showModal, selectedChatId, isNewChatMode]);

    const isConnected = status === 'CONNECTED';

    const chatGroups = messages.reduce((acc, msg) => {
        const contactId = msg.chatId || (msg.fromMe ? msg.to : msg.from);
        if (!contactId) return acc;
        if (!acc[contactId]) acc[contactId] = [];
        acc[contactId].push(msg);
        return acc;
    }, {} as Record<string, any[]>);

    const chatList = Object.keys(chatGroups).sort((a, b) => {
        const lastA = chatGroups[a][chatGroups[a].length - 1];
        const lastB = chatGroups[b][chatGroups[b].length - 1];
        return (lastB?.timestamp || 0) - (lastA?.timestamp || 0);
    });

    const activeChatMessages = (() => {
        if (!selectedChatId) return [];
        const msgs = chatGroups[selectedChatId] || [];
        const unique: any[] = [];
        const seen = new Set();
        for (const m of msgs) {
            const key = m.messageId || m.id;
            if (!seen.has(key)) { seen.add(key); unique.push(m); }
        }
        return unique.sort((a, b) => a.timestamp - b.timestamp);
    })();

    const handleSendMessage = () => {
        // El ID debe ser solo el número para evitar errores de ruta en Firebase por puntos (@c.us)
        const targetId = isNewChatMode ? (newPhone.includes('@') ? newPhone.split('@')[0] : newPhone.replace(/\D/g, '')) : selectedChatId;
        if (!targetId || !outMsg.trim() || !firebaseApp) return;
        const db = getDatabase(firebaseApp);
        
        const payload: any = { phone: targetId, message: outMsg };
        if (replyingTo) {
            payload.quotedMessageId = replyingTo.messageId;
            payload.quotedText = replyingTo.body;
        }

        push(ref(db, 'whatsapp/outbox'), payload);
        
        if (isNewChatMode) { setSelectedChatId(targetId); setIsNewChatMode(false); setNewPhone(''); }
        setOutMsg('');
        setReplyingTo(null);
    };

    return (
        <div ref={bubbleRef} className="fixed z-[999] flex flex-col items-end gap-4 select-none touch-none" style={{ left: `${position.x}px`, top: `${position.y}px` }}>
            {showModal && (
                <Card className={cn("shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300 border-primary/20 overflow-hidden absolute bottom-20 right-0", isConnected ? "w-[600px] h-[450px] flex flex-col" : "w-[400px]")}>
                    <CardHeader className="p-3 flex flex-row items-center justify-between border-b bg-slate-900 text-white m-0 shrink-0">
                        <CardTitle className="text-sm font-bold flex items-center gap-2">
                            {isConnected && <div className="h-2 w-2 rounded-full bg-green-400 animate-pulse" />}
                            {isConnected ? 'WhatsApp Operativo' : 'Vincular WhatsApp'}
                        </CardTitle>
                        <Button variant="ghost" size="icon" className="h-6 w-6 text-white hover:bg-slate-800" onClick={() => setShowModal(false)}><X className="h-4 w-4" /></Button>
                    </CardHeader>
                    
                    <CardContent className="p-0 flex-1 flex overflow-hidden bg-white">
                        {isConnected ? (
                            <div className="flex w-full h-full">
                                <div className="w-1/3 border-r bg-slate-50 flex flex-col">
                                    <div className="p-2 border-b bg-white flex justify-between items-center"><span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Chats</span><Button variant="ghost" size="icon" className="h-6 w-6 text-primary" onClick={() => { setIsNewChatMode(true); setSelectedChatId(null); }}><Plus className="h-4 w-4" /></Button></div>
                                    <div className="flex-1 overflow-y-auto">
                                        {chatList.length === 0 && !isNewChatMode ? <p className="text-[10px] text-center text-slate-400 p-4 italic">No hay actividad reciente</p> : chatList.map((chatId) => {
                                                const contact = contacts[chatId];
                                                return (
                                                    <button key={chatId} onClick={() => { setSelectedChatId(chatId); setIsNewChatMode(false); }} className={cn("w-full text-left p-3 border-b hover:bg-slate-100 transition-colors flex items-center gap-3", selectedChatId === chatId ? "bg-white border-l-4 border-l-primary" : "")}>
                                                        <div className="bg-slate-200 p-1.5 rounded-full shrink-0"><User className="w-3.5 h-3.5 text-slate-500" /></div>
                                                        <div className="overflow-hidden">
                                                            <p className="text-[11px] font-bold text-slate-700 truncate uppercase">{contact?.name || cleanPhoneNumber(chatId)}</p>
                                                            <p className="text-[9px] text-slate-500 truncate mt-0.5">{chatGroups[chatId][chatGroups[chatId].length - 1].body}</p>
                                                        </div>
                                                    </button>
                                                );
                                            })
                                        }
                                    </div>
                                </div>

                                <div className="w-2/3 flex flex-col bg-[#efeae2]">
                                    {isNewChatMode ? (
                                        <div className="flex-1 p-4 space-y-4 bg-white">
                                            <div className="flex items-center gap-2 text-primary mb-2"><Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setIsNewChatMode(false)}><ArrowLeft className="h-4 w-4" /></Button><span className="text-xs font-bold">Nuevo Chat</span></div>
                                            <div className="space-y-2"><Label className="text-[10px] uppercase text-slate-500">Número de Teléfono</Label><Input placeholder="Ej: 56912345678" className="h-9 text-sm" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} /></div>
                                        </div>
                                    ) : selectedChatId ? (
                                        <div className="flex flex-col h-full">
                                            <div className="bg-white/90 backdrop-blur-sm p-2 border-b flex items-center gap-2 shadow-sm shrink-0 z-10">
                                                <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setSelectedChatId(null)}><ArrowLeft className="h-4 w-4" /></Button>
                                                <span className="text-xs font-bold text-slate-800 uppercase">{contacts[selectedChatId]?.name || cleanPhoneNumber(selectedChatId)}</span>
                                            </div>
                                            <div className="flex-1 overflow-y-auto p-4 space-y-2">
                                                {activeChatMessages.map((msg: any) => (
                                                    <div key={msg.id} className={cn("group flex flex-col max-w-[85%] relative", msg.fromMe ? "ml-auto items-end" : "mr-auto items-start")}>
                                                        {!msg.fromMe && (
                                                            <button onClick={() => setReplyingTo({ messageId: msg.messageId || msg.id, body: msg.body })} className="absolute -right-6 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity text-slate-400 hover:text-primary"><CornerUpLeft className="h-3 w-3" /></button>
                                                        )}
                                                        <div className={cn("px-3 py-1.5 rounded-lg text-xs shadow-sm", msg.fromMe ? "bg-[#d9fdd3] text-slate-800 rounded-tr-none" : "bg-white text-slate-800 rounded-tl-none")}>
                                                            {msg.quotedBody && <div className="mb-1 p-1 bg-black/5 rounded border-l-2 border-primary text-[10px] italic line-clamp-1">{msg.quotedBody}</div>}
                                                            {msg.body}
                                                        </div>
                                                    </div>
                                                ))}
                                                <div ref={messagesEndRef} />
                                            </div>
                                        </div>
                                    ) : <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-xs p-8 text-center"><MessageCircle className="mb-2 h-8 w-8 opacity-20" /><p>Selecciona un chat</p></div>}

                                    {(selectedChatId || isNewChatMode) && (
                                        <div className="p-2 bg-slate-100 flex flex-col gap-1 border-t border-slate-200 shrink-0">
                                            {replyingTo && (
                                                <div className="flex justify-between items-center bg-white p-1.5 px-3 rounded-t-lg border-x border-t border-primary/20">
                                                    <p className="text-[9px] text-primary italic truncate max-w-[80%]">Reparando a: {replyingTo.body}</p>
                                                    <button onClick={() => setReplyingTo(null)}><X className="h-3 w-3 text-slate-400" /></button>
                                                </div>
                                            )}
                                            <div className="flex gap-2">
                                                <Input placeholder="Mensaje..." className="flex-1 h-9 text-xs rounded-full bg-white" value={outMsg} onChange={(e) => setOutMsg(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()} />
                                                <Button size="icon" className="h-9 w-9 rounded-full bg-primary" onClick={handleSendMessage} disabled={!outMsg.trim() || (isNewChatMode && !newPhone.trim())}><Send className="h-3.5 w-3.5 text-white" /></Button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : status === 'QR_READY' && qrString ? (
                            <div className="flex-1 p-8 flex flex-col items-center justify-center animate-in fade-in">
                                <div className="bg-white p-4 border-4 border-primary/5 rounded-2xl shadow-xl mb-6"><QRCodeSVG value={qrString} size={320} level="H" /></div>
                                <p className="text-xs font-black text-slate-700 tracking-[0.2em] uppercase">Escanea con tu WhatsApp</p>
                            </div>
                        ) : (
                            <div className="flex-1 flex flex-col items-center justify-center p-8"><Loader2 className="h-8 w-8 animate-spin mb-3 text-primary/40" /><p className="text-xs font-medium text-slate-500">Sincronizando...</p></div>
                        )}
                    </CardContent>
                </Card>
            )}

            <div className="relative group" onMouseDown={handleMouseDown} onTouchStart={handleMouseDown}>
                <button onClick={handleBubbleClick} className={cn("h-16 w-16 rounded-full shadow-2xl flex items-center justify-center transition-all active:scale-95", isDragging ? "cursor-grabbing scale-110" : "cursor-grab hover:scale-105", isConnected ? "bg-[#25D366] text-white" : "bg-slate-800 text-white")}><MessageCircle className="h-8 w-8" fill="currentColor" /><div className={cn("absolute top-0 right-0 h-4 w-4 rounded-full border-2 border-white", isConnected ? "bg-green-400" : status === 'QR_READY' ? "bg-yellow-400 animate-pulse" : "bg-slate-400")} /></button>
            </div>
        </div>
    );
}
