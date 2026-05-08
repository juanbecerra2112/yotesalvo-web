'use server';

import { google } from 'googleapis';
import * as admin from 'firebase-admin';

/**
 * @fileOverview Servicio de autenticación OAuth2 para Gmail (Independiente de Firebase Auth).
 * Utiliza Firebase Admin SDK para la persistencia de tokens, evitando restricciones de seguridad del cliente.
 */

// Inicialización de Firebase Admin para entorno de servidor (Next.js)
if (!admin.apps.length) {
  admin.initializeApp({
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'studio-4369444708-bebcc',
  });
}

const db = admin.firestore();

// Helper para inicializar el cliente de forma segura y validar variables de entorno
function getOauth2Client() {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    const clientSecret = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_SECRET;
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:9002';
    const redirectUri = `${baseUrl}/admin/correo-auxilia`;

    if (!clientId || !clientSecret) {
        const msg = "Configuración de Google OAuth incompleta. Verifica NEXT_PUBLIC_GOOGLE_CLIENT_ID y NEXT_PUBLIC_GOOGLE_CLIENT_SECRET en tu .env.";
        console.error(`[GmailAuth-Config] ${msg}`);
        throw new Error(msg);
    }

    return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.modify'
];

/**
 * Genera la URL de consentimiento para que el usuario autorice el acceso a Gmail.
 */
export async function getGoogleAuthUrl() {
  try {
    const oauth2Client = getOauth2Client();
    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline', // Requerido para obtener el refresh_token
      scope: SCOPES,
      prompt: 'consent' // Asegura que se reciba el refresh_token
    });
    return { success: true, url };
  } catch (error: any) {
    console.error("Error en POST correo-auxilia:", error);
    return { success: false, error: error.message || "No se pudo generar la URL de autenticación." };
  }
}

/**
 * Intercambia el código recibido en el callback por tokens y los guarda en Firestore usando Admin SDK.
 */
export async function exchangeCodeForTokens(code: string) {
  try {
    const oauth2Client = getOauth2Client();
    const { tokens } = await oauth2Client.getToken(code);
    
    // Guardar tokens en Firestore usando Admin SDK (Evita REGLAS DE SEGURIDAD)
    await db.collection('companies').doc('CONFIGURACION_GMAIL').set({
      tokens,
      updatedAt: new Date().toISOString(),
      accountEmail: 'agendamiento.auxilia@yotesalvo.cl'
    }, { merge: true });

    console.log('[GmailAuth] Tokens guardados exitosamente con Admin SDK.');
    return { success: true };
  } catch (error: any) {
    console.error("Error en POST correo-auxilia:", error);
    return { success: false, error: error.message || "Error al validar la autorización con Google." };
  }
}

/**
 * Obtiene un Access Token válido. Si ha expirado, utiliza el Refresh Token para renovarlo.
 * Utiliza Admin SDK para leer la configuración.
 */
export async function getGmailAccessToken() {
  try {
    const configDoc = await db.collection('companies').doc('CONFIGURACION_GMAIL').get();

    if (!configDoc.exists) {
      return null;
    }

    const data = configDoc.data();
    if (!data || !data.tokens) return null;

    const { tokens } = data;
    const oauth2Client = getOauth2Client();
    oauth2Client.setCredentials(tokens);

    // Verificar si el token ha expirado
    const expiryDate = tokens.expiry_date;
    const isExpired = expiryDate ? Date.now() >= expiryDate : true;

    if (isExpired && tokens.refresh_token) {
      console.log('[GmailAuth] Access Token expirado. Refrescando con Admin SDK...');
      const { credentials } = await oauth2Client.refreshAccessToken();
      
      // Actualizar tokens en Firestore usando Admin SDK
      await db.collection('companies').doc('CONFIGURACION_GMAIL').set({
        tokens: credentials,
        updatedAt: new Date().toISOString()
      }, { merge: true });

      return credentials.access_token;
    }

    return tokens.access_token;
  } catch (error: any) {
    console.error("Error en POST correo-auxilia:", error);
    return null;
  }
}

/**
 * Elimina la configuración de Gmail de la base de datos usando Admin SDK.
 */
export async function disconnectGmail() {
  try {
    await db.collection('companies').doc('CONFIGURACION_GMAIL').set({ 
        tokens: null, 
        updatedAt: new Date().toISOString() 
    }, { merge: true });
    
    return { success: true };
  } catch (error: any) {
    console.error("Error en POST correo-auxilia:", error);
    return { success: false, error: error.message || "No se pudo desconectar la cuenta." };
  }
}
