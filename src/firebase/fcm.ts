'use client';

import { getMessaging, getToken } from 'firebase/messaging';
import { doc, setDoc } from 'firebase/firestore'; // Cambiado updateDoc por setDoc
import { initializeFirebase } from '@/firebase/config';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';

/**
 * Solicita permisos de notificación y obtiene el token de FCM.
 * Implementa setDoc con merge para mayor robustez.
 * * @param userId - UID del usuario.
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
    
    // 2. Gestión de Permisos
    console.log('🔔 [FCM] Verificando permisos de notificación...');
    const permission = await Notification.requestPermission();
    
    if (permission !== 'granted') {
      console.warn('⚠️ [FCM] Permiso de notificaciones denegado por el usuario.');
      return null;
    }

    // 3. Registro y Activación del Service Worker (CRÍTICO)
    console.log('🚀 [FCM] Registrando y activando Service Worker...');
    
    // Registramos el worker con el scope correcto
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
        scope: '/'
    });

    // Esperamos a que el Service Worker esté activo para evitar errores de conexión
    await navigator.serviceWorker.ready;

    // 4. Obtención del Token
    // Priorizamos la variable de entorno, si no, usamos el fallback que proporcionaste
    const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || 'BCEyNKKmykYZh5cu5Php0IDzawjInW_kAFDFlkKUayw0moVmoWQX7UjYSh3xCRMX_4G7F23cNwUjkKl1fVYHJD4';
    
    const currentToken = await getToken(messaging, { 
      vapidKey: vapidKey,
      serviceWorkerRegistration: registration 
    });

    if (currentToken) {
      console.log('✅ [FCM] Token recibido con éxito:', currentToken);
      
      // 5. Guardar en Firestore (Implementación de setDoc + Merge)
      const userDocRef = doc(firestore, collectionName, userId);
      const updateData = {
        fcmToken: currentToken,
        fcmTokenLastUpdated: new Date().toISOString()
      };

      // setDoc con merge: true crea el documento si no existe o solo actualiza los campos enviados
      await setDoc(userDocRef, updateData, { merge: true });
      
      console.log(`💾 [FCM] Token sincronizado correctamente en /${collectionName}/${userId}`);
      return currentToken;

    } else {
      console.warn('❓ [FCM] No se pudo generar el token. Revisa la consola de Firebase.');
      return null;
    }

  } catch (err: any) {
    // 6. Manejo de Errores y Emisión para Reglas de Seguridad
    console.error('❌ [FCM-CRITICAL] Error en requestForToken:', err.message);

    if (err.code === 'permission-denied' || err.message.includes('permission')) {
      const permissionError = new FirestorePermissionError({
        path: `${collectionName}/${userId}`,
        operation: 'set', // Actualizado a 'set' por el uso de setDoc
        requestResourceData: { fcmToken: '...', fcmTokenLastUpdated: '...' },
      });
      errorEmitter.emit('permission-error', permissionError);
    }

    return null;
  }
};