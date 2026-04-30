
'use client';

import React, { useState, useMemo, useEffect } from 'react';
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
  VehicleManufacturer,
  VehicleModel,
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
} from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { Combobox } from '@/components/ui/combobox';
import { PlacesAutocomplete } from '@/components/ui/places-autocomplete';
import { Checkbox } from '@/components/ui/checkbox';
import { AddressMapTooltip } from './components/address-map-tooltip';
import AnularServicioDialog from '@/components/ui/anular-servicio-dialog';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { sendEmail } from '@/services/email';


// +++ NEW HELPER FUNCTIONS AND DATA FOR PRT SUGGESTION +++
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

// --- Quick Filter Definitions ---
const quickFilterGroups = {
    'Aeropuerto': ["CONDUCTOR AEROPUERTO (IDA)", "CONDUCTOR AEROPUERTO (VUELTA)"],
    'Revisión Técnica': ["CONDUCTOR REVISION TECNICA"],
    'Taxis': ["TAXI SOS (IDA)", "TAXI SOS (VUELTA)", "TAXI GRUA", "TAXI AEROPUERTO (IDA)", "TAXI AEROPUERTO (VUELTA)", "SERVICIO YOTESALVO"],
};

async function getCoordinates(address: string): Promise<{ lat: number; lng: number } | null> {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
        console.error("Google Maps API key is not configured.");
        return null;
    }
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}, Chile&key=${apiKey}`;
    try {
        const response = await fetch(url);
        const data = await response.json();
        if (data.status === 'OK' && data.results[0]) {
            return data.results[0].geometry.location;
        }
        return null;
    } catch (error) {
        console.error("Geocoding error:", error);
        return null;
    }
}

function haversineDistance(coords1: { lat: number; lng: number }, coords2: { lat: number; lng: number }): number {
    const R = 6371; // Radius of the Earth in km
    const dLat = (coords2.lat - coords1.lat) * (Math.PI / 180);
    const dLon = (coords2.lng - coords1.lng) * (Math.PI / 180);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(coords1.lat * (Math.PI / 180)) * Math.cos(coords2.lat * (Math.PI / 180)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c; // Distance in km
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
  
      useEffect(() => {
          if (service) {
              setSelectedDriverId(service.driverId || '');
          }
      }, [service]);
      
      const driverOptions = useMemo(() => [...drivers].filter(d => d.isActive !== false).sort((a,b) => (`${a.name || ''} ${a.lastName1 || ''}`.trim()).localeCompare((`${b.name || ''} ${b.lastName1 || ''}`.trim()), 'es', { sensitivity: 'base' })).map(d => ({ value: d.id, label: `${d.name || ''} ${d.lastName1 || ''}`.trim() })), [drivers]);
  
      const handleSave = async () => {
          if (!service || !firestore) return;
          
          const originalDriverId = service.driverId || '';
          const newDriverId = selectedDriverId || '';
  
          setIsSubmitting(true);
          try {
              const serviceRef = doc(firestore, 'services', service.id);
              const selectedDriver = drivers.find(d => d.id === selectedDriverId);
              
              const dataToUpdate: any = {
                  driverId: selectedDriverId || null,
                  driverName: selectedDriver ? `${selectedDriver.name} ${selectedDriver.lastName1 || ''}`.trim() : 'POR ASIGNAR',
              };
  
              if (service.status === 'POR ASIGNAR' && selectedDriverId) {
                  dataToUpdate.status = 'ASIGNADO';
              }
  
              await updateDoc(serviceRef, dataToUpdate);
              
              if (newDriverId && newDriverId !== originalDriverId && selectedDriver) {
                  // --- FRONTEND AUTHENTICATED NOTIFICATION LOGIC ---
                  const settings = selectedDriver.notificationSettings;
                  const canSendEmail = settings?.preferencias?.asignacion?.email;

                  if (canSendEmail) {
                      // 1. Fetch Template
                      const templateRef = doc(firestore, 'plantillas_notificaciones', 'asignacion');
                      const templateSnap = await getDoc(templateRef);
                      
                      if (templateSnap.exists()) {
                          const template = templateSnap.data();
                          let subject = template.asunto || "Asignación de Servicio";
                          let body = template.cuerpo || "Se le ha asignado un nuevo servicio.";

                          // 2. Replace variables
                          const scheduledDate = service.scheduledStartTime ? new Date(service.scheduledStartTime) : new Date();
                          const replacements: Record<string, string> = {
                              '{{conductor_nombre}}': selectedDriver.name || 'Colaborador',
                              '{{prestacion}}': service.serviceType.name || 'N/A',
                              '{{fecha}}': format(scheduledDate, 'dd-MM-yyyy', { locale: es }),
                              '{{hora}}': format(scheduledDate, 'HH:mm', { locale: es }),
                              '{{origen}}': service.origin || 'N/A',
                              '{{destino}}': service.destination || 'N/A',
                              '{{vehiculo_marca}}': service.vehicle.model.manufacturer.name || '',
                              '{{vehiculo_modelo}}': service.vehicle.model.name || '',
                              '{{vehiculo_patente}}': service.vehicle.plateNumber || 'N/A',
                              '{{cliente_nombre}}': service.client.name || 'N/A',
                              '{{cliente_telefono}}': service.client.phone || 'N/A',
                              '{{cliente_email}}': service.client.email || 'N/A',
                              '{{cliente_id}}': service.prestacionIdentifier || service.id || 'N/A',
                          };

                          for (const [key, value] of Object.entries(replacements)) {
                              const regex = new RegExp(key.replace(/([\{\}])/g, '\\$1'), 'g');
                              subject = subject.replace(regex, value);
                              body = body.replace(regex, value);
                          }

                          const htmlBody = body.replace(/\n/g, '<br>');
                          const recipientEmail = settings?.emailOperativo || selectedDriver.email;

                          if (recipientEmail) {
                              // 3. Send Email directly
                              await sendEmail({
                                  to: recipientEmail,
                                  subject: subject,
                                  html: htmlBody
                              });

                              // 4. Log to Bitácora
                              await addDoc(collection(firestore, 'services', service.id, 'logs'), {
                                  serviceId: service.id,
                                  userId: user?.uid || 'SYSTEM',
                                  userName: user?.displayName || 'Sistema',
                                  timestamp: serverTimestamp(),
                                  eventType: 'NOTIFICACION_ASIGNACION',
                                  description: `Se envió correo de asignación a ${recipientEmail} (Procesado por Frontend).`,
                              });

                              toast({ title: "Asignación Guardada", description: `Notificación enviada a ${recipientEmail}.` });
                          }
                      }
                  } else {
                       // Log omission
                       await addDoc(collection(firestore, 'services', service.id, 'logs'), {
                            serviceId: service.id,
                            userId: user?.uid || 'SYSTEM',
                            userName: user?.displayName || 'Sistema',
                            timestamp: serverTimestamp(),
                            eventType: 'NOTIFICACION_OMITIDA',
                            description: `Se omitió el envío de correo de asignación a ${selectedDriver.name} por preferencias del usuario.`,
                        });
                        toast({ title: "Asignación Guardada", description: "El colaborador ha sido asignado. (Notificaciones desactivadas por el usuario)" });
                  }
              } else {
                   toast({ title: "Asignación Guardada", description: "El colaborador ha sido asignado al servicio." });
              }
  
              setIsOpen(false);
          } catch (error: any) {
              console.error("Error assigning driver:", error);
              toast({ variant: 'destructive', title: "Error", description: `No se pudo asignar el colaborador: ${error.message}` });
          } finally {
              setIsSubmitting(false);
          }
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
    const { register, handleSubmit, control, reset, watch, getValues, setValue, formState: { isSubmitting, errors } } = useForm<EditServiceFormData>({
        resolver: zodResolver(editServiceSchema),
    });

    const [isSuggesting, setIsSuggesting] = useState(false);
    const [suggestion, setSuggestion] = useState<{ name: string; address: string; distance: number } | null>(null);

    // Prepare options for Combobox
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
    const isAirportService = serviceTypeName.toUpperCase().includes('AEROPUERTO');
    const isRTService = serviceTypeName.toUpperCase().includes('REVISIÓN TÉCNICA');


    useEffect(() => {
        if (service) {
            let serviceDate: Date;
    
            if (service.scheduledStartTime && typeof (service.scheduledStartTime as any).toDate === 'function') {
                // Handle Firestore Timestamp
                serviceDate = (service.scheduledStartTime as any).toDate();
            } else if (typeof service.scheduledStartTime === 'string') {
                // Handle ISO string or other string formats
                serviceDate = parseISO(service.scheduledStartTime);
            } else {
                // Fallback for unexpected types
                serviceDate = new Date();
            }

            // Ensure the date is valid before setting it
            if (isNaN(serviceDate.getTime())) {
                serviceDate = new Date(); // Fallback to current date if parsing failed
            }
            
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
            toast({
                variant: 'destructive',
                title: 'Falta Origen',
                description: 'Por favor, ingresa una dirección de origen para poder sugerir una planta.',
            });
            setIsSuggesting(false);
            return;
        }

        const originCoords = await getCoordinates(originAddress);
        if (!originCoords) {
            toast({
                variant: 'destructive',
                title: 'Error de Geocodificación',
                description: 'No se pudo encontrar la dirección de origen. Intenta con una dirección más específica.',
            });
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
        
        setSuggestion(closestPlant);
        setIsSuggesting(false);
    };

    const onSubmit = async (data: EditServiceFormData) => {
        if (!service || !firestore) return;
    
        try {
            const batch = writeBatch(firestore);
    
            const serviceRef = doc(firestore, 'services', service.id);
    
            const { scheduledDate, scheduledTime, clientRut, clientPhone, clientEmail, ...restOfData } = data;
            
            let finalDate: Date;
    
            // --- Defensive date handling ---
            let dateObject: Date;
            if (scheduledDate instanceof Date && !isNaN(scheduledDate.getTime())) {
                dateObject = scheduledDate;
            } else if (typeof scheduledDate === 'string') {
                // Attempt to parse string, which might be ISO
                dateObject = parseISO(scheduledDate);
            } else {
                toast({ variant: 'destructive', title: 'Error de Fecha', description: 'Formato de fecha de entrada inválido. No se puede guardar.' });
                return; // Stop submission
            }

            if (isNaN(dateObject.getTime())) {
                toast({ variant: 'destructive', title: 'Error de Fecha', description: 'La fecha seleccionada no es válida. Por favor, vuelve a seleccionarla.' });
                return; // Stop submission
            }
            finalDate = new Date(dateObject);
            
            const [hours, minutes] = scheduledTime.split(':');
            finalDate.setHours(parseInt(hours, 10));
            finalDate.setMinutes(parseInt(minutes, 10));
            const scheduledStartTimeISO = finalDate.toISOString();
    
            const newClient = clients.find(c => c.id === data.clientId);
            const newDriver = drivers.find(d => d.id === data.driverId);
            const newServiceType = serviceTypes.find(st => st.id === data.serviceTypeId);
    
            const serviceTypeName = newServiceType?.name || '';
            
            const dataToUpdate: any = {
                ...restOfData,
                driverId: data.driverId || null,
                scheduledStartTime: scheduledStartTimeISO,
                clientName: newClient?.name.toUpperCase() || '',
                companyName: newClient?.company || '',
                driverName: newDriver ? `${newDriver.name} ${newDriver.lastName1 || ''}`.trim() : 'POR ASIGNAR',
                serviceTypeName: serviceTypeName,
                clientPhone: clientPhone || '',
                clientEmail: data.clientEmail.toLowerCase() || '',
                updatedAt: new Date().toISOString(),
            };
    
            if (isAirportService) {
                dataToUpdate.flightNumber = data.flightNumber || null;
            }
    
            batch.update(serviceRef, dataToUpdate);
            
            const originalClient = clients.find(c => c.id === data.clientId);
            if (originalClient) {
                 const clientUpdates: {[key: string]: any} = {};
                 if (clientRut && originalClient.rut !== clientRut.toUpperCase()) clientUpdates.rut = clientRut.toUpperCase();
                 if (clientPhone && originalClient.phone !== clientPhone) clientUpdates.phone = clientPhone;
                 if (clientEmail !== undefined && originalClient.email !== clientEmail) clientUpdates.email = clientEmail;
    
                 if(Object.keys(clientUpdates).length > 0) {
                    const clientRef = doc(firestore, 'clients', data.clientId);
                    batch.update(clientRef, clientUpdates);
                 }
            }
    
            await batch.commit();
    
            toast({ title: "Servicio Actualizado", description: "Los cambios han sido guardados con éxito." });
            setIsOpen(false);
        } catch (error: any) {
            console.error("Error updating service:", error);
            toast({ variant: 'destructive', title: "Error", description: `No se pudo actualizar el servicio: ${error.message}` });
        }
    };
    
    if (!service) return null;

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen} modal={false}>
            <DialogContent 
                className="max-w-3xl"
                onPointerDownOutside={(e) => {
                    const target = e.target as HTMLElement;
                    if (target.closest('.pac-container')) {
                        e.preventDefault();
                    }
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
                             {isAirportService && (
                                <div className="space-y-2">
                                    <Label>Número de Vuelo</Label>
                                    <Input {...register('flightNumber')} />
                                </div>
                            )}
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
                                <div className="space-y-2">
                                    <Label>Empresa</Label>
                                    <Input value={selectedClient?.company || ''} readOnly className="bg-muted/50" />
                                </div>
                                <div className="space-y-2">
                                    <Label>RUT Cliente</Label>
                                     <Input
                                        {...register('clientRut')}
                                        defaultValue={selectedClient?.rut}
                                        readOnly={!!selectedClient?.rut}
                                        className={cn(!!selectedClient?.rut && "bg-muted/50")}
                                        placeholder={selectedClient && !selectedClient.rut ? "Ingresar RUT manual" : ""}
                                    />
                                </div>
                                 <div className="space-y-2">
                                    <Label>Teléfono Cliente</Label>
                                    <Input {...register('clientPhone')} />
                                </div>
                                <div className="space-y-2 md:col-span-2">
                                    <Label>Email Cliente</Label>
                                    <Input type="email" {...register('clientEmail')} className="normal-case"/>
                                    {errors.clientEmail && <p className="text-sm font-medium text-destructive">{errors.clientEmail.message}</p>}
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
                                            return (
                                                <Input
                                                    type="date"
                                                    value={dateValue}
                                                    onChange={(e) => {
                                                        const date = e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined;
                                                        field.onChange(date);
                                                    }}
                                                />
                                            );
                                        }}
                                    />
                                    {errors.scheduledDate && <p className="text-sm font-medium text-destructive">{errors.scheduledDate.message}</p>}
                                </div>
                                 <div className="space-y-2">
                                    <Label>Hora</Label>
                                    <Input type="time" {...register('scheduledTime')} />
                                </div>
                            </div>
                             {isRTService && (
                                <div className="space-y-4 rounded-lg border p-4">
                                    <Button type="button" onClick={handleSuggestPrt} disabled={isSuggesting}>
                                        {isSuggesting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                                        Sugerir PRT más cercana
                                    </Button>
                                    {suggestion && (
                                        <Alert>
                                            <Sparkles className="h-4 w-4" />
                                            <AlertTitle>Sugerencia</AlertTitle>
                                            <AlertDescription>
                                                La planta más cercana es <strong>{suggestion.name}</strong> a {suggestion.distance.toFixed(1)} km.
                                                <p className="text-xs text-muted-foreground">{suggestion.address}</p>
                                                <Button size="sm" variant="link" type="button" className="p-0 h-auto" onClick={() => setValue('destination', `${suggestion.address} - ${suggestion.name}`, { shouldDirty: true })}>
                                                    Usar esta dirección como destino
                                                </Button>
                                            </AlertDescription>
                                        </Alert>
                                    )}
                                </div>
                            )}
                             <div className="space-y-2">
                                <Label>Origen</Label>
                                <Controller
                                    name="origin"
                                    control={control}
                                    render={({ field }) => (
                                        <PlacesAutocomplete
                                            value={field.value || ''}
                                            onChange={field.onChange}
                                            placeholder="Ingresar dirección de origen..."
                                            onBlur={handleSuggestPrt}
                                        />
                                    )}
                                />
                            </div>
                             <div className="space-y-2">
                                <Label>Destino</Label>
                                <Controller
                                    name="destination"
                                    control={control}
                                    render={({ field }) => (
                                        <PlacesAutocomplete
                                            value={field.value || ''}
                                            onChange={field.onChange}
                                            placeholder="Ingresar dirección de destino..."
                                        />
                                    )}
                                />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                               <div className="space-y-2">
                                    <Label>Valor Cliente (Neto)</Label>
                                    <Input type="number" {...register('totalPrice')} />
                                </div>
                                 <div className="space-y-2">
                                    <Label>Valor Colaborador</Label>
                                    <Input type="number" {...register('valorColaborador')} />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label>Notas</Label>
                                <Textarea {...register('notes')} />
                            </div>
                        </div>
                    </ScrollArea>
                    <DialogFooter className="pt-4 pr-4">
                        <DialogClose asChild><Button type="button" variant="outline">Cancelar</Button></DialogClose>
                        <Button type="submit" disabled={isSubmitting}>
                            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Guardar Cambios
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}

function EmailMissingDialog({
    isOpen,
    setIsOpen,
    service,
    onEmailSubmit
}: {
    isOpen: boolean;
    setIsOpen: (open: boolean) => void;
    service: FullService | null;
    onEmailSubmit: (email: string) => void;
}) {
    const firestore = useFirestore();
    const [email, setEmail] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = async () => {
        if (!service || !email || !firestore) return;
        setIsSubmitting(true);
        try {
            const clientRef = doc(firestore, 'clients', service.clientId);
            await updateDoc(clientRef, { email: email });
            onEmailSubmit(email);
            setIsOpen(false);
        } catch (error) {
            console.error("Error updating email", error);
        } finally {
            setIsSubmitting(false);
        }
    }

    if (!service) return null;

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Correo Electrónico Faltante</DialogTitle>
                    <DialogDescription>
                        El cliente {service.client.name} no tiene un correo registrado.
                    </DialogDescription>
                </DialogHeader>
                <div className="py-4">
                    <Label htmlFor="email">Email del Cliente</Label>
                    <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <DialogFooter>
                    <DialogClose asChild><Button type="button" variant="outline">Cancelar</Button></DialogClose>
                    <Button onClick={handleSubmit} disabled={isSubmitting}>
                        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Guardar y Enviar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function PhoneMissingDialog({
    isOpen,
    setIsOpen,
    service,
    onPhoneSubmit
}: {
    isOpen: boolean;
    setIsOpen: (open: boolean) => void;
    service: FullService | null;
    onPhoneSubmit: (phone: string) => void;
}) {
    const firestore = useFirestore();
    const [phone, setPhone] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = async () => {
        if (!service || !phone || !firestore) return;
        setIsSubmitting(true);
        try {
            const clientRef = doc(firestore, 'clients', service.clientId);
            await updateDoc(clientRef, { phone: phone });
            onPhoneSubmit(phone);
            setIsOpen(false);
        } catch (error) {
            console.error("Error updating phone", error);
        } finally {
            setIsSubmitting(false);
        }
    }

    if (!service) return null;

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Teléfono Faltante</DialogTitle>
                    <DialogDescription>
                        El cliente {service.client.name} no tiene un teléfono registrado.
                    </DialogDescription>
                </DialogHeader>
                <div className="py-4">
                    <Label htmlFor="phone">Teléfono del Cliente</Label>
                    <Input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
                <DialogFooter>
                    <DialogClose asChild><Button type="button" variant="outline">Cancelar</Button></DialogClose>
                    <Button onClick={handleSubmit} disabled={isSubmitting}>
                        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Guardar y Enviar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function BulkAssignDriverDialog({
    isOpen,
    setIsOpen,
    selectedServiceIds,
    drivers,
    services,
    onSuccess,
}: {
    isOpen: boolean;
    setIsOpen: (open: boolean) => void;
    selectedServiceIds: string[];
    drivers: Driver[];
    services: FullService[];
    onSuccess: () => void;
}) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { user } = useUser();
    const [selectedDriverId, setSelectedDriverId] = useState<string>('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const driverOptions = useMemo(() => [...drivers].filter(d => d.isActive !== false).sort((a,b) => (`${a.name || ''} ${a.lastName1 || ''}`.trim()).localeCompare((`${b.name || ''} ${b.lastName1 || ''}`.trim()), 'es', { sensitivity: 'base' })).map(d => ({ value: d.id, label: `${d.name || ''} ${d.lastName1 || ''}`.trim() })), [drivers]);

    const handleSave = async () => {
        if (selectedServiceIds.length === 0 || !selectedDriverId || !firestore) return;
        
        setIsSubmitting(true);
        try {
            const selectedDriver = drivers.find(d => d.id === selectedDriverId);
            if (!selectedDriver) {
                throw new Error("Colaborador seleccionado no es válido.");
            }
            
            const batch = writeBatch(firestore);
            const servicesToUpdate = services.filter(s => selectedServiceIds.includes(s.id));
            
            for (const service of servicesToUpdate) {
                const serviceRef = doc(firestore, 'services', service.id);
                const dataToUpdate: any = {
                    driverId: selectedDriverId,
                    driverName: `${selectedDriver.name} ${selectedDriver.lastName1 || ''}`.trim(),
                };

                if (service.status === 'POR ASIGNAR') {
                    dataToUpdate.status = 'ASIGNADO';
                }
                batch.update(serviceRef, dataToUpdate);
            }

            await batch.commit();

            // --- FRONTEND AUTHENTICATED NOTIFICATION LOGIC (BULK) ---
            const settings = selectedDriver.notificationSettings;
            const canSendEmail = settings?.preferencias?.asignacion?.email;
            
            if (canSendEmail && selectedDriver.email) {
                // Fetch Template ONCE
                const templateRef = doc(firestore, 'plantillas_notificaciones', 'asignacion');
                const templateSnap = await getDoc(templateRef);
                
                if (templateSnap.exists()) {
                    const template = templateSnap.data();
                    const templateSubject = template.asunto || "Asignación de Servicio";
                    const templateBody = template.cuerpo || "Se le ha asignado un nuevo servicio.";

                    let successCount = 0;

                    for (const service of servicesToUpdate) {
                        const scheduledDate = service.scheduledStartTime ? new Date(service.scheduledStartTime) : new Date();
                        const replacements: Record<string, string> = {
                            '{{conductor_nombre}}': selectedDriver.name || 'Colaborador',
                            '{{prestacion}}': service.serviceType.name || 'N/A',
                            '{{fecha}}': format(scheduledDate, 'dd-MM-yyyy', { locale: es }),
                            '{{hora}}': format(scheduledDate, 'HH:mm', { locale: es }),
                            '{{origen}}': service.origin || 'N/A',
                            '{{destino}}': service.destination || 'N/A',
                            '{{vehiculo_marca}}': service.vehicle.model.manufacturer.name || '',
                            '{{vehiculo_modelo}}': service.vehicle.model.name || '',
                            '{{vehiculo_patente}}': service.vehicle.plateNumber || 'N/A',
                            '{{cliente_nombre}}': service.client.name || 'N/A',
                            '{{cliente_telefono}}': service.client.phone || 'N/A',
                            '{{cliente_email}}': service.client.email || 'N/A',
                            '{{cliente_id}}': service.prestacionIdentifier || service.id || 'N/A',
                        };

                        let subject = templateSubject;
                        let body = templateBody;

                        for (const [key, value] of Object.entries(replacements)) {
                            const regex = new RegExp(key.replace(/([\{\}])/g, '\\$1'), 'g');
                            subject = subject.replace(regex, value);
                            body = body.replace(regex, value);
                        }

                        const htmlBody = body.replace(/\n/g, '<br>');
                        const recipientEmail = settings?.emailOperativo || selectedDriver.email;

                        try {
                            await sendEmail({ to: recipientEmail, subject: subject, html: htmlBody });
                            
                            // Log success
                            await addDoc(collection(firestore, 'services', service.id, 'logs'), {
                                serviceId: service.id,
                                userId: user?.uid || 'SYSTEM',
                                userName: user?.displayName || 'Sistema',
                                timestamp: serverTimestamp(),
                                eventType: 'NOTIFICACION_ASIGNACION',
                                description: `Se envió correo masivo de asignación a ${recipientEmail}.`,
                            });
                            successCount++;
                        } catch (e) {
                            console.error(`Error sending bulk email for ${service.id}:`, e);
                        }
                    }
                    toast({ title: "Asignación Masiva", description: `Se asignaron ${servicesToUpdate.length} servicios y se notificaron ${successCount}.` });
                }
            } else {
                toast({ title: "Asignación Masiva Exitosa", description: `${selectedServiceIds.length} servicios asignados. (Sin notificaciones por preferencias)` });
            }

            onSuccess();
        } catch (error: any) {
            console.error("Error bulk assigning driver:", error);
            toast({ variant: 'destructive', title: "Error", description: `No se pudo completar la asignación masiva: ${error.message}` });
        } finally {
            setIsSubmitting(false);
            setIsOpen(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Asignar Colaborador Masivamente</DialogTitle>
                    <DialogDescription>
                        Asignar un colaborador a los {selectedServiceIds.length} servicios seleccionados.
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
                    <Button onClick={handleSave} disabled={isSubmitting || !selectedDriverId}>
                        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Asignar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

// Helper function to format phone numbers for Twilio, must be at top level
function formatPhoneNumberForWhatsApp(phone: string): string | null {
    let digits = phone.replace(/\D/g, '');
    if (digits.startsWith('569') && digits.length === 11) {
        return `whatsapp:+${digits}`;
    }
    if (digits.length === 9 && digits.startsWith('9')) {
        return `whatsapp:+56${digits}`;
    }
    console.warn(`[formatPhoneNumberForWhatsApp] Unrecognized phone number format: ${phone}`);
    return `whatsapp:${phone}`;
}

export default function MonitorPage() {
  const firestore = useFirestore();
  const { user, isUserLoading: isAuthLoading } = useUser();
  const { toast } = useToast();

  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoadingRole, setIsLoadingRole] = useState(true);

  // Filters State
  const [dateFrom, setDateFrom] = useState<Date | undefined>();
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
  const [selectedServiceTypes, setSelectedServiceTypes] = useState<string[]>([]);
  const [selectedDrivers, setSelectedDrivers] = useState<string[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  
  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(100);

  // Dialog State
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<FullService | null>(null);
  const [isAssignDriverDialogOpen, setIsAssignDriverDialogOpen] = useState(false);
  const [isEmailMissingDialogOpen, setIsEmailMissingDialogOpen] = useState(false);
  const [isPhoneMissingDialogOpen, setIsPhoneMissingDialogOpen] = useState(false);
  const [isBulkAssignDialogOpen, setIsBulkAssignDialogOpen] = useState(false);
  const [isAnularDialogOpen, setIsAnularDialogOpen] = useState(false);
  const [serviceToAnular, setServiceToAnular] = useState<FullService | null>(null);
  
  // Bulk actions state
  const [selectedForBulkAction, setSelectedForBulkAction] = useState<string[]>([]);
  const [isBulkMode, setIsBulkMode] = useState(false);

  const statusColors: Record<ServiceStatus, string> = {
    'FINALIZADO': 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900/40 dark:text-green-300 dark:border-green-700',
    'CERRADO': 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900/40 dark:text-green-300 dark:border-green-700',
    'EN CURSO': 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700',
    'ASIGNADO': 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/40 dark:text-sky-300 dark:border-sky-700',
    'POR ASIGNAR': 'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/40 dark:text-yellow-300 dark:border-yellow-700',
    'ANULADO': 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700',
    'FALLIDO': 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700',
    'PENDIENTE REVISION': 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700',
    'SOLICITADO': 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700',
    'SOLICITADU': 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700',
  };


  // Set initial dates on the client to avoid hydration mismatch
  useEffect(() => {
    setDateFrom(new Date());
    setDateTo(undefined);
  }, []);
  
  useEffect(() => {
    const checkAdmin = async () => {
        if (user && firestore) {
            const adminRoleRef = doc(firestore, 'roles_admin', user.uid);
            const adminDoc = await getDoc(adminRoleRef);
            setIsAdmin(adminDoc.exists());
        }
        setIsLoadingRole(false);
    };
    checkAdmin();
  }, [user, firestore]);

  // Data fetching from Firestore
  const servicesQuery = useMemoFirebase(() => {
    if (!firestore || isAuthLoading || isLoadingRole || !isAdmin) return null;
    return query(collection(firestore, 'services'), orderBy('scheduledStartTime'));
  }, [firestore, isAdmin, isAuthLoading, isLoadingRole]);
  
  const notificationsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'notifications') : null, [firestore, isAdmin]);
  const clientsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'clients') : null, [firestore, isAdmin]);
  const driversQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'drivers') : null, [firestore, isAdmin]);
  const vehiclesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicles') : null, [firestore, isAdmin]);
  const modelsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleModels') : null, [firestore, isAdmin]);
  const manufacturersQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, isAdmin]);
  const serviceTypesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'serviceTypes') : null, [firestore, isAdmin]);
  const companiesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'companies') : null, [firestore, isAdmin]);

  const { data: services, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);
  const { data: notifications, isLoading: isLoadingNotifications } = useCollection<Notification>(notificationsQuery);
  const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
  const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);
  const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<Omit<Vehicle, 'model'> & { modelId: string }>(vehiclesQuery);
  const { data: models, isLoading: isLoadingModels } = useCollection<Omit<VehicleModel, 'manufacturer'> & { manufacturerId: string }>(modelsQuery);
  const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
  const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);
  const { data: companies, isLoading: isLoadingCompanies } = useCollection<Company>(companiesQuery);

  const isLoading =
    isAuthLoading ||
    isLoadingRole ||
    isLoadingServices ||
    isLoadingNotifications ||
    isLoadingClients ||
    isLoadingDrivers ||
    isLoadingVehicles ||
    isLoadingModels ||
    isLoadingManufacturers ||
    isLoadingServiceTypes ||
    isLoadingCompanies;

  // Memoized lookup maps
  const clientMap = useMemo(() => new Map(clients?.map((c) => [c.id, c])), [clients]);
  const driverMap = useMemo(() => new Map(drivers?.map((d) => [d.id, d])), [drivers]);
  const serviceTypeMap = useMemo(() => new Map(serviceTypes?.map((st) => [st.id, st])), [serviceTypes]);
  const modelMap = useMemo(() => new Map(models?.map((m) => [m.id, m])), [models]);
  const manufacturerMap = useMemo(() => new Map(manufacturers?.map((m) => [m.id, m])), [manufacturers]);
  const companyNameToIdMap = useMemo(() => new Map(companies?.map(c => [c.name.toUpperCase(), c.id])), [companies]);
  const notificationStatusMap = useMemo(() => {
    const emailSet = new Set<string>();
    const whatsAppSet = new Set<string>();
    if (notifications) {
      for (const notif of notifications) {
        if (notif.type === 'DriverAssigned') {
          emailSet.add(notif.serviceId);
        } else if (notif.type === 'DriverAssignedWhatsApp') {
          whatsAppSet.add(notif.serviceId);
        }
      }
    }
    return { emailSent: emailSet, whatsAppSent: whatsAppSet };
  }, [notifications]);

  const resolvedVehiclesMap = useMemo(() => {
    const map = new Map<string, FullVehicle>();
    if (vehicles && models && manufacturers) {
      vehicles.forEach((vehicle) => {
        const model = modelMap.get(vehicle.modelId);
        const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;
        if (model && manufacturer) {
          map.set(vehicle.id, { ...vehicle, model: { ...model, manufacturer: manufacturer } } as FullVehicle);
        }
      });
    }
    return map;
  }, [vehicles, models, manufacturers, modelMap, manufacturerMap]);

  const processedServices = useMemo(() => {
    if (!services) return [];
    return services
      .map((service) => {
        const client = clientMap.get(service.clientId);
        const driver = driverMap.get(service.driverId);
        const vehicle = resolvedVehiclesMap.get(service.vehicleId);
        const serviceType = serviceTypeMap.get(service.serviceTypeId);
        if (client && vehicle && serviceType) {
          return {
            ...service,
            client,
            driver,
            vehicle,
            serviceType,
            emailNotified: notificationStatusMap.emailSent.has(service.id),
            whatsAppNotified: notificationStatusMap.whatsAppSent.has(service.id)
          } as FullService;
        }
        return null;
      })
      .filter((s): s is FullService => s !== null);
  }, [services, clientMap, driverMap, resolvedVehiclesMap, serviceTypeMap, notificationStatusMap]);

  const filteredAndSortedServices = useMemo(() => {
    if (!processedServices || !dateFrom) return [];

    const now = new Date();
    const today = startOfDay(now);
    const filterStart = startOfDay(dateFrom);
    const filterEnd = dateTo ? endOfDay(dateTo) : undefined;
    
    const terminalStatuses = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

    // 1. Apply all filters from the UI first.
    const filteredList = processedServices.filter(service => {
        // Essential check for valid date string before parsing
        if (!service.scheduledStartTime || typeof service.scheduledStartTime !== 'string') {
            return false;
        }
        const serviceDate = parseISO(service.scheduledStartTime);
        if (isNaN(serviceDate.getTime())) { // Check for invalid date
            return false;
        }

        // Date range filter
        if (!isWithinInterval(serviceDate, { start: filterStart, end: filterEnd || new Date(8640000000000000) })) {
            return false;
        }

        // Dropdown & Search filters
        if (selectedCompanies.length > 0) {
            const serviceCompanyName = (service.companyName || service.client.company || '').toUpperCase();
            if (!serviceCompanyName) return false;
            const serviceCompanyId = companyNameToIdMap.get(serviceCompanyName);
            if (!serviceCompanyId || !selectedCompanies.includes(serviceCompanyId)) return false;
        }
        if (selectedServiceTypes.length > 0 && !selectedServiceTypes.includes(service.serviceTypeId)) return false;
        
        if (selectedDrivers.length > 0) {
            let driverMatch = false;
            if (selectedDrivers.includes('unassigned') && !service.driverId) {
                driverMatch = true;
            }
            if (service.driverId && selectedDrivers.includes(service.driverId)) {
                driverMatch = true;
            }
            if (!driverMatch) {
                return false;
            }
        }
        if (selectedStatuses.length > 0 && !selectedStatuses.includes(service.status)) return false;
        if (searchTerm) {
            const lowerSearchTerm = searchTerm.toLowerCase();
            const searchableText = [
                service.client.name,
                service.companyName,
                service.client.company,
                service.prestacionIdentifier,
                service.serviceType.name,
                service.vehicle.plateNumber,
                service.vehicle.model.name,
                service.vehicle.model.manufacturer.name,
                service.driver ? service.driver.name : 'por asignar',
                service.origin,
            ].filter(Boolean).join(' ').toLowerCase();
            if(!searchableText.includes(lowerSearchTerm)) return false;
        }
        return true;
    });

    // 2. Separate into overdue and regular services for sorting
    const overdueServices: FullService[] = [];
    const regularServices: FullService[] = [];

    for (const service of filteredList) {
        const serviceDate = parseISO(service.scheduledStartTime);
        const isOverdue = serviceDate < today && !terminalStatuses.includes(service.status);
        if (isOverdue) {
            overdueServices.push(service);
        } else {
            regularServices.push(service);
        }
    }

    // 3. Sort each group and combine
    overdueServices.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
    regularServices.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());

    return [...overdueServices, ...regularServices];

  }, [processedServices, dateFrom, dateTo, selectedCompanies, selectedServiceTypes, selectedDrivers, selectedStatuses, searchTerm, companyNameToIdMap]);

  const totalServices = filteredAndSortedServices.length;
  const totalPages = rowsPerPage > 0 ? Math.ceil(totalServices / rowsPerPage) : 1;

  const paginatedServices = useMemo(() => {
      if (rowsPerPage <= 0) return filteredAndSortedServices;
      const startIndex = (currentPage - 1) * rowsPerPage;
      const endIndex = startIndex + rowsPerPage;
      return filteredAndSortedServices.slice(startIndex, endIndex);
  }, [filteredAndSortedServices, currentPage, rowsPerPage]);

  const servicesByDay = useMemo(() => {
    const grouped = new Map<string, FullService[]>();
    paginatedServices.forEach(service => {
        const dayKey = format(parseISO(service.scheduledStartTime), 'yyyy-MM-dd');
        if (!grouped.has(dayKey)) {
            grouped.set(dayKey, []);
        }
        grouped.get(dayKey)!.push(service);
    });
    return Array.from(grouped.entries());
  }, [paginatedServices]);

  const handleClearFilters = () => {
      setDateFrom(new Date());
      setDateTo(undefined);
      setSearchTerm('');
      setSelectedCompanies([]);
      setSelectedServiceTypes([]);
      setSelectedDrivers([]);
      setSelectedStatuses([]);
      setCurrentPage(1);
  };
  
  const handleMultiSelectChange = (setter: React.Dispatch<React.SetStateAction<string[]>>) => (id: string, checked: boolean) => {
    setter(prev => {
        const newSelection = new Set(prev);
        if (checked) {
            newSelection.add(id);
        } else {
            newSelection.delete(id);
        }
        return Array.from(newSelection);
    });
    setCurrentPage(1);
  };

  const handleQuickFilterClick = (category: keyof typeof quickFilterGroups) => {
    const serviceNames = quickFilterGroups[category as keyof typeof quickFilterGroups];
    const serviceIds = serviceTypes
        ?.filter(st => serviceNames.includes(st.name.toUpperCase()))
        .map(st => st.id) || [];
    
    setSelectedServiceTypes(prevSelected => {
        const newSelection = new Set(prevSelected);
        const allIdsInGroupAreSelected = serviceIds.every(id => newSelection.has(id));

        if (allIdsInGroupAreSelected) {
            // If all are selected, deselect them
            serviceIds.forEach(id => newSelection.delete(id));
        } else {
            // Otherwise, select them all
            serviceIds.forEach(id => newSelection.add(id));
        }
        return Array.from(newSelection);
    });
    setCurrentPage(1);
  };

  const getRowHighlight = (service: FullService) => {
    const now = new Date();
    const serviceDate = parseISO(service.scheduledStartTime);
    const terminalStatuses = ['FINALIZADO', 'CERRADO', 'ANULADO'];
  
    const isOverdue = serviceDate < startOfDay(now) && !terminalStatuses.includes(service.status);
    if (isOverdue) {
      return { className: 'bg-red-900/40 hover:bg-red-900/60', tooltip: 'Alerta: Servicio atrasado y no finalizado.', Icon: AlertTriangle };
    }
  
    const isUnassigned = !service.driver;
    const isTodayOrPastUnassigned = serviceDate <= endOfDay(now) && isUnassigned;
    if (isTodayOrPastUnassigned) {
       return { className: 'bg-orange-800/40 hover:bg-orange-800/60', tooltip: 'Alerta: Servicio sin colaborador asignado.', Icon: AlertTriangle };
    }
    return null;
  };
  
    const handleSendAssignmentEmail = async (service: FullService) => {
        if (!service.driverId || !service.driver) {
            toast({ variant: 'destructive', title: 'Error', description: 'No se puede notificar un servicio sin conductor asignado.' });
            return;
        }

        const client = clientMap.get(service.clientId);
        if (!client || !client.email) {
            setSelectedService(service);
            setIsEmailMissingDialogOpen(true);
            return;
        }
        
        toast({ title: 'Enviando Notificación...', description: `Preparando correo para ${client.name}.` });

        try {
            const emailSubject = 'Conductor asignado a tu servicio 🚗 - YoTeSalvo.cl';
            const emailHtml = `
            <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
                <div style="text-align: center; margin-bottom: 20px;">
                     <img src="cid:logo_empresa" alt="Logo yotesalvo.cl" style="width: 200px; height: auto;" />
                </div>
                <p>Estimado/a ${client.name},</p>
                <p>Te escribimos para confirmarte que hemos asignado exitosamente a uno de nuestros conductores para realizar tu servicio.</p>
                <br>
                <p>A continuación, te compartimos el resumen de tu servicio programado:</p>
                <div style="background-color: #f8f9fa; padding: 15px; border-radius: 5px; margin: 15px 0;">
                    <p style="margin: 5px 0;"><strong>ID Prestación Cliente:</strong> ${service.prestacionIdentifier || 'N/A'}</p>
                    <p style="margin: 5px 0;"><strong>Tipo de servicio:</strong> ${service.serviceType.name || 'N/A'}</p>
                    <p style="margin: 5px 0;"><strong>Vehículo:</strong> ${service.vehicle.model.manufacturer.name || ''} ${service.vehicle.model.name || ''}</p>
                    <p style="margin: 5px 0;"><strong>Patente:</strong> ${service.vehicle.plateNumber || 'N/A'}</p>
                    <p style="margin: 5px 0;"><strong>Horario programado:</strong> ${format(new Date(service.scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es })}</p>
                    <p style="margin: 5px 0;"><strong>Dirección de origen:</strong> ${service.origin || 'N/A'}</p>
                    <hr style="border: 0; border-top: 1px solid #eee; margin: 10px 0;">
                    <p style="margin: 5px 0;"><strong>Conductor asignado:</strong> ${service.driver.name} ${service.driver.lastName1 || ''}</p>
                    <p style="margin: 5px 0;"><strong>RUT del conductor:</strong> ${service.driver.rut || 'N/A'}</p>
                </div>
                <p><strong>Importante:</strong> Nuestro conductor se pondrá en contacto contigo telefónicamente 1 hora antes del horario programado para realizar cualquier coordinación final y asegurar que el servicio se realice sin contratiempos.</p>
                <p>Si necesitas modificar algún dato de tu solicitud, por favor contáctanos directamente a nuestro WhatsApp +569 95997808 y uno de nuestros ejecutivos atenderá tu solicitud a la brevedad.</p>
                <br/>
                <p>Atentamente,</p>
                <p>
                    <strong>El equipo de yotesalvo.cl</strong><br/>
                    <a href="https://www.yotesalvo.cl" style="color: #1a237e;">www.yotesalvo.cl</a>
                </p>
            </div>
        `;
            const attachments = [{
                filename: 'logo.png',
                path: 'https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31',
                cid: 'logo_empresa',
            }];

            const result = await sendEmail({ to: client.email, subject: emailSubject, html: emailHtml, attachments });
            if (result) {
                 if (!firestore) return;
                await addDoc(collection(firestore, 'notifications'), {
                    serviceId: service.id,
                    clientId: service.clientId,
                    type: 'DriverAssigned',
                    message: `Notificación de asignación enviada por email a ${client.email}.`,
                    sentDateTime: serverTimestamp(),
                    isSent: true,
                    recipientEmail: client.email,
                });
                toast({ title: 'Notificación Enviada', description: `Correo enviado a ${client.email}.` });
            } else {
                throw new Error("No se pudo completar el envío del correo.");
            }
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error Inesperado', description: e.message });
        }
    }
  
    const handleSendAssignmentWhatsApp = async (service: FullService) => {
        if (!service.driverId || !service.driver) {
            toast({ variant: 'destructive', title: 'Error', description: 'No se puede notificar un servicio sin conductor asignado.' });
            return;
        }

        const client = clientMap.get(service.clientId);
        if (!client || !client.phone) {
            setSelectedService(service);
            setIsPhoneMissingDialogOpen(true);
            return;
        }
    
        const formattedPhone = formatPhoneNumberForWhatsApp(client.phone);
        if (!formattedPhone) {
            toast({ variant: 'destructive', title: 'Error de Formato', description: `El número de teléfono '${client.phone}' no tiene un formato válido.` });
            return;
        }
        
        toast({ title: 'Enviando WhatsApp...', description: `Preparando mensaje para ${client.name}.` });
        try {
            const safeString = (value: any, fallback: string = '-') => String(value || fallback).replace(/[\r\n]+/g, ' ');
    
            const contentVariables = {
                "1": safeString(client.name, "Cliente"),
                "2": safeString(service.prestacionIdentifier, "-"),
                "3": safeString(service.serviceType.name, "Asistencia"),
                "4": safeString(`${service.vehicle.model.manufacturer.name || ''} ${service.vehicle.model.name || ''}`.trim(), "-"),
                "5": safeString(service.vehicle.plateNumber, "-"),
                "6": safeString(service.scheduledStartTime ? format(new Date(service.scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es }) : "-", "-"),
                "7": safeString(service.origin, "-"),
                "8": safeString(service.driver.name, "-"),
                "9": safeString(service.driver.rut, "N/A"),
            };
    
            const response = await fetch('/api/notifications/whatsapp', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    to: formattedPhone,
                    contentVariables
                })
            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                 throw new Error(result.message || 'Failed to send WhatsApp from API.');
            }
            
            if (!firestore) return;
            await addDoc(collection(firestore, 'notifications'), {
                serviceId: service.id,
                clientId: service.clientId,
                type: 'DriverAssignedWhatsApp',
                message: `Notificación de asignación enviada por WhatsApp a ${formattedPhone}.`,
                sentDateTime: serverTimestamp(),
                isSent: true,
                recipientPhone: formattedPhone,
            });
            toast({ title: 'WhatsApp Enviado', description: `Notificación enviada a ${formattedPhone}.` });
    
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error Inesperado', description: e.message });
        }
    }

  const handleBulkSendAssignment = async () => {
    toast({ title: 'Iniciando Envío Masivo...', description: `Se notificarán ${selectedForBulkAction.length} servicios.` });
    
    let successCount = 0;
    let errorCount = 0;

    for (const serviceId of selectedForBulkAction) {
        const service = processedServices.find(s => s.id === serviceId);
        if (service) {
            try {
                await handleSendAssignmentEmail(service);
                successCount++;
            } catch (e) {
                errorCount++;
                console.error(`Failed to send email for ${serviceId}`, e);
            }
        } else {
            errorCount++;
        }
    }

    toast({ title: 'Envío Masivo Completado', description: `${successCount} notificaciones enviadas. ${errorCount} fallaron.` });
    setSelectedForBulkAction([]);
  }

  const handleBulkSendWhatsApp = async () => {
    toast({ title: 'Iniciando Envío Masivo por WhatsApp...', description: `Se notificarán ${selectedForBulkAction.length} servicios.` });
    
    let successCount = 0;
    let errorCount = 0;

    for (const serviceId of selectedForBulkAction) {
        const service = processedServices.find(s => s.id === serviceId);
        if (service) {
            try {
                await handleSendAssignmentWhatsApp(service);
                successCount++;
            } catch (e) {
                errorCount++;
            }
        } else {
            errorCount++;
        }
    }

    toast({ title: 'Envío Masivo Completado', description: `${successCount} notificaciones de WhatsApp enviadas. ${errorCount} fallaron.` });
    setSelectedForBulkAction([]);
  }

  return (
    <>
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <div>
            <h1 className="text-3xl font-bold tracking-tight">Monitor</h1>
            <p className="text-muted-foreground">
              Visualización de las prestaciones del día.
            </p>
        </div>
        <div className="flex items-center gap-2">
            {isBulkMode ? (
                <>
                    <Button onClick={handleBulkSendAssignment} disabled={selectedForBulkAction.length === 0}>
                        <Mail className="mr-2 h-4 w-4" />
                        Notificar por Email ({selectedForBulkAction.length})
                    </Button>
                    <Button onClick={handleBulkSendWhatsApp} disabled={selectedForBulkAction.length === 0}>
                        <MessageSquare className="mr-2 h-4 w-4" />
                        Notificar por WhatsApp ({selectedForBulkAction.length})
                    </Button>
                    <Button onClick={() => setIsBulkAssignDialogOpen(true)} disabled={selectedForBulkAction.length === 0}>
                        <UserCheck className="mr-2 h-4 w-4" />
                        Asignar Colaborador ({selectedForBulkAction.length})
                    </Button>
                    <Button variant="outline" onClick={() => { setIsBulkMode(false); setSelectedForBulkAction([]); }}>
                        Cancelar
                    </Button>
                </>
            ) : (
                <>
                    <Button variant="outline" onClick={() => setIsBulkMode(true)}>
                        <Mail className="mr-2 h-4 w-4" />
                        Acciones Masivas
                    </Button>
                    <Button asChild>
                        <Link href="/admin/services/new">
                            <PlusCircle className="mr-2 h-4 w-4" />
                            Agregar servicio
                        </Link>
                    </Button>
                </>
            )}
        </div>
      </header>

      <Card>
        <CardContent className="pt-6">
          <div className="mb-4 flex items-center gap-2">
            <p className="text-sm font-medium">Filtros Rápidos:</p>
            {Object.keys(quickFilterGroups).map(groupName => {
                const serviceNames = quickFilterGroups[groupName as keyof typeof quickFilterGroups];
                const serviceIds = serviceTypes?.filter(st => serviceNames.includes(st.name.toUpperCase())).map(st => st.id) || [];
                const isActive = serviceIds.length > 0 && serviceIds.every(id => selectedServiceTypes.includes(id));
                return (
                    <Button
                        key={groupName}
                        variant={isActive ? 'secondary' : 'outline'}
                        size="sm"
                        onClick={() => handleQuickFilterClick(groupName as keyof typeof quickFilterGroups)}
                    >
                        {groupName === 'Aeropuerto' && '✈️'}
                        {groupName === 'Revisión Técnica' && '🛠️'}
                        {groupName === 'Taxis' && '🚕'}
                        <span className="ml-2">{groupName}</span>
                    </Button>
                );
            })}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-4 mb-6">
            <Input
                type="date"
                value={dateFrom ? format(dateFrom, 'yyyy-MM-dd') : ''}
                onChange={(e) => setDateFrom(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)}
            />
            <Input
                type="date"
                value={dateTo ? format(dateTo, 'yyyy-MM-dd') : ''}
                onChange={(e) => setDateTo(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)}
            />
            
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="w-full justify-between">
                      <span>{selectedServiceTypes.length > 0 ? `${selectedServiceTypes.length} prestación(es)` : 'Todas las Prestaciones'}</span>
                      <ChevronDown className="h-4 w-4 opacity-50" />
                  </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-[--radix-dropdown-menu-trigger-width]">
                    {[...(serviceTypes || [])].sort((a,b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })).map(st => (
                      <DropdownMenuCheckboxItem
                          key={st.id}
                          checked={selectedServiceTypes.includes(st.id)}
                          onCheckedChange={(checked) => handleMultiSelectChange(setSelectedServiceTypes)(st.id, !!checked)}
                      >
                          {st.name}
                      </DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="w-full justify-between">
                      <span>{selectedDrivers.length > 0 ? `${selectedDrivers.length} colaborador(es)` : 'Todos los Colaboradores'}</span>
                      <ChevronDown className="h-4 w-4 opacity-50" />
                  </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-[--radix-popover-trigger-width]">
                  <DropdownMenuCheckboxItem
                      checked={selectedDrivers.includes('unassigned')}
                      onCheckedChange={(checked) => handleMultiSelectChange(setSelectedDrivers)('unassigned', !!checked)}
                  >
                      POR ASIGNAR
                  </DropdownMenuCheckboxItem>
                    {[...(drivers || [])].filter(d => d.isActive !== false).sort((a,b) => (`${a.name} ${a.lastName1 || ''}`.trim()).localeCompare((`${b.name} ${b.lastName1 || ''}`.trim()), 'es', { sensitivity: 'base' })).map(driver => (
                      <DropdownMenuCheckboxItem
                          key={driver.id}
                          checked={selectedDrivers.includes(driver.id)}
                          onCheckedChange={(checked) => handleMultiSelectChange(setSelectedDrivers)(driver.id, !!checked)}
                      >
                          {driver.name} {driver.lastName1}
                      </DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="w-full justify-between">
                      <span>{selectedCompanies.length > 0 ? `${selectedCompanies.length} empresa(s)` : 'Todas las Empresas'}</span>
                      <ChevronDown className="h-4 w-4 opacity-50" />
                  </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-[--radix-popover-trigger-width]">
                    {[...(companies || [])].sort((a,b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })).map(c => (
                      <DropdownMenuCheckboxItem
                          key={c.id}
                          checked={selectedCompanies.includes(c.id)}
                          onCheckedChange={(checked) => handleMultiSelectChange(setSelectedCompanies)(c.id, !!checked)}
                      >
                          {c.name}
                      </DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>
            
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="w-full justify-between">
                      <span>{selectedStatuses.length > 0 ? `${selectedStatuses.length} estado(s)` : 'Todos los Estados'}</span>
                      <ChevronDown className="h-4 w-4 opacity-50" />
                  </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-[--radix-dropdown-menu-trigger-width]">
                    {[...serviceStatuses].sort((a,b) => a.localeCompare(b, 'es', { sensitivity: 'base' })).map(s => (
                      <DropdownMenuCheckboxItem
                          key={s}
                          checked={selectedStatuses.includes(s)}
                          onCheckedChange={(checked) => handleMultiSelectChange(setSelectedStatuses)(s, !!checked)}
                      >
                          {s}
                      </DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <div className="flex gap-2">
                <Button variant="outline" className="w-full" onClick={handleClearFilters}>Limpiar</Button>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row justify-between items-center mb-4 gap-4">
            <div className='flex gap-2 items-center'>
                <p className='text-sm text-muted-foreground'>Mostrar</p>
                <Input 
                    className='inline-flex w-20 h-9' 
                    type='number' 
                    value={rowsPerPage}
                    onChange={(e) => {
                        const val = e.target.value === '' ? 0 : parseInt(e.target.value, 10);
                        setRowsPerPage(val >= 0 ? val : 0);
                        setCurrentPage(1);
                    }}
                />
                <p className='text-sm text-muted-foreground'>servicios</p>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Input
                  placeholder="Buscar en la tabla..."
                  value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                  className="w-full sm:w-64"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  {isBulkMode && (
                      <TableHead className='px-2'>
                        <Checkbox
                            checked={paginatedServices.filter(s => !s.emailNotified && s.driverId).length > 0 && paginatedServices.filter(s => !s.emailNotified && s.driverId).every(s => selectedForBulkAction.includes(s.id))}
                            onCheckedChange={(checked) => {
                                if (checked) {
                                    const selectableIds = paginatedServices.filter(s => !s.emailNotified && s.driverId).map(s => s.id);
                                    setSelectedForBulkAction(Array.from(new Set([...selectedForBulkAction, ...selectableIds])));
                                } else {
                                    const paginatedIds = paginatedServices.map(s => s.id);
                                    setSelectedForBulkAction(selectedForBulkAction.filter(id => !paginatedIds.includes(id)));
                                }
                            }}
                            aria-label="Seleccionar todos en esta página"
                        />
                      </TableHead>
                  )}
                  <TableHead className='whitespace-nowrap'>Hora</TableHead>
                  <TableHead className='whitespace-nowrap'>Empresa</TableHead>
                  <TableHead className='whitespace-nowrap'>Expediente</TableHead>
                  <TableHead className='whitespace-nowrap'>Prestación</TableHead>
                  <TableHead className='whitespace-nowrap'>Estado Prestación</TableHead>
                  <TableHead className='whitespace-nowrap'>Cliente</TableHead>
                  <TableHead className='whitespace-nowrap'>Dirección Origen</TableHead>
                  <TableHead className='whitespace-nowrap'>Patente</TableHead>
                  <TableHead className='whitespace-nowrap'>Marca</TableHead>
                  <TableHead className='whitespace-nowrap'>Modelo</TableHead>
                  <TableHead className='whitespace-nowrap'>Colaborador</TableHead>
                  <TableHead className='whitespace-nowrap'>Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                    Array.from({length: 10}).map((_, i) => (
                        <TableRow key={i}>
                            <TableCell colSpan={isBulkMode ? 13 : 12}><Skeleton className="h-6 w-full" /></TableCell>
                        </TableRow>
                    ))
                ) : servicesByDay.length > 0 ? (
                    servicesByDay.map(([day, servicesInDay]) => (
                        <React.Fragment key={day}>
                            <TableRow className="bg-muted/30 hover:bg-muted/30">
                                <TableCell colSpan={isBulkMode ? 13 : 12} className="py-3">
                                    <h3 className="font-semibold text-base text-foreground capitalize">
                                        {format(parseISO(day), "EEEE, d 'de' MMMM", { locale: es })}
                                    </h3>
                                </TableCell>
                            </TableRow>
                            {servicesInDay.map((service) => {
                                const highlight = getRowHighlight(service);
                                return (
                                <TableRow key={service.id} className={cn(highlight?.className)} data-state={selectedForBulkAction.includes(service.id) && "selected"}>
                                    {isBulkMode && (
                                        <TableCell className='px-2'>
                                            <TooltipProvider>
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <span className={!service.driverId ? "cursor-not-allowed" : ""}>
                                                            <Checkbox
                                                                checked={selectedForBulkAction.includes(service.id)}
                                                                onCheckedChange={(checked) => {
                                                                    if (checked) {
                                                                        setSelectedForBulkAction([...selectedForBulkAction, service.id]);
                                                                    } else {
                                                                        setSelectedForBulkAction(selectedForBulkAction.filter(id => id !== service.id));
                                                                    }
                                                                }}
                                                                disabled={!service.driverId}
                                                                aria-label="Seleccionar fila"
                                                            />
                                                        </span>
                                                    </TooltipTrigger>
                                                    {!service.driverId && (
                                                        <TooltipContent>
                                                            <p>Se requiere un conductor asignado.</p>
                                                        </TooltipContent>
                                                    )}
                                                </Tooltip>
                                            </TooltipProvider>
                                        </TableCell>
                                    )}
                                    <TableCell className="whitespace-nowrap">
                                        {highlight ? (
                                            <TooltipProvider>
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <span className="inline-flex items-center">
                                                          <highlight.Icon className="h-4 w-4 mr-2 -ml-1" />
                                                          {format(parseISO(service.scheduledStartTime), 'HH:mm', { locale: es })}
                                                        </span>
                                                    </TooltipTrigger>
                                                    <TooltipContent>
                                                        <p>{highlight.tooltip}</p>
                                                    </TooltipContent>
                                                </Tooltip>
                                            </TooltipProvider>
                                        ) : format(parseISO(service.scheduledStartTime), 'HH:mm', { locale: es })}
                                    </TableCell>
                                    <TableCell className="whitespace-nowrap">{service.companyName || service.client.company || 'N/A'}</TableCell>
                                    <TableCell className="font-mono text-xs whitespace-nowrap">{service.prestacionIdentifier}</TableCell>
                                    <TableCell className="whitespace-nowrap">{service.serviceType.name}</TableCell>
                                    <TableCell className="whitespace-nowrap">
                                      <Badge className={cn('border font-normal', statusColors[service.status])}>
                                          {service.status}
                                      </Badge>
                                    </TableCell>
                                    <TableCell className="whitespace-nowrap">{service.client.name}</TableCell>
                                    <TableCell className="max-w-xs">
                                        <AddressMapTooltip origin={service.origin} destination={service.destination} />
                                    </TableCell>
                                    <TableCell className="whitespace-nowrap">{service.vehicle.plateNumber}</TableCell>
                                    <TableCell className="whitespace-nowrap">{service.vehicle.model.manufacturer.name}</TableCell>
                                    <TableCell className="whitespace-nowrap">{service.vehicle.model.name}</TableCell>
                                    <TableCell className="whitespace-nowrap">{service.driver ? `${service.driver.name} ${service.driver.lastName1 || ''}`.trim() : 'POR ASIGNAR'}</TableCell>
                                    <TableCell>
                                    <div className="flex gap-1">
                                        <Button variant="ghost" size="icon" className="h-7 w-7 bg-green-100 text-green-700 hover:bg-green-200 hover:text-green-800" title="Editar Prestación" onClick={() => { setSelectedService(service); setIsEditDialogOpen(true); }}><FileText className="h-4 w-4" /></Button>
                                        <Button asChild variant="ghost" size="icon" className="h-7 w-7 bg-indigo-100 text-indigo-700 hover:bg-indigo-200 hover:text-indigo-800" title="Ver Bitácora"><Link href={`/admin/services/${service.id}#log`}><History className="h-4 w-4" /></Link></Button>
                                        <Button variant="ghost" size="icon" className={cn("h-7 w-7", service.emailNotified ? "bg-green-100 text-green-700 hover:bg-green-200 hover:text-green-800" : "bg-blue-100 text-blue-700 hover:bg-blue-200 hover:text-blue-800")} title="Notificar Asignación por Email" onClick={() => handleSendAssignmentEmail(service)}><Mail className="h-4 w-4" /></Button>
                                        <Button variant="ghost" size="icon" className={cn("h-7 w-7", service.whatsAppNotified ? "bg-green-100 text-green-700 hover:bg-green-200 hover:text-green-800" : "bg-blue-100 text-blue-700 hover:bg-blue-200 hover:text-blue-800")} title="Notificar Asignación por WhatsApp" onClick={() => handleSendAssignmentWhatsApp(service)}><MessageSquare className="h-4 w-4" /></Button>
                                        <Button as="a" href={`tel:${service.client.phone}`} onClick={(e) => {if (!service.client.phone) e.preventDefault();}} variant="ghost" size="icon" className="h-7 w-7 bg-sky-100 text-sky-700 hover:bg-sky-200 hover:text-sky-800 disabled:bg-gray-100 disabled:text-gray-400" title="Llamar al Cliente" disabled={!service.client.phone}><Phone className="h-4 w-4" /></Button>
                                        <Button as="a" href={`https://wa.me/${service.client.phone?.replace(/\D/g, '')}`} onClick={(e) => {if (!service.client.phone) e.preventDefault();}} target="_blank" rel="noopener noreferrer" variant="ghost" size="icon" className="h-7 w-7 bg-teal-100 text-teal-700 hover:bg-teal-200 hover:text-teal-800 disabled:bg-gray-100 disabled:text-gray-400" title="Chatear con Cliente por WhatsApp" disabled={!service.client.phone}>
                                            <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.048-.67.15-.197.198-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.099-.198.05-.371-.025-.52l-.968-2.323c-.222-.511-.445-.588-.644-.588-.197 0-.42.025-.618.025-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871-.118.571-.355 1.758-2.16 2.006-2.864.248-.704.248-1.289.173-1.414-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.89 9.89 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c0-5.455 4.436-9.891 9.891-9.891 2.72 0 5.291 1.056 7.243 2.996s2.996 4.522 2.996 7.243-1.056 5.291-2.996 7.243a9.87 9.87 0 0 1-7.243 2.996zm0-18c-4.411 0-8 3.589-8 8s3.589 8 8 8 8-3.589 8-8-3.589-8-8-8z"/></svg>
                                        </Button>
                                        <Button variant="ghost" size="icon" className="h-7 w-7 bg-orange-100 text-orange-700 hover:bg-orange-200 hover:text-orange-800" title="Asignar Colaborador" onClick={() => { setSelectedService(service); setIsAssignDriverDialogOpen(true); }}><UserCheck className="h-4 w-4" /></Button>
                                        <Button variant="ghost" size="icon" className="h-7 w-7 bg-red-100 text-red-700 hover:bg-red-200 hover:text-red-800" title="Anular Servicio" onClick={() => { setServiceToAnular(service); setIsAnularDialogOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
                                    </div>
                                    </TableCell>
                                </TableRow>
                                );
                            })}
                        </React.Fragment>
                    ))
                ) : (
                    <TableRow>
                        <TableCell colSpan={isBulkMode ? 13 : 12} className="text-center text-muted-foreground py-10">
                            No se encontraron servicios para los filtros seleccionados.
                        </TableCell>
                    </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
           <div className="flex items-center justify-between pt-4">
              <div className="text-sm text-muted-foreground">
                {totalServices > 0 ? `Página ${currentPage} de ${totalPages}.` : ''} Total de {totalServices} servicios.
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                  disabled={currentPage === 1 || totalPages === 0}
                >
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                  disabled={currentPage === totalPages || totalPages === 0}
                >
                  Siguiente
                </Button>
              </div>
            </div>
        </CardContent>
      </Card>
    </div>
    <EditServiceDialog
        isOpen={isEditDialogOpen}
        setIsOpen={setIsEditDialogOpen}
        service={selectedService}
        clients={clients ?? []}
        drivers={drivers ?? []}
        serviceTypes={serviceTypes ?? []}
    />
     <AssignDriverDialog
        isOpen={isAssignDriverDialogOpen}
        setIsOpen={setIsAssignDriverDialogOpen}
        service={selectedService}
        drivers={drivers ?? []}
    />
     <EmailMissingDialog
        isOpen={isEmailMissingDialogOpen}
        setIsOpen={setIsEmailMissingDialogOpen}
        service={selectedService}
        onEmailSubmit={(email) => {
            if (selectedService) {
                const updatedService = { ...selectedService, client: { ...selectedService.client, email }};
                handleSendAssignmentEmail(updatedService);
            }
        }}
    />
    <PhoneMissingDialog
        isOpen={isPhoneMissingDialogOpen}
        setIsOpen={setIsPhoneMissingDialogOpen}
        service={selectedService}
        onPhoneSubmit={(phone) => {
            if (selectedService) {
                const updatedService = { ...selectedService, client: { ...selectedService.client, phone }};
                handleSendAssignmentWhatsApp(updatedService);
            }
        }}
    />
    <BulkAssignDriverDialog
        isOpen={isBulkAssignDialogOpen}
        setIsOpen={setIsBulkAssignDialogOpen}
        selectedServiceIds={selectedForBulkAction}
        drivers={drivers ?? []}
        services={processedServices}
        onSuccess={() => {
            setIsBulkAssignDialogOpen(false);
            setSelectedForBulkAction([]);
        }}
    />
     <AnularServicioDialog
        isOpen={isAnularDialogOpen}
        setIsOpen={setIsAnularDialogOpen}
        serviceIds={serviceToAnular ? [serviceToAnular.id] : []}
        onSuccess={() => {
            setServiceToAnular(null);
        }}
    />
    </>
  );
}
