/**
 * @fileOverview Motor WhatsApp CRM - VERSIÓN YCLOUD (OFICIAL DE META)
 * Reúne: Conexión vía API Oficial, guardado en RTDB, recepción por Webhook,
 * soporte para envíos de texto y multimedia sin depender de un celular físico.
 */

const express = require('express');
const axios = require('axios');
const admin = require('firebase-admin');
const pino = require('pino');

// Inicializar Express para recibir los Webhooks
const app = express();
app.use(express.json());

const port = process.env.PORT || 8080;
const YCLOUD_API_KEY = process.env.YCLOUD_API_KEY;

if (!admin.apps.length) {
    admin.initializeApp({
        databaseURL: process.env.FIREBASE_DATABASE_URL
    });
}

const db = admin.database();
const messagesRef = db.ref('whatsapp/messages');
const outboxRef = db.ref('whatsapp/outbox');
const statusRef = db.ref('whatsapp/status');

console.log('--- Iniciando Motor Oficial Ycloud ---');
statusRef.set('CONNECTED_API_OFFICIAL');

// ============================================================================
// 1. WEBHOOK: RECEPCIÓN DE MENSAJES ENTRANTES (Desde Ycloud)
// ============================================================================
app.post('/webhook/ycloud', async (req, res) => {
    // Ycloud exige responder 200 OK rápido para no reintentar el envío
    res.status(200).send('EVENT_RECEIVED');

    try {
        const body = req.body;
        
        // Validar que sea un mensaje de WhatsApp
        if (body.object === 'whatsapp_business_account') {
            for (const entry of body.entry) {
                for (const change of entry.changes) {
                    if (change.value && change.value.messages) {
                        const msg = change.value.messages[0];
                        const contact = change.value.contacts ? change.value.contacts[0] : null;

                        const rawId = msg.from; // Número del cliente
                        const contactName = contact ? contact.profile.name : 'Desconocido';
                        const msgType = msg.type;
                        const msgTimestamp = parseInt(msg.timestamp);
                        const localDateTime = new Date(msgTimestamp * 1000).toLocaleString('es-CL', { timeZone: 'America/Santiago' });

                        let bodyText = '[Contenido multimedia o no soportado]';
                        
                        if (msgType === 'text') {
                            bodyText = msg.text.body;
                        } else if (msgType === 'image') {
                            bodyText = '[Imagen recibida]';
                        } else if (msgType === 'document') {
                            bodyText = '[Documento recibido]';
                        }

                        // Guardar en Firebase RTDB exactamente igual que antes para no romper tu CRM
                        await messagesRef.push({
                            messageId: msg.id,
                            from: rawId,
                            to: 'YO',
                            chatId: rawId,
                            contactName: contactName,
                            body: bodyText,
                            fromMe: false,
                            timestamp: msgTimestamp,
                            dateTime: localDateTime,
                            type: msgType,
                            hasMedia: ['image', 'video', 'audio', 'document'].includes(msgType),
                            ack: 0,
                            quotedMessageId: msg.context ? msg.context.id : null
                        });

                        console.log(`[ENTRANTE OFICIAL] ${localDateTime} - ${contactName} (${rawId}): ${bodyText}`);
                    }
                }
            }
        }
    } catch (error) {
        console.error("[ERROR CRÍTICO] Procesando webhook de Ycloud:", error);
    }
});

// ============================================================================
// 2. VIGILANTE DE OUTBOX: ENVÍO DE MENSAJES SALIENTES (Hacia Ycloud)
// ============================================================================
outboxRef.on('child_added', async (snapshot) => {
    const data = snapshot.val();
    
    if (!data || !data.phone || data.isProcessing) return;

    try {
        await snapshot.ref.update({ isProcessing: true });

        // Limpiar el número (Ycloud usa formato internacional limpio, ej. 56912345678)
        let chatId = String(data.phone).replace(/[^0-9]/g, '');

        // Preparamos el payload (cuerpo de la petición) según la documentación de Ycloud
        let ycloudPayload = {
            to: chatId,
            type: "text",
            text: {
                body: data.message
            }
        };

        let finalType = 'text';
        let finalHasMedia = false;
        let finalBodyText = data.message || "";

        // Enrutador de Multimedia (Si tu CRM adjunta imágenes/documentos)
        if (data.imageUrl) {
            ycloudPayload = {
                to: chatId,
                type: "image",
                image: { link: data.imageUrl, caption: data.message || "" }
            };
            finalType = 'image';
            finalHasMedia = true;
            finalBodyText = '[Imagen Enviada] ' + (data.message || "");
        } else if (data.documentUrl) {
            ycloudPayload = {
                to: chatId,
                type: "document",
                document: { link: data.documentUrl, filename: data.fileName || "documento.pdf" }
            };
            finalType = 'document';
            finalHasMedia = true;
            finalBodyText = '[Documento Enviado] ' + (data.fileName || "");
        }

        // Enviar petición HTTP POST a Ycloud
        const response = await axios.post('https://api.ycloud.com/v2/whatsapp/messages', ycloudPayload, {
            headers: {
                'X-API-Key': YCLOUD_API_KEY,
                'Content-Type': 'application/json'
            }
        });

        console.log(`[ENVIADO OFICIAL] a ${chatId} (ID: ${response.data.id})`);

        // Registrar envío en Firebase para el historial del CRM
        const now = new Date();
        const outputTimestamp = Math.floor(now.getTime() / 1000);
        const outputDateTime = now.toLocaleString('es-CL', { timeZone: 'America/Santiago' });

        await messagesRef.push({
            messageId: response.data.id || `out_${Date.now()}`,
            from: 'YO',
            to: chatId,
            chatId: chatId,
            contactName: 'YO',
            body: finalBodyText,
            fromMe: true,
            timestamp: outputTimestamp,
            dateTime: outputDateTime,
            type: finalType,
            hasMedia: finalHasMedia,
            ack: 1,
            mediaUrl: data.imageUrl || data.documentUrl || null
        });

        // Eliminar de la cola de salida
        await snapshot.ref.remove();

    } catch (error) {
        console.error(`[ERROR ENVIANDO YCLOUD] a ${data?.phone}:`, error.response ? error.response.data : error.message);
        await snapshot.ref.remove(); // Sacarlo de la cola para que no trabe el sistema
    }
});

// ============================================================================
// 3. ACTIVACIÓN DEL SERVIDOR WEB Y MICROSERVICIOS
// ============================================================================
app.listen(port, '0.0.0.0', () => {
    console.log(`[SISTEMA OFICIAL] Webhook escuchando en puerto ${port}`);
});

require('./guardian.js');
require('./ejecutivo_ia.js');