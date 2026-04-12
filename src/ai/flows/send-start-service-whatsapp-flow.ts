'use server';
/**
 * @fileOverview An AI agent that sends a "service started" notification WhatsApp message to the client via Twilio.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { getFirestore, doc, addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { sendWhatsAppMessage } from '@/services/whatsapp';
import { initializeFirebase } from '@/firebase/config';

// Helper function to format phone numbers for Twilio
function formatPhoneNumberForWhatsApp(phone: string): string | null {
    // Remove all non-digit characters
    let digits = phone.replace(/\D/g, '');

    // Case 1: Already in international format for Chile (e.g., 569...)
    if (digits.startsWith('569') && digits.length === 11) {
        return `whatsapp:+${digits}`;
    }
    // Case 2: Standard Chilean mobile format (e.g., 9...)
    if (digits.length === 9 && digits.startsWith('9')) {
        return `whatsapp:+56${digits}`;
    }
    
    // If it doesn't match known formats, we can't be sure.
    console.warn(`[formatPhoneNumberForWhatsApp] Unrecognized phone number format: ${phone}`);
    return `whatsapp:${phone}`; // Fallback to allow manual entry of other formats
}

// New, richer input schema
const SendStartServiceWhatsAppInputSchema = z.object({
  serviceId: z.string().describe("The ID of the service to log the notification against."),
  clientId: z.string().describe("The ID of the client to log the notification against."),
  clientName: z.string().describe("The client's name."),
  clientPhone: z.string().describe("The client's phone number."),
  driverName: z.string().describe("The driver's full name."),
  serviceTypeName: z.string().describe("The name of the service type."),
  prestacionIdentifier: z.string().optional().describe("The client's internal ID for the service."),
  vehicleInfo: z.string().describe("A combined string of the vehicle's make, model, and plate."),
});
export type SendStartServiceWhatsAppInput = z.infer<typeof SendStartServiceWhatsAppInputSchema>;

const SendStartServiceWhatsAppOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  notificationId: z.string().optional(),
});
export type SendStartServiceWhatsAppOutput = z.infer<typeof SendStartServiceWhatsAppOutputSchema>;

export async function sendStartServiceWhatsApp(input: SendStartServiceWhatsAppInput): Promise<SendStartServiceWhatsAppOutput> {
  return sendStartServiceWhatsAppFlow(input);
}

const sendStartServiceWhatsAppFlow = ai.defineFlow(
  {
    name: 'sendStartServiceWhatsAppFlow',
    inputSchema: SendStartServiceWhatsAppInputSchema,
    outputSchema: SendStartServiceWhatsAppOutputSchema,
  },
  async ({ 
      serviceId, 
      clientId, 
      clientName, 
      clientPhone, 
      driverName,
      serviceTypeName,
      prestacionIdentifier,
      vehicleInfo,
    }) => {
    const { firestore } = initializeFirebase();
    const contentSid = process.env.TWILIO_START_SERVICE_TEMPLATE_SID;

    if (!firestore) {
        return { success: false, message: "Firestore is not initialized." };
    }
    if (!contentSid) {
        return { success: false, message: 'El SID de la plantilla de WhatsApp para inicio de servicio no está configurado (TWILIO_START_SERVICE_TEMPLATE_SID).' };
    }
    
    if (!clientPhone) {
        return { success: false, message: 'El cliente no tiene un teléfono registrado en este servicio.' };
    }
    
    const formattedPhone = formatPhoneNumberForWhatsApp(clientPhone);
    if (!formattedPhone) {
        return { success: false, message: `El número de teléfono '${clientPhone}' no tiene un formato válido para WhatsApp.` };
    }
    
    const safeString = (value: any, fallback: string = '-') => String(value || fallback).replace(/[\r\n]+/g, ' ');

    const contentVariables = {
        "1": safeString(clientName, "Cliente"),
        "2": safeString(driverName, "nuestro conductor"),
        "3": safeString(serviceTypeName, "Asistencia"),
        "4": safeString(prestacionIdentifier, "-"),
        "5": safeString(vehicleInfo, "-"),
    };

    try {
        await sendWhatsAppMessage({ 
            to: formattedPhone, 
            contentSid: contentSid,
            contentVariables: contentVariables
        });
    } catch (error: any) {
        console.error("[sendStartServiceWhatsAppFlow] Twilio Error:", error);
        return { success: false, message: `Error al enviar el mensaje de Twilio: ${error.message}` };
    }
    
    try {
        const notificationRef = await addDoc(collection(firestore, 'notifications'), {
            serviceId,
            clientId,
            type: 'ServiceStartedWhatsApp',
            message: `Notificación de inicio de servicio enviada por WhatsApp a ${formattedPhone}.`,
            sentDateTime: serverTimestamp(),
            isSent: true,
            recipientPhone: formattedPhone,
        });

        return {
            success: true,
            message: `Notificación de inicio de servicio enviada exitosamente a ${formattedPhone}.`,
            notificationId: notificationRef.id,
        };
    } catch (error: any) {
        console.error("[sendStartServiceWhatsAppFlow] Firestore Log Error:", error);
        return { success: false, message: `Error al registrar la notificación: ${error.message}` };
    }
  }
);
