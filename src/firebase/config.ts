import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, enableIndexedDbPersistence, Firestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';

export const firebaseConfig = {
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'studio-4369444708-bebcc',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  // Cambio crítico: Usar el dominio oficial de firebaseapp para evitar errores 404 en el handler
  authDomain: 'studio-4369444708-bebcc.firebaseapp.com',
  storageBucket: 'studio-4369444708-bebcc.firebasestorage.app',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

let firebaseApp: FirebaseApp;
let firestore: Firestore;

if (!getApps().length) {
    firebaseApp = initializeApp(firebaseConfig);
} else {
    firebaseApp = getApp();
}

firestore = getFirestore(firebaseApp);

if (typeof window !== 'undefined') {
  // --- MANTENER APP CHECK INTACTO CON LA CLAVE PROPORCIONADA ---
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
