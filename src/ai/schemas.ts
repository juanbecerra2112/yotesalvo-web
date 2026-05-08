import { z } from 'genkit';

/**
 * Esquema de salida compartido para la extracción de servicios.
 * Se define en un archivo separado sin 'use server' para permitir su exportación y reutilización.
 */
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
  })).describe("An array of all services (prestaciones) requested in the email."),
});

export type ExtractServiceOutput = z.infer<typeof ExtractServiceOutputSchema>;
