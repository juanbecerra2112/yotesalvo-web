'use server';

import { google } from 'googleapis';
import nodemailer from 'nodemailer';

// --- LECTURA DE CORREOS (GMAIL API - SERVICE ACCOUNT) ---

/**
 * Fetches emails from the specified Gmail account using a service account.
 * @returns An object containing either the list of emails or an error message.
 */
export async function fetchEmails() {
  try {
    if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
      throw new Error("Error de configuración: Faltan credenciales del Service Account en .env.");
    }
    
    let credentials;
    try {
        credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    } catch(e) {
        console.error("ERROR_PARSING_JSON:", e);
        throw new Error("Las credenciales del Service Account en .env están malformadas.");
    }

    const auth = new google.auth.JWT(
      credentials.client_email,
      undefined,
      credentials.private_key.replace(/\\n/g, '\n'),
      ['https://www.googleapis.com/auth/gmail.readonly'],
      'agendamiento.auxilia@yotesalvo.cl' // Impersonation
    );

    const gmail = google.gmail({ version: 'v1', auth });
    
    // 1. Listar los mensajes
    const res = await gmail.users.messages.list({
      userId: 'me',
      maxResults: 25, // Traer los últimos 25 correos
      q: 'is:inbox'
    });

    const messages = res.data.messages;
    if (!messages || messages.length === 0) {
      return { success: true, emails: [] };
    }

    // 2. Obtener el detalle de cada mensaje
    const emailPromises = messages.map(async (message) => {
      if (!message.id) return null;
      const msgRes = await gmail.users.messages.get({
        userId: 'me',
        id: message.id,
        format: 'full',
      });

      const payload = msgRes.data.payload;
      const headers = payload?.headers;
      
      const getHeader = (name: string) => headers?.find((h) => h.name === name)?.value || '';

      let body = '';
      if (payload?.parts) {
        const htmlPart = payload.parts.find(part => part.mimeType === 'text/html');
        if (htmlPart?.body?.data) {
          body = Buffer.from(htmlPart.body.data, 'base64').toString('utf-8');
        }
      } else if (payload?.body?.data) {
        body = Buffer.from(payload.body.data, 'base64').toString('utf-8');
      }

      return {
        id: msgRes.data.id,
        snippet: msgRes.data.snippet,
        subject: getHeader('Subject'),
        from: getHeader('From'),
        date: getHeader('Date'),
        body: body,
      };
    });

    const emails = (await Promise.all(emailPromises)).filter(e => e !== null);
    
    return { success: true, emails };

  } catch (error: any) {
    console.error("ERROR_TECNICO_GMAIL:", error.message, error.stack);
    return { success: false, error: `Error al conectar con Gmail: ${error.message}` };
  }
}


// --- ENVÍO DE CORREOS (SMTP - APP PASSWORD) ---

interface SendEmailParams {
    to: string;
    subject: string;
    body: string;
}

export async function sendComposedEmail({ to, subject, body }: SendEmailParams) {
    const { GMAIL_USER, GMAIL_APP_PASSWORD } = process.env;

    if (!GMAIL_USER || !GMAIL_APP_PASSWORD) {
        console.error("Faltan credenciales de Gmail en el archivo .env (GMAIL_USER, GMAIL_APP_PASSWORD).");
        return { success: false, message: "Error de configuración del servidor: Faltan credenciales de correo." };
    }

    const transporter = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true, // Use SSL
        auth: {
            user: GMAIL_USER,
            pass: GMAIL_APP_PASSWORD,
        },
    });

    try {
        await transporter.verify(); // Verify connection configuration
    } catch (error: any) {
        console.error("ERROR_VERIFICANDO_SMTP_GMAIL:", error.message, error.stack);
        return { success: false, message: `Error de autenticación: verifica la App Password. (${error.message})` };
    }

    const mailOptions = {
        from: `"Agendamiento Auxilia" <${GMAIL_USER}>`,
        to,
        subject,
        html: body,
    };

    try {
        const info = await transporter.sendMail(mailOptions);
        console.log("Correo enviado desde Correo Auxilia: " + info.response);
        return { success: true, message: 'Correo enviado exitosamente.' };
    } catch (error: any) {
        console.error("ERROR_ENVIANDO_CORREO_AUXILIA:", error.message, error.stack);
        return { success: false, message: `No se pudo enviar el correo: ${error.message}` };
    }
}
