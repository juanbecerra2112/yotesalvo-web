'use server';
/**
 * @fileOverview An AI agent that sends an assignment notification WhatsApp message to the client via Twilio.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { getFirestore, doc, getDoc, collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { sendWhatsAppMessage } from '@/services/whatsapp';
import { initializeFirebase } from '@/firebase/config';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import type { Service, Client, Driver } from '@/lib/types';


const SendAssignmentWhatsAppInputSchema = z.object({
  serviceId: z.string().describe("The ID of the service to send an assignment notification for."),
});
export type SendAssignmentWhatsAppInput = z.infer<typeof SendAssignmentWhatsAppInputSchema>;

const SendAssignmentWhatsAppOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  notificationId: z.string().optional(),
});
export type SendAssignmentWhatsAppOutput = z.infer<typeof SendAssignmentWhatsAppOutputSchema>;

// Helper function to format phone numbers for Twilio
function formatPhoneNumberForWhatsApp(phone: string): string | null {
    // Remove all non-digit characters
    let digits = phone.replace(/\D/g, '');

    // Case 1: Already in international format for Chile (e.g., 569...)
    if (digits.startsWith('569')) {
        return `whatsapp:+${digits}`;
    }
    // Case 2: Standard Chilean mobile format (e.g., 9...)
    if (digits.length === 9 && digits.startsWith('9')) {
        return `whatsapp:+56${digits}`;
    }
    
    // If it doesn't match known formats, we can't be sure.
    console.warn(`[formatPhoneNumberForWhatsApp] Unrecognized phone number format: ${phone}`);
    return null;
}


export async function sendAssignmentWhatsApp(input: SendAssignmentWhatsAppInput): Promise<SendAssignmentWhatsAppOutput> {
  return sendAssignmentWhatsAppFlow(input);
}

const sendAssignmentWhatsAppFlow = ai.defineFlow(
  {
    name: 'sendAssignmentWhatsAppFlow',
    inputSchema: SendAssignmentWhatsAppInputSchema,
    outputSchema: SendAssignmentWhatsAppOutputSchema,
  },
  async ({ serviceId }) => {
    console.log(`[sendAssignmentWhatsAppFlow] Starting for service ID: ${serviceId}`);
    const { firestore } = initializeFirebase();

    if (!firestore) {
      console.error("[sendAssignmentWhatsAppFlow] Error: Firestore is not initialized.");
      throw new Error("Firestore is not initialized.");
    }
    
    try {
        const serviceRef = doc(firestore, 'services', serviceId);
        const serviceSnap = await getDoc(serviceRef);
        
        if (!serviceSnap.exists()) {
            return { success: false, message: `Servicio con ID ${serviceId} no encontrado.` };
        }
        
        const serviceData = serviceSnap.data() as Service;
        const { clientId, driverId, scheduledStartTime, prestacionIdentifier, serviceTypeName, vehiclePlateNumber, origin, vehicleManufacturerName, vehicleModelName } = serviceData;

        if (!driverId) {
             return { success: false, message: 'El servicio no tiene un conductor asignado.' };
        }

        const [clientSnap, driverSnap] = await Promise.all([
            getDoc(doc(firestore, 'clients', clientId)),
            getDoc(doc(firestore, 'drivers', driverId)),
        ]);
        
        if (!clientSnap.exists()) {
            return { success: false, message: `Cliente con ID ${clientId} no encontrado.` };
        }
        
        if (!driverSnap.exists()) {
            return { success: false, message: `Conductor con ID ${driverId} no encontrado.` };
        }

        const clientData = clientSnap.data() as Client;
        const driverData = driverSnap.data() as Driver;
        
        const { phone: clientPhone, name: clientName } = clientData;

        if (!clientPhone) {
            return { success: false, message: 'El cliente no tiene un teléfono registrado.' };
        }
        
        const formattedPhone = formatPhoneNumberForWhatsApp(clientPhone);
        if (!formattedPhone) {
            return { success: false, message: `El número de teléfono '${clientPhone}' no tiene un formato válido para WhatsApp.` };
        }

        const messageBody = `
Estimado/a ${clientName},

Te escribimos para confirmarte que hemos asignado exitosamente a uno de nuestros conductores para realizar tu servicio.

A continuación, te compartimos el resumen de tu servicio programado:

*ID Prestación Cliente:* ${prestacionIdentifier || 'N/A'}
*Tipo de servicio:* ${serviceTypeName || 'N/A'}
*Vehículo:* ${vehicleManufacturerName || ''} ${vehicleModelName || ''}
*Patente:* ${vehiclePlateNumber || 'N/A'}
*Horario programado:* ${format(new Date(scheduledStartTime), "HH:mm 'hrs'", { locale: es })}
*Dirección de origen:* ${origin || 'N/A'}

*Conductor asignado:* ${driverData.name} ${driverData.lastName1 || ''}
*RUT del conductor:* ${driverData.rut || 'N/A'}

*Importante:* Nuestro conductor se pondrá en contacto contigo telefónicamente 1 hora antes del horario programado para realizar cualquier coordinación final y asegurar que el servicio se realice sin contratiempos.

Si necesitas modificar algún dato de tu solicitud, por favor contáctanos directamente a nuestro WhatsApp +569 95997808 y uno de nuestros ejecutivos atenderá tu solicitud a la brevedad.

Atentamente,
El equipo de YoTeSalvo.cl
www.yotesalvo.cl
        `.trim().replace(/^\s+/gm, '');


        await sendWhatsAppMessage({ to: formattedPhone, body: messageBody });
        
        const notificationRef = await addDoc(collection(firestore, 'notifications'), {
            serviceId,
            clientId,
            type: 'DriverAssignedWhatsApp',
            message: `Notificación de asignación enviada por WhatsApp a ${formattedPhone}.`,
            sentDateTime: serverTimestamp(),
            isSent: true,
            recipientPhone: formattedPhone,
        });

        return {
            success: true,
            message: `Notificación de asignación enviada exitosamente a ${formattedPhone}.`,
            notificationId: notificationRef.id,
        };

    } catch (error: any) {
        console.error("[sendAssignmentWhatsAppFlow] Error occurred: ", error.message, error.stack);
        return {
            success: false,
            message: `Error al enviar la notificación por WhatsApp: ${error.message}`,
        };
    }
  }
);
