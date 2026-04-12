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
const GetFlightInfoInputSchema = z.object({
  flightNumber: z.string().describe("The flight number to track, e.g., 'LA583'."),
  scheduledDate: z.string().describe("The scheduled date of the flight in ISO 8601 format, to help disambiguate from flights on other days.")
});
export type GetFlightInfoInput = z.infer<typeof GetFlightInfoInputSchema>;

// Output: Structured data about the flight's status.
const GetFlightInfoOutputSchema = z.object({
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


// NEW PROMPT 1: Just search for the raw text information
const flightSearchPrompt = ai.definePrompt({
    name: 'flightSearchPrompt',
    input: { schema: GetFlightInfoInputSchema },
    config: {
        googleSearchRetrieval: true,
    },
    prompt: `Busca el estado del vuelo {{{flightNumber}}} programado para la fecha {{{scheduledDate}}}. Proporciona todos los detalles que encuentres, como aerolínea, ciudad de origen y destino, horarios programados, estimados y reales de llegada, estado actual (ej: En Horario, Aterrizó, Retrasado, Cancelado), terminal y puerta.`
});

// NEW PROMPT 2: Structure the text from the search into the desired JSON output
const flightStructurePrompt = ai.definePrompt({
    name: 'flightStructurePrompt',
    input: { schema: z.object({ flightInfoText: z.string() }) },
    output: { schema: GetFlightInfoOutputSchema },
    prompt: `A partir del siguiente texto con información de un vuelo, extrae y estructura los datos en el formato JSON solicitado. Si un dato no está disponible (ej. puerta o terminal), omite el campo. Las horas deben estar en formato HH:mm. El estado debe ser claro y conciso (Ej: 'En Horario', 'Aterrizó a las 14:35', 'Retrasado', 'Cancelado').

Información del vuelo:
{{{flightInfoText}}}
`
});

const getFlightInfoFlow = ai.defineFlow(
  {
    name: 'getFlightInfoFlow',
    inputSchema: GetFlightInfoInputSchema,
    outputSchema: GetFlightInfoOutputSchema,
  },
  async (input) => {
    // Step 1: Search for flight info as text using Google Search
    const searchResponse = await flightSearchPrompt(input);
    const flightInfoText = searchResponse.text;

    // Step 2: Use another LLM call to structure the text into JSON
    const structureResponse = await flightStructurePrompt({ flightInfoText });
    
    return structureResponse.output!;
  }
);
