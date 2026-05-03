
'use server';

import { google } from 'googleapis';
import { initializeFirebase } from '@/firebase/config';
import { doc, getDoc, setDoc } from 'firebase/firestore';

/**
 * @fileOverview Servicio de autenticación OAuth2 para Gmail (Independiente de Firebase Auth).
 */

// 🚨 CORRECCIÓN: Ahora busca exactamente el nombre que tienes en el archivo .env
const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const CLIENT_SECRET = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_SECRET;

// La URL de redirección debe coincidir con la configurada en Google Cloud Console
const REDIRECT_URI = process.env.NEXT_PUBLIC_BASE_URL 
    ? `${process.env.NEXT_PUBLIC_BASE_URL}/admin/correo-auxilia` 
    : 'http://localhost:9002/admin/correo-auxilia';

const oauth2Client = new google.auth.OAuth2(
  CLIENT_ID,
  CLIENT_SECRET,
  REDIRECT_URI
);

const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.modify'
];

/**
 * Genera la URL de consentimiento para que el usuario autorice el acceso a Gmail.
 */
export async function getGoogleAuthUrl() {
  // 🚨 DETECTOR DE MENTIRAS (Revisa la terminal donde corre NPM RUN DEV)
  console.log("=== REVISIÓN DE CREDENCIALES ===");
  console.log("CLIENT_ID:", CLIENT_ID ? "✅ EXISTE" : "❌ VACÍO (UNDEFINED)");
  console.log("CLIENT_SECRET:", CLIENT_SECRET ? "✅ EXISTE" : "❌ VACÍO (UNDEFINED)");
  
  if (!CLIENT_ID) {
      throw new Error("🚨 ALTO: Next.js no está leyendo el archivo .env. ¡Recuerda reiniciar el servidor!");
  }

  return oauth2Client.generateAuthUrl({
    access_type: 'offline', // Requerido para obtener el refresh_token
    scope: SCOPES,
    prompt: 'consent' // Fuerza a Google a mostrar la pantalla de consentimiento para asegurar el refresh_token
  });
}

/**
 * Intercambia el código recibido en el callback por tokens y los guarda en Firestore.
 */
export async function exchangeCodeForTokens(code: string) {
  const { firestore } = initializeFirebase();
  try {
    const { tokens } = await oauth2Client.getToken(code);
    
    // Guardar tokens en Firestore (Colección de configuración administrativa)
    const configRef = doc(firestore, 'companies', 'CONFIGURACION_GMAIL');
    await setDoc(configRef, {
      tokens,
      updatedAt: new Date().toISOString(),
      accountEmail: 'agendamiento.auxilia@yotesalvo.cl'
    }, { merge: true });

    return { success: true };
  } catch (error: any) {
    console.error('[GmailAuth] Error al intercambiar código:', error.message);
    throw new Error('No se pudo validar la autorización con Google.');
  }
}

/**
 * Obtiene un Access Token válido. Si ha expirado, utiliza el Refresh Token para renovarlo.
 */
export async function getGmailAccessToken() {
  const { firestore } = initializeFirebase();
  const configRef = doc(firestore, 'companies', 'CONFIGURACION_GMAIL');
  const configSnap = await getDoc(configRef);

  if (!configSnap.exists()) {
    return null;
  }

  const { tokens } = configSnap.data();
  oauth2Client.setCredentials(tokens);

  // Verificar si el token ha expirado
  const expiryDate = tokens.expiry_date;
  const isExpired = expiryDate ? Date.now() >= expiryDate : true;

  if (isExpired && tokens.refresh_token) {
    console.log('[GmailAuth] Access Token expirado. Refrescando...');
    try {
      const { credentials } = await oauth2Client.refreshAccessToken();
      
      // Actualizar tokens en Firestore
      await setDoc(configRef, {
        tokens: credentials,
        updatedAt: new Date().toISOString()
      }, { merge: true });

      return credentials.access_token;
    } catch (error: any) {
      console.error('[GmailAuth] Error al refrescar token:', error.message);
      return null;
    }
  }

  return tokens.access_token;
}

/**
 * Elimina la configuración de Gmail de la base de datos.
 */
export async function disconnectGmail() {
  const { firestore } = initializeFirebase();
  const configRef = doc(firestore, 'companies', 'CONFIGURACION_GMAIL');
  await setDoc(configRef, { tokens: null, updatedAt: new Date().toISOString() }, { merge: true });
  return { success: true };
}