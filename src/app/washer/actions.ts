'use server';

import { generateServiceSummary } from '@/ai/flows/service-summary-generator-flow';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

const completeWashSchema = z.object({
  washerId: z.string(),
  plateNumber: z.string().min(1, 'La patente es requerida.'),
  notes: z.string().min(1, 'Las notas son requeridas.').transform(val => val.toUpperCase()),
  photos: z.array(z.instanceof(File)).refine(files => files.length > 0, 'Se requiere al menos una foto.'),
});

type FormState = {
  success: boolean;
  message: string;
  summary?: string;
  anomaliesDetected?: boolean;
  errors?: {
    plateNumber?: string[];
    notes?: string[];
    photos?: string[];
    _form?: string;
  }
}

async function fileToDataUri(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  return `data:${file.type};base64,${buffer.toString('base64')}`;
}

export async function completeWash(_prevState: FormState, formData: FormData): Promise<FormState> {
  const rawFormData = {
    washerId: formData.get('washerId'),
    plateNumber: formData.get('plateNumber'),
    notes: formData.get('notes'),
    photos: formData.getAll('photos').filter(p => p instanceof File && p.size > 0),
  };

  const validatedFields = completeWashSchema.safeParse(rawFormData);
  
  if (!validatedFields.success) {
    return {
      success: false,
      message: 'Por favor corrige los errores del formulario.',
      errors: validatedFields.error.flatten().fieldErrors,
    };
  }
  
  const { notes, photos, plateNumber, washerId } = validatedFields.data;

  try {
    const photoDataUris = await Promise.all(photos.map(fileToDataUri));
    
    // Call the GenAI flow, reusing the one for service summary
    const result = await generateServiceSummary({
      driverNotes: `Reporte de lavado para vehículo patente ${plateNumber}: ${notes}`,
      photoDataUris,
    });

    // In a real app, you would create a "Wash" service record in the database,
    // associate it with the vehicle, washer, and save the notes and photo URLs.
    console.log('Wash completed for plate:', plateNumber);
    console.log('AI Summary:', result);
    
    // Revalidate the washer's page if they have a list of completed washes in the future
    revalidatePath(`/washer/${washerId}`);
    
    return {
      success: true,
      message: 'Reporte de lavado enviado exitosamente.',
      summary: result.summary,
      anomaliesDetected: result.anomaliesDetected,
    };

  } catch (error) {
    console.error('Error completing wash:', error);
    return {
      success: false,
      message: 'Hubo un error al procesar el reporte. Inténtalo de nuevo.',
      errors: { _form: 'Error del servidor al generar el resumen.' }
    };
  }
}
