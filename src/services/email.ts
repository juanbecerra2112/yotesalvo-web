'use server';

import nodemailer from 'nodemailer';

interface EmailOptions {
    to: string;
    subject: string;
    html: string;
    attachments?: {
        filename: string;
        content?: Buffer | string;
        path?: string;
        contentType?: string;
        cid?: string;
    }[];
}

export async function sendEmail({ to, subject, html, attachments }: EmailOptions) {
    const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;

    // Throw an error if SMTP configuration is missing, instead of simulating.
    if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
        const errorMessage = "Configuración SMTP incompleta. Revisa las variables de entorno.";
        console.error(`❌ ERROR CRÍTICO DE CONFIGURACIÓN: ${errorMessage}`);
        throw new Error(errorMessage);
    }
    
    const transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port: parseInt(SMTP_PORT, 10),
        secure: parseInt(SMTP_PORT, 10) === 465, // true for 465, false for other ports
        auth: {
            user: SMTP_USER,
            pass: SMTP_PASS,
        },
    });

    const mailOptions = {
        from: `"Notificaciones yotesalvo.cl" <${SMTP_USER}>`,
        to,
        subject,
        html,
        attachments,
    };

    try {
        const info = await transporter.sendMail(mailOptions);
        console.log("Email sent: " + info.response);
        return info;
    } catch (error) {
        console.error("❌ ERROR CRÍTICO AL ENVIAR CORREO:", error);
        throw new Error("No se pudo enviar el correo electrónico.");
    }
}
