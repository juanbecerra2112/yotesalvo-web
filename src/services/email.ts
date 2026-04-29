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

    // Log de configuración (ocultando el password por seguridad)
    console.log(`[sendEmail] Configuración detectada -> Host: ${SMTP_HOST}, Puerto: ${SMTP_PORT}, Usuario: ${SMTP_USER}`);

    if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
        const errorMessage = "Configuración SMTP incompleta en el archivo .env. Revisa SMTP_HOST, SMTP_PORT, SMTP_USER y SMTP_PASS.";
        console.error(`❌ [sendEmail] ERROR DE CONFIGURACIÓN: ${errorMessage}`);
        throw new Error(errorMessage);
    }
    
    const transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port: parseInt(SMTP_PORT, 10),
        secure: parseInt(SMTP_PORT, 10) === 465, // true para 465, false para otros como 587 (STARTTLS)
        auth: {
            user: SMTP_USER,
            pass: SMTP_PASS,
        },
        // Añadimos un timeout para evitar que la petición quede colgada si el servidor no responde
        connectionTimeout: 10000, 
    });

    const mailOptions = {
        from: `"Notificaciones yotesalvo.cl" <${SMTP_USER}>`,
        to,
        subject,
        html,
        attachments,
    };

    try {
        console.log(`[sendEmail] Enviando correo a ${to} con asunto: "${subject}"...`);
        const info = await transporter.sendMail(mailOptions);
        console.log("✅ [sendEmail] Respuesta del servidor SMTP:", info.response);
        console.log("✅ [sendEmail] Message ID:", info.messageId);
        return info;
    } catch (error: any) {
        console.error("❌ [sendEmail] ERROR AL ENVIAR CORREO:", error.message);
        if (error.code === 'EAUTH') {
            console.error("   -> Error de autenticación: Revisa que el usuario y contraseña SMTP sean correctos.");
        } else if (error.code === 'ESOCKET') {
            console.error("   -> Error de conexión: Revisa el Host y el Puerto. ¿El puerto está abierto en el servidor?");
        }
        throw error; // Re-lanzamos el error para que el flujo (flow) lo capture en su bitácora
    }
}
