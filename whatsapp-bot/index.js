/**
 * @fileOverview Motor WhatsApp CRM - VERSIÓN BAILEYS PRO MULTI-ECOSISTEMA (FINAL)
 * Reúne: Conexión estable, guardado bidireccional, check azul, estado "Escribiendo",
 * marcas de tiempo legibles, soporte de hilos (respuestas) y ENVÍO MULTIMEDIA NATIVO.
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

            // ====================================================================
            // 🛑 ESCUDO CONTRA MENSAJES DE SISTEMA (EVITA FALSOS POSITIVOS)
            // ====================================================================
            if (
                msg.message?.protocolMessage || 
                msg.stubType || 
                msg.message?.senderKeyDistributionMessage
            ) {
                console.log("Mensaje de sistema o estado ignorado silenciosamente.");
                continue; 
            }

            // Validar si es un mensaje temporal vacío o puramente de protocolo
            if (msg.message?.ephemeralMessage) {
                const internalMsg = msg.message.ephemeralMessage.message;
                if (!internalMsg || internalMsg?.protocolMessage) {
                    console.log("Aviso de mensaje temporal ignorado.");
                    continue;
                }
            }
            // ====================================================================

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
                else if (msgType === 'ephemeralMessage') {
                    // Rescate seguro del texto si es un mensaje efímero válido
                    const internalMsg = msg.message.ephemeralMessage.message;
                    if (internalMsg.conversation) bodyText = internalMsg.conversation;
                    else if (internalMsg.extendedTextMessage) bodyText = internalMsg.extendedTextMessage.text;
                }
                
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

                if (!isFromMe) {
                    await sock.readMessages([msg.key]);
                }

                const msgTimestamp = msg.messageTimestamp ? parseInt(msg.messageTimestamp) : Math.floor(Date.now() / 1000);
                const localDateTime = new Date(msgTimestamp * 1000).toLocaleString('es-CL', { timeZone: 'America/Santiago' });

                const contextInfo = msg.message[msgType]?.contextInfo;
                let quotedMessageId = null;
                let quotedBody = null;

                if (contextInfo && contextInfo.quotedMessage) {
                    quotedMessageId = contextInfo.stanzaId; 
                    quotedBody = contextInfo.quotedMessage.conversation || 
                                 contextInfo.quotedMessage.extendedTextMessage?.text || 
                                 '[Multimedia/Otro Ojo]';
                }

                await messagesRef.push({
                    messageId: msg.key.id,
                    from: isFromMe ? 'YO' : cleanId,
                    to: isFromMe ? cleanId : 'YO',
                    chatId: cleanId, 
                    contactName: contactName,
                    body: bodyText,
                    fromMe: isFromMe,
                    timestamp: msgTimestamp,
                    dateTime: localDateTime,
                    type: msgType,
                    hasMedia: ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage'].includes(msgType),
                    ack: isFromMe ? 1 : 0,
                    quotedMessageId: quotedMessageId,
                    quotedBody: quotedBody         
                });
                
                console.log(`[MENSAJE LLEGADO] ${localDateTime} - ${contactName} (${cleanId}): ${bodyText}`);

            } catch (error) {
                console.error("[ERROR CRÍTICO] Guardando mensaje entrante:", error);
            }
        }
    });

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

// --- VIGILANTE DE ENVÍOS (CON SOPORTE NATIVO PARA IMÁGENES Y DOCUMENTOS) ---
outboxRef.on('child_added', async (snapshot) => {
    const data = snapshot.val();
    
    if (!data || !data.phone || data.isProcessing || !sock) return;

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

        // ====================================================================
        // 🚀 AUTO-REGISTRO SILENCIOSO (EVITA PREGUNTAS DEL GUARDIÁN)
        // ====================================================================
        const cleanNumber = chatId.split('@')[0];
        const enlaceSnap = await db.ref(`enlaces_lid/${chatId}`).once('value');

        if (!enlaceSnap.exists()) {
            // 1. Vinculamos el número para que el Guardián lo reconozca al instante
            await db.ref(`enlaces_lid/${chatId}`).set(cleanNumber);
            
            // 2. Creamos la base del cliente (Dejamos Salva disponible para responder)
            await db.ref(`clientes/${cleanNumber}`).update({
                telefono: cleanNumber,
                origen: 'contacto_manual',
                actualizadoEn: Date.now()
            });
            console.log(`[SISTEMA] Registro en enlaces_lid completado para: ${cleanNumber}. Guardián desactivado, Salva disponible.`);
        }
        // ====================================================================

        // 🛠️ 1. CONFIGURACIÓN DE RESPUESTA (CITAR)
        const sendOptions = {};
        if (data.quotedMessageId) {
            sendOptions.quoted = {
                key: {
                    id: data.quotedMessageId, 
                    remoteJid: chatId,
                    fromMe: data.quotedFromMe !== undefined ? data.quotedFromMe : false
                },
                message: {
                    conversation: data.quotedText || "[Mensaje original]"
                }
            };
        }

        // 📷 2. ENRUTADOR INTELIGENTE DE MULTIMEDIA VS TEXTO
        let messagePayload = {};
        let finalBodyText = data.message || "";
        let finalType = 'conversation';
        let finalHasMedia = false;

        if (data.imageUrl) {
            // Es una imagen
            messagePayload = { 
                image: { url: data.imageUrl }, 
                caption: data.message || "" // Texto debajo de la foto
            };
            finalBodyText = '[Imagen] ' + (data.message || "");
            finalType = 'imageMessage';
            finalHasMedia = true;

        } else if (data.documentUrl) {
            // Es un documento (PDF, Excel, etc)
            messagePayload = { 
                document: { url: data.documentUrl }, 
                mimetype: data.mimetype || "application/pdf", 
                fileName: data.fileName || "documento",
                caption: data.message || ""
            };
            finalBodyText = '[Documento] ' + (data.fileName || "adjunto");
            finalType = 'documentMessage';
            finalHasMedia = true;

        } else if (data.message) {
            // Es solo texto normal
            messagePayload = { text: data.message };
        } else {
            // Prevención de envíos vacíos
            await snapshot.ref.remove();
            return;
        }

        // 3. ENVIAR A WHATSAPP
        const sentMsg = await sock.sendMessage(chatId, messagePayload, sendOptions);
        console.log(`[ENVIADO EXITO] a ${chatId} (Media: ${finalHasMedia})`);
        
     // 🗓️ 4. FORMATEAR FECHA Y GUARDAR HISTORIAL EN CRM
     const now = new Date();
     const outputTimestamp = Math.floor(now.getTime() / 1000);
     const outputDateTime = now.toLocaleString('es-CL', { timeZone: 'America/Santiago' });
     const cleanIdLog = chatId.split('@')[0];

     await messagesRef.push({
         messageId: sentMsg.key.id,
         from: 'YO',
         to: cleanIdLog,
         chatId: cleanIdLog,
         contactName: 'YO',
         body: finalBodyText,
         fromMe: true,
         timestamp: outputTimestamp,
         dateTime: outputDateTime, 
         type: finalType,
         hasMedia: finalHasMedia,
         ack: 1, 
         quotedMessageId: data.quotedMessageId || null, 
         quotedBody: data.quotedText || null,
         mediaUrl: data.imageUrl || data.documentUrl || null // Guardamos la URL para que el CRM pueda mostrarla
     });

     // 5. Destrabar cola
     await snapshot.ref.remove(); 
 } catch (error) {
     console.error(`[ERROR ENVIANDO] a ${data?.phone}:`, error);
     await snapshot.ref.remove(); 
 }
});

// ============================================================================
// 🧠 ACTIVACIÓN DE MICROSERVICIOS DE IA Y ONBOARDING (YOTESALVO)
// Estas líneas encienden al Guardián y a Salva compartiendo la memoria del motor principal
// ============================================================================
require('./guardian.js');
require('./ejecutivo_ia.js');