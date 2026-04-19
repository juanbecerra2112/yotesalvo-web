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


async function getGmailClient() {
    const serviceAccountJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    if (!serviceAccountJson) {
        throw new Error("La variable de entorno GOOGLE_SERVICE_ACCOUNT_JSON no está configurada.");
    }

    const credentials = JSON.parse(serviceAccountJson);

    const auth = new google.auth.JWT(
        credentials.client_email,
        undefined,
        credentials.private_key,
        ['https://www.googleapis.com/auth/gmail.readonly'],
        GMAIL_USER
    );

    try {
        await auth.authorize();
    } catch(e: any) {
        console.error("Gmail Auth Error:", e.message);
        throw new Error("No se pudo autenticar con Google. Revisa los permisos de la cuenta de servicio y la delegación de dominio.");
    }


    return google.gmail({ version: 'v1', auth });
}


export async function fetchEmails(): Promise<any[]> {
    try {
        const gmail = await getGmailClient();
        
        // 1. List recent messages
        const res = await gmail.users.messages.list({
            userId: 'me',
            maxResults: 25,
            q: 'in:inbox',
        });
        
        const messages = res.data.messages;
        if (!messages || messages.length === 0) {
            return [];
        }
        
        // 2. Fetch full details for each message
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
            
            // Find the HTML part of the email body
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
        console.error('Failed to fetch emails:', error);
        throw new Error(`No se pudo conectar con la API de Gmail: ${error.message}`);
    }
}
