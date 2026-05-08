'use server';

import { google } from 'googleapis';
import { getGmailAccessToken } from './gmail-auth';
import nodemailer from 'nodemailer';

/**
 * @fileOverview Operaciones de alto nivel para Gmail API (Server Actions).
 */

export async function getGmailLabels() {
    try {
        const token = await getGmailAccessToken();
        if (!token) return { success: false, error: "No se pudo obtener el token de acceso." };

        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        
        if (!res.ok) throw new Error(`Gmail API error: ${res.status}`);
        
        const data = await res.json();
        return { success: true, labels: data.labels };
    } catch (error: any) {
        console.error("[GmailService] Error listing labels:", error);
        return { success: false, error: error.message };
    }
}

export async function ensureGmailLabel(labelName: string) {
    try {
        const token = await getGmailAccessToken();
        if (!token) return null;

        // 1. Listar etiquetas actuales
        const listRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const listData = await listRes.json();
        
        const existing = listData.labels?.find((l: any) => l.name.toUpperCase() === labelName.toUpperCase());
        if (existing) return existing.id;

        // 2. Crear si no existe
        const createRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', {
            method: 'POST',
            headers: { 
                'Authorization': `Bearer ${token}`, 
                'Content-Type': 'application/json' 
            },
            body: JSON.stringify({
                name: labelName,
                labelListVisibility: 'labelShow',
                messageListVisibility: 'show'
            })
        });
        
        const newData = await createRes.json();
        return newData.id;
    } catch (error) {
        console.error("[GmailService] Error ensuring label:", error);
        return null;
    }
}

export async function modifyGmailMessageLabels(messageId: string, addLabelIds: string[], removeLabelIds: string[]) {
    try {
        const token = await getGmailAccessToken();
        if (!token) return { success: false, error: "Token no disponible" };

        const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}/modify`, {
            method: 'POST',
            headers: { 
                'Authorization': `Bearer ${token}`, 
                'Content-Type': 'application/json' 
            },
            body: JSON.stringify({ addLabelIds, removeLabelIds })
        });
        
        return { success: res.ok };
    } catch (error: any) {
        console.error("[GmailService] Error modifying labels:", error);
        return { success: false, error: error.message };
    }
}

interface SendGmailOptions {
    to: string;
    cc?: string;
    bcc?: string;
    subject: string;
    html: string;
    attachments?: { name: string; content: string; type: string }[];
    threadId?: string;
    inReplyTo?: string;
    references?: string;
}

export async function sendGmailMessage(options: SendGmailOptions) {
    try {
        const token = await getGmailAccessToken();
        if (!token) throw new Error("No se pudo autenticar con Gmail.");

        // Usamos nodemailer para construir el MIME RFC 2822 de forma segura
        const transporter = nodemailer.createTransport({
            streamTransport: true,
            newline: 'unix',
            buffer: true,
        });

        const mailOptions = {
            from: '"Auxilia yotesalvo.cl" <agendamiento.auxilia@yotesalvo.cl>',
            to: options.to,
            cc: options.cc,
            bcc: options.bcc,
            subject: options.subject,
            html: options.html,
            attachments: options.attachments?.map(a => ({
                filename: a.name,
                content: a.content, // Asumimos base64 string
                encoding: 'base64'
            })),
            ...(options.inReplyTo && {
                inReplyTo: options.inReplyTo,
                references: options.references || options.inReplyTo
            })
        };

        const info: any = await transporter.sendMail(mailOptions);
        const rawMime = info.message.toString();

        // Gmail API requiere Base64URL encoding
        const encodedRaw = Buffer.from(rawMime)
            .toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '');

        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
            method: 'POST',
            headers: { 
                'Authorization': `Bearer ${token}`, 
                'Content-Type': 'application/json' 
            },
            body: JSON.stringify({
                raw: encodedRaw,
                threadId: options.threadId
            })
        });

        if (!res.ok) {
            const errorData = await res.json();
            throw new Error(errorData.error?.message || "Error al enviar mensaje vía API");
        }

        return { success: true };
    } catch (error: any) {
        console.error("[GmailService] Error sending message:", error);
        return { success: false, error: error.message };
    }
}
