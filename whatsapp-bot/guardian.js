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
            // ====================================================================
            // OPCIÓN 1: EL USUARIO ENVIÓ UN NÚMERO DE TELÉFONO (CLIENTE ANTIGUO)
            // ====================================================================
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

        } else if (body.toUpperCase() === 'SALVA') {
            // ====================================================================
            // OPCIÓN 2: EL USUARIO ESCRIBIÓ "SALVA" (PROSPECTO NUEVO)
            // ====================================================================
            const prospectId = chatId; // Usamos su ID de WhatsApp temporalmente

            // A. Crear Enlace LID apuntando a su ID temporal
            await enlacesRef.child(chatId).set(prospectId);

            // B. Crear Ficha de Prospecto para que Salva pueda leerla y atenderlo
            await clientesRef.child(prospectId).update({
                nombre: "Nuevo Prospecto",
                telefono: "No registrado aún",
                servicios_activos: "Ninguno - Consultando información",
                requiere_humano: false, // 🟢 Permiso para que Salva tome el control
                origen: 'bot_onboarding_info',
                actualizadoEn: Date.now()
            });

            // C. Confirmar con un mensaje cálido y pasar el mando a la IA
            await outboxRef.push({
                phone: chatId,
                message: "¡Excelente! 🤖 Te dejo en las mejores manos. Soy Salva, tu ejecutivo virtual.\n\nCuéntame, ¿qué necesitas saber hoy? ¿Buscas información sobre custodia en aeropuerto, traslados, o quieres cotizar algún otro servicio?"
            });

            console.log(`[GUARDIÁN] Prospecto Nuevo: ${chatId} vinculado temporalmente. IA Activada.`);

        } else {
            // ====================================================================
            // OPCIÓN 3: EL USUARIO ENVIÓ TEXTO CUALQUIERA (MENSAJE DE BIENVENIDA)
            // ====================================================================
            await outboxRef.push({
                phone: chatId,
                message: "¡Hola! Bienvenido a yotesalvo.cl 🚘✈️\nPara brindarte una mejor atención, por favor indícanos tu situación:\n\n1️⃣ Si ya eres cliente o tienes un servicio agendado: Por favor, responde únicamente con tu **número de teléfono** para enlazar a nuestra base de datos.\n\n2️⃣ Si eres nuevo, buscas cotizar o necesitas información: Escribe la palabra **SALVA** para que nuestro ejecutivo virtual te explique nuestros servicios de inmediato.\n\n*Si necesitas hablar con un humano en cualquier momento lo puedes pedir.*"
            });
            
            console.log(`[GUARDIÁN] Solicitando identificación a chat: ${chatId}`);
        }

    } catch (error) {
        console.error("[ERROR GUARDIÁN]", error.message);
    }
});