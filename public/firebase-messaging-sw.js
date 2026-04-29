importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');

// Configuración de Firebase (Valores públicos)
const firebaseConfig = {
  apiKey: "AIzaSyDvntObkGRIh-_jAOBJDTVTX5PmpDA0tvs",
  authDomain: "studio-4369444708-bebcc.firebaseapp.com",
  projectId: "studio-4369444708-bebcc",
  storageBucket: "studio-4369444708-bebcc.firebasestorage.app",
  messagingSenderId: "1043178029259",
  appId: "1:408697943268:web:b1d723223192c7329d7e35"
};

firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Mensaje recibido en background:', payload);
});
