/**
 * @fileOverview Microservicio de conexión para WhatsApp.
 * Este script gestiona la sesión de WhatsApp y sincroniza su estado
 * con Firebase Realtime Database para su visualización en el frontend.
 */

const { Client, LocalAuth } = require('whatsapp-web.js');
const admin = require('firebase-admin');

// Inicialización de Firebase Admin
// Al correr en Cloud Run, detectará automáticamente las credenciales de la cuenta de servicio.
admin.initializeApp({
  databaseURL: process.env.FIREBASE_DATABASE_URL
});

const db = admin.database();
const statusRef = db.ref('whatsapp/status');
const qrRef = db.ref('whatsapp/qr');

console.log('Iniciando cliente de WhatsApp...');

const client = new Client({
  authStrategy: new LocalAuth({
    dataPath: './.wwebjs_auth'
  }),
  puppeteer: {
    headless: true,
    // Argumentos críticos para ejecutar Puppeteer en contenedores como Cloud Run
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
  }
});

// Manejo del evento QR
client.on('qr', (qr) => {
  console.log('QR recibido, actualizando Firebase...');
  qrRef.set(qr);
  statusRef.set('QR_READY');
});

// Manejo de cliente listo
client.on('ready', () => {
  console.log('¡Cliente de WhatsApp está listo!');
  qrRef.remove(); // Eliminamos el QR una vez conectado
  statusRef.set('CONNECTED');
});

// Manejo de autenticación exitosa
client.on('authenticated', () => {
  console.log('Sesión autenticada correctamente.');
  statusRef.set('AUTHENTICATED');
});

// Manejo de fallos en autenticación
client.on('auth_failure', (msg) => {
  console.error('Fallo en la autenticación:', msg);
  statusRef.set('AUTH_FAILURE');
});

// Manejo de desconexión
client.on('disconnected', (reason) => {
  console.log('Cliente desconectado:', reason);
  statusRef.set('DISCONNECTED');
  qrRef.remove();
  
  // Reintentar conexión automáticamente
  client.initialize();
});

client.initialize();
