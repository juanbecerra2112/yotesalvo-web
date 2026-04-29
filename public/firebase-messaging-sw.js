importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');

// Configuración de Firebase (Valores públicos)
const firebaseConfig = {
  apiKey: "TU_API_KEY",
  authDomain: "studio-4369444708-bebcc.firebaseapp.com",
  projectId: "studio-4369444708-bebcc",
  storageBucket: "studio-4369444708-bebcc.firebasestorage.app",
  messagingSenderId: "TU_SENDER_ID",
  appId: "TU_APP_ID"
};

firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Mensaje recibido en background:', payload);
});
