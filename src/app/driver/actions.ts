'use server';

import { generateServiceSummary } from '@/ai/flows/service-summary-generator-flow';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

const completeServiceSchema = z.object({
  serviceId: z.string(),
  driverId: z.string(),
  driverNotes: z.string().min(1, 'Las notas del conductor son requeridas.').transform(val => val.toUpperCase()),
  photos: z.array(z.instanceof(File)).refine(files => files.length > 0, 'Se requiere al menos una foto.'),
  clientSignature: z.string().optional(),
});

type FormState = {
  success: boolean;
  message: string;
  summary?: string;
  anomaliesDetected?: boolean;
  errors?: {
    driverNotes?: string[];
    photos?: string[];
    _form?: string;
  }
}

async function fileToDataUri(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  return `data:${file.type};base64,${buffer.toString('base64')}`;
}

export async function completeService(_prevState: FormState, formData: FormData): Promise<FormState> {
  const rawFormData = {
    serviceId: formData.get('serviceId'),
    driverId: formData.get('driverId'),
    driverNotes: formData.get('driverNotes'),
    photos: formData.getAll('photos').filter(p => p instanceof File && p.size > 0),
  };

  const validatedFields = completeServiceSchema.safeParse(rawFormData);
  
  if (!validatedFields.success) {
    return {
      success: false,
      message: 'Por favor corrige los errores del formulario.',
      errors: validatedFields.error.flatten().fieldErrors,
    };
  }
  
  const { driverNotes, photos, serviceId, driverId } = validatedFields.data;

  try {
    const photoDataUris = await Promise.all(photos.map(fileToDataUri));
    
    // Call the GenAI flow
    const result = await generateServiceSummary({
      driverNotes,
      photoDataUris,
    });

    // In a real app, you would update the service in your database with the notes,
    // photo URLs (after uploading them to storage), status, and AI summary.
    console.log('Service completed:', serviceId);
    console.log('AI Summary:', result);
    
    revalidatePath(`/driver/${driverId}`);
    revalidatePath(`/driver/${driverId}/service/${serviceId}`);
    revalidatePath('/admin');
    
    return {
      success: true,
      message: 'Servicio completado exitosamente.',
      summary: result.summary,
      anomaliesDetected: result.anomaliesDetected,
    };

  } catch (error) {
    console.error('Error completing service:', error);
    return {
      success: false,
      message: 'Hubo un error al procesar el servicio. Inténtalo de nuevo.',
      errors: { _form: 'Error del servidor al generar el resumen.' }
    };
  }
}
