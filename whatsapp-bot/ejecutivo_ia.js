/**
 * @fileOverview Ejecutivo Virtual IA - "Salva"
 * Microservicio independiente encargado de la lógica cognitiva del chatbot.
 * Escucha mensajes, consulta a Gemini 1.5 Flash y gestiona la cola de salida.
 */

const admin = require('firebase-admin');
const { GoogleGenerativeAI } = require("@google/generative-ai");

// 1. INICIALIZACIÓN DE SERVICIOS
if (!admin.apps.length) {
    admin.initializeApp({
        databaseURL: process.env.FIREBASE_DATABASE_URL
    });
}

const db = admin.database();
// El API Key debe estar configurado en las variables de entorno del servidor
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const messagesRef = db.ref('whatsapp/messages');
const outboxRef = db.ref('whatsapp/outbox');
const configRef = db.ref('configuracion_ia');
const enlacesRef = db.ref('enlaces_lid');
const clientesRef = db.ref('clientes');

console.log('--- [SISTEMA IA] Ejecutivo Virtual "Salva" Iniciado ---');

// ============================================================================
// 🛡️ ESCUDO DE ARRANQUE EN MEMORIA
// Evita la avalancha de respuestas al historial antiguo sin borrar la base de datos
// ============================================================================
let iaLista = false;
messagesRef.once('value', () => {
    iaLista = true;
    console.log('[SISTEMA IA] Historial viejo ignorado con éxito. Salva está listo y escuchando...');
});

/**
 * Escucha nuevos mensajes entrantes para procesar mediante IA.
 */
messagesRef.on('child_added', async (snapshot) => {
    if (!iaLista) return; // 🛑 SI EL ESCUDO ESTÁ ACTIVO, IGNORAR MENSAJE VIEJO

    const msg = snapshot.val();

    // 2. FILTROS BÁSICOS DE SEGURIDAD
    if (!msg || msg.fromMe) return; // No responder a mensajes propios

    // Solo procesar mensajes de texto
    const textTypes = ['conversation', 'extendedTextMessage'];
    if (!textTypes.includes(msg.type)) return;

    const chatId = msg.chatId;
    if (!chatId) return;

    try {
        // 3. VALIDACIÓN DE IDENTIDAD (Onboarding check)
        const enlaceSnap = await enlacesRef.child(chatId).once('value');
        if (!enlaceSnap.exists()) {
            console.log(`[IA-SILENCIO] Chat ${chatId} no está enlazado. Esperando al Guardián.`);
            return;
        }
        const phone = enlaceSnap.val();

        // 4. VALIDACIÓN DE CONFIGURACIÓN GLOBAL
        const configSnap = await configRef.once('value');
        const config = configSnap.val() || {};
        
        if (config.estado_global !== true) {
            console.log('[IA-STATUS] La IA se encuentra desactivada globalmente.');
            return;
        }

        // 5. VALIDACIÓN DE INTERVENCIÓN HUMANA (Handoff)
        const clienteSnap = await clientesRef.child(phone).once('value');
        const cliente = clienteSnap.val() || {};
        
        if (cliente.requiere_humano === true) {
            console.log(`[IA-HANDOFF] Chat en modo humano para: ${phone}. IA Silenciada.`);
            return;
        }

        // 6. CONSTRUCCIÓN DEL CONTEXTO (Enterprise Prompting)
        const systemInstruction = `
${config.prompt_identidad || 'Eres Salva, un ejecutivo experto de YoTeSalvo.cl.'}

BASE DE CONOCIMIENTO OPERATIVA:
${config.prompt_conocimiento || 'Información de servicios de traslado y custodia.'}

REGLAS DE ORO Y LÍMITES:
${config.prompt_reglas || 'Sé profesional, breve y resolutivo.'}
        `.trim();

        // 7. PROCESAMIENTO CON GEMINI 1.5 FLASH
        console.log(`[IA-THINK] Generando respuesta inteligente para ${phone}...`);
        
        // CORRECCIÓN: Se cambió "gemini-1.5-flash" a "gemini-1.5-flash-latest" para evitar el Error 404
        const model = genAI.getGenerativeModel({ 
            model: "gemini-2.5-flash",
            systemInstruction: systemInstruction,
            generationConfig: {
                temperature: config.temperatura ?? 0.5,
                topP: 0.95,
                maxOutputTokens: 1024,
            }
        });

        // Enviar el cuerpo del mensaje actual
        const userMessage = msg.body;
        
        const result = await model.generateContent(userMessage);
        const response = await result.response;
        const aiResponseText = response.text();

        if (aiResponseText && aiResponseText.trim()) {
            // 8. DEPOSITAR EN COLA DE SALIDA PARA EL MOTOR BAILEYS
            await outboxRef.push({
                phone: chatId,
                message: aiResponseText.trim(),
                sentBy: 'EJECUTIVO_IA',
                timestamp: Date.now()
            });
            
            console.log(`[IA-SUCCESS] Respuesta enviada a ${phone}`);
        }

    } catch (error) {
        console.error("--- [ERROR CRÍTICO IA] ---");
        console.error("Mensaje:", error.message);
        // El microservicio sigue vivo para el siguiente mensaje
    }
});