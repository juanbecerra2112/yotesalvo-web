'use server';
/**
 * @fileOverview An AI agent that fetches real-time flight status using Google Search.
 *
 * - getFlightInfo - A function that handles the flight tracking process.
 * - GetFlightInfoInput - The input type for the getFlightInfo function.
 * - GetFlightInfoOutput - The return type for the getFlightInfo function.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';

// Input: The flight number and the scheduled date to disambiguate.
export const GetFlightInfoInputSchema = z.object({
  flightNumber: z.string().describe("The flight number to track, e.g., 'LA583'.")
});
export type GetFlightInfoInput = z.infer<typeof GetFlightInfoInputSchema>;

// Output: Structured data about the flight's status.
export const GetFlightInfoOutputSchema = z.object({
  status: z.string().describe("The current status of the flight (e.g., 'En Horario', 'Aterrizó', 'Retrasado', 'Cancelado')."),
  originCity: z.string().optional().describe("The city where the flight originates."),
  destinationCity: z.string().optional().describe("The city where the flight is arriving."),
  scheduledTime: z.string().optional().describe("The originally scheduled arrival or departure time in HH:mm format."),
  estimatedTime: z.string().optional().describe("The new estimated arrival or departure time in HH:mm format, if available."),
  actualTime: z.string().optional().describe("The actual time of arrival or departure in HH:mm format, if available."),
  terminal: z.string().optional().describe("The arrival or departure terminal."),
  gate: z.string().optional().describe("The arrival or departure gate."),
});
export type GetFlightInfoOutput = z.infer<typeof GetFlightInfoOutputSchema>;

export async function getFlightInfo(input: GetFlightInfoInput): Promise<GetFlightInfoOutput> {
  return getFlightInfoFlow(input);
}

const getFlightInfoPrompt = ai.definePrompt({
  name: 'getFlightInfoPrompt',
  input: { schema: GetFlightInfoInputSchema },
  output: { schema: GetFlightInfoOutputSchema },
  config: {
    // Enable Google Search for grounding the model's response
    googleSearchRetrieval: true,
  },
  prompt: `Eres un asistente experto en seguimiento de vuelos. Tu única tarea es encontrar el estado en tiempo real del vuelo proporcionado.
Usa la búsqueda de Google para obtener la información más actualizada para el vuelo: {{{flightNumber}}}.
Enfócate en el vuelo más próximo a la fecha y hora actual.
Extrae y estructura la información en el formato JSON de salida solicitado.
Si un dato no está disponible (ej. puerta o terminal), omite el campo.
Las horas deben estar en formato HH:mm.
El estado debe ser claro y conciso (Ej: 'En Horario', 'Aterrizó a las 14:35', 'Retrasado', 'Cancelado').`,
});

const getFlightInfoFlow = ai.defineFlow(
  {
    name: 'getFlightInfoFlow',
    inputSchema: GetFlightInfoInputSchema,
    outputSchema: GetFlightInfoOutputSchema,
  },
  async (input) => {
    const { output } = await getFlightInfoPrompt(input);
    return output!;
  }
);
