'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, orderBy, doc, updateDoc, where, getDocs, writeBatch, addDoc, serverTimestamp, getDoc } from 'firebase/firestore';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  startOfDay,
  endOfDay,
  isWithinInterval,
  format,
  parseISO,
} from 'date-fns';
import { es } from 'date-fns/locale';

import type {
  Service,
  Client,
  Driver,
  Vehicle,
  VehicleModel,
  VehicleManufacturer,
  ServiceType,
  Company,
  ServiceStatus,
  Notification,
} from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose
} from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  FileText,
  History,
  AlertTriangle,
  Loader2,
  UserCheck,
  ChevronDown,
  Mail,
  PlusCircle,
  MessageSquare,
  Phone,
  Plane,
  Trash2,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { Combobox } from '@/components/ui/combobox';
import { PlacesAutocomplete } from '@/components/ui/places-autocomplete';
import { Checkbox } from '@/components/ui/checkbox';
import { AddressMapTooltip } from './components/address-map-tooltip';
import AnularServicioDialog from '@/components/ui/anular-servicio-dialog';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { sendEmail } from '@/services/email';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { sendAssignmentEmail } from '@/ai/flows/send-assignment-email-flow';


// +++ CONSTANTS +++
const CONVENIO_PLANTS = [
    { name: 'TÜV RHEINLAND - QUILICURA', address: 'Av. Cañaveral 500, Quilicura', coords: { lat: -33.3533, lng: -70.7225 } },
    { name: 'TÜV RHEINLAND - LA PINTANA', address: 'Av. Gabriela 03470, La Pintana', coords: { lat: -33.5855, lng: -70.6108 } },
    { name: 'TÜV RHEINLAND - SAN JOAQUIN', address: 'Av. Salesianos 143, San Joaquín', coords: { lat: -33.4862, lng: -70.6305 } },
    { name: 'TÜV RHEINLAND - HUECHURABA', address: 'Av. Sta. Clara 523, Huechuraba', coords: { lat: -33.3768, lng: -70.6659 } },
    { name: 'TÜV RHEINLAND - LA FLORIDA', address: 'Av. Vicuña Mackenna 7955, La Florida', coords: { lat: -33.5358, lng: -70.5898 } },
    { name: 'TÜV RHEINLAND - RECOLETA', address: 'Av. Einstein 1010, Recoleta', coords: { lat: -33.3986, lng: -70.6385 } },
    { name: 'TÜV RHEINLAND - PUDAHUEL', address: 'Av. Américo Vespucio 1393, Pudahuel', coords: { lat: -33.4475, lng: -70.7412 } },
    { name: 'SAN DÁMASO - MAIPU', address: 'Cmo. a Melipilla 17600, Maipú', coords: { lat: -33.5245, lng: -70.7937 } },
    { name: 'UVT - LA REINA', address: 'Av. Alcalde Fernando Castillo Velasco 8712, La Reina', coords: { lat: -33.4478, lng: -70.5408 } },
    { name: 'UVT - LA FLORIDA', address: 'Av. La Florida 11573, La Florida', coords: { lat: -33.5658, lng: -70.5794 } },
    { name: 'UVT - MAIPU', address: 'Caletera, Av. Américo Vespucio 2562, Maipú', coords: { lat: -33.5042, lng: -70.7601 } }
];

const quickFilterGroups = {
    'Aeropuerto': ["CONDUCTOR AEROPUERTO (IDA)", "CONDUCTOR AEROPUERTO (VUELTA)"],
    'Revisión Técnica': ["CONDUCTOR REVISION TECNICA"],
    'Taxis': ["TAXI SOS (IDA)", "TAXI SOS (VUELTA)", "TAXI GRUA", "TAXI AEROPUERTO (IDA)", "TAXI AEROPUERTO (VUELTA)", "SERVICIO YOTESALVO"],
};

// --- HELPER FUNCTIONS ---
async function getCoordinates(address: string): Promise<{ lat: number; lng: number } | null> {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey) return null;
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}, Chile&key=${apiKey}`;
    try {
        const response = await fetch(url);
        const data = await response.json();
        if (data.status === 'OK' && data.results[0]) {
            return data.results[0].geometry.location;
        }
        return null;
    } catch (error) {
        return null;
    }
}

function haversineDistance(coords1: { lat: number; lng: number }, coords2: { lat: number; lng: number }): number {
    const R = 6371; 
    const dLat = (coords2.lat - coords1.lat) * (Math.PI / 180);
    const dLon = (coords2.lng - coords1.lng) * (Math.PI / 180);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(coords1.lat * (Math.PI / 180)) * Math.cos(coords2.lat * (Math.PI / 180)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c; 
}

type RawService = Omit<
  Service,
  'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'
> & {
  id: string;
  clientId: string;
  driverId: string;
  vehicleId: string;
  companyName?: string;
  destination?: string;
  totalPrice?: number;
  valorColaborador?: number;
  notes?: string;
};

type FullVehicle = Vehicle & {
  model: VehicleModel & { manufacturer: VehicleManufacturer };
};

type FullService = RawService & {
    client: Client;
    driver: Driver | undefined;
    vehicle: FullVehicle;
    serviceType: ServiceType;
    emailNotified?: boolean;
    whatsAppNotified?: boolean;
};

const serviceStatuses: ServiceStatus[] = [
  'POR ASIGNAR', 'ASIGNADO', 'EN CURSO', 'FINALIZADO', 'FALLIDO',
  'ANULADO', 'CERRADO', 'PENDIENTE REVISION', 'SOLICITADO', 'SOLICITADU'
];

async function notifyDriver(
    firestore: any,
    service: FullService,
    driver: Driver,
    templateId: 'asignacion' | 'desasignacion' | 'finalizacion',
    user: any
): Promise<{ success: boolean; message: string }> {
    const settings = driver.notificationSettings;
    const preference = settings?.preferencias?.[templateId]?.email;

    if (!preference) {
        return { success: true, message: "Envío omitido por preferencias del usuario." };
    }

    try {
        const templateRef = doc(firestore, 'plantillas_notificaciones', templateId);
        const templateSnap = await getDoc(templateRef);
        if (!templateSnap.exists()) throw new Error(`La plantilla '${templateId}' no existe.`);

        const template = templateSnap.data();
        let subject = template.asunto || "Notificación de Servicio";
        let body = template.cuerpo || "Detalle del servicio.";

        const scheduledDate = service.scheduledStartTime ? new Date(service.scheduledStartTime) : new Date();
        const replacements: Record<string, string> = {
            '{{conductor_nombre}}': driver.name || 'Colaborador',
            '{{prestacion}}': service.serviceType?.name || 'N/A',
            '{{fecha}}': format(scheduledDate, 'dd-MM-yyyy', { locale: es }),
            '{{hora}}': format(scheduledDate, 'HH:mm', { locale: es }),
            '{{origen}}': service.origin || 'N/A',
            '{{destino}}': service.destination || 'N/A',
            '{{vehiculo_marca}}': service.vehicle?.model?.manufacturer?.name || '',
            '{{vehiculo_modelo}}': service.vehicle?.model?.name || '',
            '{{vehiculo_patente}}': service.vehicle?.plateNumber || 'N/A',
            '{{cliente_nombre}}': service.client?.name || 'N/A',
            '{{cliente_telefono}}': service.client?.phone || 'N/A',
            '{{cliente_email}}': service.client?.email || 'N/A',
            '{{cliente_id}}': service.prestacionIdentifier || service.id || 'N/A',
            '{{driver_id}}': driver.id,
        };

        for (const [key, value] of Object.entries(replacements)) {
            const regex = new RegExp(key.replace(/([\{\}])/g, '\\$1'), 'g');
            subject = subject.replace(regex, value);
            body = body.replace(regex, value);
        }

        const htmlBody = body.replace(/\n/g, '<br>');
        const recipientEmail = settings?.emailOperativo || driver.email;

        if (!recipientEmail) throw new Error("No hay email de destino.");

        await sendEmail({ to: recipientEmail, subject, html: htmlBody });

        await addDoc(collection(firestore, 'services', service.id, 'logs'), {
            serviceId: service.id,
            userId: user?.uid || 'SYSTEM',
            userName: user?.displayName || 'Sistema',
            timestamp: serverTimestamp(),
            eventType: `NOTIFICACION_${templateId.toUpperCase()}`,
            description: `Se envió correo de ${templateId} a ${recipientEmail}.`,
        });

        return { success: true, message: `Correo de ${templateId} enviado.` };
    } catch (e: any) {
        return { success: false, message: e.message };
    }
}

// --- STANDALONE DIALOG COMPONENTS ---

function AssignDriverDialog({
    isOpen,
    setIsOpen,
    service,
    drivers,
  }: {
    isOpen: boolean;
    setIsOpen: (open: boolean) => void;
    service: FullService | null;
    drivers: Driver[];
  }) {
      const firestore = useFirestore();
      const { toast } = useToast();
      const { user } = useUser();
      const [selectedDriverId, setSelectedDriverId] = useState<string>('');
      const [isSubmitting, setIsSubmitting] = useState(false);
      const isMounted = useRef(true);

      useEffect(() => {
        isMounted.current = true;
        return () => { isMounted.current = false; };
      }, []);
  
      useEffect(() => {
          if (service) {
              setSelectedDriverId(service.driverId || '');
          }
      }, [service]);
      
      const driverOptions = useMemo(() => [...drivers].filter(d => d.isActive !== false).sort((a,b) => (`${a.name || ''} ${a.lastName1 || ''}`.trim()).localeCompare((`${b.name || ''} ${b.lastName1 || ''}`.trim()), 'es', { sensitivity: 'base' })).map(d => ({ value: d.id, label: `${d.name || ''} ${d.lastName1 || ''}`.trim() })), [drivers]);
  
      const handleSave = async () => {
          if (!service || !firestore) return;
          
          const originalDriverId = service.driverId || null;
          const newDriverId = selectedDriverId || null;
  
          setIsSubmitting(true);
          const serviceRef = doc(firestore, 'services', service.id);
          const selectedDriver = drivers.find(d => d.id === selectedDriverId);
          
          const dataToUpdate: any = {
              driverId: selectedDriverId || null,
              driverName: selectedDriver ? `${selectedDriver.name} ${selectedDriver.lastName1 || ''}`.trim() : 'POR ASIGNAR',
          };

          if (service.status === 'POR ASIGNAR' && selectedDriverId) {
              dataToUpdate.status = 'ASIGNADO';
          }

          updateDoc(serviceRef, dataToUpdate)
            .then(async () => {
              if (newDriverId !== originalDriverId && selectedDriver) {
                  await notifyDriver(firestore, service, selectedDriver, 'asignacion', user);
                  if (originalDriverId) {
                      const oldDriver = drivers.find(d => d.id === originalDriverId);
                      if (oldDriver) await notifyDriver(firestore, service, oldDriver, 'desasignacion', user);
                  }
              }
              if (isMounted.current) {
                toast({ title: "Asignación Exitosa" });
                setIsOpen(false);
                setIsSubmitting(false);
              }
            })
            .catch(async (error) => {
              if (isMounted.current) {
                const permissionError = new FirestorePermissionError({
                    path: serviceRef.path,
                    operation: 'update',
                    requestResourceData: dataToUpdate,
                });
                errorEmitter.emit('permission-error', permissionError);
                setIsSubmitting(false);
              }
            });
      };
  
      if (!service) return null;
  
      return (
          <Dialog open={isOpen} onOpenChange={setIsOpen}>
              <DialogContent className="max-w-md">
                  <DialogHeader>
                      <DialogTitle>Asignar Colaborador</DialogTitle>
                      <DialogDescription>
                          Servicio: {service.serviceType.name} para {service.client.name}
                      </DialogDescription>
                  </DialogHeader>
                  <div className="py-4">
                      <Label>Colaborador</Label>
                      <Combobox
                          options={driverOptions}
                          value={selectedDriverId}
                          onChange={setSelectedDriverId}
                          placeholder="-- Seleccionar Colaborador --"
                          searchPlaceholder="Buscar colaborador..."
                      />
                  </div>
                  <DialogFooter>
                      <DialogClose asChild><Button type="button" variant="outline">Cancelar</Button></DialogClose>
                      <Button onClick={handleSave} disabled={isSubmitting}>
                          {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                          Guardar Asignación
                      </Button>
                  </DialogFooter>
              </DialogContent>
          </Dialog>
      );
  }

const editServiceSchema = z.object({
  status: z.enum(serviceStatuses),
  serviceTypeId: z.string().min(1, 'La prestación es requerida.'),
  prestacionIdentifier: z.string().optional(),
  clientId: z.string().min(1, 'El cliente es requerido.'),
  clientRut: z.string().optional(),
  clientPhone: z.string().optional(),
  clientEmail: z.string().email('Email no válido').optional().or(z.literal('')),
  driverId: z.string().optional(),
  flightNumber: z.string().optional(),
  origin: z.string().optional(),
  destination: z.string().optional(),
  scheduledDate: z.date({
    required_error: "Debes proporcionar una fecha válida de inicio.",
    invalid_type_error: "La fecha proporcionada no es válida.",
  }),
  scheduledTime: z.string(),
  totalPrice: z.coerce.number().optional(),
  valorColaborador: z.coerce.number().optional(),
  notes: z.string().optional(),
});
type EditServiceFormData = z.infer<typeof editServiceSchema>;

function EditServiceDialog({
  isOpen,
  setIsOpen,
  service,
  clients,
  drivers,
  serviceTypes,
}: {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  service: FullService | null;
  clients: Client[];
  drivers: Driver[];
  serviceTypes: ServiceType[];
}) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { user } = useUser();
    const isMounted = useRef(true);

    const { register, handleSubmit, control, reset, watch, getValues, setValue, formState: { isSubmitting, errors } } = useForm<EditServiceFormData>({
        resolver: zodResolver(editServiceSchema),
    });

    const [isSuggesting, setIsSuggesting] = useState(false);
    const [suggestion, setSuggestion] = useState<{ name: string; address: string; distance: number } | null>(null);

    useEffect(() => {
        isMounted.current = true;
        return () => { isMounted.current = false; };
    }, []);

    const clientOptions = useMemo(() => [...clients].sort((a,b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })).map(c => ({ value: c.id, label: c.name })), [clients]);
    const driverOptions = useMemo(() => [...drivers].filter(d => d.isActive !== false).sort((a,b) => (`${a.name || ''} ${a.lastName1 || ''}`.trim()).localeCompare((`${b.name || ''} ${b.lastName1 || ''}`.trim()), 'es', { sensitivity: 'base' })).map(d => ({ value: d.id, label: `${d.name || ''} ${d.lastName1 || ''}`.trim() })), [drivers]);
    const serviceTypeOptions = useMemo(() => [...serviceTypes].sort((a,b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })).map(st => ({ value: st.id, label: st.name })), [serviceTypes]);

    const watchedClientId = watch('clientId');
    const selectedClient = useMemo(() => {
        if (!watchedClientId || !clients) return null;
        return clients.find(c => c.id === watchedClientId);
    }, [watchedClientId, clients]);

    const watchedServiceTypeId = watch('serviceTypeId');
    const serviceTypeName = useMemo(() => serviceTypes?.find(st => st.id === watchedServiceTypeId)?.name || '', [watchedServiceTypeId, serviceTypes]);
    const isAirportService = (serviceTypeName || '').toUpperCase().includes('AEROPUERTO');
    const isRTService = (serviceTypeName || '').toUpperCase().includes('REVISIÓN TÉCNICA');


    useEffect(() => {
        if (service) {
            let serviceDate: Date;
            if (service.scheduledStartTime && typeof (service.scheduledStartTime as any).toDate === 'function') {
                serviceDate = (service.scheduledStartTime as any).toDate();
            } else if (typeof service.scheduledStartTime === 'string') {
                serviceDate = parseISO(service.scheduledStartTime);
            } else {
                serviceDate = new Date();
            }
            if (isNaN(serviceDate.getTime())) serviceDate = new Date();
            
            reset({
                status: service.status,
                serviceTypeId: service.serviceTypeId,
                prestacionIdentifier: service.prestacionIdentifier || '',
                clientId: service.clientId,
                clientRut: service.client.rut || '',
                clientPhone: service.client.phone || '',
                clientEmail: service.client.email || '',
                driverId: service.driverId || '',
                flightNumber: service.flightNumber || '',
                origin: service.origin,
                destination: service.destination || '',
                scheduledDate: serviceDate,
                scheduledTime: format(serviceDate, 'HH:mm'),
                totalPrice: service.totalPrice || 0,
                valorColaborador: service.valorColaborador || 0,
                notes: service.notes || '',
            });
        }
    }, [service, reset]);
    
    const handleSuggestPrt = async () => {
        if (!isRTService) return;
        setIsSuggesting(true);
        setSuggestion(null);
        const originAddress = getValues('origin');
        if (!originAddress) {
            toast({ variant: 'destructive', title: 'Falta Origen', description: 'Por favor, ingresa una dirección de origen.' });
            setIsSuggesting(false);
            return;
        }

        const originCoords = await getCoordinates(originAddress);
        if (!originCoords) {
            toast({ variant: 'destructive', title: 'Error de Geocodificación', description: 'No se pudo encontrar la dirección de origen.' });
            setIsSuggesting(false);
            return;
        }

        let closestPlant: { name: string; address: string; distance: number } | null = null;
        for (const plant of CONVENIO_PLANTS) {
            const distance = haversineDistance(originCoords, plant.coords);
            if (!closestPlant || distance < closestPlant.distance) {
                closestPlant = { ...plant, distance };
            }
        }
        if (isMounted.current) {
            setSuggestion(closestPlant);
            setIsSuggesting(false);
        }
    };

    const onSubmit = async (data: EditServiceFormData) => {
        if (!service || !firestore) return;
    
        try {
            const batch = writeBatch(firestore);
            const serviceRef = doc(firestore, 'services', service.id);
    
            const originalDriverId = service.driverId || null;
            const newDriverId = data.driverId || null;
            const originalStatus = service.status;
            const newStatus = data.status;

            const { scheduledDate, scheduledTime, clientRut, clientPhone, clientEmail, ...restOfData } = data;
            let finalDate = new Date(scheduledDate);
            const [hours, minutes] = scheduledTime.split(':');
            finalDate.setHours(parseInt(hours, 10));
            finalDate.setMinutes(parseInt(minutes, 10));
            const scheduledStartTimeISO = finalDate.toISOString();
    
            const newClient = clients.find(c => c.id === data.clientId);
            const newDriver = drivers.find(d => d.id === data.driverId);
            const newServiceType = serviceTypes.find(st => st.id === data.serviceTypeId);
    
            const dataToUpdate: any = {
                ...restOfData,
                driverId: data.driverId || null,
                scheduledStartTime: scheduledStartTimeISO,
                clientName: newClient?.name.toUpperCase() || '',
                companyName: newClient?.company || '',
                driverName: newDriver ? `${newDriver.name} ${newDriver.lastName1 || ''}`.trim() : 'POR ASIGNAR',
                serviceTypeName: newServiceType?.name || '',
                clientPhone: clientPhone || '',
                clientEmail: data.clientEmail.toLowerCase() || '',
                updatedAt: new Date().toISOString(),
            };
    
            if (isAirportService) dataToUpdate.flightNumber = data.flightNumber || null;
    
            batch.update(serviceRef, dataToUpdate);
            
            if (newClient) {
                const clientUpdates: any = {};
                if (clientRut) clientUpdates.rut = clientRut.toUpperCase();
                if (clientPhone) clientUpdates.phone = clientPhone;
                if (clientEmail) clientUpdates.email = clientEmail.toLowerCase();
                if (Object.keys(clientUpdates).length > 0) {
                    batch.update(doc(firestore, 'clients', data.clientId), clientUpdates);
                }
            }
    
            await batch.commit();

            if (newDriverId !== originalDriverId && newDriver) {
                await notifyDriver(firestore, { ...service, ...dataToUpdate } as FullService, newDriver, 'asignacion', user);
                if (originalDriverId) {
                    const oldDriver = drivers.find(d => d.id === originalDriverId);
                    if (oldDriver) await notifyDriver(firestore, { ...service, ...dataToUpdate } as FullService, oldDriver, 'desasignacion', user);
                }
            }

            if (newStatus === 'FINALIZADO' && originalStatus !== 'FINALIZADO' && newDriver) {
                await notifyDriver(firestore, { ...service, ...dataToUpdate } as FullService, newDriver, 'finalizacion', user);
            }
    
            if (isMounted.current) {
                toast({ title: "Servicio Actualizado" });
                setIsOpen(false);
            }
        } catch (error: any) {
            if (isMounted.current) {
                toast({ variant: 'destructive', title: "Error", description: error.message });
            }
        }
    };
    
    if (!service) return null;

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen} modal={false}>
            <DialogContent 
                className="max-w-3xl"
                onPointerDownOutside={(e) => {
                    const target = e.target as HTMLElement;
                    if (target.closest('.pac-container')) e.preventDefault();
                }}
            >
                <DialogHeader>
                    <DialogTitle>Editar Servicio</DialogTitle>
                    <DialogDescription>ID: {service.id}</DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit(onSubmit)}>
                    <ScrollArea className="max-h-[70vh] p-1">
                        <div className="space-y-6 p-4">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="space-y-2">
                                    <Label>Estado</Label>
                                    <Controller name="status" control={control} render={({ field }) => (
                                        <Select onValueChange={field.onChange} value={field.value}>
                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                {serviceStatuses.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                    )} />
                                </div>
                                <div className="space-y-2">
                                    <Label>Prestación</Label>
                                    <Controller
                                        name="serviceTypeId"
                                        control={control}
                                        render={({ field }) => (
                                            <Combobox
                                                options={serviceTypeOptions}
                                                value={field.value}
                                                onChange={field.onChange}
                                                placeholder="Seleccionar prestación..."
                                                searchPlaceholder="Buscar prestación..."
                                            />
                                        )}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label>ID Prestación Cliente</Label>
                                    <Input {...register('prestacionIdentifier')} />
                                </div>
                            </div>
                             {isAirportService && <div className="space-y-2"><Label>Número de Vuelo</Label><Input {...register('flightNumber')} /></div>}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label>Cliente</Label>
                                    <Controller
                                        name="clientId"
                                        control={control}
                                        render={({ field }) => (
                                            <Combobox
                                                options={clientOptions}
                                                value={field.value}
                                                onChange={field.onChange}
                                                placeholder="Seleccionar cliente..."
                                                searchPlaceholder="Buscar cliente..."
                                            />
                                        )}
                                    />
                                </div>
                                <div className="space-y-2"><Label>Empresa</Label><Input value={selectedClient?.company || ''} readOnly className="bg-muted/50" /></div>
                                <div className="space-y-2">
                                    <Label>RUT Cliente</Label>
                                     <Input {...register('clientRut')} defaultValue={selectedClient?.rut} readOnly={!!selectedClient?.rut} className={cn(!!selectedClient?.rut && "bg-muted/50")} />
                                </div>
                                 <div className="space-y-2"><Label>Teléfono Cliente</Label><Input {...register('clientPhone')} /></div>
                                <div className="space-y-2 md:col-span-2">
                                    <Label>Email Cliente</Label>
                                    <Input type="email" {...register('clientEmail')} className="normal-case"/>
                                </div>
                                <div className="space-y-2">
                                    <Label>Colaborador</Label>
                                    <Controller
                                        name="driverId"
                                        control={control}
                                        render={({ field }) => (
                                            <Combobox
                                                options={driverOptions}
                                                value={field.value}
                                                onChange={field.onChange}
                                                placeholder="-- Por Asignar --"
                                                searchPlaceholder="Buscar colaborador..."
                                            />
                                        )}
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                               <div className="space-y-2">
                                    <Label>Fecha</Label>
                                    <Controller
                                        name="scheduledDate"
                                        control={control}
                                        render={({ field }) => {
                                            const dateValue = field.value ? format(new Date(field.value), 'yyyy-MM-dd') : '';
                                            return <Input type="date" value={dateValue} onChange={(e) => { const date = e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined; field.onChange(date); }} />;
                                        }}
                                    />
                                </div>
                                 <div className="space-y-2"><Label>Hora</Label><Input type="time" {...register('scheduledTime')} /></div>
                            </div>
                             {isRTService && (
                                <div className="space-y-4 rounded-lg border p-4">
                                    <Button type="button" onClick={handleSuggestPrt} disabled={isSuggesting}>{isSuggesting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}Sugerir PRT más cercana</Button>
                                    {suggestion && (
                                        <Alert><Sparkles className="h-4 w-4" /><AlertTitle>Sugerencia</AlertTitle><AlertDescription>La planta más cercana es <strong>{suggestion.name}</strong> a {suggestion.distance.toFixed(1)} km.<p className="text-xs text-muted-foreground">{suggestion.address}</p><Button size="sm" variant="link" type="button" className="p-0 h-auto" onClick={() => setValue('destination', `${suggestion.address} - ${suggestion.name}`, { shouldDirty: true })}>Usar esta dirección como destino</Button></AlertDescription></Alert>
                                    )}
                                </div>
                            )}
                             <div className="space-y-2"><Label>Origen</Label><Controller name="origin" control={control} render={({ field }) => <PlacesAutocomplete value={field.value || ''} onChange={field.onChange} placeholder="Origen..." />} /></div>
                             <div className="space-y-2"><Label>Destino</Label><Controller name="destination" control={control} render={({ field }) => <PlacesAutocomplete value={field.value || ''} onChange={field.onChange} placeholder="Destino..." />} /></div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                               <div className="space-y-2"><Label>Valor Cliente (Neto)</Label><Input type="number" {...register('totalPrice')} /></div>
                                 <div className="space-y-2"><Label>Valor Colaborador</Label><Input type="number" {...register('valorColaborador')} /></div>
                            </div>
                            <div className="space-y-2"><Label>Notas</Label><Textarea {...register('notes')} /></div>
                        </div>
                    </ScrollArea>
                    <DialogFooter className="pt-4 pr-4">
                        <DialogClose asChild><Button type="button" variant="outline">Cancelar</Button></DialogClose>
                        <Button type="submit" disabled={isSubmitting}>{isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar Cambios</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}

// --- MAIN PAGE COMPONENT ---

export default function MonitorPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  const [dateFrom, setDateFrom] = useState<Date | undefined>(new Date());
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
  const [selectedServiceTypes, setSelectedServiceTypes] = useState<string[]>([]);
  const [selectedDrivers, setSelectedDrivers] = useState<string[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(100);

  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<FullService | null>(null);
  const [isAssignDriverDialogOpen, setIsAssignDriverDialogOpen] = useState(false);
  const [isBulkAssignDialogOpen, setIsBulkAssignDialogOpen] = useState(false);
  const [isAnularDialogOpen, setIsAnularDialogOpen] = useState(false);
  const [serviceToAnular, setServiceToAnular] = useState<FullService | null>(null);
  const [selectedForBulkAction, setSelectedForBulkAction] = useState<string[]>([]);
  const [isBulkMode, setIsBulkMode] = useState(false);

  // Protected data queries using provided hooks
  const adminRoleRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'roles_admin', user.uid) : null, [firestore, user]);
  const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
  const isAdmin = !!adminRole;

  const servicesQuery = useMemoFirebase(() => {
    if (!firestore || !isAdmin) return null;
    return query(collection(firestore, 'services'), orderBy('scheduledStartTime'));
  }, [firestore, isAdmin]);
  
  const { data: rawServices, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);

  const clientsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'clients') : null, [firestore, isAdmin]);
  const driversQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'drivers') : null, [firestore, isAdmin]);
  const vehiclesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicles') : null, [firestore, isAdmin]);
  const modelsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleModels') : null, [firestore, isAdmin]);
  const manufacturersQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, isAdmin]);
  const serviceTypesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'serviceTypes') : null, [firestore, isAdmin]);
  const companiesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'companies') : null, [firestore, isAdmin]);
  const notificationsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'notifications') : null, [firestore, isAdmin]);

  const { data: clients } = useCollection<Client>(clientsQuery);
  const { data: drivers } = useCollection<Driver>(driversQuery);
  const { data: vehicles } = useCollection<any>(vehiclesQuery);
  const { data: models } = useCollection<any>(modelsQuery);
  const { data: manufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
  const { data: serviceTypes } = useCollection<ServiceType>(serviceTypesQuery);
  const { data: companies } = useCollection<Company>(companiesQuery);
  const { data: notifications } = useCollection<Notification>(notificationsQuery);

  const isLoading = isLoadingRole || isLoadingServices;

  // Performance Optimization: Robust Mapping
  const processedServices = useMemo(() => {
    if (!rawServices || !clients || !vehicles || !serviceTypes || !models || !manufacturers) return [];
    
    const clientMap = new Map(clients.map(c => [c.id, c]));
    const driverMap = new Map(drivers?.map(d => [d.id, d]) || []);
    const serviceTypeMap = new Map(serviceTypes.map(st => [st.id, st]));
    const modelMap = new Map(models.map(m => [m.id, m]));
    const manufacturerMap = new Map(manufacturers.map(m => [m.id, m]));
    
    const emailSet = new Set(notifications?.filter(n => n.type === 'DriverAssigned').map(n => n.serviceId) || []);
    const whatsAppSet = new Set(notifications?.filter(n => n.type === 'DriverAssignedWhatsApp').map(n => n.serviceId) || []);

    return rawServices.map(s => {
        const client = clientMap.get(s.clientId);
        const driver = driverMap.get(s.driverId);
        const serviceType = serviceTypeMap.get(s.serviceTypeId);
        const vehicleRaw = vehicles.find((v: any) => v.id === s.vehicleId);
        const model = vehicleRaw ? modelMap.get(vehicleRaw.modelId) : undefined;
        const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;

        if (!client || !serviceType || !vehicleRaw || !model || !manufacturer) return null;

        return {
            ...s,
            client,
            driver,
            serviceType,
            vehicle: { ...vehicleRaw, model: { ...model, manufacturer } },
            emailNotified: emailSet.has(s.id),
            whatsAppNotified: whatsAppSet.has(s.id)
        } as FullService;
    }).filter((s): s is FullService => s !== null);
  }, [rawServices, clients, drivers, vehicles, serviceTypes, models, manufacturers, notifications]);

  const filteredAndSortedServices = useMemo(() => {
    if (!processedServices || !dateFrom) return [];
    const now = new Date();
    const today = startOfDay(now);
    const filterStart = startOfDay(dateFrom);
    const filterEnd = dateTo ? endOfDay(dateTo) : undefined;
    const terminalStatuses = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

    const filteredList = processedServices.filter(service => {
        if (!service.scheduledStartTime) return false;
        const serviceDate = parseISO(service.scheduledStartTime);
        if (isNaN(serviceDate.getTime())) return false;
        if (!isWithinInterval(serviceDate, { start: filterStart, end: filterEnd || new Date(8640000000000000) })) return false;

        if (selectedCompanies.length > 0) {
            const coName = (service.companyName || service.client.company || '').toUpperCase();
            const coId = companies?.find(c => c.name.toUpperCase() === coName)?.id;
            if (!coId || !selectedCompanies.includes(coId)) return false;
        }
        if (selectedServiceTypes.length > 0 && !selectedServiceTypes.includes(service.serviceTypeId)) return false;
        if (selectedDrivers.length > 0) {
            const matches = (selectedDrivers.includes('unassigned') && !service.driverId) || (service.driverId && selectedDrivers.includes(service.driverId));
            if (!matches) return false;
        }
        if (selectedStatuses.length > 0 && !selectedStatuses.includes(service.status)) return false;
        if (searchTerm) {
            const lower = searchTerm.toLowerCase();
            const text = [service.client.name, service.companyName, service.prestacionIdentifier, service.serviceType.name, service.vehicle.plateNumber].join(' ').toLowerCase();
            if(!text.includes(lower)) return false;
        }
        return true;
    });

    return filteredList.sort((a, b) => {
        const dateA = parseISO(a.scheduledStartTime);
        const dateB = parseISO(b.scheduledStartTime);
        const terminalA = terminalStatuses.includes(a.status);
        const terminalB = terminalStatuses.includes(b.status);
        const overdueA = dateA < today && !terminalA;
        const overdueB = dateB < today && !terminalB;

        if (overdueA && !overdueB) return -1;
        if (!overdueA && overdueB) return 1;
        return dateA.getTime() - dateB.getTime();
    });
  }, [processedServices, dateFrom, dateTo, selectedCompanies, selectedServiceTypes, selectedDrivers, selectedStatuses, searchTerm, companies]);

  const paginatedServices = useMemo(() => {
      const start = (currentPage - 1) * rowsPerPage;
      return filteredAndSortedServices.slice(start, start + rowsPerPage);
  }, [filteredAndSortedServices, currentPage, rowsPerPage]);

  const servicesByDay = useMemo(() => {
    const grouped = new Map<string, FullService[]>();
    paginatedServices.forEach(s => {
        const key = format(parseISO(s.scheduledStartTime), 'yyyy-MM-dd');
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key)!.push(s);
    });
    return Array.from(grouped.entries());
  }, [paginatedServices]);

  const handleClearFilters = () => {
      setDateFrom(new Date()); setDateTo(undefined); setSearchTerm('');
      setSelectedCompanies([]); setSelectedServiceTypes([]); setSelectedDrivers([]); setSelectedStatuses([]);
      setCurrentPage(1);
  };
  
  const handleMultiSelectChange = (setter: any) => (id: string, checked: boolean) => {
    setter((prev: string[]) => checked ? [...prev, id] : prev.filter(i => i !== id));
    setCurrentPage(1);
  };

  const getRowHighlight = (service: FullService) => {
    const now = new Date();
    const serviceDate = parseISO(service.scheduledStartTime);
    const terminal = ['FINALIZADO', 'CERRADO', 'ANULADO'];
    if (serviceDate < startOfDay(now) && !terminal.includes(service.status)) return { className: 'bg-red-900/40 hover:bg-red-900/60', tooltip: 'Atrasado', Icon: AlertTriangle };
    if (serviceDate <= endOfDay(now) && !service.driver) return { className: 'bg-orange-800/40 hover:bg-orange-800/60', tooltip: 'Sin Colaborador', Icon: AlertTriangle };
    return null;
  };

  const statusColorsMap: Record<ServiceStatus, string> = {
    'FINALIZADO': 'bg-green-100 text-green-800 border-green-200',
    'CERRADO': 'bg-green-100 text-green-800 border-green-200',
    'EN CURSO': 'bg-blue-100 text-blue-800 border-blue-200',
    'ASIGNADO': 'bg-sky-100 text-sky-800 border-sky-200',
    'POR ASIGNAR': 'bg-yellow-100 text-yellow-800 border-yellow-200',
    'ANULADO': 'bg-red-100 text-red-800 border-red-200',
    'FALLIDO': 'bg-red-100 text-red-800 border-red-200',
    'PENDIENTE REVISION': 'bg-gray-100 text-gray-800 border-gray-200',
    'SOLICITADO': 'bg-gray-100 text-gray-800 border-gray-200',
    'SOLICITADU': 'bg-gray-100 text-gray-800 border-gray-200',
  };

  if (!isAdmin && !isLoadingRole) return <div className="p-20 text-center">Acceso restringido.</div>;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <div>
            <h1 className="text-3xl font-bold tracking-tight">Monitor</h1>
            <p className="text-muted-foreground text-xs">Vigilancia de operaciones en tiempo real.</p>
        </div>
        <div className="flex gap-2">
            <Button variant={isBulkMode ? "secondary" : "outline"} onClick={() => { setIsBulkMode(!isBulkMode); setSelectedForBulkAction([]); }}>
                <Mail className="mr-2 h-4 w-4" /> {isBulkMode ? "Salir de Modo Masivo" : "Acciones Masivas"}
            </Button>
            <Button asChild><Link href="/admin/services/new"><PlusCircle className="mr-2 h-4 w-4" /> Agregar servicio</Link></Button>
        </div>
      </header>

      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3 mb-6">
            <Input type="date" value={dateFrom ? format(dateFrom, 'yyyy-MM-dd') : ''} onChange={(e) => setDateFrom(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)} />
            <Input type="date" value={dateTo ? format(dateTo, 'yyyy-MM-dd') : ''} onChange={(e) => setDateTo(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)} />
            
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" className="w-full justify-between h-10 px-3"><span>{selectedServiceTypes.length || 'Todas'} Prestaciones</span><ChevronDown className="h-4 w-4 opacity-50" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent className="w-56 max-h-80 overflow-y-auto">
                    {serviceTypes?.map(st => (
                      <DropdownMenuCheckboxItem key={st.id} checked={selectedServiceTypes.includes(st.id)} onCheckedChange={(c) => handleMultiSelectChange(setSelectedServiceTypes)(st.id, !!c)}>{st.name}</DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" className="w-full justify-between h-10 px-3"><span>{selectedDrivers.length || 'Todos'} Colaboradores</span><ChevronDown className="h-4 w-4 opacity-50" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent className="w-56 max-h-80 overflow-y-auto">
                  <DropdownMenuCheckboxItem checked={selectedDrivers.includes('unassigned')} onCheckedChange={(c) => handleMultiSelectChange(setSelectedDrivers)('unassigned', !!c)}>POR ASIGNAR</DropdownMenuCheckboxItem>
                    {drivers?.map(d => (<DropdownMenuCheckboxItem key={d.id} checked={selectedDrivers.includes(d.id)} onCheckedChange={(c) => handleMultiSelectChange(setSelectedDrivers)(d.id, !!c)}>{d.name} {d.lastName1}</DropdownMenuCheckboxItem>))}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" className="w-full justify-between h-10 px-3"><span>{selectedCompanies.length || 'Todas'} Empresas</span><ChevronDown className="h-4 w-4 opacity-50" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent className="w-56 max-h-80 overflow-y-auto">
                    {companies?.map(c => (<DropdownMenuCheckboxItem key={c.id} checked={selectedCompanies.includes(c.id)} onCheckedChange={(c) => handleMultiSelectChange(setSelectedCompanies)(c.id, !!c)}>{c.name}</DropdownMenuCheckboxItem>))}
              </DropdownMenuContent>
            </DropdownMenu>

            <Input placeholder="Buscar..." value={searchTerm} onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} className="xl:col-span-1" />
            <Button variant="ghost" onClick={handleClearFilters}>Limpiar</Button>
          </div>

          <div className="overflow-x-auto border rounded-md">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  {isBulkMode && <TableHead className='w-12'></TableHead>}
                  <TableHead className='whitespace-nowrap'>Hora</TableHead>
                  <TableHead className='whitespace-nowrap'>Empresa</TableHead>
                  <TableHead className='whitespace-nowrap'>Prestación</TableHead>
                  <TableHead className='whitespace-nowrap'>Estado</TableHead>
                  <TableHead className='whitespace-nowrap'>Cliente</TableHead>
                  <TableHead className='whitespace-nowrap'>Patente</TableHead>
                  <TableHead className='whitespace-nowrap'>Colaborador</TableHead>
                  <TableHead className='whitespace-nowrap text-right'>Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                    Array.from({length: 8}).map((_, i) => (
                        <TableRow key={i}><TableCell colSpan={isBulkMode ? 9 : 8}><Skeleton className="h-6 w-full" /></TableCell></TableRow>
                    ))
                ) : servicesByDay.length > 0 ? (
                    servicesByDay.map(([day, servicesInDay]) => (
                        <React.Fragment key={day}>
                            <TableRow className="bg-muted/30">
                                <TableCell colSpan={isBulkMode ? 9 : 8} className="py-2 font-bold uppercase text-[10px] tracking-widest text-muted-foreground">
                                    {format(parseISO(day), "EEEE, d 'de' MMMM", { locale: es })}
                                </TableCell>
                            </TableRow>
                            {servicesInDay.map((s) => {
                                const highlight = getRowHighlight(s);
                                return (
                                <TableRow key={s.id} className={cn(highlight?.className)}>
                                    {isBulkMode && (
                                        <TableCell className='w-12'>
                                            <Checkbox checked={selectedForBulkAction.includes(s.id)} onCheckedChange={(c) => setSelectedForBulkAction(c ? [...selectedForBulkAction, s.id] : selectedForBulkAction.filter(id => id !== s.id))} disabled={!s.driverId} />
                                        </TableCell>
                                    )}
                                    <TableCell className="font-mono text-xs">{format(parseISO(s.scheduledStartTime), 'HH:mm')}</TableCell>
                                    <TableCell className="text-xs uppercase font-medium">{s.companyName || s.client.company || 'N/A'}</TableCell>
                                    <TableCell className="text-xs font-semibold">{s.serviceType.name}</TableCell>
                                    <TableCell><Badge className={cn('text-[9px] h-5 py-0 px-2 font-bold', statusColorsMap[s.status])}>{s.status}</Badge></TableCell>
                                    <TableCell className="text-xs font-bold uppercase">{s.client.name}</TableCell>
                                    <TableCell className="font-mono text-xs font-bold">{s.vehicle.plateNumber}</TableCell>
                                    <TableCell className="text-xs font-medium uppercase">{s.driver ? `${s.driver.name} ${s.driver.lastName1 || ''}`.trim() : 'POR ASIGNAR'}</TableCell>
                                    <TableCell className="text-right">
                                        <div className="flex gap-1 justify-end">
                                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setSelectedService(s); setIsEditDialogOpen(true); }}><FileText className="h-4 w-4" /></Button>
                                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setSelectedService(s); setIsAssignDriverDialogOpen(true); }}><UserCheck className="h-4 w-4" /></Button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                                );
                            })}
                        </React.Fragment>
                    ))
                ) : (
                    <TableRow><TableCell colSpan={isBulkMode ? 9 : 8} className="text-center py-20 text-muted-foreground italic">Sin servicios registrados.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      
      <AssignDriverDialog isOpen={isAssignDriverDialogOpen} setIsOpen={setIsAssignDriverDialogOpen} service={selectedService} drivers={drivers ?? []} />
      <EditServiceDialog isOpen={isEditDialogOpen} setIsOpen={setIsEditDialogOpen} service={selectedService} clients={clients ?? []} drivers={drivers ?? []} serviceTypes={serviceTypes ?? []} />
      <AnularServicioDialog isOpen={isAnularDialogOpen} setIsOpen={setIsAnularDialogOpen} serviceIds={serviceToAnular ? [serviceToAnular.id] : []} onSuccess={() => { setServiceToAnular(null); }} />
    </div>
  );
}
