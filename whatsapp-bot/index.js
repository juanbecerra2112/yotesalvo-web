/**
 * @fileOverview Microservicio de conexión para WhatsApp.
 * Gestiona la sesión y sincroniza los estados con Firebase Realtime Database.
 */

const { Client, LocalAuth } = require('whatsapp-web.js');
const admin = require('firebase-admin');
const qrcode = require('qrcode-terminal');

// Inicialización de Firebase Admin
// La URL se toma de las variables de entorno para mayor seguridad
admin.initializeApp({
  databaseURL: process.env.FIREBASE_DATABASE_URL
});

const db = admin.database();
const statusRef = db.ref('whatsapp/status');
const qrRef = db.ref('whatsapp/qr');

console.log('--- Iniciando Bot de WhatsApp ---');

const client = new Client({
  authStrategy: new LocalAuth({
    dataPath: './.wwebjs_auth'
  }),
  puppeteer: {
    headless: true,
    // Argumentos obligatorios para entornos de contenedores (Cloud Run/Docker)
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--single-process',
      '--disable-gpu'
    ],
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || null // Útil si se instala Chrome manualmente
  }
});

// Evento: Generación de código QR
client.on('qr', (qr) => {
  console.log('QR RECIBIDO: Actualizando Firebase...');
  
  // Guardamos el string real del QR para que la app de Next.js lo dibuje
  qrRef.set(qr);
  statusRef.set('QR_READY');
  
  // También lo mostramos en la consola del servidor por si acaso
  qrcode.generate(qr, { small: true });
});

// Evento: Conexión exitosa y lista
client.on('ready', () => {
  console.log('¡CONECTADO! WhatsApp operativo.');
  
  // Limpiamos el nodo del QR y actualizamos el estado
  qrRef.remove();
  statusRef.set('CONNECTED');
});

// Evento: Fallo en la autenticación
client.on('auth_failure', (msg) => {
  console.error('ERROR DE AUTENTICACIÓN:', msg);
  statusRef.set('AUTH_FAILURE');
});

// Evento: Desconexión del móvil
client.on('disconnected', (reason) => {
  console.log('CLIENTE DESCONECTADO:', reason);
  statusRef.set('DISCONNECTED');
  qrRef.remove();
  
  // Intentar reconexión automática
  client.initialize();
});

// Arrancar el cliente
client.initialize();
