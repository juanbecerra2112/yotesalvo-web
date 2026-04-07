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
  serviceId: z.string().describe("The ID of the service to generate a report for."),
  clientEmail: z.string().email().describe("The recipient's email address."),
  clientName: z.string().describe("The recipient's name."),
  pdfDataUri: z.string().describe("The PDF report encoded as a Base64 data URI."),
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
  async ({ serviceId, clientEmail, clientName, pdfDataUri }) => {
    console.log(`[sendReportFlow] Starting for service ID: ${serviceId}`);
    const { firestore } = initializeFirebase();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;

    if (!appUrl) {
      console.error("[sendReportFlow] Error: NEXT_PUBLIC_APP_URL is not set.");
      throw new Error("NEXT_PUBLIC_APP_URL is not set in the environment variables.");
    }
    
    if (!firestore) {
      console.error("[sendReportFlow] Error: Firestore is not initialized.");
      throw new Error("Firestore is not initialized.");
    }

    try {
      // 1. Convert Data URI to Buffer for attachment
      console.log("[sendReportFlow] Converting PDF data URI to buffer...");
      const pdfBuffer = Buffer.from(pdfDataUri.split(',')[1], 'base64');
      console.log(`[sendReportFlow] PDF buffer created. Size: ${Math.round(pdfBuffer.length / 1024)} KB.`);
      
      // 2. Send email with PDF attachment
      const emailHtml = `
        <h1>Reporte de Servicio</h1>
        <p>Hola ${clientName},</p>
        <p>Adjunto encontrarás el reporte detallado de tu servicio.</p>
        <p>Gracias por confiar en Ruta Segura.</p>
      `;

      console.log(`[sendReportFlow] Sending email to ${clientEmail}...`);
      await sendEmail({
          to: clientEmail,
          subject: `Reporte de Servicio - ID: ${serviceId}`,
          html: emailHtml,
          attachments: [
              {
                  filename: `reporte-servicio-${serviceId}.pdf`,
                  content: pdfBuffer,
                  contentType: 'application/pdf',
              },
          ],
      });
      console.log("[sendReportFlow] Email sent successfully.");

      // 3. Log notification in Firestore
      console.log("[sendReportFlow] Logging notification to Firestore...");
      const serviceDoc = await getDoc(doc(firestore, 'services', serviceId));
      const clientId = serviceDoc.data()?.clientId;

      const notificationRef = await addDoc(collection(firestore, 'notifications'), {
        serviceId,
        clientId: clientId,
        type: 'ServiceReport',
        message: `Reporte enviado por email a ${clientEmail}`,
        sentDateTime: serverTimestamp(),
        isSent: true,
        recipientEmail: clientEmail,
        serviceFormUrl: `${appUrl}/admin/services/${serviceId}/report`,
      });
      console.log(`[sendReportFlow] Notification logged with ID: ${notificationRef.id}`);

      console.log("[sendReportFlow] Flow completed successfully.");
      return {
        success: true,
        message: `Reporte enviado exitosamente a ${clientEmail}.`,
        notificationId: notificationRef.id,
      };

    } catch (error: any) {
        console.error("[sendReportFlow] Error occurred: ", error.message, error.stack);
        return {
            success: false,
            message: `Error al enviar el reporte: ${error.message}`
        }
    }
  }
);
