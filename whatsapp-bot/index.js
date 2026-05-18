/**
 * @fileOverview Motor WhatsApp CRM - VERSIÓN BAILEYS PRO MULTI-ECOSISTEMA
 * Reúne: Conexión estable, guardado bidireccional, check azul, estado "Escribiendo",
 * marcas de tiempo legibles y soporte completo para responder mensajes (citados).
 */

const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const pino = require('pino');
const admin = require('firebase-admin');
const http = require('http');
const fs = require('fs');

const port = process.env.PORT || 8080;
http.createServer((req, res) => {
    res.writeHead(200);
    res.end('Motor Baileys CRM Activo y Escuchando');
}).listen(port, '0.0.0.0', () => {
    console.log(`[SISTEMA] Escudo web activado en puerto ${port}`);
});

if (!admin.apps.length) {
    admin.initializeApp({
      databaseURL: process.env.FIREBASE_DATABASE_URL
    });
}

const db = admin.database();
const statusRef = db.ref('whatsapp/status');
const qrRef = db.ref('whatsapp/qr');
const messagesRef = db.ref('whatsapp/messages');
const outboxRef = db.ref('whatsapp/outbox');
const contactsRef = db.ref('whatsapp/contacts');

if (fs.existsSync('baileys_auth_info')) {
    console.log("Limpiando caché de sesión antigua para generar QR nuevo...");
    fs.rmSync('baileys_auth_info', { recursive: true, force: true });
}

console.log('--- Iniciando Motor Nativo Baileys ---');

let sock;

async function connectToWhatsApp() {
    const { state, saveCreds } = await useMultiFileAuthState('baileys_auth_info');

    sock = makeWASocket({
        auth: state,
        printQRInTerminal: true, 
        logger: pino({ level: 'silent' }),
        browser: ['Ubuntu', 'Chrome', '120.0.0.0'], 
        syncFullHistory: false, 
        connectTimeoutMs: 60000, 
        keepAliveIntervalMs: 10000,
        markOnlineOnConnect: true 
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
            console.log('Enviando QR actualizado al panel web...');
            qrRef.set(qr); 
            statusRef.set('QR_READY'); 
        }

        if (connection === 'close') {
            const shouldReconnect = lastDisconnect.error?.output?.statusCode !== DisconnectReason.loggedOut;
            statusRef.set('DISCONNECTED');
            console.log('Conexión cerrada. ¿Reconectando de forma suave?:', shouldReconnect);
            
            if (shouldReconnect) {
                connectToWhatsApp();
            } else {
                console.log('Sesión cerrada manualmente o inválida. Borrando credenciales...');
                if (fs.existsSync('baileys_auth_info')) {
                    fs.rmSync('baileys_auth_info', { recursive: true, force: true });
                }
                qrRef.remove();
                connectToWhatsApp();
            }
        } else if (connection === 'open') {
            console.log('¡CONECTADO Y ESTABLE! Ecosistema Baileys activado.');
            statusRef.set('CONNECTED');
            qrRef.remove(); 
            await sock.sendPresenceUpdate('available'); 
        }
    });

    // --- ECOSISTEMA DE PRESENCIA: ESTADO "ESCRIBIENDO..." ---
    const typingTimeouts = new Map();
    sock.ev.on('presence.update', async (json) => {
        try {
            const cleanId = json.id.split('@')[0];
            const isTyping = json.presences && json.presences[cleanId]?.lastKnownPresence === 'composing';
            
            if (isTyping) {
                await contactsRef.child(cleanId).update({ isTyping: true });
                if (typingTimeouts.has(cleanId)) clearTimeout(typingTimeouts.get(cleanId));

                const timeout = setTimeout(async () => {
                    await contactsRef.child(cleanId).update({ isTyping: false });
                    typingTimeouts.delete(cleanId);
                }, 3000);

                typingTimeouts.set(cleanId, timeout);
            }
        } catch (error) {
            console.error("[ERROR] Procesando estado escribiendo:", error);
        }
    });

    // --- ECOSISTEMA DE RECEPCIÓN DE MENSAJES ENTRANTES ---
    sock.ev.on('messages.upsert', async (m) => {
        if (m.type !== 'notify') return; 

        for (const msg of m.messages) {
            if (!msg.message) continue;
            if (msg.key.remoteJid === 'status@broadcast') continue; 

            try {
                const isFromMe = msg.key.fromMe;
                const rawId = msg.key.remoteJid;
                const cleanId = rawId.split('@')[0]; 
                
                const contactName = msg.pushName || 'Desconocido';
                const msgType = Object.keys(msg.message)[0];
                let bodyText = '[Contenido no soportado]';

                if (msgType === 'conversation') bodyText = msg.message.conversation;
                else if (msgType === 'extendedTextMessage') bodyText = msg.message.extendedTextMessage.text;
                else if (msgType === 'imageMessage') bodyText = '[Imagen] ' + (msg.message.imageMessage.caption || '');
                else if (msgType === 'videoMessage') bodyText = '[Video] ' + (msg.message.videoMessage.caption || '');
                else if (msgType === 'audioMessage') bodyText = '[Audio]';
                else if (msgType === 'documentMessage') bodyText = '[Documento]';
                
                // Procesar comandos de eliminación de mensajes (Revoke)
                if (msgType === 'protocolMessage' && msg.message.protocolMessage.type === 0) {
                    const targetId = msg.message.protocolMessage.key.id;
                    const snapshot = await messagesRef.orderByChild('messageId').equalTo(targetId).once('value');
                    if (snapshot.exists()) {
                        snapshot.forEach((child) => {
                            child.ref.update({ 
                                body: '🚫 Este mensaje fue eliminado por el remitente',
                                isRevoked: true 
                            });
                        });
                    }
                    continue; 
                }

                // Enviar confirmación automática de lectura (Doble Check Azul)
                if (!isFromMe) {
                    await sock.readMessages([msg.key]);
                }

                // 🗓️ EXTRAER Y FORMATEAR FECHA / HORA DE RECEPCIÓN
                const msgTimestamp = msg.messageTimestamp ? parseInt(msg.messageTimestamp) : Math.floor(Date.now() / 1000);
                const localDateTime = new Date(msgTimestamp * 1000).toLocaleString('es-CL', { timeZone: 'America/Santiago' });

                // 💬 DETECTAR SI ES UNA RESPUESTA A OTRO MENSAJE (QUOTED)
                const contextInfo = msg.message[msgType]?.contextInfo;
                let quotedMessageId = null;
                let quotedBody = null;

                if (contextInfo && contextInfo.quotedMessage) {
                    quotedMessageId = contextInfo.stanzaId; // Atrapamos el ID del mensaje original
                    quotedBody = contextInfo.quotedMessage.conversation || 
                                 contextInfo.quotedMessage.extendedTextMessage?.text || 
                                 '[Multimedia/Otro Ojo]';
                }

                // Guardar registro estructurado en Firebase
                await messagesRef.push({
                    messageId: msg.key.id,
                    from: isFromMe ? 'YO' : cleanId,
                    to: isFromMe ? cleanId : 'YO',
                    chatId: cleanId, 
                    contactName: contactName,
                    body: bodyText,
                    fromMe: isFromMe,
                    timestamp: msgTimestamp,
                    dateTime: localDateTime, // Campo de fecha humana legible
                    type: msgType,
                    hasMedia: ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage'].includes(msgType),
                    ack: isFromMe ? 1 : 0,
                    quotedMessageId: quotedMessageId, // ID del mensaje que se respondió (null si no es respuesta)
                    quotedBody: quotedBody         // Contenido textual del mensaje que se respondió
                });
                
                console.log(`[MENSAJE LLEGADO] ${localDateTime} - ${contactName} (${cleanId}): ${bodyText}`);

            } catch (error) {
                console.error("[ERROR CRÍTICO] Guardando mensaje entrante:", error);
            }
        }
    });

    // --- ECOSISTEMA DE CONFIRMACIONES (ACK) ---
    sock.ev.on('messages.update', async (updates) => {
        for (const update of updates) {
            if (update.update.status) {
                const ack = update.update.status; 
                try {
                    const snapshot = await messagesRef.orderByChild('messageId').equalTo(update.key.id).once('value');
                    if (snapshot.exists()) {
                        snapshot.forEach((child) => {
                            child.ref.update({ ack: ack });
                        });
                    }
                } catch (error) {
                    console.error("[ERROR] Actualizando Ack:", error);
                }
            }
        }
    });
}

connectToWhatsApp();

// --- VIGILANTE DE ENVÍOS (CON SOPORTE DE RESPUESTA ACTIVA Y REGISTRO TIMESTAMPS) ---
outboxRef.on('child_added', async (snapshot) => {
    const data = snapshot.val();
    
    if (!data || !data.phone || !data.message || data.isProcessing || !sock) return;

    try {
        await snapshot.ref.update({ isProcessing: true });

        let chatId = String(data.phone);
        
        if (!chatId.includes('@')) {
            if (chatId.length > 13) {
                chatId = `${chatId}@lid`; 
            } else {
                chatId = `${chatId}@s.whatsapp.net`; 
            }
        } else if (chatId.includes('@c.us')) {
            chatId = chatId.replace('@c.us', '@s.whatsapp.net'); 
        }

        // 🛠️ CONFIGURACIÓN DE OPCIONES DE RESPUESTA (CITAR MENSAJE DESDE EL CRM)
        const sendOptions = {};
        if (data.quotedMessageId) {
            sendOptions.quoted = {
                key: {
                    id: data.quotedMessageId, // ID del mensaje del cliente que queremos responder
                    remoteJid: chatId,
                    fromMe: data.quotedFromMe !== undefined ? data.quotedFromMe : false
                },
                message: {
                    conversation: data.quotedText || "[Mensaje original]" // Contenido que aparecerá flotando arriba
                }
            };
        }

        // 1. Envía el mensaje con las opciones estructuradas
        const sentMsg = await sock.sendMessage(chatId, { text: data.message }, sendOptions);
        console.log(`[ENVIADO EXITO] a ${chatId}`);
        
        // 🗓️ FORMATEAR FECHA Y HORA EXACTA DE SALIDA
        const now = new Date();
        const outputTimestamp = Math.floor(now.getTime() / 1000);
        const outputDateTime = now.toLocaleString('es-CL', { timeZone: 'America/Santiago' });

        const cleanId = chatId.split('@')[0];

        // 2. Registramos el mensaje saliente en tu historial de Firebase
        await messagesRef.push({
            messageId: sentMsg.key.id,
            from: 'YO',
            to: cleanId,
            chatId: cleanId,
            contactName: 'YO',
            body: data.message,
            fromMe: true,
            timestamp: outputTimestamp,
            dateTime: outputDateTime, // Sella la hora exacta de salida en el CRM
            type: 'conversation',
            hasMedia: false,
            ack: 1, // Tick gris de enviado
            quotedMessageId: data.quotedMessageId || null, // Guardamos la referencia histórica de la respuesta
            quotedBody: data.quotedText || null
        });

        // 3. Destrabar cola eliminando de outbox
        await snapshot.ref.remove(); 
    } catch (error) {
        console.error(`[ERROR ENVIANDO] a ${data?.phone}:`, error);
        await snapshot.ref.remove(); 
    }
});