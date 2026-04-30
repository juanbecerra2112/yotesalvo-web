// @ts-ignore
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js');

// Los valores de configuración deben coincidir con los de tu Firebase Console
// Nota: En un archivo estático en public/ no podemos usar process.env directamente.
firebase.initializeApp({
  apiKey: "AIzaSyB...", // Reemplazar con tu API Key real si es necesario
  authDomain: "studio-4369444708-bebcc.firebaseapp.com",
  projectId: "studio-4369444708-bebcc",
  storageBucket: "studio-4369444708-bebcc.firebasestorage.app",
  messagingSenderId: "4369444708", // Mismo de config.ts
  appId: "1:4369444708:web:..."   // Mismo de config.ts
});

const messaging = firebase.messaging();

/**
 * Escucha mensajes en segundo plano (cuando la app no tiene el foco).
 */
messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Mensaje recibido en segundo plano: ', payload);

  const notificationTitle = payload.notification.title || 'Alerta YoTeSalvo.cl';
  const notificationOptions = {
    body: payload.notification.body || 'Tienes una nueva actualización de servicio.',
    icon: '/logotipo-header.png',
    badge: '/logotipo-header.png',
    data: payload.data
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});
