'use server';
/**
 * @fileOverview An AI agent that generates a PDF report and sends it via email.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import { getFirestore, doc, getDoc, collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { sendEmail } from '@/services/email';
import { initializeFirebase } from '@/firebase/config';

const SendReportInputSchema = z.object({
  serviceId: z.string().describe("The ID of the service to generate a report for."),
  clientEmail: z.string().email().describe("The recipient's email address."),
  clientName: z.string().describe("The recipient's name."),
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
  async ({ serviceId, clientEmail, clientName }) => {
    const { firestore } = initializeFirebase();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;

    if (!appUrl) {
      throw new Error("NEXT_PUBLIC_APP_URL is not set in the environment variables.");
    }
    
    if (!firestore) {
      throw new Error("Firestore is not initialized.");
    }

    let browser;
    try {
      // 1. Generate PDF from the report page
      const reportUrl = `${appUrl}/admin/services/${serviceId}/report`;
      
      browser = await puppeteer.launch({
        args: chromium.args,
        defaultViewport: chromium.defaultViewport,
        executablePath: await chromium.executablePath(),
        headless: chromium.headless,
      });

      const page = await browser.newPage();
      await page.goto(reportUrl, { waitUntil: 'networkidle0' });
      const pdfBuffer = await page.pdf({ format: 'A4', printBackground: true });
      
      // 2. Send email with PDF attachment
      const emailHtml = `
        <h1>Reporte de Servicio</h1>
        <p>Hola ${clientName},</p>
        <p>Adjunto encontrarás el reporte detallado de tu servicio.</p>
        <p>Gracias por confiar en Ruta Segura.</p>
      `;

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

      // 3. Log notification in Firestore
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
        serviceFormUrl: reportUrl,
      });

      return {
        success: true,
        message: `Reporte enviado exitosamente a ${clientEmail}.`,
        notificationId: notificationRef.id,
      };

    } catch (error: any) {
        console.error("Error in sendReportFlow: ", error);
        return {
            success: false,
            message: `Error al enviar el reporte: ${error.message}`
        }
    } finally {
        if (browser) {
            await browser.close();
        }
    }
  }
);
