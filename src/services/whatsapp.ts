'use server';

import twilio from 'twilio';

interface WhatsAppOptions {
    to: string; // E.g., 'whatsapp:+56912345678'
    contentSid: string;
    contentVariables: Record<string, string>;
}

export async function sendWhatsAppMessage({ to, contentSid, contentVariables }: WhatsAppOptions) {
    const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_MESSAGING_SERVICE_SID, TWILIO_WHATSAPP_FROM } = process.env;

    // --- START NEW LOGGING ---
    console.log("--- [sendWhatsAppMessage] START ---");
    console.log("Attempting to send WhatsApp message with the following details:");
    console.log(`- To: ${to}`);
    console.log(`- From (TWILIO_WHATSAPP_FROM): ${TWILIO_WHATSAPP_FROM}`);
    console.log(`- Messaging Service SID: ${TWILIO_MESSAGING_SERVICE_SID}`);
    console.log(`- Content/Template SID: ${contentSid}`);
    console.log("- Content Variables:", JSON.stringify(contentVariables, null, 2));
    // --- END NEW LOGGING ---

    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_MESSAGING_SERVICE_SID || !TWILIO_WHATSAPP_FROM) {
        const errorMessage = "WhatsApp service is not configured. Missing Twilio environment variables (SID, Token, Messaging Service, or From Number).";
        console.error(`[sendWhatsAppMessage] ERROR: ${errorMessage}`);
        throw new Error(errorMessage);
    }

    const client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);

    // Ensure the 'from' number is also in the whatsapp: format
    const from = TWILIO_WHATSAPP_FROM.startsWith('whatsapp:') ? TWILIO_WHATSAPP_FROM : `whatsapp:${TWILIO_WHATSAPP_FROM}`;

    const messageData = {
        to,
        from, // Explicitly set the 'from' number
        messagingServiceSid: TWILIO_MESSAGING_SERVICE_SID,
        contentSid: contentSid,
        contentVariables: JSON.stringify(contentVariables),
    };

    console.log("[sendWhatsAppMessage] Final payload for Twilio API:", JSON.stringify({
        to: messageData.to,
        from: messageData.from,
        messagingServiceSid: messageData.messagingServiceSid,
        contentSid: messageData.contentSid,
    }, null, 2));

    try {
        const message = await client.messages.create(messageData);
        console.log(`[sendWhatsAppMessage] Twilio API call successful. Full response:`, JSON.stringify(message, null, 2));
        return message;
    } catch (error: any) {
        console.error("--- TWILIO WHATSAPP ERROR ---");
        console.error(`Error Code: ${error.code}`);
        console.error(`Error Message: ${error.message}`);
        console.error(`More Info: ${error.moreInfo}`);
        console.error("Full error object:", JSON.stringify(error, null, 2));
        console.error("--- END TWILIO WHATSAPP ERROR ---");

        throw new Error(`Twilio Error ${error.code || 'N/A'}: ${error.message || 'Unknown error'}`);
    }
}
