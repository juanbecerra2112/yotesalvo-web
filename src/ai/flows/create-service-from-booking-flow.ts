'use server';
/**
 * @fileOverview An AI agent that creates a service expediente from a WooCommerce order.
 */

import { ai } from '@/ai/genkit';
import { z } from 'genkit';
import { collection, doc, query, where, getDocs, writeBatch, serverTimestamp } from 'firebase/firestore';
import { initializeFirebase } from '@/firebase/config';
import { format, parse } from 'date-fns';
import { es } from 'date-fns/locale';

// Simplified Zod schema for the incoming WooCommerce order data
const WCMetaDataSchema = z.object({
  key: z.string(),
  value: z.string(),
});

const WCLineItemSchema = z.object({
  name: z.string(),
  meta_data: z.array(WCMetaDataSchema),
});

const WCOrderSchema = z.object({
  id: z.number(),
  total: z.string(),
  billing: z.object({
    first_name: z.string(),
    last_name: z.string(),
    email: z.string(),
    phone: z.string(),
    rut: z.string().optional(), // Make sure this is being passed
    company: z.string().optional(),
  }),
  shipping: z.object({
    address_1: z.string().optional(),
  }).optional(),
  line_items: z.array(WCLineItemSchema),
});
export type WCOrderInput = z.infer<typeof WCOrderSchema>;

const CreateServiceOutputSchema = z.object({
  expedienteId: z.string(),
  mainServiceId: z.string(),
});
export type CreateServiceOutput = z.infer<typeof CreateServiceOutputSchema>;


export async function createServiceFromBooking(order: WCOrderInput): Promise<CreateServiceOutput> {
  return createServiceFromBookingFlow(order);
}

const createServiceFromBookingFlow = ai.defineFlow(
  {
    name: 'createServiceFromBookingFlow',
    inputSchema: WCOrderSchema,
    outputSchema: CreateServiceOutputSchema,
  },
  async (order) => {
    const { firestore } = initializeFirebase();
    if (!firestore) {
      throw new Error("Firestore is not initialized.");
    }
    
    const batch = writeBatch(firestore);
    const expedienteId = doc(collection(firestore, 'services')).id; // Generate a unique ID for the group
    let mainServiceId = '';

    // 1. Get or Create Client (Improved Logic)
    let clientId = '';
    const clientFullName = `${order.billing.first_name} ${order.billing.last_name}`.trim().toUpperCase();
    const clientRut = order.billing.rut?.toUpperCase() || '';
    const clientEmail = order.billing.email.toLowerCase();
    const clientsRef = collection(firestore, 'clients');

    if (clientRut) {
        const clientQuery = query(clientsRef, where("rut", "==", clientRut));
        const clientSnapshot = await getDocs(clientQuery);
        if (!clientSnapshot.empty) {
            clientId = clientSnapshot.docs[0].id;
            const clientRef = doc(clientsRef, clientId);
            batch.update(clientRef, {
                name: clientFullName,
                email: clientEmail,
                phone: order.billing.phone,
                company: order.billing.company?.toUpperCase() || ''
            });
        }
    }

    if (!clientId) {
        const newClientRef = doc(clientsRef);
        clientId = newClientRef.id;
        batch.set(newClientRef, {
            id: clientId,
            name: clientFullName,
            rut: clientRut,
            email: clientEmail,
            phone: order.billing.phone,
            company: order.billing.company?.toUpperCase() || ''
        });
    }

    // Process each line item
    for (const item of order.line_items) {
        const meta = new Map(item.meta_data.map(m => [m.key, m.value]));

        // 2. Find Vehicle
        let vehicleId = '';
        let vehicleNotes = '';
        const vehicleInfo = meta.get('Vehículo') || ''; // "Hiunday Santa Fe (Negro) | JVJR22"
        const plateMatch = vehicleInfo.match(/\| ([A-Z0-9]{6})$/);
        const plateNumber = plateMatch ? plateMatch[1] : null;

        if (plateNumber) {
            const vehiclesRef = collection(firestore, 'vehicles');
            const vehicleQuery = query(vehiclesRef, where("plateNumber", "==", plateNumber.toUpperCase()));
            const vehicleSnapshot = await getDocs(vehicleQuery);
            if (!vehicleSnapshot.empty) {
                vehicleId = vehicleSnapshot.docs[0].id;
            } else {
                vehicleNotes = `VEHÍCULO NO ENCONTRADO EN SISTEMA: ${vehicleInfo}. Debe ser creado manualmente.`;
            }
        } else {
            vehicleNotes = 'PATENTE NO ENCONTRADA EN RESERVA ONLINE.';
        }
        
        // 3. Find Service Type
        const serviceTypeName = meta.get('Servicio') || item.name;
        const serviceTypesRef = collection(firestore, 'serviceTypes');
        const stQuery = query(serviceTypesRef, where("name", "==", serviceTypeName.toUpperCase()));
        const stSnapshot = await getDocs(stQuery);
        const serviceTypeId = stSnapshot.empty ? null : stSnapshot.docs[0].id;
        const serviceType = stSnapshot.empty ? null : stSnapshot.docs[0].data();

        // 4. Create Service(s)
        const parseDate = (dateStr: string): Date | null => {
            try {
                // "2026-04-13 | 16:00"
                return parse(dateStr, 'yyyy-MM-dd | HH:mm', new Date());
            } catch {
                return null;
            }
        }
        
        const clientAddress = order.shipping?.address_1 || '';
        
        const sharedData = {
            expedienteId,
            clientId,
            vehicleId: vehicleId || null,
            serviceTypeId,
            status: 'SOLICITADO' as const,
            clientName: clientFullName,
            clientPhone: order.billing.phone,
            clientEmail: clientEmail,
            companyName: order.billing.company?.toUpperCase() || '',
            driverId: null,
            driverName: 'POR ASIGNAR',
            serviceTypeName: serviceTypeName.toUpperCase(),
            totalPrice: parseFloat(order.total) || 0, // Simplified: uses total order price
            valorColaborador: 0,
            contract: '',
            notes: [meta.get('Nota'), vehicleNotes].filter(Boolean).join(' | '),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
        };

        const idaStr = meta.get('Ida');
        const vueltaStr = meta.get('Vuelta');

        if (idaStr && vueltaStr) { // Create two services
            const idaDate = parseDate(idaStr);
            const vueltaDate = parseDate(vueltaStr);

            // "Ida" service
            const idaServiceRef = doc(collection(firestore, 'services'));
            if (!mainServiceId) mainServiceId = idaServiceRef.id;
            batch.set(idaServiceRef, {
                ...sharedData,
                id: idaServiceRef.id,
                prestacionIdentifier: `WC${order.id}-IDA`,
                scheduledStartTime: idaDate ? idaDate.toISOString() : serverTimestamp(),
                origin: `AEROPUERTO SCL`, // Hardcoded assumption
                destination: clientAddress || 'DIRECCIÓN NO ESPECIFICADA',
            });
            const idaLogRef = doc(collection(firestore, 'services', idaServiceRef.id, 'logs'));
            batch.set(idaLogRef, {
                serviceId: idaServiceRef.id,
                userId: 'SISTEMA_IA',
                userName: 'WooCommerce Bot',
                timestamp: serverTimestamp(),
                eventType: 'CREACION',
                description: `Agendamiento GÉNESIS desde reserva online WooCommerce (Pedido #${order.id}).`,
                attachments: [],
            });
            
            // "Vuelta" service
            const vueltaServiceRef = doc(collection(firestore, 'services'));
            batch.set(vueltaServiceRef, {
                ...sharedData,
                id: vueltaServiceRef.id,
                prestacionIdentifier: `WC${order.id}-VUELTA`,
                scheduledStartTime: vueltaDate ? vueltaDate.toISOString() : serverTimestamp(),
                origin: clientAddress || 'DIRECCIÓN NO ESPECIFICADA',
                destination: `AEROPUERTO SCL`,
            });
             const vueltaLogRef = doc(collection(firestore, 'services', vueltaServiceRef.id, 'logs'));
            batch.set(vueltaLogRef, {
                serviceId: vueltaServiceRef.id,
                userId: 'SISTEMA_IA',
                userName: 'WooCommerce Bot',
                timestamp: serverTimestamp(),
                eventType: 'CREACION',
                description: `Agendamiento GÉNESIS desde reserva online WooCommerce (Pedido #${order.id}).`,
                attachments: [],
            });

        } else { // Create one service
             const serviceRef = doc(collection(firestore, 'services'));
             if (!mainServiceId) mainServiceId = serviceRef.id;
             const serviceDate = idaStr ? parseDate(idaStr) : new Date();
             batch.set(serviceRef, {
                ...sharedData,
                id: serviceRef.id,
                prestacionIdentifier: `WC${order.id}`,
                scheduledStartTime: serviceDate ? serviceDate.toISOString() : serverTimestamp(),
                origin: 'N/A',
                destination: 'N/A',
             });
             const logRef = doc(collection(firestore, 'services', serviceRef.id, 'logs'));
             batch.set(logRef, {
                serviceId: serviceRef.id,
                userId: 'SISTEMA_IA',
                userName: 'WooCommerce Bot',
                timestamp: serverTimestamp(),
                eventType: 'CREACION',
                description: `Agendamiento GÉNESIS desde reserva online WooCommerce (Pedido #${order.id}).`,
                attachments: [],
            });
        }
    }

    await batch.commit();

    return { expedienteId, mainServiceId };
  }
);
