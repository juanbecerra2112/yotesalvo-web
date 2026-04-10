'use server';
/**
 * @fileOverview An AI agent that sends a generated PDF report via email.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { getFirestore, doc, getDoc, collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { getStorage, ref, uploadString, getDownloadURL } from 'firebase/storage';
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
    const { firestore, storage } = initializeFirebase();

    if (!firestore || !storage) {
      console.error("[sendReportFlow] Error: Firestore or Storage is not initialized.");
      throw new Error("Firestore or Storage is not initialized.");
    }

    try {
      // 1. Upload PDF to Firebase Storage using uploadString with data_url format
      console.log('[sendReportFlow] Uploading PDF to Firebase Storage...');
      const storageRef = ref(storage, `service_reports/${serviceId}_${Date.now()}.pdf`);
      
      // The Data URI must be in the format: "data:<mime_type>;base64,<data>"
      const dataUriParts = pdfDataUri.split(',');
      if (dataUriParts.length !== 2 || !dataUriParts[0].startsWith('data:') || !dataUriParts[0].endsWith(';base64')) {
        throw new Error('Invalid data URI format for upload. Expected "data:<mime_type>;base64,<data>".');
      }
      
      await uploadString(storageRef, pdfDataUri, 'data_url');
      
      const downloadURL = await getDownloadURL(storageRef);
      console.log(`[sendReportFlow] PDF uploaded successfully. URL: ${downloadURL}`);

      // 2. Send email with a link to the PDF
      const emailHtml = `
        <h1>Reporte de Servicio</h1>
        <p>Hola ${clientName},</p>
        <p>Tu reporte de servicio está listo. Puedes verlo o descargarlo haciendo clic en el siguiente enlace:</p>
        <p><a href="${downloadURL}" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 10px 20px; font-size: 16px; color: #ffffff; background-color: #007bff; text-decoration: none; border-radius: 5px;">Ver Reporte de Servicio</a></p>
        <p>Gracias por confiar en Ruta Segura.</p>
      `;

      console.log(`[sendReportFlow] Sending email to ${clientEmail}...`);
      await sendEmail({
        to: clientEmail,
        subject: `Reporte de Servicio - ID: ${serviceId}`,
        html: emailHtml,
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
        serviceFormUrl: downloadURL, // Store the public URL of the PDF
      });
      console.log(`[sendReportFlow] Notification logged with ID: ${notificationRef.id}`);

      console.log("[sendReportFlow] Flow completed successfully.");
      return {
        success: true,
        message: `Reporte enviado exitosamente a ${clientEmail}.`,
        notificationId: notificationRef.id,
      };

    } catch (error: any) {
      console.error("[sendReportFlow] Full error object:", JSON.stringify(error, null, 2));
      console.error("[sendReportFlow] Error occurred: ", error.message, error.stack);
      return {
        success: false,
        message: `Error al enviar el reporte: ${error.message} (${error.code || 'storage/unknown'})`,
      };
    }
  }
);
