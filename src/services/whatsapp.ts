'use server';

import twilio from 'twilio';

interface WhatsAppOptions {
    to: string; // E.g., 'whatsapp:+56912345678'
    contentSid: string;
    contentVariables: Record<string, string>;
}

export async function sendWhatsAppMessage({ to, contentSid, contentVariables }: WhatsAppOptions) {
    const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_MESSAGING_SERVICE_SID } = process.env;

    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_MESSAGING_SERVICE_SID) {
        console.error("Twilio environment variables check failed:");
        console.error(`- TWILIO_ACCOUNT_SID found: ${!!TWILIO_ACCOUNT_SID}`);
        console.error(`- TWILIO_AUTH_TOKEN found: ${!!TWILIO_AUTH_TOKEN}`);
        console.error(`- TWILIO_MESSAGING_SERVICE_SID found: ${!!TWILIO_MESSAGING_SERVICE_SID}`);
        throw new Error("WhatsApp service is not configured. Missing Account SID, Auth Token, or Messaging Service SID.");
    }

    const client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);

    const messageData = {
        to,
        messagingServiceSid: TWILIO_MESSAGING_SERVICE_SID,
        contentSid: contentSid,
        contentVariables: JSON.stringify(contentVariables),
    };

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
