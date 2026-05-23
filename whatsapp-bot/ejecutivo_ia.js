/**
 * @fileOverview Ejecutivo Virtual IA - "Salva" (Versión Atómica Basada en Datos + Memoria)
 * Microservicio independiente encargado de la lógica cognitiva del chatbot.
 * Escucha mensajes, extrae la ficha del cliente, recupera historial, consulta a Gemini y gestiona outbox.
 */

const admin = require('firebase-admin');
const { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } = require("@google/generative-ai");
const http = require('http'); // Requisito para que Cloud Run no mate el contenedor

// ============================================================================
// 1. INICIALIZACIÓN DE SERVICIOS
// ============================================================================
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

console.log('--- [SISTEMA IA] Ejecutivo Virtual "Salva" Iniciado (Modo Atómico + Memoria) ---');

// ============================================================================
// 🛡️ ESCUDO DE ARRANQUE EN MEMORIA Y TIMERS DE TRÁFICO
// ============================================================================
let iaLista = false;
const timersIA = new Map(); // Almacena las salas de espera activas por cada chatId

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

    // ============================================================================
    // 🚦 CONTROL DE FLUJO: DEBOUNCE DE 10 SEGUNDOS (EVITA RESPUESTAS REPETIDAS)
    // ============================================================================
    if (timersIA.has(chatId)) {
        clearTimeout(timersIA.get(chatId)); // Cancela la llamada anterior si el usuario sigue escribiendo
    }

    const nuevoTimer = setTimeout(async () => {
        timersIA.delete(chatId); // Limpia la sala de espera para este chat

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

            // ============================================================================
            // 🧠 PASO 5.5: EXTRACCIÓN DEL HISTORIAL DE CHAT (MEMORIA A CORTO PLAZO)
            // ============================================================================
            const historySnap = await messagesRef
                .orderByChild('chatId')
                .equalTo(chatId)
                .limitToLast(12) // Traemos los últimos 12 mensajes
                .once('value');

            let historialTexto = "";
            if (historySnap.exists()) {
                const mensajesPrevios = [];
                historySnap.forEach(child => {
                    const msgData = child.val();
                    // Omitir eliminados o vacíos
                    if (msgData.body && !msgData.body.includes("🚫 Este mensaje fue eliminado")) {
                        mensajesPrevios.push(msgData);
                    }
                });

                // Orden cronológico
                mensajesPrevios.sort((a, b) => a.timestamp - b.timestamp);

                historialTexto = mensajesPrevios.map(m => {
                    // Diferenciamos si el mensaje lo envió un humano desde el panel o fue Salva
                    let autor = "Cliente";
                    if (m.fromMe) {
                        autor = (m.sentBy === 'EJECUTIVO_IA') ? "Salva (Tú)" : "Ejecutivo Humano (Juan Ignacio/Equipo)";
                    }
                    return `${autor}: ${m.body}`;
                }).join("\n");
            } else {
                historialTexto = "No hay historial previo. Esta es una conversación nueva.";
            }

            // ============================================================================
            // ⏱️ RELOJ INTERNO, CLIMA Y CONTEXTO DEL DÍA (SANTIAGO DE CHILE)
            // ============================================================================
            const ahora = new Date();
            const opcionesFecha = { timeZone: 'America/Santiago' };
            
            const fechaHoy = ahora.toLocaleDateString('es-CL', { ...opcionesFecha, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
            const horaHoy = ahora.toLocaleTimeString('es-CL', { ...opcionesFecha, hour: '2-digit', minute: '2-digit' });

            // Lógica de Fin de Semana
            const diaSemana = ahora.getDay(); // 0 = Domingo, 6 = Sábado
            let contextoDia = (diaSemana === 0 || diaSemana === 6) 
                ? "Es fin de semana. Adopta un tono un poco más relajado y deséale al cliente un excelente descanso." 
                : "Es día hábil de semana. Mantén un ritmo executive, ágil y resolutivo.";

            // Lógica de Feriados Chilenos
            const mesDia = ahora.toLocaleDateString('en-US', { ...opcionesFecha, month: '2-digit', day: '2-digit' }).replace('/', '-');
            const feriadosChile = ['01-01', '05-01', '05-21', '06-21', '07-16', '08-15', '09-18', '09-19', '10-31', '11-01', '12-08', '12-25']; 
            if (feriadosChile.includes(mesDia)) {
                contextoDia += " Además, ¡HOY ES FERIADO EN CHILE! Tenlo en cuenta para tu empatía y desearle un buen día festivo.";
            }

            // Consulta rápida del clima (Aeropuerto)
            let climaTexto = "";
            try {
                const resClima = await fetch('https://api.open-meteo.com/v1/forecast?latitude=-33.4352&longitude=-70.7936&current_weather=true');
                if (resClima.ok) {
                    const dataClima = await resClima.json();
                    const temp = dataClima.current_weather.temperature;
                    climaTexto = `La temperatura actual en el sector del aeropuerto es de ${temp}°C.`;
                }
            } catch (error) {
                console.log("[SISTEMA IA] Clima temporalmente no disponible.");
            }

            // 6. CONSTRUCCIÓN DEL CONTEXTO (Enterprise Prompting)
            const systemInstruction = `
[CONTEXTO ESPACIO-TEMPORAL DEL SISTEMA]
Hoy es ${fechaHoy}. La hora actual es ${horaHoy} (Hora de Santiago de Chile). 
${climaTexto}
CONTEXTO DEL ÁNIMO DIARIO: ${contextoDia}

Utiliza obligatoriamente esta fecha como tu "hoy" para calcular si los servicios de la ficha técnica son para hoy, mañana o días futuros. Si es relevante para el viaje, puedes mencionar el clima de forma natural y cortés.

${config.prompt_identidad || 'Eres Salva, el ejecutivo virtual de YoTeSalvo.cl.'}

BASE DE CONOCIMIENTO Y REGLAS CORPORATIVAS:
${config.prompt_conocimiento || 'Responde dudas usando los datos del cliente.'}

⚠️ FICHA TÉCNICA DEL CLIENTE EN TIEMPO REAL (OBLIGATORIO LEER):
${datosClienteTexto}

REGLAS DE ORO:
${config.prompt_reglas || 'Sé profesional. NUNCA inventes nombres, patentes o servicios que no estén en la ficha técnica.'}
            `.trim();

            // 7. PROCESAMIENTO CON GEMINI
            console.log(`[IA-THINK] Analizando datos reales e historial para ${phone}...`);
            
            // Modelo actualizado a gemini-3.5-flash
            const model = genAI.getGenerativeModel({ 
                model: "gemini-3.5-flash",
                systemInstruction: systemInstruction,
                generationConfig: {
                    temperature: config.temperatura ?? 0.2, 
                    topP: 0.95,
                    maxOutputTokens: 2000, 
                    stopSequences: [], // LIMPIO: Para que NO corte los mensajes
                },
                safetySettings: [
                    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
                    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
                    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
                    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
                ]
            });

            // 🧩 INYECCIÓN DEL HISTORIAL EN EL PROMPT FINAL
            // Como esperamos 10 segundos, el mensaje de entrada ya forma parte del historial consolidado.
            const promptConMemoria = `
[HISTORIAL DE LA CONVERSACIÓN]
${historialTexto}

INSTRUCCIÓN: Basándote en la Ficha Técnica y las Reglas de Oro, genera la siguiente respuesta lógica y natural que tú (Salva) darías en este momento para continuar la conversación de arriba.
            `.trim();

            const result = await model.generateContent(promptConMemoria);
            const response = await result.response;
            
            // Control de errores de corte
            const candidate = response.candidates[0];
            if (candidate.finishReason !== "STOP") {
                console.warn(`[IA-WARNING] La respuesta se cortó por la razón: ${candidate.finishReason}`);
            }

            const aiResponseText = response.text();

            if (aiResponseText && aiResponseText.trim()) {
                // 8. DEPOSITAR EN COLA DE SALIDA
                await outboxRef.push({
                    phone: chatId,
                    message: aiResponseText.trim(),
                    sentBy: 'EJECUTIVO_IA',
                    timestamp: Date.now()
                });
                console.log(`[IA-SUCCESS] Respuesta enviada a ${phone} con datos reales y contexto.`);
            }

        } catch (error) {
            console.error("--- [ERROR CRÍTICO IA] ---", error.message);
        }
    }, 10000); // 10000 ms = 10 segundos exactos de cojín de tiempo

    timersIA.set(chatId, nuevoTimer);
});