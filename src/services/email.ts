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

    // Check if SMTP is configured. If not, simulate the email.
    if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
        console.log("--- MODO SIMULACIÓN DE CORREO (no se envió realmente) ---");
        console.log(`Destinatario: ${to}`);
        console.log(`Asunto: ${subject}`);
        // Log first 200 chars of body for brevity
        console.log(`Cuerpo (inicio): ${html.substring(0, 200)}...`);
        console.log("--- FIN SIMULACIÓN DE CORREO ---");

        // Return a mock success response
        return {
            response: "250 OK: Email simulated in console.",
            messageId: `<simulated-${Date.now()}@yotesalvo.cl>`,
        };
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
        console.error("Error sending email:", error);
        throw new Error("Could not send email.");
    }
}
