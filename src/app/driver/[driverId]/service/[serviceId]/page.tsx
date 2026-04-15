


'use client';

import Link from 'next/link';
import { useMemo, useState, useEffect, FormEvent, ChangeEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser, useStorage } from '@/firebase';
import { doc, collection, query, addDoc, orderBy, serverTimestamp, Timestamp, where, getDocs, updateDoc, writeBatch } from 'firebase/firestore';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';
import { ChevronLeft, History, Paperclip, Send, Loader2, File as FileIcon, Image as ImageIcon, X, AlertTriangle, CheckCircle, FileText, Mail, FilePenLine, MapPin, Plane } from 'lucide-react';
import Image from 'next/image';

import type { Service, Client, Driver, Vehicle, VehicleModel, VehicleManufacturer, ServiceType, ServiceStatus } from '@/lib/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Combobox } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { PlacesAutocomplete } from '@/components/ui/places-autocomplete';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { sendReportByEmail } from '@/ai/flows/send-report-flow';
import { StatusBar } from '@/components/ui/status-bar';

// Define the raw types as they are in Firestore
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string; vehicleId: string; serviceTypeId: string; expedienteId?: string; clientInternalId?: string; serviceFormEntryId?: string; reportUrl?: string; };
type RawVehicle = Omit<Vehicle, 'id' | 'model' | 'plateNumber'> & { id: string; modelId: string; plateNumber: string; };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer' > & { id: string; manufacturerId: string; };
type RawServiceLog = Omit<ServiceLog, 'timestamp'> & { timestamp: Timestamp };


const ServiceLogSection: React.FC<{ serviceId: string }> = ({ serviceId }) => {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user, isUserLoading: isAuthLoading } = useUser();
    const { toast } = useToast();

    const [message, setMessage] = useState('');
    const [files, setFiles] = useState<File[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const logsQuery = useMemoFirebase(() =>
        (firestore && user) ? query(collection(firestore, 'services', serviceId, 'logs'), orderBy('timestamp', 'desc')) : null
    , [firestore, user, serviceId]);
    const { data: logs, isLoading: isLoadingLogs } = useCollection<RawServiceLog>(logsQuery);
    
    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            setFiles(prev => [...prev, ...Array.from(e.target.files!)]);
        }
    };
    
    const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
        const items = e.clipboardData.items;
        const imageFiles: File[] = [];
        for (let i = 0; i < items.length; i++) {
            if (items[i].type.indexOf('image') !== -1) {
                const blob = items[i].getAsFile();
                if (blob) {
                    const file = new File([blob], `pasted-image-${Date.now()}.${blob.type.split('/')[1] || 'png'}`, { type: blob.type });
                    imageFiles.push(file);
                }
            }
        }
        if (imageFiles.length > 0) {
            setFiles(prev => [...prev, ...imageFiles]);
            e.preventDefault();
        }
    };

    const removeFile = (indexToRemove: number) => {
        setFiles(prev => prev.filter((_, index) => index !== indexToRemove));
    };

    const handleSubmit = async () => {
        if (!message.trim() && files.length === 0) return;
        if (!user || !firestore || !storage) {
            toast({ variant: 'destructive', title: 'Error', description: 'No estás autenticado o los servicios de Firebase no están disponibles.' });
            return;
        }

        setIsSubmitting(true);
        try {
            const attachmentUrls: { url: string, name: string, type: string }[] = [];
            for (const file of files) {
                const storageRef = ref(storage, `services/${serviceId}/logs/${Date.now()}_${file.name}`);
                await uploadBytes(storageRef, file);
                const url = await getDownloadURL(storageRef);
                attachmentUrls.push({ url, name: file.name, type: file.type });
            }
            
            const logData = {
                serviceId,
                userId: user.uid,
                userName: user.displayName || user.email || 'Usuario Anónimo',
                userAvatar: user.photoURL,
                timestamp: serverTimestamp(),
                eventType: 'COMENTARIO',
                description: message,
                attachments: attachmentUrls,
            };

            await addDoc(collection(firestore, 'services', serviceId, 'logs'), logData);

            setMessage('');
            setFiles([]);
            toast({ title: 'Éxito', description: 'Tu comentario ha sido añadido a la bitácora.' });

        } catch (error) {
            console.error("Error adding log:", error);
            toast({ variant: 'destructive', title: 'Error', description: 'No se pudo añadir el comentario a la bitácora.' });
        } finally {
            setIsSubmitting(false);
        }
    };
    
    return (
        <Card id="log">
            <CardHeader>
                <CardTitle>Bitácora del Servicio</CardTitle>
                <CardDescription>Historial de eventos y documentos de la prestación (ID: {serviceId}).</CardDescription>
            </CardHeader>
            <CardContent>
                <div className="space-y-6">
                    {(isAuthLoading || isLoadingLogs) ? (
                        <div className="space-y-4">
                            <Skeleton className="h-16 w-full" />
                            <Skeleton className="h-16 w-full" />
                        </div>
                    ) : logs && logs.length > 0 ? (
                        logs.map(log => (
                            <div key={log.id} className="flex items-start gap-3 sm:gap-4">
                                <Avatar className="h-8 w-8 sm:h-10 sm:w-10">
                                    <AvatarImage src={log.userAvatar || undefined} />
                                    <AvatarFallback>{log.userName.charAt(0)}</AvatarFallback>
                                </Avatar>
                                <div className="rounded-lg border bg-background p-3 flex-1">
                                    <div className="flex justify-between items-center mb-1">
                                        <p className="font-semibold text-sm">{log.userName}</p>
                                        <p className="text-xs text-muted-foreground">
                                            {log.timestamp ? formatDistanceToNow(log.timestamp.toDate(), { locale: es, addSuffix: true }) : 'justo ahora'}
                                        </p>
                                    </div>
                                    <p className="text-sm text-foreground/90 whitespace-pre-wrap">{log.description}</p>
                                    {log.location && (
                                        <div className="mt-2">
                                            <a href={log.location} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-primary transition-colors">
                                                <MapPin className="h-3 w-3" />
                                                Ver Ubicación del Evento
                                            </a>
                                        </div>
                                    )}
                                    {log.attachments && log.attachments.length > 0 && (
                                        <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                                            {log.attachments.map((att, index) => (
                                                <a key={index} href={att.url} target="_blank" rel="noopener noreferrer" className="group relative">
                                                    {att.type.startsWith('image/') ? (
                                                        <Image src={att.url} alt={att.name} width={150} height={150} className="rounded-md object-cover aspect-square border" unoptimized />
                                                    ) : (
                                                        <div className="flex flex-col items-center justify-center gap-2 p-2 border rounded-md aspect-square bg-muted/50">
                                                            <FileIcon className="h-8 w-8 text-muted-foreground" />
                                                            <span className="text-xs text-center text-muted-foreground truncate w-full">{att.name}</span>
                                                        </div>
                                                    )}
                                                </a>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))
                    ) : (
                        <div className="text-center text-muted-foreground py-8">
                            <p>La bitácora de este servicio está vacía.</p>
                            <p className="text-xs mt-2">Añade el primer comentario para iniciar el historial.</p>
                        </div>
                    )}
                </div>

                <div className="flex items-start gap-3 sm:gap-4 pt-6 mt-6 border-t">
                    <Avatar className="h-8 w-8 sm:h-10 sm:w-10">
                        <AvatarImage src={user?.photoURL || undefined} />
                        <AvatarFallback>{(user?.displayName || user?.email || 'U').charAt(0)}</AvatarFallback>
                    </Avatar>
                    <div className="w-full space-y-3">
                        <Textarea
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            onPaste={handlePaste}
                            placeholder="Escribe un comentario o pega una imagen... Se notificará al equipo."
                            className="min-h-[100px]"
                        />
                        {files.length > 0 && (
                             <div className="space-y-2">
                                {files.map((file, index) => (
                                    <div key={index} className="flex items-center justify-between text-sm p-2 rounded-md border bg-muted/50">
                                        <span className="truncate">{file.name}</span>
                                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => removeFile(index)}>
                                            <X className="h-4 w-4" />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        )}
                        <div className="flex justify-between items-center">
                            <div>
                                <Button type="button" variant="ghost" size="sm" asChild>
                                    <label htmlFor="log-file-upload" className="cursor-pointer flex items-center gap-2">
                                        <Paperclip className="h-4 w-4" />
                                        Adjuntar archivo
                                    </label>
                                </Button>
                                <Input id="log-file-upload" type="file" multiple onChange={handleFileChange} className="hidden" />
                            </div>
                            <Button onClick={handleSubmit} disabled={isSubmitting || (!message.trim() && files.length === 0)}>
                                {isSubmitting ? (
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                ) : (
                                    <Send className="mr-2 h-4 w-4" />
                                )}
                                Enviar
                            </Button>
                        </div>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
};

const serviceStatuses: ServiceStatus[] = [
  'POR ASIGNAR', 'ASIGNADO', 'EN CURSO', 'FINALIZADO', 'FALLIDO',
  'ANULADO', 'CERRADO', 'PENDIENTE REVISION', 'SOLICITADO', 'SOLICITADU'
];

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
  scheduledDate: z.date(),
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
  service: any | null;
  clients: Client[];
  drivers: Driver[];
  serviceTypes: ServiceType[];
}) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { register, handleSubmit, control, reset, watch, formState: { isSubmitting, errors } } = useForm<EditServiceFormData>({
        resolver: zodResolver(editServiceSchema),
    });

    // Prepare options for Combobox
    const clientOptions = useMemo(() => clients.map(c => ({ value: c.id, label: c.name })), [clients]);
    const driverOptions = useMemo(() => drivers.map(d => ({ value: d.id, label: `${d.name || ''} ${d.lastName1 || ''}`.trim() })), [drivers]);
    const serviceTypeOptions = useMemo(() => serviceTypes.map(st => ({ value: st.id, label: st.name })), [serviceTypes]);

    const watchedClientId = watch('clientId');
    const selectedClient = useMemo(() => {
        if (!watchedClientId || !clients) return null;
        return clients.find(c => c.id === watchedClientId);
    }, [watchedClientId, clients]);

    const watchedServiceTypeId = watch('serviceTypeId');
    const serviceTypeName = useMemo(() => serviceTypes?.find(st => st.id === watchedServiceTypeId)?.name || '', [watchedServiceTypeId, serviceTypes]);
    const isAirportService = serviceTypeName.toUpperCase().includes('AEROPUERTO');

    useEffect(() => {
        if (service) {
            const serviceDate = parseISO(service.scheduledStartTime);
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

    const onSubmit = async (data: EditServiceFormData) => {
        if (!service || !firestore) return;

        try {
            const batch = writeBatch(firestore);
    
            const serviceRef = doc(firestore, 'services', service.id);
    
            const { scheduledDate, scheduledTime, clientRut, clientPhone, clientEmail, ...restOfData } = data;
            const finalDate = new Date(scheduledDate);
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
            <DialogContent className="max-w-3xl">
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
                                    <Controller name="scheduledDate" control={control} render={({ field }) => <DatePicker date={field.value} setDate={field.onChange} />} />
                                </div>
                                 <div className="space-y-2">
                                    <Label>Hora</Label>
                                    <Input type="time" {...register('scheduledTime')} />
                                </div>
                            </div>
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

const expedienteSchema = z.object({
  clientName: z.string().min(1, "El nombre del cliente es requerido."),
  clientRut: z.string().optional(),
  clientCompany: z.string().optional(),
  clientEmail: z.string().email("Email no válido.").optional().or(z.literal('')),
  clientPhoneCode: z.string().optional(),
  clientPhoneNumber: z.string().optional(),
  clientInternalId: z.string().optional(),
  contract: z.string().optional(),
  plateNumber: z.string().min(1, "La patente es requerida."),
  color: z.string().optional(),
  manufacturerId: z.string().min(1, "La marca es requerida."),
  modelId: z.string().min(1, "El modelo es requerido."),
});

type ExpedienteFormData = z.infer<typeof expedienteSchema>;


export default function ServiceDetailsPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();
    const router = useRouter();
    const { toast } = useToast();

    const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
    const [selectedPrestacionForEmail, setSelectedPrestacionForEmail] = useState<any>(null);
    const [newClientEmail, setNewClientEmail] = useState('');
    const [isUpdatingEmail, setIsUpdatingEmail] = useState(false);
    const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
    const [selectedServiceForEdit, setSelectedServiceForEdit] = useState<any>(null);
    const [isSendingEmail, setIsSendingEmail] = useState(false);

    // Memoize references
    const serviceRef = useMemoFirebase(() => (firestore && user && serviceId) ? doc(firestore, 'services', serviceId) : null, [firestore, user, serviceId]);
    const { data: service, isLoading: isLoadingService } = useDoc<RawService>(serviceRef);
    const expedienteId = service?.expedienteId;

    const expedienteServicesQuery = useMemoFirebase(() =>
        (firestore && user && expedienteId) ? query(collection(firestore, 'services'), where('expedienteId', '==', expedienteId)) : null,
        [firestore, user, expedienteId]
    );
    const { data: expedienteServices, isLoading: isLoadingExpediente } = useCollection<RawService>(expedienteServicesQuery);

    const clientsQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'clients') : null, [firestore, user]);
    const driversQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'drivers') : null, [firestore, user]);
    const vehiclesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicles') : null, [firestore, user]);
    const modelsQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleModels') : null, [firestore, user]);
    const manufacturersQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, user]);
    const serviceTypesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'serviceTypes') : null, [firestore, user]);

    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<RawVehicle>(vehiclesQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const { register, handleSubmit, control, setValue, watch, formState: { isSubmitting, errors } } = useForm<ExpedienteFormData>({
        resolver: zodResolver(expedienteSchema),
    });
    const selectedManufacturerId = watch('manufacturerId');
    const filteredModels = useMemo(() => {
        if (!models || !selectedManufacturerId) return [];
        return models.filter(model => model.manufacturerId === selectedManufacturerId);
    }, [models, selectedManufacturerId]);

    const isLoading = isAuthLoading || isLoadingService || isLoadingExpediente || isLoadingClients || isLoadingDrivers || isLoadingVehicles || isLoadingModels || isLoadingManufacturers || isLoadingServiceTypes;

    const clientMap = useMemo(() => new Map(clients?.map(c => [c.id, c])), [clients]);
    const driverMap = useMemo(() => new Map(drivers?.map(d => [d.id, d])), [drivers]);
    const vehicleMap = useMemo(() => new Map(vehicles?.map(v => [v.id, v])), [vehicles]);
    const modelMap = useMemo(() => new Map(models?.map(m => [m.id, m])), [models]);
    const manufacturerMap = useMemo(() => new Map(manufacturers?.map(m => [m.id, m])), [manufacturers]);
    const serviceTypeMap = useMemo(() => new Map(serviceTypes?.map(st => [st.id, st])), [serviceTypes]);

    const fullExpedienteServices = useMemo(() => {
        if (!expedienteServices) return [];
        return expedienteServices.map(s => {
            const client = clientMap.get(s.clientId);
            const driver = driverMap.get(s.driverId);
            const serviceType = serviceTypeMap.get(s.serviceTypeId);
            const vehicleRaw = vehicleMap.get(s.vehicleId);
            const modelRaw = vehicleRaw ? modelMap.get(vehicleRaw.modelId) : undefined;
            const manufacturer = modelRaw ? manufacturerMap.get(modelRaw.manufacturerId) : undefined;
            let vehicle: (Vehicle & { model: VehicleModel & { manufacturer: VehicleManufacturer }}) | undefined;
            if (vehicleRaw && modelRaw && manufacturer) {
                const model: VehicleModel = { ...modelRaw, manufacturer };
                vehicle = { ...vehicleRaw, model } as (Vehicle & { model: VehicleModel & { manufacturer: VehicleManufacturer }});
            }
            return { ...s, client, driver, serviceType, vehicle };
        });
    }, [expedienteServices, clientMap, driverMap, serviceTypeMap, vehicleMap, modelMap, manufacturerMap]);
    
    const expedienteTotals = useMemo(() => {
        return fullExpedienteServices.reduce((acc, s) => {
            acc.totalPrice += s?.totalPrice || 0;
            acc.totalCost += s?.valorColaborador || 0;
            acc.totalProfit += (s?.totalPrice || 0) - (s?.valorColaborador || 0);
            return acc;
        }, { totalPrice: 0, totalCost: 0, totalProfit: 0 });
    }, [fullExpedienteServices]);

    const initialServiceData = useMemo(() => {
        if (!service) return null;

        const client = clientMap.get(service.clientId);
        const vehicleRaw = vehicleMap.get(service.vehicleId);
        const modelRaw = vehicleRaw ? modelMap.get(vehicleRaw.modelId) : undefined;
        const manufacturer = modelRaw ? manufacturerMap.get(modelRaw.manufacturerId) : undefined;
        let vehicle: (Vehicle & { model: VehicleModel }) | undefined;
        if (vehicleRaw && modelRaw) {
            const model: VehicleModel = { ...modelRaw };
            vehicle = { ...vehicleRaw, model } as (Vehicle & { model: VehicleModel });
        }
        
        return { client, vehicle, contract: service.contract };
    }, [service, clientMap, vehicleMap, modelMap, manufacturerMap]);

     useEffect(() => {
        if (initialServiceData && models) {
            const { client, vehicle, contract } = initialServiceData;
            const serviceData = service;
            
            setValue('clientName', client?.name || '');
            setValue('clientRut', client?.rut || '');
            setValue('clientCompany', client?.company || '');
            setValue('clientEmail', client?.email || '');

            const phone = client?.phone || '';
            let phoneCode = '+56';
            let phoneNumber = phone;
            if (phone.startsWith('+')) {
                const parts = phone.split(' ');
                if (parts.length > 1) {
                    phoneCode = parts[0];
                    phoneNumber = parts.slice(1).join(' ');
                } else {
                    const codeMatch = phone.match(/^\+\d+/);
                    if (codeMatch) {
                        phoneCode = codeMatch[0];
                        phoneNumber = phone.substring(codeMatch[0].length);
                    }
                }
            }
            setValue('clientPhoneCode', phoneCode);
            setValue('clientPhoneNumber', phoneNumber.trim());
            
            setValue('clientInternalId', serviceData?.clientInternalId || '');
            setValue('contract', contract || '');
            setValue('plateNumber', vehicle?.plateNumber || '');
            setValue('color', vehicle?.color || '');
            if (vehicle) {
                const model = models.find(m => m.id === vehicle.modelId);
                if (model) {
                    setValue('manufacturerId', model.manufacturerId || '');
                    // Use a short timeout to ensure the model list is filtered before setting the modelId
                    setTimeout(() => setValue('modelId', vehicle.modelId || ''), 100);
                }
            }
        }
    }, [initialServiceData, models, setValue, service]);

    const handleSendReport = async (prestacion: any) => {
        const client = clientMap.get(prestacion.clientId);
        if (!client) {
            toast({ variant: 'destructive', title: 'Error', description: 'Cliente no encontrado.' });
            return;
        }

        if (!client.email) {
            setSelectedPrestacionForEmail(prestacion);
            setNewClientEmail('');
            setIsEmailModalOpen(true);
            return;
        }
        
        setIsSendingEmail(true);
        try {
            const result = await sendReportByEmail({ serviceId: prestacion.id, reportUrl: prestacion.reportUrl, clientEmail: client.email, clientName: client.name, serviceTypeName: prestacion.serviceTypeName, clientId: prestacion.clientId });
            if (result.success) {
                toast({ title: 'Correo Enviado', description: result.message });
            } else {
                toast({ variant: 'destructive', title: 'Error de Envío', description: result.message });
            }
        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Error de Red', description: `No se pudo conectar con el servicio de envío: ${error.message}` });
        } finally {
            setIsSendingEmail(false);
        }
    };
    
    const handleUpdateAndSendEmail = async () => {
        if (!selectedPrestacionForEmail || !newClientEmail || !firestore) return;

        if (!/\S+@\S+\.\S+/.test(newClientEmail)) {
            toast({ variant: 'destructive', title: 'Email inválido', description: 'Por favor, ingresa un correo electrónico válido.' });
            return;
        }

        setIsUpdatingEmail(true);
        const client = clientMap.get(selectedPrestacionForEmail.clientId);
        if (!client) {
             toast({ variant: 'destructive', title: 'Error', description: 'Cliente no encontrado.' });
             setIsUpdatingEmail(false);
             return;
        }
        
        try {
            const clientRef = doc(firestore, 'clients', client.id);
            await updateDoc(clientRef, { email: newClientEmail });
            
            toast({ title: 'Email Actualizado', description: `El email para ${client.name} ha sido guardado.` });
            
            setIsEmailModalOpen(false);
            
            // Now that email is saved, trigger the send flow
            await handleSendReport({ ...selectedPrestacionForEmail, client: { ...client, email: newClientEmail } });

        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Error', description: `No se pudo actualizar o enviar el correo: ${error.message}` });
        } finally {
            setIsUpdatingEmail(false);
            setSelectedPrestacionForEmail(null);
        }
    };

    const onExpedienteSubmit = async (data: ExpedienteFormData) => {
        if (!firestore || !service || !initialServiceData?.client || !initialServiceData?.vehicle) {
            toast({ variant: 'destructive', title: 'Error', description: 'Datos insuficientes para guardar. Refresca la página.' });
            return;
        }

        try {
            const batch = writeBatch(firestore);
            const fullPhoneNumber = `${data.clientPhoneCode || ''} ${data.clientPhoneNumber || ''}`.trim();

            // 1. Update Client document
            const clientRef = doc(firestore, 'clients', initialServiceData.client.id);
            batch.update(clientRef, {
                name: data.clientName.toUpperCase(),
                rut: data.clientRut?.toUpperCase() || '',
                company: data.clientCompany?.toUpperCase() || '',
                email: data.clientEmail || '',
                phone: fullPhoneNumber,
            });

            // 2. Update Vehicle document
            const vehicleRef = doc(firestore, 'vehicles', initialServiceData.vehicle.id);
            batch.update(vehicleRef, {
                plateNumber: data.plateNumber.toUpperCase(),
                color: data.color?.toUpperCase() || '',
                modelId: data.modelId,
            });

            // 3. Update all related service documents
            const manufacturerName = manufacturers?.find(m => m.id === data.manufacturerId)?.name || '';
            const modelName = models?.find(m => m.id === data.modelId)?.name || '';

            fullExpedienteServices.forEach(s => {
                const serviceDocRef = doc(firestore, 'services', s.id);
                batch.update(serviceDocRef, {
                    contract: data.contract?.toUpperCase() || '',
                    clientInternalId: data.clientInternalId?.toUpperCase() || '',
                    clientName: data.clientName.toUpperCase(),
                    clientPhone: fullPhoneNumber,
                    companyName: data.clientCompany?.toUpperCase() || '',
                    vehiclePlateNumber: data.plateNumber.toUpperCase(),
                    vehicleManufacturerName: manufacturerName,
                    vehicleModelName: modelName,
                });
            });

            await batch.commit();
            toast({ title: "Expediente Actualizado", description: "Los datos generales se han guardado exitosamente." });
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
                <Card><CardContent className="pt-6"><Skeleton className="h-24 w-full" /></CardContent></Card>
                <Card><CardContent className="pt-6"><Skeleton className="h-48 w-full" /></CardContent></Card>
                <Card><CardContent className="pt-6"><Skeleton className="h-24 w-full" /></CardContent></Card>
            </div>
        )
    }
    
    if (!service || !initialServiceData) {
        return <div>Servicio no encontrado.</div>;
    }
    
    return (
      <form onSubmit={handleSubmit(onExpedienteSubmit)}>
        <div className="flex flex-col gap-6">
            <header className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <Button asChild variant="outline" size="icon" className="h-7 w-7">
                        <Link href="/admin/services">
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold md:text-2xl">Expediente</h1>
                        <p className="text-sm text-muted-foreground">ID: {expedienteId}</p>
                    </div>
                </div>
                <div className="flex items-center gap-4">
                    <StatusBar />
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
                            <Label>Cliente</Label>
                            <Input {...register('clientName')} />
                            {errors.clientName && <p className="text-sm font-medium text-destructive">{errors.clientName.message}</p>}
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
                            {errors.plateNumber && <p className="text-sm font-medium text-destructive">{errors.plateNumber.message}</p>}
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
                                    <Select onValueChange={value => {
                                        field.onChange(value);
                                        setValue('modelId', '');
                                    }} value={field.value}>
                                        <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                                        <SelectContent>
                                            {manufacturers?.map(man => <SelectItem key={man.id} value={man.id}>{man.name}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                            {errors.manufacturerId && <p className="text-sm font-medium text-destructive">{errors.manufacturerId.message}</p>}
                        </div>
                        <div className="space-y-2">
                            <Label>Modelo</Label>
                            <Controller
                                name="modelId"
                                control={control}
                                render={({ field }) => (
                                    <Select onValueChange={field.onChange} value={field.value} disabled={!selectedManufacturerId}>
                                        <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                                        <SelectContent>
                                            {filteredModels.map(model => <SelectItem key={model.id} value={model.id}>{model.name}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                            {errors.modelId && <p className="text-sm font-medium text-destructive">{errors.modelId.message}</p>}
                        </div>
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Prestaciones del Expediente</CardTitle>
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
                                <TableHead className="text-right">Rentabilidad</TableHead>
                                <TableHead>Acciones</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {fullExpedienteServices.map(s => (
                                <TableRow key={s.id}>
                                    <TableCell className="font-medium">{s.serviceType?.name || 'N/A'}</TableCell>
                                    <TableCell>{s.status}</TableCell>
                                    <TableCell>{s.driver?.name || 'No asignado'}</TableCell>
                                    <TableCell className="text-right font-mono">{s.totalPrice?.toLocaleString('es-CL') || '$0'}</TableCell>
                                    <TableCell className="text-right font-mono">{s.valorColaborador?.toLocaleString('es-CL') || '$0'}</TableCell>
                                    <TableCell className="text-right font-mono text-primary font-semibold">{(s.totalPrice || 0) - (s.valorColaborador || 0)}</TableCell>
                                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                                        <div className="flex items-center justify-end gap-2">
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => {
                                                    setSelectedServiceForEdit(s);
                                                    setIsEditDialogOpen(true);
                                                }}
                                            >
                                                <FilePenLine className="mr-2 h-4 w-4" />
                                                Editar
                                            </Button>
                                            {s.reportUrl && (
                                                <>
                                                    <Button asChild variant="outline" size="sm">
                                                        <a href={s.reportUrl} target="_blank" rel="noopener noreferrer">
                                                            <FileText className="mr-2 h-4 w-4" />
                                                            Reporte
                                                        </a>
                                                    </Button>
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        disabled={isSendingEmail}
                                                        onClick={() => handleSendReport(s)}
                                                    >
                                                        {isSendingEmail ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
                                                        Enviar
                                                    </Button>
                                                </>
                                            )}
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                         <tfoot className="border-t">
                            <TableRow>
                                <TableCell colSpan={3} className="font-bold text-right">TOTALES</TableCell>
                                <TableCell className="text-right font-bold font-mono">{expedienteTotals.totalPrice.toLocaleString('es-CL')}</TableCell>
                                <TableCell className="text-right font-bold font-mono">{expedienteTotals.totalCost.toLocaleString('es-CL')}</TableCell>
                                <TableCell className="text-right font-bold font-mono text-primary">{expedienteTotals.totalProfit.toLocaleString('es-CL')}</TableCell>
                                <TableCell />
                            </TableRow>
                        </tfoot>
                    </Table>
                </CardContent>
            </Card>

            <ServiceLogSection serviceId={serviceId} />

             <Dialog open={isEmailModalOpen} onOpenChange={setIsEmailModalOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Correo electrónico faltante</DialogTitle>
                        <DialogDescription>
                            El cliente '{clientMap.get(selectedPrestacionForEmail?.clientId)?.name}' no tiene un correo registrado.
                            Ingrésalo para enviarle el reporte. El correo se guardará en su perfil.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4 space-y-2">
                        <Label htmlFor="new-email">Correo Electrónico del Cliente</Label>
                        <Input
                            id="new-email"
                            type="email"
                            value={newClientEmail}
                            onChange={(e) => setNewClientEmail(e.target.value)}
                            placeholder="ejemplo@correo.com"
                            autoFocus
                        />
                    </div>
                    <DialogFooter>
                        <DialogClose asChild>
                            <Button variant="outline" type="button">Cancelar</Button>
                        </DialogClose>
                        <Button onClick={handleUpdateAndSendEmail} disabled={isUpdatingEmail}>
                            {isUpdatingEmail ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Guardar y Enviar
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <EditServiceDialog
                isOpen={isEditDialogOpen}
                setIsOpen={setIsEditDialogOpen}
                service={selectedServiceForEdit}
                clients={clients ?? []}
                drivers={drivers ?? []}
                serviceTypes={serviceTypes ?? []}
            />
        </div>
      </form>
    )
}
