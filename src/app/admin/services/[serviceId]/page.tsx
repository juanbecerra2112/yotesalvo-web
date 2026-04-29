

'use client';

import React, { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { doc, collection, query, addDoc, serverTimestamp, Timestamp, where, getDocs, updateDoc, writeBatch, deleteDoc, orderBy } from 'firebase/firestore';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams, useRouter } from 'next/navigation';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ChevronLeft, Loader2, FilePenLine, Trash2, PlusCircle, Mail, FileText } from 'lucide-react';

import ServiceLogDialog from '@/app/driver/components/ServiceLogDialog';
import { sendAssignmentNotification } from '@/ai/flows/send-assignment-notification-flow';

import type { Service, Client, Driver, Vehicle, VehicleModel, VehicleManufacturer, ServiceType, ServiceStatus, Company } from '@/lib/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Combobox } from '@/components/ui/combobox';
import { PlacesAutocomplete } from '@/components/ui/places-autocomplete';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';


// Define the raw types as they are in Firestore
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string;![CDATA[

'use client';

import React, { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { doc, collection, query, addDoc, serverTimestamp, Timestamp, where, getDocs, updateDoc, writeBatch, deleteDoc, orderBy } from 'firebase/firestore';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams, useRouter } from 'next/navigation';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ChevronLeft, Loader2, FilePenLine, Trash2, PlusCircle, Mail, FileText } from 'lucide-react';

import ServiceLogDialog from '@/app/driver/components/ServiceLogDialog';
import { sendAssignmentNotification } from '@/ai/flows/send-assignment-notification-flow';

import type { Service, Client, Driver, Vehicle, VehicleModel, VehicleManufacturer, ServiceType, ServiceStatus, Company } from '@/lib/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Combobox } from '@/components/ui/combobox';
import { PlacesAutocomplete } from '@/components/ui/places-autocomplete';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';


// Define the raw types as they are in Firestore
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string; vehicleId: string; serviceTypeId: string; expedienteId?: string; clientInternalId?: string; serviceFormEntryId?: string; reportUrl?: string; createdAt?: string; };
type RawVehicle = Omit<Vehicle, 'id' | 'model' | 'plateNumber'> & { id: string; modelId: string; plateNumber: string; };
interface RawVehicleModel {
    id: string;
    name: string;
    manufacturerId: string;
}


const serviceStatuses: ServiceStatus[] = [
  'POR ASIGNAR', 'ASIGNADO', 'EN CURSO', 'FINALIZADO', 'FALLIDO',
  'ANULADO', 'CERRADO', 'PENDIENTE REVISION', 'SOLICITADO', 'SOLICITADU'
];

const prestacionSchema = z.object({
  id: z.string().optional(),
  status: z.enum(serviceStatuses).optional().or(z.literal('')),
  serviceTypeId: z.string().optional().or(z.literal('')),
  prestacionIdentifier: z.string().optional().or(z.literal('')),
  driverId: z.string().optional().or(z.literal('')),
  flightNumber: z.string().optional().or(z.literal('')),
  origin: z.string().optional().or(z.literal('')),
  destination: z.string().optional().or(z.literal('')),
  scheduledDate: z.date().optional(),
  scheduledTime: z.string().optional().or(z.literal('')),
  totalPrice: z.coerce.number().optional(),
  valorColaborador: z.coerce.number().optional(),
  notes: z.string().optional().or(z.literal('')),
  // Add fields that are not directly edited but needed for context
  clientId: z.string().optional(),
  vehicleId: z.string().optional(),
  clientName: z.string().optional(),
  driverName: z.string().optional(),
  serviceTypeName: z.string().optional(),
  createdAt: z.string().optional(),
});

const expedienteSchema = z.object({
  clientName: z.string().min(1, "Los nombres del cliente son requeridos."),
  clientLastName1: z.string().optional(),
  clientLastName2: z.string().optional(),
  clientRut: z.string().optional(),
  clientCompany: z.string().optional(),
  companyId: z.string().optional(),
  clientEmail: z.string().email("Email no válido.").optional().or(z.literal('')),
  clientPhoneCode: z.string().optional(),
  clientPhoneNumber: z.string().optional(),
  clientInternalId: z.string().optional(),
  contract: z.string().optional(),
  plateNumber: z.string().optional().transform(val => val ? val.toUpperCase() : ""),
  color: z.string().optional().transform(val => val ? val.toUpperCase() : ""),
  manufacturerId: z.string().optional(),
  modelId: z.string().optional(),
  prestaciones: z.array(prestacionSchema),
});

type ExpedienteFormData = z.infer<typeof expedienteSchema>;


function EditPrestacionDialog({
  isOpen,
  setIsOpen,
  prestacion,
  onSave,
  drivers,
  serviceTypes,
  expedienteServices,
}: {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  prestacion: any | null;
  onSave: (data: any) => void;
  drivers: Driver[];
  serviceTypes: ServiceType[];
  expedienteServices: RawService[] | null;
}) {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const { register, handleSubmit, control, reset, watch, formState: { isSubmitting, errors } } = useForm({
        resolver: zodResolver(prestacionSchema.omit({clientId: true, vehicleId: true, clientName: true, driverName: true, serviceTypeName: true, createdAt: true})),
    });

    const serviceTypeOptions = useMemo(() => [...(serviceTypes || [])].sort((a,b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })).map(st => ({ value: st.id, label: st.name })), [serviceTypes]);
    const driverOptions = useMemo(() => [...(drivers || [])].filter(d => d.isActive !== false).sort((a,b) => (`${a.name || ''} ${a.lastName1 || ''}`.trim()).localeCompare((`${b.name || ''} ${b.lastName1 || ''}`.trim()), 'es', { sensitivity: 'base' })).map(d => ({ value: d.id, label: `${d.name || ''} ${d.lastName1 || ''}`.trim() })), [drivers]);
    const watchedServiceTypeId = watch('serviceTypeId');
    const serviceTypeName = useMemo(() => serviceTypes?.find(st => st.id === watchedServiceTypeId)?.name || '', [watchedServiceTypeId, serviceTypes]);
    const isAirportService = serviceTypeName.toUpperCase().includes('AEROPUERTO');

    useEffect(() => {
        if (prestacion) {
            const serviceDate = prestacion.scheduledDate ? new Date(prestacion.scheduledDate) : new Date();
            reset({
                ...prestacion,
                scheduledDate: serviceDate,
                scheduledTime: prestacion.scheduledTime || format(serviceDate, 'HH:mm'),
            });
        }
    }, [prestacion, reset]);

    const onSubmit = async (data: any) => {
        console.log("🚀 AHORA SÍ: Botón Guardar del Modal Presionado");
        if (!firestore || !user || !prestacion) return;

        const prestacionToUpdate = prestacion;
        
        try {
            const batch = writeBatch(firestore);
            const serviceRef = doc(firestore, 'services', prestacionToUpdate.id);
            
            const originalPrestacion = expedienteServices?.find(p => p.id === prestacionToUpdate.id);
            const changes = [];
            if (originalPrestacion?.status !== data.status) changes.push(`Estado: ${data.status}`);
            if (originalPrestacion?.driverId !== (data.driverId || null)) changes.push(`Colaborador cambiado.`);
            
            if (changes.length > 0) {
                const logRef = doc(collection(firestore, 'services', prestacionToUpdate.id, 'logs'));
                 batch.set(logRef, {
                    serviceId: prestacionToUpdate.id,
                    userId: user.uid,
                    userName: user.displayName || user.email,
                    userAvatar: user.photoURL,
                    timestamp: serverTimestamp(),
                    eventType: 'EDICION',
                    description: `Se modificó la prestación: ${changes.join(', ')}`,
                });
            }
            
            const { scheduledDate, scheduledTime, ...restOfData } = data;
            
            const cleanRestOfData = Object.fromEntries(
                Object.entries(restOfData).filter(([, value]) => value !== '' && value !== undefined && value !== null)
            );

            const payload: any = { ...cleanRestOfData };

            if(scheduledDate && scheduledTime) {
                const finalDate = new Date(scheduledDate);
                const [hours, minutes] = scheduledTime.split(':');
                if (!isNaN(parseInt(hours)) && !isNaN(parseInt(minutes))) {
                    finalDate.setHours(parseInt(hours, 10));
                    finalDate.setMinutes(parseInt(minutes, 10));
                    payload.scheduledStartTime = finalDate.toISOString();
                }
            }

            const serviceType = serviceTypes?.find(st => st.id === data.serviceTypeId);
            const driver = drivers?.find(d => d.id === data.driverId);

            if(data.serviceTypeId) {
                payload.serviceTypeId = data.serviceTypeId;
                payload.serviceTypeName = serviceType?.name || '';
            }

            if(data.hasOwnProperty('driverId')) {
                payload.driverId = data.driverId || null;
                payload.driverName = driver ? `${driver.name} ${driver.lastName1 || ''}`.trim() : 'POR ASIGNAR';
            }

            // Always include status, even if unchanged
            payload.status = data.status;


            batch.update(serviceRef, payload);

            await batch.commit();
            console.log("✅ FIRESTORE OK. Llamando API Notificación...");
            toast({ title: 'Prestación actualizada correctamente.' });

            if (data.driverId) {
                try {
                    await sendAssignmentNotification({ serviceId: prestacionToUpdate.id! });
                    console.log("📨 CORREO ENVIADO/LLAMADO CORRECTAMENTE");
                } catch (notificationError: any) {
                    console.error("❌ ERROR EN CORREO:", notificationError);
                    toast({
                        variant: "destructive",
                        title: "Error de Notificación (no bloqueante)",
                        description: `La prestación se guardó, pero la notificación por correo falló.`,
                    });
                }
            }

            setIsOpen(false);
            onSave(data); // This is to update the parent form's state if needed.
        } catch(e: any) {
            console.error("Error updating prestacion:", e);
            toast({ variant: 'destructive', title: 'Error', description: `No se pudo actualizar la prestación: ${e.message}`});
        }
    };

    if (!prestacion) return null;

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
                    <DialogTitle>Editar Prestación</DialogTitle>
                    <DialogDescription>ID: {prestacion.id || 'Nueva Prestación'}</DialogDescription>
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
                                                {[...serviceStatuses].sort((a,b) => a.localeCompare(b, 'es', { sensitivity: 'base' })).map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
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
                                </div>
                                 <div className="space-y-2">
                                    <Label>Hora</Label>
                                    <Input type="time" {...register('scheduledTime')} />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label>Origen</Label>
                                <Controller name="origin" control={control} render={({ field }) => <PlacesAutocomplete value={field.value || ''} onChange={field.onChange} placeholder="Ingresar dirección de origen..." />} />
                            </div>
                            <div className="space-y-2">
                                <Label>Destino</Label>
                                <Controller name="destination" control={control} render={({ field }) => <PlacesAutocomplete value={field.value || ''} onChange={field.onChange} placeholder="Ingresar dirección de destino..." />} />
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

export default function ServiceDetailsPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();
    const router = useRouter();
    const { toast } = useToast();

    // Dialog state
    const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
    const [selectedPrestacionForEdit, setSelectedPrestacionForEdit] = useState<{prestacion: any, index: number} | null>(null);
    
    const [initialServiceIds, setInitialServiceIds] = useState<string[]>([]);

    const serviceRef = useMemoFirebase(() => (firestore && user && serviceId) ? doc(firestore, 'services', serviceId) : null, [firestore, user, serviceId]);
    const { data: service, isLoading: isLoadingService } = useDoc<RawService>(serviceRef);
    const expedienteId = service?.expedienteId;

    const expedienteServicesQuery = useMemoFirebase(() =>
        (firestore && user && expedienteId) ? query(collection(firestore, 'services'), where('expedienteId', '==', expedienteId), orderBy('createdAt', 'asc')) : null,
        [firestore, user, expedienteId]
    );
    const { data: expedienteServices, isLoading: isLoadingExpediente } = useCollection<RawService>(expedienteServicesQuery);

    const clientsQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'clients') : null, [firestore, user]);
    const driversQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'drivers') : null, [firestore, user]);
    const vehiclesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicles') : null, [firestore, user]);
    const modelsQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleModels') : null, [firestore, user]);
    const manufacturersQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, user]);
    const companiesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'companies') : null, [firestore]);
    const serviceTypesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'serviceTypes') : null, [firestore, user]);
    
    const { data: companies, isLoading: isLoadingCompanies } = useCollection<Company>(companiesQuery);
    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<RawVehicle>(vehiclesQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const { register, handleSubmit, control, setValue, watch, getValues, formState: { isSubmitting, errors }, reset } = useForm<ExpedienteFormData>({
        resolver: zodResolver(expedienteSchema),
        defaultValues: { prestaciones: [] }
    });
     const { fields, append, remove, update } = useFieldArray({
        control,
        name: "prestaciones"
    });

    const selectedManufacturerId = watch('manufacturerId');
    const filteredModels = useMemo(() => {
        if (!models || !selectedManufacturerId) return [];
        return [...models].filter(model => model.manufacturerId === selectedManufacturerId).sort((a,b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
    }, [models, selectedManufacturerId]);

    const isLoading = isAuthLoading || isLoadingService || isLoadingExpediente || isLoadingClients || isLoadingDrivers || isLoadingVehicles || isLoadingModels || isLoadingManufacturers || isLoadingServiceTypes || isLoadingCompanies;

    const clientMap = useMemo(() => new Map(clients?.map(c => [c.id, c])), [clients]);
    const driverMap = useMemo(() => new Map(drivers?.map(d => [d.id, d])), [drivers]);
    const serviceTypeMap = useMemo(() => new Map(serviceTypes?.map(st => [st.id, st])), [serviceTypes]);
    
    // This effect runs once when all data is loaded to populate the form
    useEffect(() => {
        if (isLoading || !expedienteServices || !clients || !vehicles || !models) return;
        
        const sortedExpedienteServices = [...expedienteServices].sort((a, b) => {
            const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return dateA - dateB;
        });

        const mainService = sortedExpedienteServices[0];
        if (!mainService) return;

        const client = clientMap.get(mainService.clientId);
        const vehicle = vehicles.find(v => v.id === mainService.vehicleId);
        const model = vehicle ? models.find(m => m.id === vehicle.modelId) : undefined;
        const company = companies?.find(c => c.name.toUpperCase() === (client?.company || '').toUpperCase());

        const clientFullName = client?.name || '';
        const nameParts = clientFullName.split(' ');
        const firstName = nameParts.shift() || '';
        const lastName1 = nameParts.shift() || '';
        const lastName2 = nameParts.join(' ');
        
        reset({
            clientName: firstName,
            clientLastName1: lastName1,
            clientLastName2: lastName2,
            clientRut: client?.rut || '',
            clientCompany: client?.company || '',
            companyId: company?.id || '',
            clientEmail: client?.email || '',
            clientPhoneCode: client?.phone?.split(' ')[0] || '+56',
            clientPhoneNumber: client?.phone?.split(' ').slice(1).join(' ') || '',
            clientInternalId: mainService.clientInternalId || '',
            contract: mainService.contract || '',
            plateNumber: vehicle?.plateNumber || '',
            color: vehicle?.color || '',
            manufacturerId: model?.manufacturerId || '',
            modelId: vehicle?.modelId || '',
            prestaciones: sortedExpedienteServices.map(s => {
                const serviceDate = s.scheduledStartTime ? parseISO(s.scheduledStartTime) : new Date();
                return {
                    ...s,
                    scheduledDate: serviceDate,
                    scheduledTime: format(serviceDate, 'HH:mm'),
                };
            }),
        });

        setInitialServiceIds(sortedExpedienteServices.map(s => s.id));

    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isLoading, expedienteServices, clients, vehicles, models, companies, clientMap]);

    const expedienteTotals = useMemo(() => {
        return fields.reduce((acc, s: any) => {
            const price = Number(s.totalPrice) || 0;
            const cost = Number(s.valorColaborador) || 0;
            acc.totalPrice += price;
            acc.totalCost += cost;
            acc.totalProfit += price - cost;
            return acc;
        }, { totalPrice: 0, totalCost: 0, totalProfit: 0 });
    }, [fields]);

    const onExpedienteSubmit = async (data: ExpedienteFormData) => {
        console.log("🚀 BOTÓN GUARDAR GENERAL PRESIONADO - Iniciando proceso");
        if (!firestore || !service || !user || !expedienteServices) return;
        
        try {
            const batch = writeBatch(firestore);
            
            const mainService = expedienteServices[0];
            if (!mainService) throw new Error("No hay servicio principal en el expediente.");
            
            const clientId = mainService.clientId;
            const vehicleId = mainService.vehicleId;
            const fullPhoneNumber = `${data.clientPhoneCode || ''} ${data.clientPhoneNumber || ''}`.trim();
            const clientFullName = [data.clientName, data.clientLastName1, data.clientLastName2].filter(Boolean).join(' ').trim().toUpperCase();
            
            const clientUpdates: {[k: string]: any} = { 
                name: clientFullName || '', 
                rut: data.clientRut?.toUpperCase() || '', 
                company: data.clientCompany?.toUpperCase() || '', 
                email: data.clientEmail || '', 
                phone: fullPhoneNumber, 
            };
            Object.keys(clientUpdates).forEach(key => clientUpdates[key] === undefined && delete clientUpdates[key]);
            batch.update(doc(firestore, 'clients', clientId), clientUpdates);
            
            const vehiclePayload: {[k: string]: any} = {
                plateNumber: data.plateNumber ?? '',
                color: data.color ?? '',
                modelId: data.modelId ?? '',
            };
            Object.keys(vehiclePayload).forEach(key => vehiclePayload[key] === undefined && delete vehiclePayload[key]);
            batch.update(doc(firestore, 'vehicles', vehicleId), vehiclePayload);
            
            const manufacturerName = manufacturers?.find(m => m.id === data.manufacturerId)?.name || '';
            const modelName = models?.find(m => m.id === data.modelId)?.name || '';
            
            const newPrestacionesMap = new Map(data.prestaciones.map(p => [p.id, p]));

            // Process updates and new items
            for (const prestacion of data.prestaciones) {
                const originalPrestacion = expedienteServices?.find(p => p.id === prestacion.id);
                const serviceType = serviceTypes?.find(st => st.id === prestacion.serviceTypeId);
                const serviceTypeName = serviceType?.name || 'Prestación desconocida';

                if (originalPrestacion) { // It's an update
                    const changes = [];
                    if (originalPrestacion.status !== prestacion.status) changes.push(`Estado cambiado de "${originalPrestacion.status}" a "${prestacion.status}".`);
                    if (originalPrestacion.driverId !== (prestacion.driverId || null)) {
                        const oldDriverName = driverMap.get(originalPrestacion.driverId)?.name || 'Nadie';
                        const newDriverName = driverMap.get(prestacion.driverId)?.name || 'Nadie';
                        changes.push(`Colaborador cambiado de "${oldDriverName}" a "${newDriverName}".`);
                    }
                    if (originalPrestacion.totalPrice !== prestacion.totalPrice) changes.push(`Valor Cliente cambiado.`);
                    if (originalPrestacion.valorColaborador !== prestacion.valorColaborador) changes.push(`Valor Colaborador cambiado.`);
                    
                    if (changes.length > 0) {
                        const logRef = doc(collection(firestore, 'services', prestacion.id!, 'logs'));
                        batch.set(logRef, {
                            serviceId: prestacion.id,
                            userId: user.uid,
                            userName: user.displayName || user.email,
                            userAvatar: user.photoURL,
                            timestamp: serverTimestamp(),
                            eventType: 'EDICION',
                            description: `Se modificó la prestación "${serviceTypeName}":\n- ${changes.join('\n- ')}`,
                        });
                    }
                } else { // It's new
                     const newServiceRef = doc(collection(firestore, 'services'));
                     prestacion.id = newServiceRef.id; // Assign ID for subsequent steps
                     
                     const newLogRef = doc(collection(firestore, 'services', newServiceRef.id, 'logs'));
                     batch.set(newLogRef, {
                         serviceId: newServiceRef.id,
                         userId: user.uid,
                         userName: user.displayName || user.email,
                         timestamp: serverTimestamp(),
                         eventType: 'CREACION',
                         description: `Se añadió la prestación "${serviceTypeName}" al expediente.`,
                     });
                }
            }

            // Process deletions
            const deletedIds = initialServiceIds.filter(id => !newPrestacionesMap.has(id));
            for (const deletedId of deletedIds) {
                const originalPrestacion = expedienteServices?.find(p => p.id === deletedId);
                const serviceTypeName = serviceTypeMap.get(originalPrestacion?.serviceTypeId || '')?.name || 'Prestación desconocida';
                
                const logRef = doc(collection(firestore, 'services', mainService.id, 'logs'));
                batch.set(logRef, {
                    serviceId: mainService.id,
                    userId: user.uid,
                    userName: user.displayName || user.email,
                    timestamp: serverTimestamp(),
                    eventType: 'ELIMINACION',
                    description: `Se eliminó la prestación "${serviceTypeName}" (ID: ${deletedId.substring(0,5)}...) del expediente.`,
                });
                
                batch.delete(doc(firestore, 'services', deletedId));
            }
            
            // Final loop to set/update all documents
            for (const prestacion of data.prestaciones) {
                const { scheduledDate, scheduledTime, ...prestacionData } = prestacion;
                
                let scheduledStartTimeISO: string | undefined;
                if (prestacion.scheduledDate) {
                    const finalDate = new Date(prestacion.scheduledDate);
                    if (prestacion.scheduledTime) {
                        const [hours, minutes] = prestacion.scheduledTime.split(':');
                        if (!isNaN(parseInt(hours)) && !isNaN(parseInt(minutes))) {
                            finalDate.setHours(parseInt(hours, 10));
                            finalDate.setMinutes(parseInt(minutes, 10));
                        }
                    }
                    if (!isNaN(finalDate.getTime())) {
                        scheduledStartTimeISO = finalDate.toISOString();
                    }
                }
                
                const driver = drivers?.find(d => d.id === prestacion.driverId);
                const serviceType = serviceTypes?.find(st => st.id === prestacion.serviceTypeId);
                
                const serviceDocData: {[key: string]: any} = {
                    ...prestacionData,
                    expedienteId: expedienteId,
                    clientId,
                    vehicleId,
                    totalPrice: Number(prestacion.totalPrice) || 0,
                    valorColaborador: Number(prestacion.valorColaborador) || 0,
                    updatedAt: new Date().toISOString(),
                    contract: data.contract?.toUpperCase() ?? '',
                    clientInternalId: data.clientInternalId?.toUpperCase() ?? '',
                    clientName: clientFullName,
                    clientPhone: fullPhoneNumber,
                    clientEmail: data.clientEmail?.toLowerCase() ?? '',
                    companyName: companies?.find(c => c.id === data.companyId)?.name.toUpperCase() ?? '',
                    vehiclePlateNumber: data.plateNumber?.toUpperCase() ?? '',
                    vehicleManufacturerName: manufacturerName,
                    vehicleModelName: modelName,
                    driverName: driver ? `${driver.name} ${driver.lastName1 || ''}`.trim() : 'POR ASIGNAR',
                    serviceTypeName: serviceType?.name ?? '',
                };

                if (scheduledStartTimeISO) {
                    serviceDocData.scheduledStartTime = scheduledStartTimeISO;
                }

                const serviceRef = doc(firestore, 'services', prestacion.id!);
                
                Object.keys(serviceDocData).forEach(key => serviceDocData[key as keyof typeof serviceDocData] === undefined && delete (serviceDocData as any)[key]);

                if (!initialServiceIds.includes(prestacion.id!)) { // Is new
                    batch.set(serviceRef, { ...serviceDocData, createdAt: new Date().toISOString() });
                } else { // Is update
                    batch.update(serviceRef, serviceDocData);
                }
            }
            
            await batch.commit();
            console.log("✅ FIRESTORE OK. Llamando API Notificación...");
            toast({ title: "Expediente Actualizado", description: "Los cambios se han guardado exitosamente." });

            for (const prestacion of data.prestaciones) {
                if (prestacion.id && prestacion.driverId) {
                    const originalPrestacion = expedienteServices?.find(p => p.id === prestacion.id);
                    if (prestacion.driverId && (!originalPrestacion || originalPrestacion.driverId !== prestacion.driverId)) {
                        try {
                            await sendAssignmentNotification({ serviceId: prestacion.id! });
                            console.log("📨 CORREO ENVIADO/LLAMADO CORRECTAMENTE para prestacion " + prestacion.id);
                        } catch (notificationError) {
                            console.error("❌ ERROR EN CORREO para prestacion " + prestacion.id + ":", notificationError);
                        }
                    }
                }
            }
            
            router.refresh();

        } catch (error: any) {
            console.error("Error updating expediente:", error);
            toast({ variant: 'destructive', title: "Error", description: `No se pudo actualizar el expediente: ${error.message}` });
        }
    };
    
    if (isLoading) {
        return (
             <div className="flex flex-col gap-6">
                <header className="flex items-center gap-4">
                     <Button asChild variant="outline" size="icon" className="h-7 w-7">
                        <Link href="/admin/services">
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <h1 className="text-xl font-semibold md:text-2xl">Cargando Expediente...</h1>
                </header>
                <Card><CardContent className="pt-6"><Skeleton className="h-24 w-full" /></CardContent></Card>
                <Card><CardContent className="pt-6"><Skeleton className="h-48 w-full" /></CardContent></Card>
                <Card><CardContent className="pt-6"><Skeleton className="h-24 w-full" /></CardContent></Card>
            </div>
        )
    }
    
    if (!service) return <div>Servicio no encontrado.</div>;
    
    return (
      <>
        <form onSubmit={handleSubmit(onExpedienteSubmit)}>
            <div className="flex flex-col gap-6">
                <header className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <Button asChild variant="outline" size="icon" className="h-7 w-7">
                            <Link href="/admin/monitor">
                                <ChevronLeft className="h-4 w-4" />
                                <span className="sr-only">Volver</span>
                            </Link>
                        </Button>
                        <div>
                            <h1 className="text-xl font-semibold md:text-2xl">Expediente</h1>
                            <p className="text-sm text-muted-foreground">ID: {expedienteId}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button type="submit" disabled={isSubmitting}>
                            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Guardar Cambios
                        </Button>
                    </div>
                </header>

                <Card>
                    <CardHeader>
                        <CardTitle>Datos Generales del Expediente</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                             <div className="space-y-2">
                                <Label>Nombres Cliente</Label>
                                <Input {...register('clientName')} />
                                {errors.clientName && <p className="text-sm font-medium text-destructive">{errors.clientName.message}</p>}
                            </div>
                            <div className="space-y-2">
                                <Label>Apellido Paterno</Label>
                                <Input {...register('clientLastName1')} />
                            </div>
                            <div className="space-y-2">
                                <Label>Apellido Materno</Label>
                                <Input {...register('clientLastName2')} />
                            </div>
                            <div className="space-y-2">
                                <Label>RUT</Label>
                                <Input {...register('clientRut')} />
                            </div>
                            <div className="space-y-2 lg:col-span-2">
                                <Label>Teléfono</Label>
                                <div className="flex gap-2">
                                    <Input {...register('clientPhoneCode')} className="w-20" />
                                    <Input {...register('clientPhoneNumber')} className="flex-1" />
                                </div>
                            </div>
                            <div className="space-y-2 lg:col-span-2">
                                <Label>Correo Electrónico</Label>
                                <Input type="email" {...register('clientEmail')} className="normal-case"/>
                                {errors.clientEmail && <p className="text-sm font-medium text-destructive">{errors.clientEmail.message}</p>}
                            </div>
                            <div className="space-y-2">
                                <Label>Empresa</Label>
                                <Input {...register('clientCompany')} />
                            </div>
                            <div className="space-y-2">
                                <Label>ID Interno Cliente</Label>
                                <Input {...register('clientInternalId')} />
                            </div>
                            <div className="space-y-2">
                                <Label>Contrato</Label>
                                <Input {...register('contract')} />
                            </div>
                             <div className="space-y-2">
                                <Label>Patente</Label>
                                <Input {...register('plateNumber')} />
                            </div>
                            <div className="space-y-2">
                                <Label>Color</Label>
                                <Input {...register('color')} />
                            </div>
                            <div className="space-y-2">
                                <Label>Marca</Label>
                                <Controller
                                    name="manufacturerId"
                                    control={control}
                                    render={({ field }) => (
                                        <Select onValueChange={value => { field.onChange(value); setValue('modelId', ''); }} value={field.value ?? ''}>
                                            <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                                            <SelectContent>
                                                {isLoadingManufacturers ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                                    [...(manufacturers || [])].sort((a,b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })).map(man => <SelectItem key={man.id} value={man.id}>{man.name}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                    )}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label>Modelo</Label>
                                <Controller
                                    name="modelId"
                                    control={control}
                                    render={({ field }) => (
                                        <Select onValueChange={field.onChange} value={field.value ?? ''} disabled={!selectedManufacturerId}>
                                            <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                                            <SelectContent>
                                                {isLoadingModels ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                                    filteredModels.length > 0 ?
                                                        filteredModels.map(model => <SelectItem key={model.id} value={model.id}>{model.name}</SelectItem>)
                                                        : <SelectItem value="no-models" disabled>{selectedManufacturerId ? 'No hay modelos' : 'Seleccione una marca'}</SelectItem>
                                                }
                                            </SelectContent>
                                        </Select>
                                    )}
                                />
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle>Prestaciones del Expediente</CardTitle>
                        <Button type="button" variant="outline" size="sm" onClick={() => append({ 
                            id: undefined, 
                            status: 'POR ASIGNAR',
                            serviceTypeId: '',
                            prestacionIdentifier: '',
                            driverId: '',
                            flightNumber: '',
                            origin: '',
                            destination: '',
                            scheduledDate: new Date(),
                            scheduledTime: '',
                            totalPrice: 0,
                            valorColaborador: 0,
                            notes: '',
                        } as any)}>
                            <PlusCircle className="mr-2 h-4 w-4" />
                            Añadir Prestación
                        </Button>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Prestación</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead>Colaborador</TableHead>
                                    <TableHead className="text-right">Valor Cliente</TableHead>
                                    <TableHead className="text-right">Valor Colaborador</TableHead>
                                    <TableHead>Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {fields.map((field, index) => {
                                    const prestacion = field as any;
                                    const isFinalizado = prestacion.status === 'FINALIZADO' || prestacion.status === 'CERRADO';
                                    return (
                                    <TableRow key={field.id}>
                                        <TableCell className="font-medium">{serviceTypeMap.get(prestacion.serviceTypeId)?.name || 'N/A'}</TableCell>
                                        <TableCell>{prestacion.status}</TableCell>
                                        <TableCell>{driverMap.get(prestacion.driverId)?.name || 'No asignado'}</TableCell>
                                        <TableCell className="text-right font-mono">{prestacion.totalPrice?.toLocaleString('es-CL') || '$0'}</TableCell>
                                        <TableCell className="text-right font-mono">{prestacion.valorColaborador?.toLocaleString('es-CL') || '$0'}</TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex items-center justify-end gap-2">
                                                {isFinalizado && prestacion.reportUrl && (
                                                    <Button asChild variant="secondary" size="sm">
                                                        <a href={prestacion.reportUrl} target="_blank" rel="noopener noreferrer">
                                                            <FileText className="mr-2 h-4 w-4" />
                                                            Ver Reporte
                                                        </a>
                                                    </Button>
                                                )}
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => {
                                                        setSelectedPrestacionForEdit({prestacion: getValues(`prestaciones.${index}`), index});
                                                        setIsEditDialogOpen(true);
                                                    }}
                                                >
                                                    <FilePenLine className="mr-2 h-4 w-4" />
                                                    Editar
                                                </Button>
                                                 <Button type="button" variant="ghost" size="icon" className="text-destructive hover:bg-destructive/10" onClick={() => remove(index)}>
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )})}
                            </TableBody>
                             <tfoot className="border-t">
                                <TableRow>
                                    <TableCell colSpan={3} className="font-bold text-right">TOTALES</TableCell>
                                    <TableCell className="text-right font-bold font-mono">{expedienteTotals.totalPrice.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}</TableCell>
                                    <TableCell className="text-right font-bold font-mono">{expedienteTotals.totalCost.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}</TableCell>
                                    <TableCell colSpan={2} />
                                </TableRow>
                            </tfoot>
                        </Table>
                    </CardContent>
                </Card>

                <ServiceLogDialog serviceId={expedienteId} inline />
            </div>
        </form>
        
        {selectedPrestacionForEdit && (
             <EditPrestacionDialog
                isOpen={isEditDialogOpen}
                setIsOpen={setIsEditDialogOpen}
                prestacion={selectedPrestacionForEdit.prestacion}
                onSave={(data) => {
                    update(selectedPrestacionForEdit.index, { ...fields[selectedPrestacionForEdit.index], ...data });
                    setIsEditDialogOpen(false);
                }}
                drivers={drivers ?? []}
                serviceTypes={serviceTypes ?? []}
                expedienteServices={expedienteServices}
            />
        )}
      </>
    )
}
