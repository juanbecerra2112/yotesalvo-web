'use server';
/**
 * @fileOverview An AI agent that sends a generated PDF report via email.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { getFirestore, doc, getDoc, collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { sendEmail } from '@/services/email';
import { initializeFirebase } from '@/firebase/config';

const SendReportInputSchema = z.object({
  serviceId: z.string().describe("The ID of the service to send a report for."),
});
export type SendReportInput = z.infer<typeof SendReportInputSchema>;

const SendReportOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  notificationId: z.string().optional(),
});
export type SendReportOutput = z.infer<typeof SendReportOutputSchema>;

export async function sendReportByEmail(input: SendReportInput): Promise<SendReportOutput> {
  return sendReportFlow(input);
}

const sendReportFlow = ai.defineFlow(
  {
    name: 'sendReportFlow',
    inputSchema: SendReportInputSchema,
    outputSchema: SendReportOutputSchema,
  },
  async ({ serviceId }) => {

    console.log(`[sendReportFlow] Starting for service ID: ${serviceId}`);
    const { firestore } = initializeFirebase();

    if (!firestore) {
      console.error("[sendReportFlow] Error: Firestore is not initialized.");
      throw new Error("Firestore is not initialized.");
    }
    
    try {
        const serviceRef = doc(firestore, 'services', serviceId);
        const serviceSnap = await getDoc(serviceRef);
        
        if (!serviceSnap.exists()) {
            return { success: false, message: `Servicio con ID ${serviceId} no encontrado.` };
        }
        
        const serviceData = serviceSnap.data();
        const { reportUrl, clientId } = serviceData;

        if (!reportUrl) {
            return { success: false, message: 'No se encontró una URL de reporte para este servicio. El conductor debe finalizarlo primero.' };
        }

        const clientRef = doc(firestore, 'clients', clientId);
        const clientSnap = await getDoc(clientRef);

        if (!clientSnap.exists()) {
            return { success: false, message: `Cliente con ID ${clientId} no encontrado.` };
        }

        const clientData = clientSnap.data();
        const { email: clientEmail, name: clientName } = clientData;

        if (!clientEmail) {
            return { success: false, message: 'El cliente no tiene un correo electrónico registrado.' };
        }

        // 1. Prepare email content with a link to the report
        const emailHtml = `
            <div style="font-family: Arial, sans-serif; line-height: 1.6;">
                <img src="cid:logo_empresa" alt="Logo Ruta Segura" style="width: 200px; height: auto; margin-bottom: 20px;" />
                <h1>Reporte de Servicio</h1>
                <p>Hola ${clientName},</p>
                <p>Tu reporte para el servicio (ID: ${serviceId}) está listo. Puedes verlo o descargarlo haciendo clic en el siguiente botón:</p>
                <a href="${reportUrl}" target="_blank" style="display: inline-block; background-color: #1a237e; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 5px; font-weight: bold;">Ver Reporte de Servicio</a>
                <p style="margin-top: 20px;">Gracias por confiar en Ruta Segura.</p>
            </div>
        `;

        const attachments = [
            {
                filename: 'logo.png',
                path: 'https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31',
                cid: 'logo_empresa', // reference for the embedded image
            },
        ];

        console.log(`[sendReportFlow] Sending email to ${clientEmail}...`);
        await sendEmail({
            to: clientEmail,
            subject: `Reporte de Servicio - ID: ${serviceId}`,
            html: emailHtml,
            attachments,
        });
        console.log("[sendReportFlow] Email sent successfully.");

        // 2. Log notification in Firestore
        console.log("[sendReportFlow] Logging notification to Firestore...");
        
        const notificationRef = await addDoc(collection(firestore, 'notifications'), {
            serviceId,
            clientId,
            type: 'ServiceReport',
            message: `Reporte enviado por email a ${clientEmail}. Enlace: ${reportUrl}`,
            sentDateTime: serverTimestamp(),
            isSent: true,
            recipientEmail: clientEmail,
            serviceFormUrl: reportUrl,
        });
        console.log(`[sendReportFlow] Notification logged with ID: ${notificationRef.id}`);

        console.log("[sendReportFlow] Flow completed successfully.");
        return {
            success: true,
            message: `Reporte enviado exitosamente a ${clientEmail}.`,
            notificationId: notificationRef.id,
        };

    } catch (error: any) {
        console.error("[sendReportFlow] Full error object:", error);
        console.error("[sendReportFlow] Error occurred: ", error.message, error.stack);
        return {
            success: false,
            message: `Error al enviar el reporte: ${error.message}`,
        };
    }
  }
);
