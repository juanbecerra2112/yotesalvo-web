'use server';

import twilio from 'twilio';

interface WhatsAppOptions {
    to: string; // E.g., 'whatsapp:+56912345678'
    body?: string;
    contentSid?: string;
    contentVariables?: Record<string, string>;
}

export async function sendWhatsAppMessage({ to, body, contentSid, contentVariables }: WhatsAppOptions) {
    const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER, TWILIO_ASSIGNMENT_TEMPLATE_SID } = process.env;

    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_PHONE_NUMBER || !TWILIO_ASSIGNMENT_TEMPLATE_SID) {
        console.error("Twilio environment variables check failed:");
        console.error(`- TWILIO_ACCOUNT_SID found: ${!!TWILIO_ACCOUNT_SID}`);
        console.error(`- TWILIO_AUTH_TOKEN found: ${!!TWILIO_AUTH_TOKEN}`);
        console.error(`- TWILIO_PHONE_NUMBER found: ${!!TWILIO_PHONE_NUMBER}`);
        console.error(`- TWILIO_ASSIGNMENT_TEMPLATE_SID found: ${!!TWILIO_ASSIGNMENT_TEMPLATE_SID}`);
        throw new Error("WhatsApp service is not configured.");
    }

    const client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);

    const messageData: {
        from: string;
        to: string;
        body?: string;
        contentSid?: string;
        contentVariables?: string;
    } = {
        from: TWILIO_PHONE_NUMBER,
        to,
    };

    if (contentSid) {
        messageData.contentSid = contentSid;
        if (contentVariables) {
            messageData.contentVariables = JSON.stringify(contentVariables);
        }
    } else if (body) {
        messageData.body = body;
    } else {
        throw new Error("WhatsApp message must have either a 'body' or a 'contentSid'.");
    }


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
