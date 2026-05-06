// public/firebase-messaging-sw.js

// 1. Usar versiones específicas y estables (Compat es correcto para SW)
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js');

/**
 * CONFIGURACIÓN DE FIREBASE
 * Estos valores son fijos y correctos para tu proyecto studio-43694...
 */
const firebaseConfig = {
  apiKey: "AIzaSyDvntObkGRIh-_jAOBJDTVTX5PmpDA0tvs",
  authDomain: "studio-4369444708-bebcc.firebaseapp.com",
  projectId: "studio-4369444708-bebcc",
  storageBucket: "studio-4369444708-bebcc.firebasestorage.app",
  messagingSenderId: "1043178029259", 
  appId: "1:1043178029259:web:55146db76defc719845b4e",
};

// Inicializar Firebase
firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();

/**
 * FORZAR CONTROL: 
 * Esto asegura que el Service Worker tome el control de la página 
 * inmediatamente después de instalarse, sin esperar a una recarga.
 */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim());
});

/**
 * Manejador de mensajes en segundo plano
 */
messaging.onBackgroundMessage((payload) => {
  console.log('[SW] Mensaje recibido en segundo plano:', payload);

  const notificationTitle = payload.notification?.title || 'Notificación de YoTeSalvo';
  const notificationOptions = {
    body: payload.notification?.body || 'Tienes una nueva actualización en el sistema.',
    icon: '/logotipo-header.png', 
    badge: '/favicon.ico', // El icono pequeño que aparece en la barra de Android
    tag: 'fcm-notification', // Evita que se acumulen notificaciones repetidas
    renotify: true,
    data: payload.data || {}
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});

/**
 * MANEJO DE CLIC EN LA NOTIFICACIÓN:
 * Para que cuando el usuario haga clic, se abra la app o se enfoque si ya está abierta.
 */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  // Cambia '/' por la ruta específica si quieres que vaya a un dashboard
  const urlToOpen = new URL('/', self.location.origin).href;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // Si ya hay una pestaña abierta, enfocarla
      for (let i = 0; i < windowClients.length; i++) {
        const client = windowClients[i];
        if (client.url === urlToOpen && 'focus' in client) {
          return client.focus();
        }
      }
      // Si no hay pestañas abiertas, abrir una nueva
      if (clients.openWindow) {
        return clients.openWindow(urlToOpen);
      }
    })
  );
});