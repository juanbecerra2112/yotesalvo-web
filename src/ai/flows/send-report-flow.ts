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
  pdfUrl: z.string().url().describe("The public URL of the PDF report in Firebase Storage."),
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
  async (input) => {
    const { serviceId, clientEmail, clientName, pdfUrl } = input;

    console.log(`[sendReportFlow] Starting for service ID: ${serviceId}`);
    const { firestore } = initializeFirebase();

    if (!firestore) {
      console.error("[sendReportFlow] Error: Firestore is not initialized.");
      throw new Error("Firestore is not initialized.");
    }
    
    if (!pdfUrl) {
        throw new Error("Invalid PDF data URI format.");
    }

    try {
      // 1. Prepare email content and attachments
      const emailHtml = `
        <img src="cid:logo_empresa" alt="Logo Ruta Segura" style="width: 200px; height: auto;" />
        <h1>Reporte de Servicio</h1>
        <p>Hola ${clientName},</p>
        <p>Adjunto encontrarás el reporte de tu servicio (ID: ${serviceId}).</p>
        <p>Gracias por confiar en Ruta Segura.</p>
      `;

      const attachments: any[] = [
        {
          filename: `reporte_${serviceId}.pdf`,
          path: pdfUrl,
          contentType: 'application/pdf',
        },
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
        attachments: attachments,
      });
      console.log("[sendReportFlow] Email sent successfully.");

      // 2. Log notification in Firestore
      console.log("[sendReportFlow] Logging notification to Firestore...");
      const serviceDoc = await getDoc(doc(firestore, 'services', serviceId));
      const clientId = serviceDoc.data()?.clientId;

      const notificationRef = await addDoc(collection(firestore, 'notifications'), {
        serviceId,
        clientId: clientId,
        type: 'ServiceReport',
        message: `Reporte enviado por email como adjunto a ${clientEmail}`,
        sentDateTime: serverTimestamp(),
        isSent: true,
        recipientEmail: clientEmail,
        serviceFormUrl: pdfUrl,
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
