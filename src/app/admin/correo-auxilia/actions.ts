'use server';

import { sendEmail } from '@/services/email';

interface SendEmailParams {
    to: string;
    subject: string;
    body: string;
}

export async function sendComposedEmail({ to, subject, body }: SendEmailParams) {
    try {
        await sendEmail({
            to,
            subject,
            html: body,
        });
        return { success: true, message: 'Correo enviado exitosamente.' };
    } catch (error: any) {
        console.error("ERROR_SENDING_EMAIL:", error.message, error.stack);
        return { success: false, message: `No se pudo enviar el correo: ${error.message}` };
    }
}
