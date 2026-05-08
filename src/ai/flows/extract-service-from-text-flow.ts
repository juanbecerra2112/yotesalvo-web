'use server';
/**
 * @fileOverview An AI agent that extracts service details from email text.
 *
 * - extractServiceFromText - A function that handles the service extraction process.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { ExtractServiceOutputSchema, type ExtractServiceOutput } from './extract-service-from-image-flow';

const ExtractServiceFromTextInputSchema = z.object({
  emailText: z.string().describe("The raw or cleaned text of the service request email."),
  serviceTypes: z.array(z.object({ id: z.string(), name: z.string() })).describe("List of available service types (prestaciones)."),
  companies: z.array(z.object({ id: z.string(), name: z.string() })).describe("List of available client companies."),
});
export type ExtractServiceFromTextInput = z.infer<typeof ExtractServiceFromTextInputSchema>;

export async function extractServiceFromText(input: ExtractServiceFromTextInput): Promise<ExtractServiceOutput> {
  return extractServiceFromTextFlow(input);
}

const extractServiceFromTextPrompt = ai.definePrompt({
  name: 'extractServiceFromTextPrompt',
  input: { schema: ExtractServiceFromTextInputSchema },
  output: { schema: ExtractServiceOutputSchema },
  prompt: `Eres un asistente experto para la empresa de servicios "Ruta Segura". Tu tarea es analizar el texto de un correo electrónico y extraer los detalles clave para crear una o más prestaciones de servicio.

Contexto:
- Hoy es {{currentDate}}. Usa esta fecha para resolver fechas relativas como "hoy", "mañana" o días de la semana.
- Un mismo correo puede solicitar varios servicios (prestaciones) para el mismo cliente y vehículo (ej: un traslado y luego un lavado). Identifica todos y devuélvelos en el array 'prestaciones'.
- Los datos del cliente y del vehículo son compartidos para todas las prestaciones del correo.
- Debes rellenar la mayor cantidad de campos posible. Si un dato no está presente, omítelo.
- Para 'companyName' y 'serviceTypeName', intenta que coincidan exactamente con los nombres de las listas proporcionadas abajo.
- Formato de fecha: YYYY-MM-DD.
- Formato de hora: 24h HH:MM.

Lista de Empresas Cliente Disponibles:
{{#each companies}} - {{this.name}} {{/each}}

Lista de Prestaciones Disponibles:
{{#each serviceTypes}} - {{this.name}} {{/each}}

Analiza el siguiente texto de correo y extrae la información:
---
{{{emailText}}}
---
`,
});

const extractServiceFromTextFlow = ai.defineFlow(
  {
    name: 'extractServiceFromTextFlow',
    inputSchema: ExtractServiceFromTextInputSchema,
    outputSchema: ExtractServiceOutputSchema,
  },
  async (input) => {
    const promptInput = {
      ...input,
      currentDate: new Date().toLocaleDateString('es-CL'),
    };
    const { output } = await extractServiceFromTextPrompt(promptInput);
    if (!output) {
      throw new Error("La IA no pudo procesar el texto del correo.");
    }
    return output;
  }
);
