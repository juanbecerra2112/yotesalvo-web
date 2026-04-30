'use client';

import { getMessaging, getToken } from 'firebase/messaging';
import { doc, updateDoc } from 'firebase/firestore';
import { initializeFirebase } from '@/firebase/config';

/**
 * Solicita permisos de notificación y obtiene el token de FCM.
 * Se ejecuta exclusivamente en el cliente.
 * 
 * @param userId - UID del usuario.
 * @param collectionName - Colección de Firestore ('drivers', 'roles_admin', 'taxi_moviles').
 */
export const requestForToken = async (userId: string, collectionName: string) => {
  // 1. Verificación de entorno de cliente
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    console.log('FCM: El entorno no soporta Service Workers o no es un navegador.');
    return null;
  }

  try {
    const { firebaseApp, firestore } = initializeFirebase();
    const messaging = getMessaging(firebaseApp);
    
    // 2. Validación de Clave VAPID
    const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
    if (!vapidKey) {
      console.error('❌ [FCM-ERROR] Clave VAPID no configurada en env (NEXT_PUBLIC_FIREBASE_VAPID_KEY).');
      return null;
    }

    // 3. Gestión de Permisos
    console.log('🔔 [FCM] Verificando permisos de notificación...');
    const permission = await Notification.requestPermission();
    
    if (permission !== 'granted') {
      console.warn('⚠️ [FCM] Permiso de notificaciones denegado por el usuario.');
      return null;
    }

    // 4. Registro y Obtención del Token
    console.log('🚀 [FCM] Registrando Service Worker y solicitando token...');
    
    // Registramos explícitamente el service worker para asegurar que getToken lo encuentre
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
        scope: '/'
    });

    const currentToken = await getToken(messaging, { 
      vapidKey: vapidKey,
      serviceWorkerRegistration: registration
    });

    if (currentToken) {
      console.log('✅ [FCM] Token recibido con éxito:', currentToken);
      
      // 5. Guardar en Firestore
      const userDocRef = doc(firestore, collectionName, userId);
      await updateDoc(userDocRef, {
        fcmToken: currentToken,
        fcmTokenLastUpdated: new Date().toISOString()
      });

      console.log(`💾 [FCM] Token guardado en /${collectionName}/${userId}`);
      return currentToken;

    } else {
      console.warn('❓ [FCM] No se pudo generar el token. Revisa la consola de Firebase.');
      return null;
    }

  } catch (err: any) {
    console.error('❌ [FCM-CRITICAL] Error en requestForToken:', err.message);

    // Diagnóstico específico para Error 403 / Installations
    if (err.message?.includes('403') || err.code === 'messaging/unsupported-browser') {
      console.error('🚨 [DIAGNÓSTICO] El error 403 suele indicar restricciones en la API Key o problemas con Firebase Installations API.');
    }

    return null;
  }
};
