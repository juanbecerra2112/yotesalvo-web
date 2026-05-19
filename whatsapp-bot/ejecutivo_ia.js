/**
 * @fileOverview Ejecutivo Virtual IA - "Salva" (Versión Atómica Basada en Datos)
 * Microservicio independiente encargado de la lógica cognitiva del chatbot.
 * Escucha mensajes, extrae la ficha del cliente, consulta a Gemini 2.5 Flash con datos reales y gestiona outbox.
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
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const messagesRef = db.ref('whatsapp/messages');
const outboxRef = db.ref('whatsapp/outbox');
const configRef = db.ref('configuracion_ia');
const enlacesRef = db.ref('enlaces_lid');
const clientesRef = db.ref('clientes');

console.log('--- [SISTEMA IA] Ejecutivo Virtual "Salva" Iniciado (Modo Atómico) ---');

// ============================================================================
// 🛡️ ESCUDO DE ARRANQUE EN MEMORIA
// ============================================================================
let iaLista = false;
messagesRef.once('value', () => {
    iaLista = true;
    console.log('[SISTEMA IA] Historial viejo ignorado. Salva Atómico está listo y escuchando...');
});

/**
 * Escucha nuevos mensajes entrantes para procesar mediante IA.
 */
messagesRef.on('child_added', async (snapshot) => {
    if (!iaLista) return; 

    const msg = snapshot.val();

    // 2. FILTROS BÁSICOS DE SEGURIDAD
    if (!msg || msg.fromMe) return; 

    const textTypes = ['conversation', 'extendedTextMessage'];
    if (!textTypes.includes(msg.type)) return;

    const chatId = msg.chatId;
    if (!chatId) return;

    try {
        // 3. VALIDACIÓN DE IDENTIDAD
        const enlaceSnap = await enlacesRef.child(chatId).once('value');
        if (!enlaceSnap.exists()) return;
        
        const phone = enlaceSnap.val();

        // 4. VALIDACIÓN GLOBAL
        const configSnap = await configRef.once('value');
        const config = configSnap.val() || {};
        if (config.estado_global !== true) return;

        // 5. EXTRACCIÓN DE LA FICHA TÉCNICA (El corazón del sistema)
        const clienteSnap = await clientesRef.child(phone).once('value');
        const cliente = clienteSnap.val() || {};
        
        if (cliente.requiere_humano === true) {
            console.log(`[IA-HANDOFF] Chat en modo humano para: ${phone}. IA Silenciada.`);
            return;
        }

        // ============================================================================
        // 🧠 FASE ATÓMICA: FILTRADO Y PREPARACIÓN DE DATOS PARA LA IA
        // ============================================================================
        let datosParaIA = {
            nombre: cliente.nombre || "Cliente",
            telefono: phone,
            servicios_activos: cliente.servicios_activos || "No registra servicios activos en este momento.",
            servicios_cerrados_recientes: "No registra historial de servicios antiguos."
        };

        // Filtro: Solo pasar los últimos 3 servicios cerrados para no saturar
        if (cliente.servicios_cerrados && typeof cliente.servicios_cerrados === 'object') {
            const keysCerrados = Object.keys(cliente.servicios_cerrados);
            const ultimosKeys = keysCerrados.slice(-3);
            let cerradosFiltrados = {};
            ultimosKeys.forEach(key => {
                cerradosFiltrados[key] = cliente.servicios_cerrados[key];
            });
            datosParaIA.servicios_cerrados_recientes = cerradosFiltrados;
        }

        const datosClienteTexto = JSON.stringify(datosParaIA, null, 2);

        // 6. CONSTRUCCIÓN DEL CONTEXTO (Enterprise Prompting con Inyección de Datos)
        const systemInstruction = `
${config.prompt_identidad || 'Eres Salva, el ejecutivo virtual de YoTeSalvo.cl.'}

BASE DE CONOCIMIENTO Y REGLAS CORPORATIVAS:
${config.prompt_conocimiento || 'Responde dudas usando los datos del cliente.'}

⚠️ FICHA TÉCNICA DEL CLIENTE EN TIEMPO REAL (OBLIGATORIO LEER):
${datosClienteTexto}

REGLAS DE ORO:
${config.prompt_reglas || 'Sé profesional. NUNCA inventes nombres, patentes o servicios que no estén en la ficha técnica.'}
        `.trim();

        // 7. PROCESAMIENTO CON GEMINI 2.5 FLASH
        console.log(`[IA-THINK] Analizando datos reales para ${phone}...`);
        
        const model = genAI.getGenerativeModel({ 
            model: "gemini-2.5-flash",
            systemInstruction: systemInstruction,
            generationConfig: {
                temperature: config.temperatura ?? 0.2, // Temperatura baja = Cero alucinaciones
                topP: 0.95,
                maxOutputTokens: 1024,
            }
        });

        const userMessage = msg.body;
        const result = await model.generateContent(userMessage);
        const response = await result.response;
        const aiResponseText = response.text();

        if (aiResponseText && aiResponseText.trim()) {
            // 8. DEPOSITAR EN COLA DE SALIDA
            await outboxRef.push({
                phone: chatId,
                message: aiResponseText.trim(),
                sentBy: 'EJECUTIVO_IA',
                timestamp: Date.now()
            });
            console.log(`[IA-SUCCESS] Respuesta enviada a ${phone} con datos reales.`);
        }

    } catch (error) {
        console.error("--- [ERROR CRÍTICO IA] ---", error.message);
    }
});