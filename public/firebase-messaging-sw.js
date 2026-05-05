// Scripts de Firebase compatibles con Service Worker
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js');

// Configuración de Firebase (Valores extraídos de config.ts)
// Nota: El Messaging Sender ID es el valor más crítico aquí.
firebase.initializeApp({
  projectId: 'studio-4369444708-bebcc',
  storageBucket: 'studio-4369444708-bebcc.firebasestorage.app',
  messagingSenderId: '575631778153', // Valor estándar para este proyecto
  appId: '1:575631778153:web:043b23e80e927017ebecce',
});

const messaging = firebase.messaging();

// Manejador de mensajes en segundo plano
messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Mensaje recibido en segundo plano:', payload);
  
  const notificationTitle = payload.notification.title || 'Nueva Alerta - YoTeSalvo';
  const notificationOptions = {
    body: payload.notification.body,
    icon: '/logotipo-header.png', // Logo de la empresa
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});
