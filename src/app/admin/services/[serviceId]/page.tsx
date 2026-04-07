'use client';

import React, { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser, useStorage } from '@/firebase';
import { doc, collection, query, addDoc, orderBy, serverTimestamp, Timestamp, where, getDocs, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { format, formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams, useRouter } from 'next/navigation';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';
import { ChevronLeft, History, Paperclip, Send, Loader2, File as FileIcon, Image as ImageIcon, X, FileText, Mail } from 'lucide-react';
import Image from 'next/image';

import type { Service, Client, Driver, Vehicle, VehicleModel, VehicleManufacturer, ServiceType, ServiceLog } from '@/lib/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { sendReportByEmail } from '@/ai/flows/send-report-flow';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';

// Define the raw types as they are in Firestore
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string; vehicleId: string; serviceTypeId: string; expedienteId?: string; serviceFormEntryId?: string; };
type RawVehicle = Omit<Vehicle, 'id' | 'model' | 'plateNumber'> & { id: string; modelId: string; plateNumber: string; };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer' > & { id: string; manufacturerId: string; };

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
    const { data: logs, isLoading: isLoadingLogs } = useCollection<ServiceLog>(logsQuery);
    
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


export default function ServiceDetailsPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();
    const router = useRouter();
    const { toast } = useToast();

    const [sendingEmailServiceId, setSendingEmailServiceId] = useState<string | null>(null);
    const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
    const [selectedPrestacionForEmail, setSelectedPrestacionForEmail] = useState<any>(null);
    const [newClientEmail, setNewClientEmail] = useState('');
    const [isUpdatingEmail, setIsUpdatingEmail] = useState(false);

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
            return { ...s, client, driver, serviceType };
        });
    }, [expedienteServices, clientMap, driverMap, serviceTypeMap]);
    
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
        let vehicle: Vehicle | undefined;
        if (vehicleRaw && modelRaw && manufacturer) {
            const model: VehicleModel = { ...modelRaw, manufacturer };
            vehicle = { ...vehicleRaw, model } as Vehicle;
        }
        
        return { client, vehicle, contract: service.contract };
    }, [service, clientMap, vehicleMap, modelMap, manufacturerMap]);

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
        
        setSendingEmailServiceId(prestacion.id);
        try {
            const result = await sendReportByEmail({
                serviceId: prestacion.id,
                clientEmail: client.email,
                clientName: client.name,
            });

            if (result.success) {
                toast({
                    title: 'Éxito',
                    description: result.message,
                });
            } else {
                throw new Error(result.message);
            }
        } catch (error: any) {
             toast({
                variant: 'destructive',
                title: 'Error al Enviar',
                description: error.message || 'No se pudo enviar el correo electrónico.',
            });
        } finally {
            setSendingEmailServiceId(null);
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
            setSendingEmailServiceId(selectedPrestacionForEmail.id);

            const result = await sendReportByEmail({
                serviceId: selectedPrestacionForEmail.id,
                clientEmail: newClientEmail,
                clientName: client.name,
            });
            
            if (result.success) {
                toast({ title: 'Éxito', description: result.message });
            } else {
                throw new Error(result.message);
            }

        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Error', description: `No se pudo actualizar o enviar el correo: ${error.message}` });
        } finally {
            setIsUpdatingEmail(false);
            setSendingEmailServiceId(null);
            setSelectedPrestacionForEmail(null);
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
    
    const { client, vehicle, contract } = initialServiceData;

    return (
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
                <div className="flex items-center gap-2">
                    <Button disabled>Guardar Cambios</Button>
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
                            <Input value={client?.name || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label>RUT</Label>
                            <Input value={client?.rut || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label>Empresa</Label>
                             <Input value={client?.company || ''} readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label>Contrato</Label>
                            <Input value={contract || ''} readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label>Patente</Label>
                            <Input value={vehicle?.plateNumber || ''} readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label>Marca</Label>
                             <Input value={vehicle?.model?.manufacturer?.name || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label>Modelo</Label>
                            <Input value={vehicle?.model?.name || ''} readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label>Color</Label>
                            <Input value={vehicle?.color || ''} readOnly />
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
                                <TableRow key={s.id} className="cursor-pointer" onClick={() => router.push(`/admin/services/${s.id}`)}>
                                    <TableCell className="font-medium">{s.serviceType?.name || 'N/A'}</TableCell>
                                    <TableCell>{s.status}</TableCell>
                                    <TableCell>{s.driver?.name || 'No asignado'}</TableCell>
                                    <TableCell className="text-right font-mono">{s.totalPrice?.toLocaleString('es-CL') || '$0'}</TableCell>
                                    <TableCell className="text-right font-mono">{s.valorColaborador?.toLocaleString('es-CL') || '$0'}</TableCell>
                                    <TableCell className="text-right font-mono text-primary font-semibold">{(s.totalPrice || 0) - (s.valorColaborador || 0)}</TableCell>
                                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                                        <div className="flex items-center justify-end gap-2">
                                            {s.serviceFormEntryId && (
                                                <>
                                                    <Button asChild variant="outline" size="sm">
                                                        <Link href={`/admin/services/${s.id}/report`} target="_blank">
                                                            <FileText className="mr-2 h-4 w-4" />
                                                            Reporte
                                                        </Link>
                                                    </Button>
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => handleSendReport(s)}
                                                        disabled={sendingEmailServiceId === s.id}
                                                    >
                                                        {sendingEmailServiceId === s.id ? (
                                                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                                        ) : (
                                                            <Mail className="mr-2 h-4 w-4" />
                                                        )}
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
        </div>
    )
}
