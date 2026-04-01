'use server';
/**
 * @fileOverview An AI agent that generates a concise service summary based on driver notes and photos.
 *
 * - generateServiceSummary - A function that handles the service summary generation process.
 * - ServiceSummaryGeneratorInput - The input type for the generateServiceSummary function.
 * - ServiceSummaryGeneratorOutput - The return type for the generateServiceSummary function.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';

const ServiceSummaryGeneratorInputSchema = z.object({
  driverNotes: z.string().describe("Driver's notes detailing the completed service."),
  photoDataUris: z
    .array(z.string())
    .describe(
      "An array of photos related to the service, each as a data URI that must include a MIME type and use Base64 encoding. Expected format: 'data:<mimetype>;base64,<encoded_data>'."
    ),
});
export type ServiceSummaryGeneratorInput = z.infer<typeof ServiceSummaryGeneratorInputSchema>;

const ServiceSummaryGeneratorOutputSchema = z.object({
  summary: z.string().describe('A concise and relevant summary of the completed service.'),
  anomaliesDetected: z.boolean().describe('True if any anomalies or key points were detected in the notes or photos.'),
});
export type ServiceSummaryGeneratorOutput = z.infer<typeof ServiceSummaryGeneratorOutputSchema>;

export async function generateServiceSummary(input: ServiceSummaryGeneratorInput): Promise<ServiceSummaryGeneratorOutput> {
  return serviceSummaryGeneratorFlow(input);
}

const serviceSummaryPrompt = ai.definePrompt({
  name: 'serviceSummaryPrompt',
  input: { schema: ServiceSummaryGeneratorInputSchema },
  output: { schema: ServiceSummaryGeneratorOutputSchema },
  prompt: `Eres un asistente inteligente para la generación de informes de servicio. Tu tarea es analizar las notas del conductor y las fotografías adjuntas para crear un resumen conciso y relevante del servicio completado. Identifica cualquier anomalía o punto clave que deba destacarse para el cliente. Si detectas alguna anomalía o algo inusual, establece 'anomaliesDetected' en true.

Notas del Conductor:
{{{driverNotes}}}

Fotografías del Servicio:
{{#each photoDataUris}}
{{media url=this}}
{{/each}}`,
});

const serviceSummaryGeneratorFlow = ai.defineFlow(
  {
    name: 'serviceSummaryGeneratorFlow',
    inputSchema: ServiceSummaryGeneratorInputSchema,
    outputSchema: ServiceSummaryGeneratorOutputSchema,
  },
  async (input) => {
    const { output } = await serviceSummaryPrompt(input);
    return output!;
  }
);
