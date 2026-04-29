'use client';

import { getMessaging, getToken } from 'firebase/messaging';
import { doc, updateDoc } from 'firebase/firestore';
import { initializeFirebase } from '@/firebase/config';

/**
 * Requests notification permission from the user and saves the FCM token to their Firestore document.
 * This function should only be called on the client-side.
 * @param userId - The UID of the user to associate the token with.
 * @param collectionName - The name of the Firestore collection where the user's document is stored (e.g., 'drivers', 'roles_admin').
 * @returns The FCM token if permission is granted, otherwise null.
 */
export const requestForToken = async (userId: string, collectionName: string) => {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const { firebaseApp, firestore } = initializeFirebase();
      const messaging = getMessaging(firebaseApp);
      const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;

      if (!vapidKey) {
        console.error('VAPID key is not set in environment variables (NEXT_PUBLIC_FIREBASE_VAPID_KEY).');
        return null;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
          console.log('Notification permission not granted.');
          return null;
      }

      const currentToken = await getToken(messaging, { vapidKey });

      if (currentToken) {
        console.log('FCM Token received:', currentToken);
        
        // Save the token to the user's document in the specified collection.
        const userDocRef = doc(firestore, collectionName, userId);
        await updateDoc(userDocRef, {
          fcmToken: currentToken,
        });

        console.log(`FCM token saved successfully for user ${userId} in ${collectionName}.`);
        return currentToken;

      } else {
        console.log('No registration token available. Request permission to generate one.');
        return null;
      }
    } catch (err) {
      console.error('An error occurred while retrieving FCM token.', err);
      return null;
    }
  } else {
    console.log('Service Worker not supported in this browser, cannot request token.');
    return null;
  }
};
