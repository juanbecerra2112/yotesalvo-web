'use client';

import React, { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { doc, collection, query, addDoc, serverTimestamp, Timestamp, where, getDocs, updateDoc, writeBatch, deleteDoc, orderBy, getDoc } from 'firebase/firestore';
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
import { sendEmail } from '@/services/email';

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
type RawService = Omit<Service, 'client' | 'driver' | 'vehicle' | 'serviceType'> & { vehiclePlateNumber?: string; vehicleManufacturerName?: string; vehicleModelName?: string; };
type RawVehicle = Omit<Vehicle, 'id' | 'model' | 'plateNumber'> & { id: string; modelId: string; plateNumber: string; };
interface RawVehicleModel {
    id: string;
    name: string;
    manufacturerId: string;
}


const serviceStatuses: ServiceStatus[] = [
  'POR ASIGNAR', 'ASIGNADO', 'EN CURSO', 'FINALIZADO', 'FALLIDO',
  'ANULADO', 'CERRADO', 'PENDIENTE REVISION', 'PENDIENTE REVISION TAXI', 'SOLICITADO', 'SOLICITADU'
];

async function notifyDriver(
    firestore: any,
    service: any,
    driver: Driver,
    templateId: 'asignacion' | 'desasignacion' | 'finalizacion',
    user: any,
    clientInfo?: Client
): Promise<{ success: boolean; message: string }> {
    const settings = driver.notificationSettings;
    const preference = settings?.preferencias?.[templateId]?.email;

    if (!preference) return { success: true, message: "Envío omitido por preferencias." };

    try {
        const templateRef = doc(firestore, 'plantillas_notificaciones', templateId);
        const templateSnap = await getDoc(templateRef);
        if (!templateSnap.exists()) throw new Error(`La plantilla '${templateId}' no existe.`);

        const template = templateSnap.data();
        let subject = template.asunto || "Notificación";
        let body = template.cuerpo || "";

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
            '{{cliente_nombre}}': service.clientName || clientInfo?.name || 'N/A',
            '{{cliente_telefono}}': service.clientPhone || clientInfo?.phone || 'N/A',
            '{{cliente_email}}': service.clientEmail || clientInfo?.email || 'N/A',
            '{{cliente_id}}': service.prestacionIdentifier || service.id || 'N/A',
            '{{driver_id}}': driver.id,
        };

        for (const [key, value] of Object.entries(replacements)) {
            const regex = new RegExp(key.replace(/([\{\}])/g, '\\$1'), 'g');
            subject = subject.replace(regex, value);
            body = body.replace(regex, value);
        }

        const htmlBody = body.replace(/\n/g, '<br>');
        const recipientEmail = settings.emailOperativo || driver.email;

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
        console.error(`[NOTIFY] Error en ${templateId}:`, e);
        return { success: false, message: e.message };
    }
}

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
    clientId: z.string().optional(),
    vehicleId: z.string().optional(),
    clientName: z.string().optional(),
    driverName: z.string().optional(),
    serviceTypeName: z.string().optional(),
    createdAt: z.string().optional(),
    contratoEmpresa: z.string().optional().or(z.literal('')),
    contrato: z.string().optional().or(z.literal('')),
    estadoGeneral: z.string().optional().or(z.literal('')),
    idClienteInterno: z.string().optional().or(z.literal('')),
    observacionesGenerales: z.string().optional().or(z.literal('')),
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
    plateNumber: z.string().optional().transform(v => (v || '').toUpperCase()),
    color: z.string().optional().transform(v => (v || '').toUpperCase()),
    vehicleManufacturerName: z.string().optional(),
    vehicleModelName: z.string().optional(),
    prestaciones: z.array(prestacionSchema),
    contratoEmpresa: z.string().optional().or(z.literal('')),
    contrato: z.string().optional().or(z.literal('')),
    estadoGeneral: z.string().optional().or(z.literal('')),
    idClienteInterno: z.string().optional().or(z.literal('')),
    observacionesGenerales: z.string().optional().or(z.literal('')),
  });
  
type ExpedienteFormData = z.infer<typeof expedienteSchema>;


export function EditPrestacionDialog({ 
    isOpen, 
    setIsOpen, 
    prestacion, 
    drivers, 
    serviceTypes, 
    onSave 
}: any) {

    const { register, handleSubmit, control, watch, reset, formState: { isSubmitting } } = useForm({
        defaultValues: prestacion || {}
    });

    useEffect(() => {
        if (prestacion) {
            reset(prestacion);
        }
    }, [prestacion, reset]);

    const onSubmit = async (data: any) => {
        if (onSave) {
            onSave(data); 
        }
    };

    const serviceTypeOptions = serviceTypes?.map((st: any) => ({ label: st.name, value: st.id })) || [];
    const driverOptions = drivers?.map((d: any) => ({ label: `${d.name} ${d.lastName1 || ''}`.trim(), value: d.id })) || [];

    const currentServiceTypeId = watch('serviceTypeId');
    const selectedServiceType = serviceTypes?.find((st: any) => st.id === currentServiceTypeId);
    const isAirportService = selectedServiceType?.name?.toUpperCase().includes('AEROPUERTO');

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen} modal={false}>
            <DialogContent className="max-w-3xl" onPointerDownOutside={(e) => { if ((e.target as HTMLElement).closest('.pac-container')) e.preventDefault(); }}>
                <DialogHeader>
                    <DialogTitle>Editar Prestación</DialogTitle>
                    <DialogDescription>ID: {prestacion?.id || 'Nueva'}</DialogDescription>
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
                                                {serviceStatuses.map(s => (
                                                    <SelectItem key={s} value={s}>{s}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    )} />
                                </div>
                                <div className="space-y-2">
                                    <Label>Prestación</Label>
                                    <Controller name="serviceTypeId" control={control} render={({ field }) => (
                                        <Combobox options={serviceTypeOptions} value={field.value} onChange={field.onChange} placeholder="Seleccionar..." />
                                    )} />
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
                                <Controller name="driverId" control={control} render={({ field }) => (
                                    <Combobox options={driverOptions} value={field.value} onChange={field.onChange} placeholder="-- Por Asignar --" />
                                )} />
                            </div>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label>Fecha</Label>
                                    <Controller name="scheduledDate" control={control} render={({ field }) => { 
                                        const dateValue = field.value ? format(new Date(field.value), 'yyyy-MM-dd') : ''; 
                                        return <Input type="date" value={dateValue} onChange={(e) => field.onChange(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)} />; 
                                    }} />
                                </div>
                                 <div className="space-y-2">
                                     <Label>Hora</Label>
                                     <Input type="time" {...register('scheduledTime')} />
                                </div>
                            </div>
                            
                            <div className="space-y-2">
                                <Label>Origen</Label>
                                <Controller name="origin" control={control} render={({ field }) => (
                                    <PlacesAutocomplete value={field.value || ''} onChange={field.onChange} placeholder="Origen..." />
                                )} />
                            </div>
                            
                            <div className="space-y-2">
                                <Label>Destino</Label>
                                <Controller name="destination" control={control} render={({ field }) => (
                                    <PlacesAutocomplete value={field.value || ''} onChange={field.onChange} placeholder="Destino..." />
                                )} />
                            </div>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-2">
                                    <Label>Valor Cliente</Label>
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
                        <DialogClose asChild>
                            <Button type="button" variant="outline">Cancelar</Button>
                        </DialogClose>
                        <Button type="submit" disabled={isSubmitting}>
                            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar Cambios
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export default function ServiceDetailsPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();
    const router = useRouter();
    const { toast } = useToast();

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

    const clientsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'clients') : null, [firestore]);
    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const vehiclesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicles') : null, [firestore]);
    const companiesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'companies') : null, [firestore]);
    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    
    const { data: companies } = useCollection<Company>(companiesQuery);
    const { data: clients } = useCollection<Client>(clientsQuery);
    const { data: drivers } = useCollection<Driver>(driversQuery);
    const { data: vehicles } = useCollection<RawVehicle>(vehiclesQuery);
    const { data: serviceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const { register, handleSubmit, control, setValue, watch, getValues, formState: { isSubmitting, errors }, reset } = useForm<ExpedienteFormData>({
        resolver: zodResolver(expedienteSchema),
        defaultValues: { prestaciones: [] }
    });
     const { fields, append, remove, update } = useFieldArray({
        control,
        name: "prestaciones"
    });

    const isLoading = isAuthLoading || isLoadingService || isLoadingExpediente;

    useEffect(() => {
        if (isLoading || !expedienteServices || !clients || !vehicles) return;
        const sorted = [...expedienteServices].sort((a, b) => (a.createdAt ? new Date(a.createdAt).getTime() : 0) - (b.createdAt ? new Date(b.createdAt).getTime() : 0));
        const main = sorted[0]; if (!main) return;
        const client = clients.find(c => c.id === main.clientId);
        const vehicle = vehicles.find(v => v.id === main.vehicleId);
        const company = companies?.find(c => (c.name || '').toUpperCase() === (client?.company || '').toUpperCase());
        const nameParts = (client?.name || '').split(' ');
        reset({
            clientName: nameParts.shift() || '', clientLastName1: nameParts.shift() || '', clientLastName2: nameParts.join(' '),
            clientRut: client?.rut || '', clientCompany: client?.company || '', companyId: company?.id || '', clientEmail: client?.email || '',
            clientPhoneCode: client?.phone?.split(' ')[0] || '+56', clientPhoneNumber: client?.phone?.split(' ').slice(1).join(' ') || '',
            clientInternalId: main.clientInternalId || '', contract: main.contract || '', plateNumber: main.vehiclePlateNumber,
            color: vehicle?.color, vehicleManufacturerName: main.vehicleManufacturerName, vehicleModelName: main.vehicleModelName,
            prestaciones: sorted.map(s => { const d = s.scheduledStartTime ? parseISO(s.scheduledStartTime) : new Date(); return { ...s, scheduledDate: d, scheduledTime: format(d, 'HH:mm') }; }),
            contratoEmpresa: main.contratoEmpresa || '',
            contrato: main.contrato || '',
            estadoGeneral: main.estadoGeneral || '',
            idClienteInterno: main.idClienteInterno || '',
            observacionesGenerales: main.observacionesGenerales || '',
        });

        setInitialServiceIds(sorted.map(s => s.id));
    }, [isLoading, expedienteServices, clients, vehicles, companies, reset]);

    const onExpedienteSubmit = async (data: ExpedienteFormData) => {
        if (!firestore || !service || !user || !expedienteServices) return;
        try {
            const batch = writeBatch(firestore);
            const mainService = expedienteServices[0];
            const clientId = mainService.clientId;
            let vehicleId = mainService.vehicleId;
            const fullPhoneNumber = `${data.clientPhoneCode || ''} ${data.clientPhoneNumber || ''}`.trim();
            const clientFullName = [data.clientName, data.clientLastName1, data.clientLastName2].filter(Boolean).join(' ').trim().toUpperCase();
            
            batch.update(doc(firestore, 'clients', clientId), { name: clientFullName, rut: data.clientRut?.toUpperCase() || '', company: data.clientCompany?.toUpperCase() || '', email: data.clientEmail || '', phone: fullPhoneNumber });
            
            if (data.plateNumber) {
                const vehiclesRef = collection(firestore, 'vehicles');
                const q = query(vehiclesRef, where("plateNumber", "==", data.plateNumber));
                const snap = await getDocs(q);
                if (!snap.empty) { vehicleId = snap.docs[0].id; if(data.color) batch.update(doc(vehiclesRef, vehicleId), { color: data.color }); }
                else { const vRef = doc(vehiclesRef); vehicleId = vRef.id; batch.set(vRef, { plateNumber: data.plateNumber, color: data.color || '', modelId: '', vin: '', currentMileage: 0, isActive: true }); }
            }

            for (const prestacion of data.prestaciones) {
                const original = expedienteServices.find(p => p.id === prestacion.id);
                const sType = serviceTypes?.find(st => st.id === prestacion.serviceTypeId);
                const sTypeName = sType?.name || 'Servicio';
                
                let startISO = new Date().toISOString();
                if (prestacion.scheduledDate) {
                    const fd = new Date(prestacion.scheduledDate);
                    const [h, m] = (prestacion.scheduledTime || '00:00').split(':');
                    fd.setHours(parseInt(h), parseInt(m));
                    startISO = fd.toISOString();
                }

                const driver = drivers?.find(d => d.id === prestacion.driverId);
                const payload: any = {
                    ...prestacion, expedienteId, clientId, vehicleId, scheduledStartTime: startISO,
                    totalPrice: Number(prestacion.totalPrice) || 0, valorColaborador: Number(prestacion.valorColaborador) || 0,
                    updatedAt: new Date().toISOString(), contract: data.contract?.toUpperCase() ?? '', clientInternalId: data.clientInternalId?.toUpperCase() ?? '',
                    clientName: clientFullName, clientPhone: fullPhoneNumber, clientEmail: data.clientEmail?.toLowerCase() ?? '',
                    companyName: companies?.find(c => c.id === data.companyId)?.name.toUpperCase() ?? '',
                    vehiclePlateNumber: data.plateNumber, vehicleManufacturerName: data.vehicleManufacturerName, vehicleModelName: data.vehicleModelName,
                    driverName: driver ? `${driver.name} ${driver.lastName1 || ''}`.trim() : 'POR ASIGNAR', serviceTypeName: sTypeName,
                    contratoEmpresa: data.contratoEmpresa?.toUpperCase() || '',
                    contrato: data.contrato?.toUpperCase() || '',
                    estadoGeneral: data.estadoGeneral?.toUpperCase() || '',
                    idClienteInterno: data.idClienteInterno?.toUpperCase() || '',
                    observacionesGenerales: data.observacionesGenerales || '',
                };
                delete payload.scheduledDate; delete payload.scheduledTime;

                if (!original) {
                    const sRef = doc(collection(firestore, 'services')); payload.id = sRef.id;
                    batch.set(sRef, { ...payload, createdAt: new Date().toISOString() });
                    batch.set(doc(collection(firestore, 'services', sRef.id, 'logs')), { serviceId: sRef.id, userId: user.uid, userName: user.displayName || user.email, timestamp: serverTimestamp(), eventType: 'CREACION', description: `Añadido al expediente.` });
                } else {
                    batch.update(doc(firestore, 'services', prestacion.id!), payload);
                }
            }

            const newIds = data.prestaciones.map(p => p.id);
            initialServiceIds.filter(id => !newIds.includes(id)).forEach(id => batch.delete(doc(firestore, 'services', id)));

            await batch.commit();
            toast({ title: "Expediente Actualizado" });
            router.refresh();
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error", description: error.message });
        }
    };
    
    if (isLoading) return <div className="p-8"><Skeleton className="h-64 w-full" /></div>;

    const companyOptions = companies?.map(c => ({
        label: (c.name || '').toUpperCase(),
        value: c.id
    })) || [];

    return (
        <>
          <form onSubmit={handleSubmit(onExpedienteSubmit)}>
              <div className="flex flex-col gap-6">
                  {/* CABECERA CON BOTÓN VOLVER Y GUARDAR */}
                  <header className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                          <Button asChild variant="outline" size="icon">
                              <Link href="/admin/monitor"><ChevronLeft /></Link>
                          </Button>
                          <div>
                              <h1 className="text-xl font-semibold">Expediente</h1>
                              <p className="text-sm text-muted-foreground">{expedienteId}</p>
                          </div>
                      </div>
                      <Button type="submit" disabled={isSubmitting}>
                          {isSubmitting && <Loader2 className="mr-2 animate-spin" />}
                          Guardar Cambios
                      </Button>
                  </header>
  
                  {/* TARJETA 1: DATOS GENERALES */}
                  <Card>
                      <CardHeader>
                          <CardTitle>Datos Generales</CardTitle>
                      </CardHeader>
                      <CardContent className="grid grid-cols-1 md:grid-cols-4 gap-4">
                          <div className="space-y-2"><Label>Nombres</Label><Input {...register('clientName')} /></div>
                          <div className="space-y-2"><Label>Ap. Paterno</Label><Input {...register('clientLastName1')} /></div>
                          <div className="space-y-2"><Label>Ap. Materno</Label><Input {...register('clientLastName2')} /></div>
                          <div className="space-y-2"><Label>RUT</Label><Input {...register('clientRut')} /></div>
                          
                          <div className="space-y-2 md:col-span-2">
                              <Label>Teléfono</Label>
                              <div className="flex gap-2">
                                  <Input {...register('clientPhoneCode')} className="w-16" />
                                  <Input {...register('clientPhoneNumber')} className="flex-1" />
                              </div>
                          </div>
                          <div className="space-y-2 md:col-span-2">
                              <Label>Email</Label>
                              <Input {...register('clientEmail')} className="normal-case"/>
                          </div>
  
                          <div className="space-y-2"><Label>Patente</Label><Input {...register('plateNumber')} /></div>
                          <div className="space-y-2"><Label>Color</Label><Input {...register('color')} /></div>
                          
                          <div className="space-y-2">
                              <Label>Contrato (Empresa)</Label>
                              <Controller
                                  name="companyId"
                                  control={control}
                                  render={({ field }) => (
                                      <Combobox
                                          options={companyOptions}
                                          value={field.value}
                                          onChange={(val: string) => {
                                              field.onChange(val);
                                              const selected = companies?.find(c => c.id === val);
                                              if (selected) setValue('clientCompany', selected.name);
                                          }}
                                          placeholder="Seleccionar empresa..."
                                      />
                                  )}
                              />
                          </div>
  
                          <div className="space-y-2">
                              <Label>Contrato</Label>
                              <Input {...register('contrato')} placeholder="Nombre del contrato" />
                          </div>
  
                          <div className="space-y-2">
                              <Label>Estado General</Label>
                              <Controller
                                  name="estadoGeneral"
                                  control={control}
                                  render={({ field }) => (
                                      <Select onValueChange={field.onChange} value={field.value}>
                                          <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                                          <SelectContent>
                                              <SelectItem value="PENDIENTE">PENDIENTE</SelectItem>
                                              <SelectItem value="EN REVISIÓN">EN REVISIÓN</SelectItem>
                                              <SelectItem value="APROBADO">APROBADO</SelectItem>
                                              <SelectItem value="FINALIZADO">FINALIZADO</SelectItem>
                                          </SelectContent>
                                      </Select>
                                  )}
                              />
                          </div>
  
                          <div className="space-y-2">
                              <Label>ID Interno Cliente</Label>
                              <Input {...register('idClienteInterno')} />
                          </div>
  
                          <div className="space-y-2 md:col-span-4">
                              <Label>Observaciones Generales</Label>
                              <textarea {...register('observacionesGenerales')} className="flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
                          </div>
                      </CardContent>
                  </Card>
  
                  {/* TARJETA 2: TABLA DE PRESTACIONES */}
                  <Card>
                      <CardHeader className="flex flex-row justify-between items-center">
                          <CardTitle>Prestaciones</CardTitle>
                          <Button type="button" size="sm" onClick={() => append({ status: 'POR ASIGNAR', scheduledDate: new Date(), scheduledTime: '00:00' } as any)}>
                              <PlusCircle className="mr-2 h-4 w-4" />Añadir
                          </Button>
                      </CardHeader>
                      <CardContent>
                          <Table>
                              <TableHeader>
                                  <TableRow>
                                      <TableHead>Prestación</TableHead>
                                      <TableHead>Estado</TableHead>
                                      <TableHead>Colaborador</TableHead>
                                      <TableHead className="text-right">Valor</TableHead>
                                      <TableHead>Acciones</TableHead>
                                  </TableRow>
                              </TableHeader>
                              <TableBody>
                                  {fields.map((field, index) => (
                                      <TableRow key={field.id}>
                                          <TableCell>{(field as any).serviceTypeName}</TableCell>
                                          <TableCell>{(field as any).status}</TableCell>
                                          <TableCell>{(field as any).driverName}</TableCell>
                                          <TableCell className="text-right">{(field as any).totalPrice?.toLocaleString('es-CL')}</TableCell>
                                          <TableCell className="text-right">
                                              <Button type="button" variant="outline" size="sm" onClick={() => { setSelectedPrestacionForEdit({ prestacion: getValues(`prestaciones.${index}`), index }); setIsEditDialogOpen(true); }}>
                                                  <FilePenLine className="mr-2 h-4 w-4" />Editar
                                              </Button>
                                              <Button type="button" variant="ghost" size="icon" onClick={() => remove(index)}>
                                                  <Trash2 className="h-4 w-4" />
                                              </Button>
                                          </TableCell>
                                      </TableRow>
                                  ))}
                              </TableBody>
                          </Table>
                      </CardContent>
                  </Card>
  
                  <ServiceLogDialog serviceIds={expedienteServices?.map(s => s.id) || []} inline />
              </div>
          </form>

          {selectedPrestacionForEdit && (
              <EditPrestacionDialog 
                  isOpen={isEditDialogOpen} 
                  setIsOpen={setIsEditDialogOpen} 
                  prestacion={selectedPrestacionForEdit.prestacion} 
                  drivers={drivers || []} 
                  serviceTypes={serviceTypes || []} 
                  onSave={(d: any) => { 
                      update(selectedPrestacionForEdit.index, { ...fields[selectedPrestacionForEdit.index], ...d }); 
                      setIsEditDialogOpen(false); 
                  }} 
              />
          )}
        </>
    );
}
