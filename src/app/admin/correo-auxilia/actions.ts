'use server';

import nodemailer from 'nodemailer';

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
