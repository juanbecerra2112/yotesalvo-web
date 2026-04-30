import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, enableIndexedDbPersistence, Firestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';

export const firebaseConfig = {
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'studio-4369444708-bebcc',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  // CORRECCIÓN AQUÍ: Cambiado de .appspot.com a .firebasestorage.app
  storageBucket: 'studio-4369444708-bebcc.firebasestorage.app',
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
};

let firebaseApp: FirebaseApp;
let firestore: Firestore;

// 1. Inicialización de la App (Singleton)
if (!getApps().length) {
    firebaseApp = initializeApp(firebaseConfig);
} else {
    firebaseApp = getApp();
}

// 2. Inicialización de Firestore
firestore = getFirestore(firebaseApp);

// 3. ACTIVACIÓN ÚNICA Y SILENCIOSA DE PERSISTENCIA Y APP CHECK
if (typeof window !== 'undefined') {
  // Inicialización de App Check con reCAPTCHA Enterprise
  const siteKey = '6LckS9EsAAAAAJFSeK749ptY62Ecj8K-ceNPvfs0';
  initializeAppCheck(firebaseApp, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });

  enableIndexedDbPersistence(firestore).catch((err) => {
    console.log("Aviso de Persistencia Firestore:", err.code);
  });
}

export function initializeFirebase() {
  return {
    firebaseApp,
    auth: getAuth(firebaseApp),
    firestore: firestore,
    storage: getStorage(firebaseApp)
  };
}

export function getSdks(app: FirebaseApp) {
  return {
    firebaseApp: app,
    auth: getAuth(app),
    firestore: getFirestore(app),
    storage: getStorage(app),
  };
}
