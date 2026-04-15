import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, enableIndexedDbPersistence } from 'firebase/firestore'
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
let firestore: any;

// This logic ensures that Firebase is initialized only once.
if (!getApps().length) {
    try {
        // App Hosting provides config via environment variables.
        firebaseApp = initializeApp();
    } catch (e) {
        // Fallback for local development.
        if (process.env.NODE_ENV === "production") {
            console.warn('Automatic initialization failed. Falling back to firebase config object.', e);
        }
        firebaseApp = initializeApp(firebaseConfig);
    }
} else {
    firebaseApp = getApp();
}

firestore = getFirestore(firebaseApp);

// Enable persistence on the client side. This needs to be done only once.
if (typeof window !== 'undefined' && !firestore._persistenceEnabled) {
  enableIndexedDbPersistence(firestore)
    .catch((err) => {
        if (err.code == 'failed-precondition') {
            // This is normal if multiple tabs are open.
        } else if (err.code == 'unimplemented') {
            // The browser does not support persistence.
        }
    });
  firestore._persistenceEnabled = true; // Use a flag on the instance to prevent retries
}


// This function now returns the singleton instances, preserving the API for the rest of the app.
export function initializeFirebase() {
  return {
    firebaseApp,
    auth: getAuth(firebaseApp),
    firestore: firestore,
    storage: getStorage(firebaseApp)
  };
}

// Kept for compatibility.
export function getSdks(app: FirebaseApp) {
  return {
    firebaseApp: app,
    auth: getAuth(app),
    firestore: getFirestore(app),
    storage: getStorage(app),
  };
}
