'use server';

import { initializeFirebase } from '@/firebase/config';
import { collection, query, where, getDocs, doc, getDoc, orderBy } from 'firebase/firestore';
import { format, addDays, startOfDay, endOfDay, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { sendEmail } from '@/services/email';
import type { Service, Driver } from '@/lib/types';

/**
 * Función central para generar y enviar las agendas de servicios a los conductores.
 * Diseñada para ser invocada por un proceso programado (CRON).
 */
export async function sendDailyAgendas() {
    console.log('📅 [CRON-AGENDA] Iniciando proceso de generación de agendas diarias...');
    const { firestore } = initializeFirebase();

    try {
        // 1. Definir rango: Mañana + 2 días (3 días en total)
        const now = new Date();
        const startRange = startOfDay(addDays(now, 1));
        const endRange = endOfDay(addDays(now, 3));

        console.log(`📅 [CRON-AGENDA] Buscando servicios entre ${format(startRange, 'dd/MM')} y ${format(endRange, 'dd/MM')}`);

        // 2. Consultar servicios asignados en el rango
        const servicesRef = collection(firestore, 'services');
        const q = query(
            servicesRef,
            where('status', '==', 'ASIGNADO'),
            where('scheduledStartTime', '>=', startRange.toISOString()),
            where('scheduledStartTime', '<=', endRange.toISOString()),
            orderBy('scheduledStartTime', 'asc')
        );

        const querySnapshot = await getDocs(q);
        const allServices = querySnapshot.docs.map(d => ({ id: d.id, ...d.data() } as Service));

        if (allServices.length === 0) {
            console.log('📅 [CRON-AGENDA] No se encontraron servicios asignados para el periodo. Proceso terminado.');
            return { success: true, message: 'No hay servicios para notificar.' };
        }

        // 3. Agrupar servicios por Conductor
        const servicesByDriver: Record<string, Service[]> = {};
        allServices.forEach(service => {
            if (service.driverId) {
                if (!servicesByDriver[service.driverId]) servicesByDriver[service.driverId] = [];
                servicesByDriver[service.driverId].push(service);
            }
        });

        // 4. Obtener plantilla de agenda
        const templateRef = doc(firestore, 'plantillas_notificaciones', 'agendaDiaria');
        const templateSnap = await getDoc(templateRef);
        
        const template = templateSnap.exists() ? templateSnap.data() : {
            asunto: "📅 Tu Agenda de servicios YOTESALVO.CL: Servicios para los próximos días",
            cuerpo: "Hola {{conductor_nombre}}, adjuntamos tu agenda de servicios confirmados:\n\n{{tabla_agenda}}\n\nPor favor revisa tu portal para más detalles."
        };

        const adminBcc = process.env.SMTP_USER || 'operaciones@yotesalvo.cl';

        // 5. Procesar cada conductor
        for (const [driverId, driverServices] of Object.entries(servicesByDriver)) {
            
            // --- NUEVA REGLA: VALIDACIÓN DE DATOS ---
            // Si por alguna razón el arreglo está vacío, se omite el envío para este conductor.
            if (!driverServices || driverServices.length === 0) {
                console.log(`📅 [CRON-AGENDA] Omisión silenciosa: El colaborador ${driverId} no tiene servicios en el arreglo.`);
                continue;
            }

            const driverRef = doc(firestore, 'drivers', driverId);
            const driverSnap = await getDoc(driverRef);
            
            if (!driverSnap.exists()) continue;
            const driverData = driverSnap.data() as Driver;

            // Verificar preferencia de email
            if (driverData.notificationSettings?.preferencias?.agendaDiaria?.email === false) {
                console.log(`📅 [CRON-AGENDA] Omisión: Conductor ${driverData.name} tiene desactivada la agenda por email.`);
                continue;
            }

            const recipientEmail = driverData.notificationSettings?.emailOperativo || driverData.email;
            if (!recipientEmail) continue;

            // 6. Construir Tabla HTML
            const tableHtml = generateAgendaTable(driverServices);

            // 7. Reemplazar variables
            let subject = template.asunto || "Agenda de Servicios";
            let body = template.cuerpo || "";

            const replacements: Record<string, string> = {
                '{{conductor_nombre}}': driverData.name || 'Colaborador',
                '{{tabla_agenda}}': tableHtml,
                '{{fecha_generacion}}': format(new Date(), "d 'de' MMMM", { locale: es }),
            };

            for (const [key, value] of Object.entries(replacements)) {
                const regex = new RegExp(key.replace(/([\{\}])/g, '\\$1'), 'g');
                subject = subject.replace(regex, value);
                body = body.replace(regex, value);
            }

            const htmlContent = body.replace(/\n/g, '<br>');

            // 8. Enviar Email
            await sendEmail({
                to: recipientEmail,
                subject: subject,
                html: `
                    <div style="font-family: sans-serif; color: #333; max-width: 800px; margin: 0 auto;">
                        ${htmlContent}
                        <br><br>
                        <hr style="border: 0; border-top: 1px solid #eee;">
                        <p style="font-size: 11px; color: #999;">Este es un mensaje automático generado por el sistema de operaciones de yotesalvo.cl</p>
                    </div>
                `,
                attachments: []
            });
            
            // Envío de copia para monitoreo
            await sendEmail({
                to: adminBcc,
                subject: `[MONITOREO-BCC] Agenda enviada a: ${driverData.name} (${recipientEmail})`,
                html: `<p>Copia de seguridad de agenda enviada.</p><br>${tableHtml}`
            });

            console.log(`✅ [CRON-AGENDA] Agenda enviada a ${driverData.name} (${recipientEmail})`);
        }

        return { success: true, message: 'Agendas procesadas y enviadas.' };

    } catch (error: any) {
        console.error('❌ [CRON-AGENDA] Error crítico en el proceso:', error.message, error.stack);
        return { success: false, message: error.message };
    }
}

/**
 * Genera la estructura de tabla HTML para los servicios.
 */
function generateAgendaTable(services: Service[]): string {
    const headerStyle = "background-color: #1a237e; color: #ffffff; padding: 10px; text-align: left; font-size: 12px; border: 1px solid #ddd;";
    const cellStyle = "padding: 8px; border: 1px solid #ddd; font-size: 11px;";

    let rows = '';
    services.forEach(s => {
        const date = parseISO(s.scheduledStartTime);
        const vehicle = `${s.vehiclePlateNumber || ''} - ${s.vehicleManufacturerName || ''} ${s.vehicleModelName || ''}`.trim();

        rows += `
            <tr>
                <td style="${cellStyle}">${format(date, 'dd/MM/yyyy')}</td>
                <td style="${cellStyle}">${format(date, 'HH:mm')}</td>
                <td style="${cellStyle}"><strong>${s.prestacionIdentifier || s.id.substring(0,7)}</strong></td>
                <td style="${cellStyle}">${s.clientName}</td>
                <td style="${cellStyle}">${s.serviceTypeName}</td>
                <td style="${cellStyle}">${vehicle}</td>
                <td style="${cellStyle}">${s.origin}</td>
                <td style="${cellStyle}">${s.destination}</td>
            </tr>
        `;
    });

    return `
        <table style="width: 100%; border-collapse: collapse; margin-top: 20px; font-family: sans-serif;">
            <thead>
                <tr>
                    <th style="${headerStyle}">Fecha</th>
                    <th style="${headerStyle}">Hora</th>
                    <th style="${headerStyle}">N° Expediente</th>
                    <th style="${headerStyle}">Cliente</th>
                    <th style="${headerStyle}">Servicio</th>
                    <th style="${headerStyle}">Vehículo</th>
                    <th style="${headerStyle}">Origen</th>
                    <th style="${headerStyle}">Destino</th>
                </tr>
            </thead>
            <tbody>
                ${rows}
            </tbody>
        </table>
    `;
}
