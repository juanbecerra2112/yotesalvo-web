'use server';
/**
 * @fileOverview An AI agent that sends an assignment notification WhatsApp message to the client via Twilio.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { sendWhatsAppMessage } from '@/services/whatsapp';


const SendAssignmentWhatsAppInputSchema = z.object({
  to: z.string().describe("The recipient's phone number in E.164 format for WhatsApp."),
  contentVariables: z.record(z.string()).describe("Key-value pairs for the template variables."),
});
export type SendAssignmentWhatsAppInput = z.infer<typeof SendAssignmentWhatsAppInputSchema>;

const SendAssignmentWhatsAppOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});
export type SendAssignmentWhatsAppOutput = z.infer<typeof SendAssignmentWhatsAppOutputSchema>;

export async function sendAssignmentWhatsApp(input: SendAssignmentWhatsAppInput): Promise<SendAssignmentWhatsAppOutput> {
  return sendAssignmentWhatsAppFlow(input);
}

const sendAssignmentWhatsAppFlow = ai.defineFlow(
  {
    name: 'sendAssignmentWhatsAppFlow',
    inputSchema: SendAssignmentWhatsAppInputSchema,
    outputSchema: SendAssignmentWhatsAppOutputSchema,
  },
  async ({ to, contentVariables }) => {
    const contentSid = process.env.TWILIO_ASSIGNMENT_TEMPLATE_SID;

    if (!contentSid) {
        return { success: false, message: 'El SID de la plantilla de WhatsApp no está configurado en el servidor.' };
    }
    
    try {
        await sendWhatsAppMessage({ to, contentSid, contentVariables });
        
        return {
            success: true,
            message: `Notificación de WhatsApp enviada exitosamente a ${to}.`,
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
