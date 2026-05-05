/**
 * @fileOverview Motor WhatsApp CRM - VERSIÓN ENTERPRISE DEFINITIVA
 * Incluye: Anti-Timeout de Cloud Run, Fix de LIDs, Doble Check, Typing y CANDADO ANTI-CLONES.
 */

const { Client, LocalAuth } = require('whatsapp-web.js');
const admin = require('firebase-admin');
const http = require('http');

// --- 1. ESCUDO ANTI-TIMEOUT PARA CLOUD RUN ---
// Abrimos el puerto INMEDIATAMENTE para que Google Cloud no mate el proceso
const port = process.env.PORT || 8080;
http.createServer((req, res) => {
    res.writeHead(200);
    res.end('Motor Enterprise CRM Activo y Escuchando');
}).listen(port, '0.0.0.0', () => {
    console.log(`[SISTEMA] Escudo web activado en puerto ${port}`);
});

// --- 2. INICIALIZACIÓN DE FIREBASE ---
admin.initializeApp({
  databaseURL: process.env.FIREBASE_DATABASE_URL
});

const db = admin.database();
const statusRef = db.ref('whatsapp/status');
const qrRef = db.ref('whatsapp/qr');
const messagesRef = db.ref('whatsapp/messages');
const outboxRef = db.ref('whatsapp/outbox');
const contactsRef = db.ref('whatsapp/contacts');

console.log('--- Iniciando Motor Enterprise de WhatsApp ---');

// --- 3. CONFIGURACIÓN DEL CLIENTE ---
const client = new Client({
  authStrategy: new LocalAuth({ dataPath: './.wwebjs_auth' }),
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
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
});

// --- EVENTOS DE SISTEMA ---
client.on('qr', (qr) => {
  console.log('QR RECIBIDO');
  qrRef.set(qr);
  statusRef.set('QR_READY');
});

client.on('ready', () => {
  console.log('¡CONECTADO Y ESTABLE! Ecosistema en tiempo real activado.');
  qrRef.remove();
  statusRef.set('CONNECTED');
}); // <-- EL EVENTO READY TERMINA AQUÍ. ¡LIMPIO!

// --- VIGILANTE DE ENVÍOS (AFUERA DEL READY + CANDADO ANTI-CLONES) ---
outboxRef.on('child_added', async (snapshot) => {
  const data = snapshot.val();
  
  // 1. Si no hay datos o SI YA TIENE EL CANDADO ("isProcessing"), lo ignoramos al instante.
  if (!data || !data.phone || !data.message || data.isProcessing) return;

  try {
    // 2. PONEMOS EL CANDADO INMEDIATAMENTE en la base de datos
    await snapshot.ref.update({ isProcessing: true });

    let chatId = data.phone;
    
    // Inteligencia de enrutamiento: ¿Es un teléfono o un LID encriptado?
    if (!chatId.includes('@')) {
      if (chatId.length > 13) {
          chatId = `${chatId}@lid`; // Código encriptado de Meta
      } else {
          chatId = `${chatId}@c.us`; // Número de teléfono normal
      }
    }

    // 3. ENVIAMOS EL MENSAJE
    await client.sendMessage(chatId, data.message);
    console.log(`[ENVIADO] a ${chatId}`);
    
    // 4. ELIMINAMOS EL MENSAJE DE LA BANDEJA DE SALIDA
    await snapshot.ref.remove(); 
  } catch (error) {
    console.error(`[ERROR ENVIANDO] a ${data?.phone}:`, error);
    await snapshot.ref.remove(); // Lo borramos igual para destrabar la cola
  }
});

// --- ECOSISTEMA 1: LECTURA DE MENSAJES ---
client.on('message_create', async (msg) => {
  if (msg.isStatus) return;

  try {
    const rawId = msg.fromMe ? msg.to : msg.from;
    const cleanId = rawId.split('@')[0];
    let contactName = 'Desconocido';

    try {
      const contact = await msg.getContact();
      if (contact) contactName = contact.pushname || contact.name || 'Desconocido';
    } catch (e) { /* Ignorar si no hay nombre */ }

    await messagesRef.push({
      messageId: msg.id._serialized, 
      from: msg.fromMe ? 'YO' : cleanId,
      to: msg.fromMe ? cleanId : 'YO',
      chatId: cleanId,
      contactName: contactName,
      body: msg.body,
      fromMe: msg.fromMe,
      timestamp: msg.timestamp,
      type: msg.type,
      hasMedia: msg.hasMedia || false,
      ack: msg.ack || 0 
    });
    
    console.log(`[MENSAJE] ${msg.fromMe ? 'Yo -> ' : ''}${cleanId}: ${msg.body}`);
  } catch (error) {
    console.error("[ERROR CRÍTICO] Guardando mensaje:", error);
  }
});

// --- ECOSISTEMA 2: CONFIRMACIONES DE LECTURA (Checks) ---
client.on('message_ack', async (msg, ack) => {
  try {
    const snapshot = await messagesRef.orderByChild('messageId').equalTo(msg.id._serialized).once('value');
    if (snapshot.exists()) {
      snapshot.forEach((child) => {
        child.ref.update({ ack: ack });
      });
      console.log(`[CHECK] Mensaje ${msg.id._serialized} cambió a estado ${ack}`);
    }
  } catch (error) {
    console.error("[ERROR] Actualizando Ack:", error);
  }
});

// --- ECOSISTEMA 3: MENSAJES ELIMINADOS ---
client.on('message_revoke_everyone', async (after, before) => {
  try {
    if (before) {
      const snapshot = await messagesRef.orderByChild('messageId').equalTo(before.id._serialized).once('value');
      if (snapshot.exists()) {
        snapshot.forEach((child) => {
          child.ref.update({ 
            body: '🚫 Este mensaje fue eliminado por el remitente',
            isRevoked: true 
          });
        });
      }
    }
  } catch (error) {
    console.error("[ERROR] Procesando mensaje eliminado:", error);
  }
});

// --- ECOSISTEMA 4: ESCRIBIENDO... (Typing) ---
const typingTimeouts = new Map();
client.on('typing', async (chat) => {
  try {
    const cleanId = chat.id.user;
    await contactsRef.child(cleanId).update({ isTyping: true });

    if (typingTimeouts.has(cleanId)) clearTimeout(typingTimeouts.get(cleanId));

    const timeout = setTimeout(async () => {
      await contactsRef.child(cleanId).update({ isTyping: false });
      typingTimeouts.delete(cleanId);
    }, 3000);

    typingTimeouts.set(cleanId, timeout);
  } catch (error) {
    console.error("[ERROR] Procesando estado escribiendo:", error);
  }
});

// --- RECONEXIONES ---
client.on('disconnected', (reason) => {
  console.log('CLIENTE DESCONECTADO:', reason);
  statusRef.set('DISCONNECTED');
  qrRef.remove();
  client.initialize();
});

client.initialize();