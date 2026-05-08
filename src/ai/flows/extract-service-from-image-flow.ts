'use server';
/**
 * @fileOverview An AI agent that extracts service details from an email screenshot.
 *
 * - extractServiceFromImage - A function that handles the service extraction process.
 * - ExtractServiceInput - The input type for the extractServiceFromImage function.
 * - ExtractServiceOutput - The return type for the extractServiceFromImage function.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';

// Input: The image and lists of existing entities to help the AI match names correctly.
const ExtractServiceInputSchema = z.object({
  photoDataUri: z.string().describe("A screenshot of a service request email, as a data URI."),
  serviceTypes: z.array(z.object({ id: z.string(), name: z.string() })).describe("List of available service types (prestaciones)."),
  companies: z.array(z.object({ id: z.string(), name: z.string() })).describe("List of available client companies."),
});
export type ExtractServiceInput = z.infer<typeof ExtractServiceInputSchema>;

// Output: Structured data that can be used to populate the service creation form.
export const ExtractServiceOutputSchema = z.object({
  companyName: z.string().optional().describe("The name of the client company. Should match one from the provided list if possible."),
  clientName: z.string().optional().describe("The name of the person or company requesting the service."),
  clientEmail: z.string().email().optional().describe("The contact email of the requester."),
  clientPhone: z.string().optional().describe("The contact phone of the requester."),
  vehiclePlate: z.string().optional().describe("The vehicle's license plate (patente)."),
  generalNotes: z.string().optional().describe("Any general observations or notes from the email that apply to all services listed."),
  prestaciones: z.array(z.object({
      serviceTypeName: z.string().optional().describe("The name of the requested service. Should match one from the provided list."),
      scheduledDate: z.string().optional().describe("The requested date in YYYY-MM-DD format. Infer from context if relative (e.g., 'mañana')."),
      scheduledTime: z.string().optional().describe("The requested time in 24-hour HH:MM format."),
      origin: z.string().optional().describe("The full starting address for this specific service."),
      destination: z.string().optional().describe("The full destination address for this specific service."),
      notes: z.string().optional().describe("Any specific notes for this particular service, different from the guest notes."),
  })).describe("An array of all services (prestaciones) requested in the email. It's common to have multiple services for the same client and vehicle, for example, a transfer and then a car wash."),
});
export type ExtractServiceOutput = z.infer<typeof ExtractServiceOutputSchema>;


export async function extractServiceFromImage(input: ExtractServiceInput): Promise<ExtractServiceOutput> {
  return extractServiceFlow(input);
}

const extractServicePrompt = ai.definePrompt({
  name: 'extractServicePrompt',
  input: { schema: ExtractServiceInputSchema },
  output: { schema: ExtractServiceOutputSchema },
  prompt: `Eres un asistente experto para la empresa de servicios "Ruta Segura". Tu tarea es analizar la captura de pantalla de un correo electrónico y extraer los detalles clave para crear una o más prestaciones de servicio.

Contexto:
- Hoy es {{currentDate}}. Usa esta fecha para resolver fechas relativas como "hoy" o "mañana".
- Un mismo correo puede solicitar varios servicios (prestaciones) para el mismo cliente y vehículo. Por ejemplo, un servicio de traslado y luego un servicio de lavado. Debes identificar todos los servicios solicitados y devolverlos en el array 'prestaciones'.
- Los datos del cliente y del vehículo son compartidos para todas las prestaciones.
- Los detalles como fecha, hora, origen, destino y notas específicas pueden variar para cada prestación. Si son iguales para todas, repítelos en cada objeto del array.
- Si hay notas generales que aplican a todo el requerimiento, ponlas en el campo 'generalNotes'. Las notas específicas de una prestación van dentro de cada objeto en el array 'prestaciones'.
- Debes rellenar la mayor cantidad de campos posible en el formato JSON de salida.
- Si un campo no aparece en el correo, omítelo.
- Presta especial atención a las direcciones, fechas, horas y nombres.
- Para los nombres de empresas y tipos de prestación, intenta que coincidan exactamente con uno de los nombres de las listas proporcionadas.

Lista de Empresas Cliente Disponibles:
{{#each companies}} - {{this.name}} {{/each}}

Lista de Prestaciones Disponibles:
{{#each serviceTypes}} - {{this.name}} {{/each}}

Analiza la siguiente imagen y extrae la información:
{{media url=photoDataUri}}
`,
});

const extractServiceFlow = ai.defineFlow(
  {
    name: 'extractServiceFlow',
    inputSchema: ExtractServiceInputSchema,
    outputSchema: ExtractServiceOutputSchema,
  },
  async (input) => {
    try {
        // Adding the current date to the prompt context
        const promptInput = {
          ...input,
          currentDate: new Date().toLocaleDateString('es-CL'),
        };
        const { output } = await extractServicePrompt(promptInput);
        if (!output) {
            throw new Error("La IA no generó una respuesta válida.");
        }
        return output;
    } catch (error: any) {
        console.error("[extractServiceFlow] Error al procesar con IA:", error.message, error.stack);
        throw new Error(`Error en el análisis de IA: ${error.message}`);
    }
  }
);
