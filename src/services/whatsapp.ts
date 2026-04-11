'use server';

import twilio from 'twilio';

interface WhatsAppOptions {
    to: string; // E.g., 'whatsapp:+56912345678'
    contentSid: string;
    contentVariables: Record<string, string>;
}

export async function sendWhatsAppMessage({ to, contentSid, contentVariables }: WhatsAppOptions) {
    const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER } = process.env;

    const twilioVars = {
        TWILIO_ACCOUNT_SID,
        TWILIO_AUTH_TOKEN,
        TWILIO_PHONE_NUMBER,
    };

    console.log("[sendWhatsAppMessage] Checking Twilio environment variables:");
    for (const [key, value] of Object.entries(twilioVars)) {
        console.log(`- ${key}: ${value ? 'Encontrada' : 'NO ENCONTRADA'}`);
    }


    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_PHONE_NUMBER) {
        console.error("WhatsApp service is not configured. Missing Account SID, Auth Token, or Phone Number.");
        throw new Error("WhatsApp service is not configured.");
    }

    const client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);

    const messageData = {
        to,
        from: process.env.TWILIO_PHONE_NUMBER,
        contentSid: contentSid,
        contentVariables: JSON.stringify(contentVariables),
    };

    console.log("[sendWhatsAppMessage] Attempting to send with data:", JSON.stringify(messageData, null, 2));

    try {
        const message = await client.messages.create(messageData);
        console.log("WhatsApp message sent: " + message.sid);
        return message;
    } catch (error: any) {
        console.error("Error sending WhatsApp message:", error);
        // Pass the actual error message from Twilio for better debugging
        throw new Error(error.message || "Could not send WhatsApp message.");
    }
}
