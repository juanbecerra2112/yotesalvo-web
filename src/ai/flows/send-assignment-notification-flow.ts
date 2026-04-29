'use server';
/**
 * @fileOverview A flow to build and send an assignment notification email.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { getDoc, doc, collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { initializeFirebase } from '@/firebase/config';
import { sendEmail } from '@/services/email';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import type { Driver, NotificationSettings } from '@/lib/types';


const SendAssignmentNotificationInputSchema = z.object({
  serviceId: z.string().describe("The ID of the service to send a notification for."),
});
export type SendAssignmentNotificationInput = z.infer<typeof SendAssignmentNotificationInputSchema>;

const SendAssignmentNotificationOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
});
export type SendAssignmentNotificationOutput = z.infer<typeof SendAssignmentNotificationOutputSchema>;


export async function sendAssignmentNotification(input: SendAssignmentNotificationInput): Promise<SendAssignmentNotificationOutput> {
  return sendAssignmentNotificationFlow(input);
}


const sendAssignmentNotificationFlow = ai.defineFlow(
  {
    name: 'sendAssignmentNotificationFlow',
    inputSchema: SendAssignmentNotificationInputSchema,
    outputSchema: SendAssignmentNotificationOutputSchema,
  },
  async ({ serviceId }) => {
    console.log('📧 [EMAIL-DEBUG] Iniciando flujo para servicio ID:', serviceId);
    
    const { firestore } = initializeFirebase();
    if (!firestore) throw new Error("Firestore is not initialized.");

    try {
        // 1. Fetch Service and related data
        const serviceRef = doc(firestore, 'services', serviceId);
        const serviceSnap = await getDoc(serviceRef);
        if (!serviceSnap.exists()) {
            throw new Error(`Servicio con ID ${serviceId} no encontrado.`);
        }
        const service = serviceSnap.data();

        if (!service.driverId) {
            console.warn("⚠️ Notificación omitida: El servicio no tiene un colaborador asignado.");
            return { success: false, message: "Notificación omitida: no hay colaborador asignado." };
        }

        const driverRef = doc(firestore, 'drivers', service.driverId);
        const driverSnap = await getDoc(driverRef);
        if (!driverSnap.exists()) {
            throw new Error(`Colaborador con ID ${service.driverId} no encontrado.`);
        }
        const driver = driverSnap.data() as Driver;

        // --- START: CHECK NOTIFICATION PREFERENCES ---
        const settings = driver.notificationSettings as NotificationSettings | undefined;
        console.log('📧 [EMAIL-DEBUG] Preferencias crudas del colaborador obtenidas:', JSON.stringify(settings));
        
        const canSendEmail = settings?.preferencias?.asignacion?.email;
        console.log('📧 [EMAIL-DEBUG] ¿Tiene el correo activado para asignación?:', canSendEmail);

        if (!canSendEmail) {
            console.warn(`[EMAIL-DEBUG] Envío abortado por preferencias: El colaborador ${driver.name} tiene desactivadas las notificaciones por correo.`);
            // Intentar loguear la omisión (esto también podría fallar si no hay permisos)
            try {
              await addDoc(collection(firestore, 'services', serviceId, 'logs'), {
                  serviceId,
                  userId: 'SYSTEM',
                  userName: 'Sistema Automático',
                  timestamp: serverTimestamp(),
                  eventType: 'NOTIFICACION_OMITIDA',
                  description: `Se omitió el envío de correo de asignación a ${driver.email} porque las preferencias están desactivadas.`,
              });
            } catch (e) {
              console.error('📧 [EMAIL-DEBUG] No se pudo escribir log de omisión por falta de permisos.');
            }
            return { success: true, message: "Envío omitido por preferencias del usuario." };
        }
        // --- END: CHECK NOTIFICATION PREFERENCES ---
        
        // 2. Fetch Template
        const templateRef = doc(firestore, 'plantillas_notificaciones', 'asignacion');
        const templateSnap = await getDoc(templateRef);

        if (!templateSnap.exists()) {
            throw new Error("La plantilla de correo 'asignacion' no se encuentra en Firestore.");
        }
        const template = templateSnap.data();
        let subject = template.asunto || "Asignación de Servicio";
        let body = template.cuerpo || "Se le ha asignado un nuevo servicio.";

        // 3. Replace variables
        const scheduledDate = service.scheduledStartTime ? new Date(service.scheduledStartTime) : new Date();
        const replacements: Record<string, string> = {
            '{{conductor_nombre}}': driver.name || 'Colaborador',
            '{{prestacion}}': service.serviceTypeName || 'N/A',
            '{{fecha}}': format(scheduledDate, 'dd-MM-yyyy', { locale: es }),
            '{{hora}}': format(scheduledDate, 'HH:mm', { locale: es }),
            '{{origen}}': service.origin || 'N/A',
            '{{destino}}': service.destination || 'N/A',
            '{{vehiculo_marca}}': service.vehicleManufacturerName || '',
            '{{vehiculo_modelo}}': service.vehicleModelName || '',
            '{{vehiculo_patente}}': service.vehiclePlateNumber || 'N/A',
            '{{cliente_nombre}}': service.clientName || 'N/A',
        };

        for (const [key, value] of Object.entries(replacements)) {
            const regex = new RegExp(key.replace(/([\{\}])/g, '\\$1'), 'g');
            subject = subject.replace(regex, value);
            body = body.replace(regex, value);
        }

        const htmlBody = body.replace(/\n/g, '<br>');

        // 4. Get recipient email
        const recipientEmail = settings?.emailOperativo || driver.email;
        console.log('📧 [EMAIL-DEBUG] Email de destino resuelto:', recipientEmail);

        if (!recipientEmail) {
            throw new Error(`El colaborador ${driver.name} no tiene un email configurado.`);
        }
        
        // 5. Send Email
        console.log('📧 [EMAIL-DEBUG] Intentando disparar sendEmail ahora...');
        await sendEmail({
            to: recipientEmail,
            subject: subject,
            html: htmlBody
        });
        console.log('✅ [EMAIL-DEBUG] sendEmail ejecutado sin lanzar errores.');

        // 6. Log to Bitácora
        try {
          await addDoc(collection(firestore, 'services', serviceId, 'logs'), {
              serviceId,
              userId: 'SYSTEM',
              userName: 'Sistema Automático',
              timestamp: serverTimestamp(),
              eventType: 'NOTIFICACION_ASIGNACION',
              description: `Se envió correo de asignación a ${recipientEmail}.`,
          });
        } catch (e) {
          console.error('📧 [EMAIL-DEBUG] No se pudo escribir log de éxito por falta de permisos.');
        }

        return { success: true, message: `Correo de asignación enviado a ${recipientEmail}.` };

    } catch (error: any) {
      console.error('❌ [EMAIL-DEBUG] Fallo crítico:', error.message, error.stack);
      return { success: false, message: error.message };
    }
  }
);
