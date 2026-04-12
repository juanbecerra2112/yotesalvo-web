'use server';
/**
 * @fileOverview An AI agent that sends an assignment notification email to the client.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { sendEmail } from '@/services/email';

const EmailAttachmentSchema = z.object({
    filename: z.string(),
    path: z.string(),
    cid: z.string(),
});

const SendAssignmentEmailInputSchema = z.object({
  to: z.string().describe("The recipient's email address."),
  subject: z.string().describe("The subject of the email."),
  html: z.string().describe("The HTML body of the email."),
  attachments: z.array(EmailAttachmentSchema).optional().describe("Array of attachments for the email.")
});
export type SendAssignmentEmailInput = z.infer<typeof SendAssignmentEmailInputSchema>;

const SendAssignmentEmailOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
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
  async ({ to, subject, html, attachments }) => {
    console.log(`[sendAssignmentEmailFlow] Sending email to: ${to}`);
    try {
        await sendEmail({ to, subject, html, attachments });
        
        return {
            success: true,
            message: `Email sent successfully to ${to}.`,
        };

    } catch (error: any) {
        console.error("[sendAssignmentEmailFlow] Error occurred: ", error.message, error.stack);
        return {
            success: false,
            message: `Error sending email: ${error.message}`,
        };
    }
  }
);
