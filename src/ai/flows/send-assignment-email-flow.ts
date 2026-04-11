'use server';
/**
 * @fileOverview An AI agent that sends an assignment notification email to the client.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { getFirestore, doc, getDoc, collection, query, where, addDoc, serverTimestamp, getDocs } from 'firebase/firestore';
import { sendEmail } from '@/services/email';
import { initializeFirebase } from '@/firebase/config';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import type { Service, Client, Driver, Vehicle, VehicleModel, VehicleManufacturer } from '@/lib/types';


const SendAssignmentEmailInputSchema = z.object({
  serviceId: z.string().describe("The ID of the service to send an assignment notification for."),
});
export type SendAssignmentEmailInput = z.infer<typeof SendAssignmentEmailInputSchema>;

const SendAssignmentEmailOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  notificationId: z.string().optional(),
});
export type SendAssignmentEmailOutput = z.infer<typeof SendAssignmentEmailOutputSchema>;

export async function sendAssignmentEmail(input: SendAssignmentEmailInput): Promise<SendAssignmentEmailOutput> {
  return sendAssignmentEmailFlow(input);
}

const sendAssignmentEmailFlow = ai.defineFlow(
  {
    name: 'sendAssignmentEmailFlow',
    inputSchema: SendAssignmentEmailInputSchema,
    outputSchema: SendAssignmentEmailOutputSchema,
  },
  async ({ serviceId }) => {
    console.log(`[sendAssignmentEmailFlow] Starting for service ID: ${serviceId}`);
    const { firestore } = initializeFirebase();

    if (!firestore) {
      console.error("[sendAssignmentEmailFlow] Error: Firestore is not initialized.");
      throw new Error("Firestore is not initialized.");
    }
    
    try {
        const serviceRef = doc(firestore, 'services', serviceId);
        const serviceSnap = await getDoc(serviceRef);
        
        if (!serviceSnap.exists()) {
            return { success: false, message: `Servicio con ID ${serviceId} no encontrado.` };
        }
        
        const serviceData = serviceSnap.data() as Service;
        const { clientId, driverId, vehicleId, scheduledStartTime, prestacionIdentifier, serviceTypeName, vehicleManufacturerName, vehicleModelName, vehiclePlateNumber } = serviceData;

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
        
        const { email: clientEmail, name: clientName } = clientData;

        if (!clientEmail) {
            return { success: false, message: 'El cliente no tiene un correo electrónico registrado.' };
        }

        const emailSubject = 'Conductor asignado a tu servicio 🚗 - YoTeSalvo.cl';
        const emailHtml = `
            <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                <div style="text-align: center; margin-bottom: 20px;">
                     <img src="cid:logo_empresa" alt="Logo yotesalvo.cl" style="width: 200px; height: auto;" />
                </div>
                <p>Estimado/a ${clientName},</p>
                <p>Te escribimos para confirmarte que hemos asignado exitosamente a uno de nuestros conductores para realizar tu servicio.</p>
                <br>
                <p>A continuación, te compartimos el resumen de tu servicio programado:</p>
                <div style="background-color: #f8f9fa; padding: 15px; border-radius: 5px; margin: 15px 0;">
                    <p style="margin: 5px 0;"><strong>ID Prestación Cliente:</strong> ${prestacionIdentifier || 'N/A'}</p>
                    <p style="margin: 5px 0;"><strong>Tipo de servicio:</strong> ${serviceTypeName || 'N/A'}</p>
                    <p style="margin: 5px 0;"><strong>Vehículo:</strong> ${vehicleManufacturerName || ''} ${vehicleModelName || ''}</p>
                    <p style="margin: 5px 0;"><strong>Patente:</strong> ${vehiclePlateNumber || 'N/A'}</p>
                    <p style="margin: 5px 0;"><strong>Horario programado:</strong> ${format(new Date(scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es })}</p>
                    <p style="margin: 5px 0;"><strong>Dirección de origen:</strong> ${serviceData.origin || 'N/A'}</p>
                    <hr style="border: 0; border-top: 1px solid #eee; margin: 10px 0;">
                    <p style="margin: 5px 0;"><strong>Conductor asignado:</strong> ${driverData.name} ${driverData.lastName1 || ''}</p>
                    <p style="margin: 5px 0;"><strong>RUT del conductor:</strong> ${driverData.rut || 'N/A'}</p>
                </div>
                <p><strong>Importante:</strong> Nuestro conductor se pondrá en contacto contigo telefónicamente 1 hora antes del horario programado para realizar cualquier coordinación final y asegurar que el servicio se realice sin contratiempos.</p>
                <p>Si necesitas modificar algún dato de tu solicitud, por favor contáctanos directamente a nuestro WhatsApp +569 95997808 y uno de nuestros ejecutivos atenderá tu solicitud a la brevedad.</p>
                <br>
                <p>Atentamente,</p>
                <p>
                    <strong>El equipo de yotesalvo.cl</strong><br/>
                    <a href="https://www.yotesalvo.cl" style="color: #1a237e;">www.yotesalvo.cl</a>
                </p>
            </div>
        `;

        const attachments = [{
            filename: 'logo.png',
            path: 'https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31',
            cid: 'logo_empresa',
        }];

        await sendEmail({ to: clientEmail, subject: emailSubject, html: emailHtml, attachments });
        
        const notificationsRef = collection(firestore, 'notifications');
        const q = query(notificationsRef, where('serviceId', '==', serviceId), where('type', '==', 'DriverAssigned'));
        const existingNotifSnap = await getDocs(q);
        
        let notificationId;
        if (existingNotifSnap.empty) {
            const notificationRef = await addDoc(notificationsRef, {
                serviceId,
                clientId,
                type: 'DriverAssigned',
                message: `Notificación de asignación enviada por email a ${clientEmail}.`,
                sentDateTime: serverTimestamp(),
                isSent: true,
                recipientEmail: clientEmail,
            });
            notificationId = notificationRef.id;
        } else {
            notificationId = existingNotifSnap.docs[0].id;
        }

        return {
            success: true,
            message: `Notificación de asignación enviada exitosamente a ${clientEmail}.`,
            notificationId: notificationId,
        };

    } catch (error: any) {
        console.error("[sendAssignmentEmailFlow] Error occurred: ", error.message, error.stack);
        return {
            success: false,
            message: `Error al enviar la notificación: ${error.message}`,
        };
    }
  }
);