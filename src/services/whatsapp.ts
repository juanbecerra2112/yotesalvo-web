'use server';

import twilio from 'twilio';

interface WhatsAppOptions {
    to: string; // E.g., 'whatsapp:+56912345678'
    body: string;
}

export async function sendWhatsAppMessage({ to, body }: WhatsAppOptions) {
    const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER } = process.env;

    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_PHONE_NUMBER) {
        console.error("Twilio environment variables are not set.");
        throw new Error("WhatsApp service is not configured.");
    }

    const client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);

    try {
        const message = await client.messages.create({
            from: TWILIO_PHONE_NUMBER,
            to,
            body,
        });
        console.log("WhatsApp message sent: " + message.sid);
        return message;
    } catch (error: any) {
        console.error("Error sending WhatsApp message:", error);
        // Pass the actual error message from Twilio for better debugging
        throw new Error(error.message || "Could not send WhatsApp message.");
    }
}
