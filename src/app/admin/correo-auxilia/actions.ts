'use server';

import { google } from 'googleapis';

const GMAIL_USER = 'agendamiento.auxilia@yotesalvo.cl';

// Helper function to decode base64url, which is what Gmail API uses
function base64UrlDecode(input: string): string {
    let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
    // Pad with '=' characters if needed
    switch (base64.length % 4) {
        case 0:
            break; // No padding needed
        case 2:
            base64 += '==';
            break;
        case 3:
            base64 += '=';
            break;
        default:
            throw new Error('Illegal base64url string!');
    }
    return Buffer.from(base64, 'base64').toString('utf8');
}

export async function fetchEmails(): Promise<any[]> {
    try {
        // 1. Validar que la variable de entorno exista.
        const serviceAccountJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
        if (!serviceAccountJson) {
            throw new Error("La variable de entorno GOOGLE_SERVICE_ACCOUNT_JSON no está configurada.");
        }

        // 2. Parsear las credenciales de forma segura.
        let credentials;
        try {
            credentials = JSON.parse(serviceAccountJson);
        } catch (error) {
            console.error("Error al parsear las credenciales de la cuenta de servicio:", error);
            throw new Error("Las credenciales de la cuenta de servicio (GOOGLE_SERVICE_ACCOUNT_JSON) no son un JSON válido.");
        }
        
        // 3. Instanciar el cliente de autenticación de Google.
        const auth = new google.auth.JWT(
            credentials.client_email,
            undefined,
            // Reemplazar los escapes de \n por saltos de línea reales.
            credentials.private_key.replace(/\\n/g, '\n'),
            ['https://www.googleapis.com/auth/gmail.readonly'],
            GMAIL_USER // Impersonation
        );

        // 4. Autorizar y crear el cliente de Gmail.
        await auth.authorize();
        const gmail = google.gmail({ version: 'v1', auth });
        
        // 5. Listar los mensajes más recientes.
        const res = await gmail.users.messages.list({
            userId: 'me',
            maxResults: 25,
            q: 'in:inbox',
            orderBy: 'internalDate',
        });
        
        const messages = res.data.messages;
        if (!messages || messages.length === 0) {
            return [];
        }
        
        // 6. Obtener el detalle de cada mensaje.
        const emailPromises = messages.map(async (message) => {
            if (!message.id) return null;
            
            const msgRes = await gmail.users.messages.get({
                userId: 'me',
                id: message.id,
                format: 'full',
            });
            
            const payload = msgRes.data.payload;
            if (!payload || !payload.headers) return null;
            
            const headers = payload.headers;
            const from = headers.find(h => h.name === 'From')?.value || 'N/A';
            const subject = headers.find(h => h.name === 'Subject')?.value || 'Sin Asunto';
            const date = headers.find(h => h.name === 'Date')?.value || new Date().toISOString();
            
            let body = '';
            
            // Lógica robusta para encontrar el cuerpo HTML del correo.
            if (payload.parts) {
                const findHtmlPart = (parts: any[]): any => {
                    let found = parts.find(part => part.mimeType === 'text/html');
                    if (found) return found;

                    for (const part of parts) {
                        if (part.parts) {
                           const nestedFound = findHtmlPart(part.parts);
                           if (nestedFound) return nestedFound;
                        }
                    }
                    return null;
                }
                const htmlPart = findHtmlPart(payload.parts);
                if (htmlPart && htmlPart.body?.data) {
                    body = base64UrlDecode(htmlPart.body.data);
                }
            } else if (payload.body?.data && payload.mimeType === 'text/html') {
                 body = base64UrlDecode(payload.body.data);
            }
            
            return {
                id: msgRes.data.id,
                from,
                subject,
                date: new Date(date).toISOString(),
                body,
            };
        });
        
        const emails = (await Promise.all(emailPromises)).filter(Boolean);
        
        return emails as any[];
        
    } catch (error: any) {
        // 7. Captura y logueo de cualquier error en el proceso.
        console.error("ERROR REAL DE GMAIL:", error);
        // Lanzar un nuevo error para que el frontend lo capture y muestre al usuario.
        throw new Error(`No se pudo conectar con la API de Gmail: ${error.message}`);
    }
}
