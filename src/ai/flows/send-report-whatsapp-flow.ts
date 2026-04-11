'use server';
/**
 * @fileOverview An AI agent that sends a service completion notification with a report link via WhatsApp.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { getFirestore, doc, getDoc, collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { sendWhatsAppMessage } from '@/services/whatsapp';
import { initializeFirebase } from '@/firebase/config';
import type { Service, Client } from '@/lib/types';

const SendReportWhatsAppInputSchema = z.object({
  serviceId: z.string().describe("The ID of the service to send a report for."),
});
export type SendReportWhatsAppInput = z.infer<typeof SendReportWhatsAppInputSchema>;

const SendReportWhatsAppOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  notificationId: z.string().optional(),
});
export type SendReportWhatsAppOutput = z.infer<typeof SendReportWhatsAppOutputSchema>;


// Helper function to format phone numbers for Twilio
function formatPhoneNumberForWhatsApp(phone: string): string | null {
    let digits = phone.replace(/\D/g, '');
    if (digits.startsWith('569') && digits.length === 11) {
        return `whatsapp:+${digits}`;
    }
    if (digits.length === 9 && digits.startsWith('9')) {
        return `whatsapp:+56${digits}`;
    }
    console.warn(`[formatPhoneNumberForWhatsApp] Unrecognized phone number format: ${phone}`);
    return `whatsapp:${phone}`;
}

export async function sendReportWhatsApp(input: SendReportWhatsAppInput): Promise<SendReportWhatsAppOutput> {
  return sendReportWhatsAppFlow(input);
}

const sendReportWhatsAppFlow = ai.defineFlow(
  {
    name: 'sendReportWhatsAppFlow',
    inputSchema: SendReportWhatsAppInputSchema,
    outputSchema: SendReportWhatsAppOutputSchema,
  },
  async ({ serviceId }) => {
    const { firestore } = initializeFirebase();
    const contentSid = process.env.TWILIO_FINISH_SERVICE_TEMPLATE_SID;

    if (!firestore) {
      throw new Error("Firestore is not initialized.");
    }
    if (!contentSid) {
      return { success: false, message: 'El SID de la plantilla de WhatsApp para fin de servicio no está configurado (TWILIO_FINISH_SERVICE_TEMPLATE_SID).' };
    }
    
    try {
        const serviceRef = doc(firestore, 'services', serviceId);
        const serviceSnap = await getDoc(serviceRef);
        
        if (!serviceSnap.exists()) {
            return { success: false, message: `Servicio con ID ${serviceId} no encontrado.` };
        }
        
        const serviceData = serviceSnap.data() as Service;
        const { clientId, serviceTypeName, prestacionIdentifier, reportUrl } = serviceData;

        if (!reportUrl) {
            return { success: false, message: 'El servicio no tiene un reporte generado para enviar.' };
        }

        const clientSnap = await getDoc(doc(firestore, 'clients', clientId));
        if (!clientSnap.exists()) {
            return { success: false, message: `Cliente con ID ${clientId} no encontrado.` };
        }

        const clientData = clientSnap.data() as Client;
        const { phone: clientPhone, name: clientName } = clientData;

        if (!clientPhone) {
            return { success: false, message: 'El cliente no tiene un teléfono registrado.' };
        }
        
        const formattedPhone = formatPhoneNumberForWhatsApp(clientPhone);
        if (!formattedPhone) {
            return { success: false, message: `El número de teléfono '${clientPhone}' no tiene un formato válido para WhatsApp.` };
        }
        
        const safeString = (value: any, fallback: string = '-') => String(value || fallback).replace(/[\r\n]+/g, ' ');

        const contentVariables = {
            "1": safeString(clientName, "Cliente"),
            "2": safeString(serviceTypeName, "Asistencia"),
            "3": safeString(prestacionIdentifier, "-"),
            "4": reportUrl, // The link to the PDF report
        };

        await sendWhatsAppMessage({ 
            to: formattedPhone, 
            contentSid: contentSid,
            contentVariables: contentVariables
        });
        
        const notificationRef = await addDoc(collection(firestore, 'notifications'), {
            serviceId,
            clientId,
            type: 'ServiceReportWhatsApp',
            message: `Notificación de reporte de servicio enviada por WhatsApp a ${formattedPhone}.`,
            sentDateTime: serverTimestamp(),
            isSent: true,
            recipientPhone: formattedPhone,
        });

        return {
            success: true,
            message: `Notificación de reporte enviada exitosamente a ${formattedPhone}.`,
            notificationId: notificationRef.id,
        };

    } catch (error: any) {
        console.error("[sendReportWhatsAppFlow] Error occurred: ", error.message, error.stack);
        return {
            success: false,
            message: `Error al enviar el reporte por WhatsApp: ${error.message}`,
        };
    }
  }
);
