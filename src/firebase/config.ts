import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, enableIndexedDbPersistence, Firestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage';

export const firebaseConfig = {
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || `${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}.appspot.com`,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
};

let firebaseApp: FirebaseApp;
let firestore: Firestore;

// 1. Inicialización de la App (Singleton)
if (!getApps().length) {
    try {
        firebaseApp = initializeApp();
    } catch (e) {
        firebaseApp = initializeApp(firebaseConfig);
    }
} else {
    firebaseApp = getApp();
}

// 2. Inicialización de Firestore
firestore = getFirestore(firebaseApp);

// 3. ACTIVACIÓN ÚNICA Y SILENCIOSA DE PERSISTENCIA
// Solo en el cliente y solo si no se ha intentado antes en esta instancia
if (typeof window !== 'undefined') {
  enableIndexedDbPersistence(firestore).catch((err) => {
    // CAPTURAMOS TODO: Si ya se inició, si hay más pestañas o si no es compatible, 
    // simplemente imprimimos un log y NO dejamos que la app falle.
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
