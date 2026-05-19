/**
 * @fileOverview Guardián de Identidad WhatsApp - Módulo de Onboarding Automático.
 * Escucha mensajes entrantes y resuelve la identidad (LID -> Teléfono).
 * Crea la ficha base del cliente habilitando a la IA para responder.
 */

const admin = require('firebase-admin');

// Inicialización de Firebase Admin (compartida o independiente)
if (!admin.apps.length) {
    admin.initializeApp({
      databaseURL: process.env.FIREBASE_DATABASE_URL
    });
}

const db = admin.database();
const messagesRef = db.ref('whatsapp/messages');
const outboxRef = db.ref('whatsapp/outbox');
const enlacesRef = db.ref('enlaces_lid');
const clientesRef = db.ref('clientes');

console.log('--- [SISTEMA] Guardián de Identidad Activado ---');

// ============================================================================
// 🛡️ ESCUDO DE ARRANQUE EN MEMORIA
// Evita procesar el historial antiguo y hacer spam a clientes previos
// ============================================================================
let guardianListo = false;
messagesRef.once('value', () => {
    guardianListo = true;
    console.log('[SISTEMA] Historial viejo ignorado con éxito. Guardián listo y escuchando...');
});

/**
 * Escucha nuevos mensajes para procesar onboarding si el remitente no está identificado.
 */
messagesRef.on('child_added', async (snapshot) => {
    if (!guardianListo) return; // 🛑 SI EL ESCUDO ESTÁ ACTIVO, IGNORAR MENSAJE VIEJO

    const msg = snapshot.val();
    
    // 1. Ignorar si es un mensaje enviado por nosotros
    if (!msg || msg.fromMe) return;

    const chatId = msg.chatId;
    if (!chatId) return;

    try {
        // ====================================================================
        // 🛑 NUEVO: VALIDACIÓN DE APAGADO GENERAL DEL GUARDIÁN
        // ====================================================================
        const configSnap = await db.ref('configuracion_ia/estado_guardian').once('value');
        // Si el estado es explícitamente "false" (apagado manual), el guardián aborta la misión
        if (configSnap.val() === false) {
            console.log(`[GUARDIÁN-SILENCIADO] Chat ${chatId} ignorado. Guardián en modo manual.`);
            return; 
        }

        // 2. Verificar si el chat ya tiene un enlace de identidad
        const enlaceSnap = await enlacesRef.child(chatId).once('value');
        if (enlaceSnap.exists()) {
            // Ya está identificado, el Guardián no interviene.
            return;
        }

        // 3. Remitente no identificado: Procesar Onboarding
        const body = (msg.body || '').trim();
        
        // Regex para detectar número de teléfono chileno (9 dígitos o 11 con código país)
        const phoneRegex = /(?:\+?56)?9\d{8}/;
        const match = body.match(phoneRegex);

        if (match) {
            // EL USUARIO ENVIÓ UN NÚMERO DE TELÉFONO
            let rawNumber = match[0].replace(/\D/g, '');
            // Normalizar a 569XXXXXXXX
            if (rawNumber.length === 9) rawNumber = '56' + rawNumber;

            // A. Crear Enlace LID -> Teléfono
            await enlacesRef.child(chatId).set(rawNumber);

            // B. Crear/Actualizar Ficha Maestra en 'clientes' con estructura base para la IA
            await clientesRef.child(rawNumber).update({
                telefono: rawNumber,
                requiere_humano: false, // 🟢 Permiso inmediato para que Salva atienda
                origen: 'bot_onboarding',
                actualizadoEn: Date.now()
            });

            // C. Confirmar al usuario
            await outboxRef.push({
                phone: chatId,
                message: "✅ ¡Perfecto! Tu número ha sido registrado y asociado a tu cuenta. ¿En qué te podemos ayudar hoy?"
            });

            console.log(`[GUARDIÁN] Resolución Exitosa: ${chatId} vinculado a ${rawNumber}. Ficha base creada.`);

        } else {
            // EL USUARIO ENVIÓ TEXTO QUE NO ES UN NÚMERO (Primer contacto)
            await outboxRef.push({
                phone: chatId,
                message: "¡Hola! 👋 Bienvenido a yotesalvo.cl.\n\nPara poder gestionar tus solicitudes y ver tus servicios, por favor envíanos tu número de teléfono de contacto (Ejemplo: 56912345678)."
            });
            
            console.log(`[GUARDIÁN] Solicitando identificación a chat: ${chatId}`);
        }

    } catch (error) {
        console.error("[ERROR GUARDIÁN]", error.message);
    }
});