/**
 * @fileOverview Microservicio COMPLETO para WhatsApp - yotesalvo.cl
 * Gestiona sesión, lee mensajes reales (evitando LIDs) y vigila el buzón de salida.
 */

const { Client, LocalAuth } = require('whatsapp-web.js');
const admin = require('firebase-admin');
const qrcode = require('qrcode-terminal');

// 1. Inicialización de Firebase
admin.initializeApp({
  databaseURL: process.env.FIREBASE_DATABASE_URL
});

const db = admin.database();
const statusRef = db.ref('whatsapp/status');
const qrRef = db.ref('whatsapp/qr');
const messagesRef = db.ref('whatsapp/messages');
const outboxRef = db.ref('whatsapp/outbox');

console.log('--- Iniciando Motor de WhatsApp (Bidireccional) ---');

// 2. Configuración robusta del Cliente WhatsApp
const client = new Client({
  authStrategy: new LocalAuth({
    dataPath: './.wwebjs_auth'
  }),
  puppeteer: {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--disable-gpu'
    ],
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || null
  },
  // Camuflaje para evitar que WhatsApp detecte el servidor
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
});

// 3. Eventos de Conexión y Estado
client.on('loading_screen', (percent, message) => {
  console.log(`⏳ CARGANDO WHATSAPP: ${percent}% - ${message}`);
});

client.on('qr', (qr) => {
  console.log('QR RECIBIDO: Por favor, escanea en tu aplicación web.');
  qrRef.set(qr);
  statusRef.set('QR_READY');
});

// --- EL CORAZÓN DEL SISTEMA: CUANDO ESTÁ LISTO ---
client.on('ready', () => {
  console.log('¡CONECTADO! WhatsApp operativo y listo para chatear.');
  qrRef.remove();
  statusRef.set('CONNECTED');

  // 4. ACTIVAR EL VIGILANTE DEL BUZÓN DE SALIDA (Para enviar desde Next.js)
  outboxRef.on('child_added', async (snapshot) => {
    const data = snapshot.val();
    
    if (data && data.phone && data.message) {
      try {
        // Aseguramos que el número tenga el sufijo correcto de WhatsApp
        const chatId = data.phone.includes('@c.us') ? data.phone : `${data.phone}@c.us`;
        
        await client.sendMessage(chatId, data.message);
        console.log(`[ENVIADO] Mensaje despachado a ${chatId}`);
        
        // Eliminamos el mensaje del buzón una vez enviado exitosamente
        await snapshot.ref.remove();
      } catch (error) {
        console.error(`[ERROR] No se pudo enviar a ${data.phone}:`, error);
      }
    }
  });
});

// 5. ESCUCHAR TODO EL TRÁFICO (Para leer e identificar números reales)
client.on('message_create', async (msg) => {
  // Ignoramos actualizaciones de estado automáticas
  if (msg.isStatus) return;

  try {
    // A. Identificamos el ID crudo con el que estamos hablando
    const rawId = msg.fromMe ? msg.to : msg.from;
    
    // B. Extraemos un número inicial (limpiamos el @c.us o @lid)
    let realNumber = rawId.split('@')[0]; 

    // C. ROMPER LA ENCRIPTACIÓN DE META (Traducir LID a Teléfono Real)
    // Los LIDs de Meta suelen ser largos (15+ dígitos). Los chilenos son 11 (569...)
    if (rawId.includes('@lid') || realNumber.length > 13) {
      try {
        const lidInfo = await client.getContactLidAndPhone([rawId]);
        // Si Meta nos devuelve el número real traducido (pn = phone number)
        if (lidInfo && lidInfo[0] && lidInfo[0].pn) {
            realNumber = lidInfo[0].pn;
        }
      } catch (e) {
        console.error("Error al traducir el LID de Meta:", e);
      }
    }

    // D. Fallback adicional de la tarjeta de contacto
    if (realNumber.length > 13) {
      const contact = await msg.getContact();
      if (contact && contact.number) {
        realNumber = contact.number;
      }
    }

    // E. Guardamos en la base de datos SIEMPRE con el número real limpio
    await messagesRef.push({
      messageId: msg.id._serialized,
      from: msg.fromMe ? 'YO' : realNumber,
      to: msg.fromMe ? realNumber : 'YO',
      chatId: realNumber, // Fundamental para agrupar las conversaciones
      body: msg.body,
      fromMe: msg.fromMe,
      timestamp: msg.timestamp,
      type: msg.type,
      hasMedia: msg.hasMedia || false
    });
    
    console.log(`[CHAT] ${msg.fromMe ? 'Yo -> ' : ''}${realNumber}: ${msg.body}`);
  } catch (error) {
    console.error("[ERROR] Procesando mensaje entrante:", error);
  }
});

// 6. Manejo de Errores y Desconexiones
client.on('auth_failure', (msg) => {
  console.error('ERROR DE AUTENTICACIÓN:', msg);
  statusRef.set('AUTH_FAILURE');
});

client.on('disconnected', (reason) => {
  console.log('CLIENTE DESCONECTADO:', reason);
  statusRef.set('DISCONNECTED');
  qrRef.remove();
  
  // Intentamos reiniciar la sesión
  client.initialize();
});

// Arrancar el motor
client.initialize();

// 7. Servidor web básico requerido para mantener Cloud Run encendido
const http = require('http');
const port = process.env.PORT || 8080;

http.createServer((req, res) => {
    res.writeHead(200);
    res.end('Motor Chat Bidireccional de yotesalvo.cl Activo');
}).listen(port, () => {
    console.log(`Servidor de soporte escuchando en el puerto ${port}`);
});