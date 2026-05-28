/**
 * @fileOverview Motor WhatsApp CRM - VERSIÓN YCLOUD (OFICIAL DE META)
 * Reúne: Conexión vía API Oficial, guardado en RTDB, recepción por Webhook,
 * estados de lectura (ACKs), respuestas citadas y auto-registro de clientes.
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

console.log('--- Iniciando Motor Oficial Ycloud Completo ---');
statusRef.set('CONNECTED_API_OFFICIAL');

// ============================================================================
// 1. WEBHOOK: RECEPCIÓN DE MENSAJES Y ESTADOS (Desde Ycloud)
// ============================================================================
app.post('/webhook/ycloud', async (req, res) => {
    // Ycloud exige responder 200 OK rápido para no reintentar el envío
    res.status(200).send('EVENT_RECEIVED');

    try {
        const body = req.body;
        
        // Validar que sea un evento de WhatsApp Business
        if (body.object === 'whatsapp_business_account') {
            for (const entry of body.entry) {
                for (const change of entry.changes) {
                    
                    // --- A. GESTIÓN DE MENSAJES ENTRANTES ---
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

                        // Guardar en Firebase RTDB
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

                    // --- B. GESTIÓN DE ESTADOS DE LECTURA (ACKs) ---
                    if (change.value && change.value.statuses) {
                        const statusObj = change.value.statuses[0];
                        const msgId = statusObj.id;
                        const statusType = statusObj.status; // 'sent', 'delivered', 'read', 'failed'

                        let ackValue = 1;
                        if (statusType === 'sent') ackValue = 1;
                        else if (statusType === 'delivered') ackValue = 2;
                        else if (statusType === 'read') ackValue = 3;
                        else if (statusType === 'failed') ackValue = -1;

                        const snapshot = await messagesRef.orderByChild('messageId').equalTo(msgId).once('value');
                        if (snapshot.exists()) {
                            snapshot.forEach((child) => {
                                child.ref.update({ ack: ackValue });
                            });
                        }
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

        // Limpiar el número a formato internacional (solo dígitos)
        let chatId = String(data.phone).replace(/[^0-9]/g, '');

        // ====================================================================
        // 🚀 AUTO-REGISTRO SILENCIOSO (EVITA PREGUNTAS DEL GUARDIÁN)
        // ====================================================================
        const enlaceSnap = await db.ref(`enlaces_lid/${chatId}`).once('value');

        if (!enlaceSnap.exists()) {
            await db.ref(`enlaces_lid/${chatId}`).set(chatId);
            await db.ref(`clientes/${chatId}`).update({
                telefono: chatId,
                origen: 'contacto_manual_ycloud',
                actualizadoEn: Date.now()
            });
            console.log(`[SISTEMA] Registro en enlaces_lid completado para: ${chatId}. Guardián desactivado, IA disponible.`);
        }
        // ====================================================================

        // Preparamos el payload base según la documentación de Ycloud
        let ycloudPayload = {
            to: chatId,
            type: "text",
            text: {
                body: data.message
            }
        };

        // 🛠️ CONFIGURACIÓN DE RESPUESTA CITADA (Quoted Message)
        if (data.quotedMessageId) {
            ycloudPayload.context = {
                message_id: data.quotedMessageId
            };
        }

        let finalType = 'text';
        let finalHasMedia = false;
        let finalBodyText = data.message || "";

        // 📷 ENRUTADOR DE MULTIMEDIA VS TEXTO
        if (data.imageUrl) {
            ycloudPayload.type = "image";
            ycloudPayload.image = { link: data.imageUrl, caption: data.message || "" };
            delete ycloudPayload.text; // Removemos el bloque de texto si es imagen
            
            finalType = 'image';
            finalHasMedia = true;
            finalBodyText = '[Imagen Enviada] ' + (data.message || "");
        } else if (data.documentUrl) {
            ycloudPayload.type = "document";
            ycloudPayload.document = { link: data.documentUrl, filename: data.fileName || "documento.pdf" };
            delete ycloudPayload.text;
            
            finalType = 'document';
            finalHasMedia = true;
            finalBodyText = '[Documento Enviado] ' + (data.fileName || "");
        }

        // 3. ENVIAR PETICIÓN A YCLOUD
        const response = await axios.post('https://api.ycloud.com/v2/whatsapp/messages', ycloudPayload, {
            headers: {
                'X-API-Key': YCLOUD_API_KEY,
                'Content-Type': 'application/json'
            }
        });

        console.log(`[ENVIADO OFICIAL] a ${chatId} (ID: ${response.data.id})`);

        // 🗓️ 4. GUARDAR HISTORIAL EN CRM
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
            quotedMessageId: data.quotedMessageId || null,
            mediaUrl: data.imageUrl || data.documentUrl || null
        });

        // 5. Destrabar cola
        await snapshot.ref.remove();

    } catch (error) {
        console.error(`[ERROR ENVIANDO YCLOUD] a ${data?.phone}:`, error.response ? error.response.data : error.message);
        await snapshot.ref.remove(); 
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