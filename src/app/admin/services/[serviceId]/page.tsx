'use client';

import React, { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { useFirestore, useDoc, useCollection, useMemoFirebase, useUser, useStorage } from '@/firebase';
import { doc, collection, query, addDoc, orderBy, serverTimestamp, Timestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { format, formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { useParams } from 'next/navigation';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';
import { ChevronLeft, History, Paperclip, Send, Loader2, File as FileIcon, Image as ImageIcon, X } from 'lucide-react';
import Image from 'next/image';

import type { Service, Client, Driver, Vehicle, VehicleModel, VehicleManufacturer, ServiceType, ServiceLog } from '@/lib/types';

// Define the raw types as they are in Firestore
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string; vehicleId: string; serviceTypeId: string; };
type RawVehicle = Omit<Vehicle, 'id' | 'model' | 'plateNumber'> & { id: string; modelId: string; plateNumber: string; };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer' > & { id: string; manufacturerId: string; };

function ServiceLogSection({ serviceId }: { serviceId: string }) {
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
                <CardDescription>Historial de eventos y documentos de la prestación.</CardDescription>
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
}


export default function ServiceDetailsPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();

    // Memoize references
    const serviceRef = useMemoFirebase(() => (firestore && user && serviceId) ? doc(firestore, 'services', serviceId) : null, [firestore, user, serviceId]);
    
    // Fetch data
    const { data: service, isLoading: isLoadingService } = useDoc<RawService>(serviceRef);
    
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

    const isLoading = isAuthLoading || isLoadingService || isLoadingClients || isLoadingDrivers || isLoadingVehicles || isLoadingModels || isLoadingManufacturers || isLoadingServiceTypes;

    // Create lookup maps
    const clientMap = useMemo(() => new Map(clients?.map(c => [c.id, c])), [clients]);
    const driverMap = useMemo(() => new Map(drivers?.map(d => [d.id, d])), [drivers]);
    const vehicleMap = useMemo(() => new Map(vehicles?.map(v => [v.id, v])), [vehicles]);
    const modelMap = useMemo(() => new Map(models?.map(m => [m.id, m])), [models]);
    const manufacturerMap = useMemo(() => new Map(manufacturers?.map(m => [m.id, m])), [manufacturers]);
    const serviceTypeMap = useMemo(() => new Map(serviceTypes?.map(st => [st.id, st])), [serviceTypes]);

    // Combine data
    const fullServiceData = useMemo(() => {
        if (!service) return null;

        const client = clientMap.get(service.clientId);
        const driver = driverMap.get(service.driverId);
        const vehicleRaw = vehicleMap.get(service.vehicleId);
        const modelRaw = vehicleRaw ? modelMap.get(vehicleRaw.modelId) : undefined;
        const manufacturer = modelRaw ? manufacturerMap.get(modelRaw.manufacturerId) : undefined;
        const serviceType = serviceTypeMap.get(service.serviceTypeId);

        let vehicle: Vehicle | undefined;
        if (vehicleRaw && modelRaw && manufacturer) {
            const model: VehicleModel = { ...modelRaw, manufacturer };
            vehicle = { ...vehicleRaw, model } as Vehicle;
        }
        
        if (client && driver && serviceType) {
            return { ...service, client, driver, vehicle, serviceType };
        }
        return service;

    }, [service, clientMap, driverMap, vehicleMap, modelMap, manufacturerMap, serviceTypeMap]);

    if (isLoading) {
        return (
             <div className="flex flex-col gap-6">
                <header className="flex items-center gap-4">
                     <Button asChild variant="outline" size="icon" className="h-7 w-7">
                        <Link href="/admin/monitor">
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <h1 className="text-xl font-semibold md:text-2xl">Cargando Servicio...</h1>
                </header>
                <Card><CardContent className="pt-6"><Skeleton className="h-48 w-full" /></CardContent></Card>
                <Card><CardContent className="pt-6"><Skeleton className="h-24 w-full" /></CardContent></Card>
                <Card><CardContent className="pt-6"><Skeleton className="h-24 w-full" /></CardContent></Card>
            </div>
        )
    }

    if (!fullServiceData) {
        return <div className="p-4">Servicio no encontrado.</div>;
    }

    const {
        status,
        id,
        notes,
        client,
        vehicle,
        driver,
        serviceType,
        origin,
        destination,
        totalPrice,
        valorColaborador,
        contract,
    } = fullServiceData as any; // Use any to simplify access to potentially missing nested data

    const rentabilidad = (totalPrice || 0) - (valorColaborador || 0);
    const formattedDate = fullServiceData.scheduledStartTime ? format(new Date(fullServiceData.scheduledStartTime), 'yyyy-MM-dd') : '';
    const formattedTime = fullServiceData.scheduledStartTime ? format(new Date(fullServiceData.scheduledStartTime), 'HH:mm') : '';
    const nameParts = client?.name.split(' ') || [''];

    return (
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
                        <h1 className="text-xl font-semibold md:text-2xl">Editor Servicio</h1>
                        <p className="text-sm text-muted-foreground">ID: {id}</p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" asChild>
                        <Link href="#log">
                            <History className="mr-2 h-4 w-4" />
                            Ver Bitácora
                        </Link>
                    </Button>
                    <Button disabled>Guardar Cambios</Button>
                </div>
            </header>

            {/* Datos Servicio */}
            <Card>
                <CardHeader>
                    <CardTitle>Datos Servicio</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="status">Estado</Label>
                            <Input id="status" value={status || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="billing-period">Periodo de facturación</Label>
                             <Input id="billing-period" value="Abril" readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="id">ID</Label>
                            <Input id="id" value={id} readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="client-service">Nº servicio cliente</Label>
                            <Input id="client-service" value={client?.company || ''} readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="date">Fecha</Label>
                            <Input id="date" type="date" value={formattedDate} readOnly/>
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="hour">Hora</Label>
                            <Input id="hour" value={formattedTime} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="company">Empresa</Label>
                             <Input id="company" value={client?.company || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="contract">Contrato</Label>
                            <Input id="contract" value={contract || ''} readOnly />
                        </div>
                         <div className="space-y-2 col-span-full">
                            <Label htmlFor="service-cause">Prestación</Label>
                            <Input id="service-cause" value={serviceType?.name || ''} readOnly />
                        </div>
                        <div className="space-y-2 col-span-full">
                            <Label htmlFor="start-location">Direccion Origen</Label>
                            <Input id="start-location" value={origin || ''} readOnly />
                        </div>
                        <div className="space-y-2 col-span-full">
                            <Label htmlFor="end-location">Direccion Destino</Label>
                            <Input id="end-location" value={destination || ''} readOnly />
                        </div>
                         <div className="space-y-2 col-span-full">
                            <Label htmlFor="observations">Observaciones</Label>
                            <Textarea id="observations" rows={4} value={notes || ''} readOnly />
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Cliente */}
            <Card>
                <CardHeader>
                    <CardTitle>Cliente</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="client-rut">RUT</Label>
                            <Input id="client-rut" value={client?.rut || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="client-name">Nombre</Label>
                            <Input id="client-name" value={nameParts[0]} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="client-lastname1">Primer Apellido</Label>
                            <Input id="client-lastname1" value={nameParts.slice(1, -1).join(' ')} readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="client-lastname2">Segundo Apellido</Label>
                            <Input id="client-lastname2" value={nameParts[nameParts.length - 1]} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="client-email">Email</Label>
                            <Input id="client-email" type="email" value={client?.email || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="client-phone">Teléfono</Label>
                            <Input id="client-phone" type="tel" value={client?.phone || ''} readOnly />
                        </div>
                    </div>
                </CardContent>
            </Card>
            
            {/* Vehículo */}
            <Card>
                <CardHeader>
                    <CardTitle>Vehículo</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="vehicle-plate">Patente</Label>
                            <Input id="vehicle-plate" value={vehicle?.plateNumber || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="vehicle-color">Color</Label>
                            <Input id="vehicle-color" value={vehicle?.color || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="vehicle-make">Marca</Label>
                             <Input id="vehicle-make" value={vehicle?.model?.manufacturer?.name || ''} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="vehicle-model">Modelo</Label>
                            <Input id="vehicle-model" value={vehicle?.model?.name || ''} readOnly />
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Valores y Asignación */}
            <Card>
                <CardHeader>
                    <CardTitle>Valores y Asignación</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="driver-name">Colaborador</Label>
                            <Input id="driver-name" value={driver?.name || 'No asignado'} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="service-value">Valor</Label>
                            <Input id="service-value" value={totalPrice?.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' }) ?? '$0'} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="collaborator-value">Valor Colaborador</Label>
                            <Input id="collaborator-value" value={valorColaborador?.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' }) ?? '$0'} readOnly />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="profitability">Rentabilidad</Label>
                            <Input id="profitability" value={rentabilidad.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })} readOnly />
                        </div>
                    </div>
                </CardContent>
            </Card>

            <ServiceLogSection serviceId={serviceId} />
        </div>
    )
}
