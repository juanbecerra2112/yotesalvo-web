'use server';
/**
 * @fileOverview An AI agent that sends a "service started" notification WhatsApp message to the client via Twilio.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { getFirestore, doc, getDoc, collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { sendWhatsAppMessage } from '@/services/whatsapp';
import { initializeFirebase } from '@/firebase/config';
import type { Service, Client, Driver } from '@/lib/types';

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

const SendStartServiceWhatsAppInputSchema = z.object({
  serviceId: z.string().describe("The ID of the service to send a start notification for."),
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
  async ({ serviceId }) => {
    const { firestore } = initializeFirebase();
    const contentSid = process.env.TWILIO_START_SERVICE_TEMPLATE_SID;

    if (!firestore) {
        return { success: false, message: "Firestore is not initialized." };
    }
    if (!contentSid) {
        return { success: false, message: 'El SID de la plantilla de WhatsApp para inicio de servicio no está configurado (TWILIO_START_SERVICE_TEMPLATE_SID).' };
    }
    
    let serviceSnap;
    try {
        console.log(`[WhatsApp Flow] Step 1: Reading service doc 'services/${serviceId}'`);
        const serviceRef = doc(firestore, 'services', serviceId);
        serviceSnap = await getDoc(serviceRef);
        if (!serviceSnap.exists()) {
            return { success: false, message: `Servicio con ID ${serviceId} no encontrado.` };
        }
        console.log(`[WhatsApp Flow] Step 1 SUCCESS`);
    } catch (error: any) {
        console.error("[WhatsApp Flow] ERROR at Step 1 (Reading Service):", error.message);
        return { success: false, message: `Error al leer el servicio: ${error.message}` };
    }
    
    const serviceData = serviceSnap.data() as Service;
    const { clientId, driverId, clientName, clientPhone, prestacionIdentifier, serviceTypeName, vehiclePlateNumber, vehicleManufacturerName, vehicleModelName } = serviceData;

    if (!driverId) {
         return { success: false, message: 'El servicio no tiene un conductor asignado.' };
    }

    let driverSnap;
    try {
        console.log(`[WhatsApp Flow] Step 2: Reading driver doc 'drivers/${driverId}'`);
        driverSnap = await getDoc(doc(firestore, 'drivers', driverId));
        if (!driverSnap.exists()) {
            return { success: false, message: `Conductor con ID ${driverId} no encontrado.` };
        }
        console.log(`[WhatsApp Flow] Step 2 SUCCESS`);
    } catch (error: any) {
        console.error("[WhatsApp Flow] ERROR at Step 2 (Reading Driver):", error.message);
        return { success: false, message: `Error al leer datos del conductor: ${error.message}` };
    }

    const driverData = driverSnap.data() as Driver;
    
    if (!clientPhone) {
        return { success: false, message: 'El cliente no tiene un teléfono registrado en este servicio.' };
    }
    
    const formattedPhone = formatPhoneNumberForWhatsApp(clientPhone);
    if (!formattedPhone) {
        return { success: false, message: `El número de teléfono '${clientPhone}' no tiene un formato válido para WhatsApp.` };
    }
    
    const safeString = (value: any, fallback: string = '-') => String(value || fallback).replace(/[\r\n]+/g, ' ');

    const vehicleInfo = [
        vehicleManufacturerName,
        vehicleModelName,
        vehiclePlateNumber
    ].filter(Boolean).join(' - ');

    const contentVariables = {
        "1": safeString(clientName, "Cliente"),
        "2": safeString(driverData.name, "nuestro conductor"),
        "3": safeString(serviceTypeName, "Asistencia"),
        "4": safeString(prestacionIdentifier, "-"),
        "5": safeString(vehicleInfo, "-"),
    };

    try {
        console.log(`[WhatsApp Flow] Step 3: Sending WhatsApp message via Twilio`);
        await sendWhatsAppMessage({ 
            to: formattedPhone, 
            contentSid: contentSid,
            contentVariables: contentVariables
        });
        console.log(`[WhatsApp Flow] Step 3 SUCCESS`);
    } catch (error: any) {
        console.error("[WhatsApp Flow] ERROR at Step 3 (Sending WhatsApp):", error.message);
        return { success: false, message: `Error al enviar el mensaje de Twilio: ${error.message}` };
    }
    
    try {
        console.log(`[WhatsApp Flow] Step 4: Writing to 'notifications' collection`);
        const notificationRef = await addDoc(collection(firestore, 'notifications'), {
            serviceId,
            clientId,
            type: 'ServiceStartedWhatsApp', // New notification type
            message: `Notificación de inicio de servicio enviada por WhatsApp a ${formattedPhone}.`,
            sentDateTime: serverTimestamp(),
            isSent: true,
            recipientPhone: formattedPhone,
        });
        console.log(`[WhatsApp Flow] Step 4 SUCCESS. Notification ID: ${notificationRef.id}`);

        return {
            success: true,
            message: `Notificación de inicio de servicio enviada exitosamente a ${formattedPhone}.`,
            notificationId: notificationRef.id,
        };
    } catch (error: any) {
        console.error("[WhatsApp Flow] ERROR at Step 4 (Writing Notification):", error.message);
        return { success: false, message: `Error al registrar la notificación: ${error.message}` };
    }
  }
);
