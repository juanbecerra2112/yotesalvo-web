'use server';

import twilio from 'twilio';

interface WhatsAppOptions {
    to: string; // E.g., 'whatsapp:+56912345678'
    contentSid: string;
    contentVariables: Record<string, string>;
}

export async function sendWhatsAppMessage({ to, contentSid, contentVariables }: WhatsAppOptions) {
    const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_MESSAGING_SERVICE_SID } = process.env;

    // --- START NEW LOGGING ---
    console.log("--- [sendWhatsAppMessage] START ---");
    console.log("Attempting to send WhatsApp message with the following details:");
    console.log(`- To: ${to}`);
    console.log(`- Messaging Service SID: ${TWILIO_MESSAGING_SERVICE_SID}`);
    console.log(`- Content/Template SID: ${contentSid}`);
    console.log("- Content Variables:", JSON.stringify(contentVariables, null, 2));
    // --- END NEW LOGGING ---

    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_MESSAGING_SERVICE_SID) {
        const errorMessage = "WhatsApp service is not configured. Missing Twilio environment variables (SID, Token, or Messaging Service).";
        console.error(`[sendWhatsAppMessage] ERROR: ${errorMessage}`);
        throw new Error(errorMessage);
    }

    const client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);

    // Using Messaging Service SID is the recommended way for templates.
    // The 'from' number is handled by the messaging service, so we don't include it here.
    const messageData = {
        to,
        messagingServiceSid: TWILIO_MESSAGING_SERVICE_SID,
        contentSid: contentSid,
        contentVariables: JSON.stringify(contentVariables),
    };

    console.log("[sendWhatsAppMessage] Final payload for Twilio API:", messageData);

    try {
        const message = await client.messages.create(messageData);
        console.log(`[sendWhatsAppMessage] Twilio API call successful. SID:`, message.sid);
        return message;
    } catch (error: any) {
        console.error("--- TWILIO WHATSAPP ERROR ---");
        console.error(`Error Code: ${error.code}`);
        console.error(`Error Message: ${error.message}`);
        console.error("Full error object:", JSON.stringify(error, null, 2));
        console.error("--- END TWILIO WHATSAPP ERROR ---");

        throw new Error(`Twilio Error ${error.code || 'N/A'}: ${error.message || 'Unknown error'}`);
    }
}
