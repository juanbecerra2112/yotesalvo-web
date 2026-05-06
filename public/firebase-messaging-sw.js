// public/firebase-messaging-sw.js

// Importar los scripts de Firebase desde el CDN (Versión Compat necesaria para Service Workers estáticos)
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js');

/**
 * CONFIGURACIÓN DE FIREBASE PARA EL SERVICE WORKER
 * 
 * IMPORTANTE: Los Service Workers no tienen acceso a 'process.env'.
 * Debes copiar y pegar los valores reales de tu consola de Firebase aquí abajo.
 * Puedes encontrar estos valores en: Configuración del Proyecto > General > Tus apps.
 */
const firebaseConfig = {
  apiKey: "TU_API_KEY_REAL_AQUI", // TODO: Pegar el valor real (ej. "AIzaSy...")
  authDomain: "studio-4369444708-bebcc.firebaseapp.com",
  projectId: "studio-4369444708-bebcc",
  storageBucket: "studio-4369444708-bebcc.firebasestorage.app",
  messagingSenderId: "TU_MESSAGING_SENDER_ID_REAL_AQUI", // TODO: Pegar el valor real (ej. "123456789")
  appId: "TU_APP_ID_REAL_AQUI", // TODO: Pegar el valor real (ej. "1:123456:web:abcd")
  measurementId: "TU_MEASUREMENT_ID_REAL_AQUI" // TODO: Pegar el valor real (ej. "G-XXXXX")
};

// Inicializar Firebase
firebase.initializeApp(firebaseConfig);

// Inicializar Firebase Messaging
const messaging = firebase.messaging();

/**
 * Manejador de mensajes en segundo plano (Background)
 * Se dispara cuando la pestaña de la app no está activa.
 */
messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Mensaje recibido en segundo plano: ', payload);

  const notificationTitle = payload.notification.title || 'Nueva Notificación';
  const notificationOptions = {
    body: payload.notification.body || 'Tienes un nuevo mensaje de yotesalvo.cl',
    icon: '/logotipo-header.png', // Asegúrate de que este archivo exista en la carpeta /public
    badge: '/logotipo-header.png',
    data: payload.data
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});
