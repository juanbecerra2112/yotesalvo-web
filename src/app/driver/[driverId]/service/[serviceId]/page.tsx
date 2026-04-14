
'use client';

import Link from 'next/link';
import { useMemo, useEffect, useState, FormEvent, ChangeEvent } from 'react';
import { useParams } from 'next/navigation';
import { useFirestore, useDoc, useMemoFirebase, useUser, useStorage } from '@/firebase';
import { doc, updateDoc, collection, query, orderBy, addDoc, serverTimestamp, getDoc } from 'firebase/firestore';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Clock, MapPin, User, Car, Wrench, Phone, DollarSign, Briefcase, FileText, Pencil, Mail, History, Send, Paperclip, Loader2, X, AlertTriangle, CheckCircle } from 'lucide-react';
import ServiceCompletionForm from '@/app/driver/components/service-completion-form';
import WashCompletionForm from '@/app/driver/components/wash-completion-form';
import ServiceMap from '@/app/driver/components/service-map';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { Service, ServiceLog, ServiceStatus } from '@/lib/types';
import { format, formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import ExpenseFormDialog from '@/app/driver/components/expense-form';
import { Button } from '@/components/ui/button';
import EditContactDialog from '@/app/driver/components/EditContactDialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import { useCollection } from '@/firebase/firestore/use-collection';
import Image from 'next/image';

const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'FALLIDO', 'ANULADO', 'PENDIENTE REVISION'];

const CoordinatorCostView = ({ service }: { service: Service }) => {
    const firestore = useFirestore();
    const { toast } = useToast();
    
    const [costo, setCosto] = useState(service.valorColaborador || 0);
    const [isSavingCost, setIsSavingCost] = useState(false);
    
    const handleSaveCost = async () => {
        if (!firestore) return;
        setIsSavingCost(true);
        try {
            const serviceRef = doc(firestore, 'services', service.id);
            await updateDoc(serviceRef, { valorColaborador: Number(costo) });
            toast({ title: "Costo Actualizado", description: "El costo del servicio para el coordinador ha sido guardado." });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: `No se pudo guardar el costo: ${error.message}` });
        } finally {
            setIsSavingCost(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><DollarSign className="h-5 w-5 text-primary"/>Costo del Servicio (Coordinador)</CardTitle>
            </CardHeader>
            <CardContent className="flex items-center gap-4">
                <div className="flex-1 space-y-2">
                    <Label htmlFor="costoCoordinador">Costo a pagar</Label>
                    <Input 
                        id="costoCoordinador"
                        type="number"
                        value={costo}
                        onChange={(e) => setCosto(Number(e.target.value))}
                        className="font-mono"
                    />
                </div>
                <Button onClick={handleSaveCost} disabled={isSavingCost} className="self-end">
                    {isSavingCost ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null}
                    Guardar Costo
                </Button>
            </CardContent>
        </Card>
    );
};

const ServiceLogSection = ({ serviceId, isCoordinator }: { serviceId: string, isCoordinator: boolean }) => {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user } = useUser();
    const { toast } = useToast();

    const [logMessage, setLogMessage] = useState('');
    const [logFiles, setLogFiles] = useState<File[]>([]);
    const [isSubmittingLog, setIsSubmittingLog] = useState(false);

    const logsQuery = useMemoFirebase(() =>
        firestore ? query(collection(firestore, 'services', serviceId, 'logs'), orderBy('timestamp', 'desc')) : null,
        [firestore, serviceId]
    );
    const { data: logs, isLoading: isLoadingLogs } = useCollection<ServiceLog>(logsQuery);

    const handleLogFileChange = (e: ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            setLogFiles(prev => [...prev, ...Array.from(e.target.files!)]);
        }
    };

    const handleAddLog = async () => {
        if (!logMessage.trim() && logFiles.length === 0) return;
        if (!user || !firestore || !storage) {
            toast({ variant: 'destructive', title: 'Error', description: 'No estás autenticado.' });
            return;
        }
        setIsSubmittingLog(true);
        try {
            const attachmentUrls: { url: string; name: string; type: string }[] = [];
            for (const file of logFiles) {
                const storageRef = ref(storage, `services/${serviceId}/logs/${Date.now()}_${file.name}`);
                const snapshot = await uploadBytes(storageRef, file);
                const url = await getDownloadURL(snapshot.ref);
                attachmentUrls.push({ url, name: file.name, type: file.type });
            }
            
            const logData = {
                serviceId: serviceId,
                userId: user.uid,
                userName: user.displayName || user.email || (isCoordinator ? 'Coordinador' : 'Usuario'),
                userAvatar: user.photoURL,
                timestamp: serverTimestamp(),
                eventType: 'COMENTARIO',
                description: logMessage,
                attachments: attachmentUrls,
            };
            await addDoc(collection(firestore, 'services', serviceId, 'logs'), logData);
            setLogMessage('');
            setLogFiles([]);
            toast({ title: 'Éxito', description: 'Tu comentario ha sido añadido a la bitácora.' });
        } catch (error) {
            console.error("Error adding log:", error);
            toast({ variant: 'destructive', title: 'Error', description: 'No se pudo añadir el comentario.' });
        } finally {
            setIsSubmittingLog(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><History className="h-5 w-5 text-primary"/>Bitácora del Servicio</CardTitle>
                <CardDescription>Comentarios y eventos del servicio.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-4">
                    {isLoadingLogs ? <Skeleton className="h-24 w-full" /> : 
                        logs && logs.length > 0 ? logs.map(log => (
                            <div key={log.id} className="flex items-start gap-3 sm:gap-4">
                                 <Avatar className="h-8 w-8 sm:h-10 sm:w-10">
                                    <AvatarImage src={log.userAvatar || undefined} />
                                    <AvatarFallback>{log.userName?.charAt(0) || 'S'}</AvatarFallback>
                                </Avatar>
                                <div className="rounded-lg border bg-background p-3 flex-1">
                                     <div className="flex justify-between items-center mb-1">
                                        <p className="font-semibold text-sm">{log.userName}</p>
                                        <p className="text-xs text-muted-foreground">
                                            {log.timestamp ? formatDistanceToNow(log.timestamp.toDate(), { locale: es, addSuffix: true }) : ''}
                                        </p>
                                    </div>
                                    <p className="text-sm text-foreground/90 whitespace-pre-wrap">{log.description}</p>
                                    {log.attachments && log.attachments.length > 0 && (
                                        <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                                            {log.attachments.map((att, index) => (
                                                <a key={index} href={att.url} target="_blank" rel="noopener noreferrer" className="group relative">
                                                     <Image src={att.url} alt={att.name} width={150} height={150} className="rounded-md object-cover aspect-square border" unoptimized />
                                                </a>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )) : <p className="text-sm text-muted-foreground text-center py-4">No hay entradas en la bitácora.</p>
                    }
                </div>
                 {isCoordinator && (
                 <div className="flex items-start gap-3 sm:gap-4 pt-6 mt-6 border-t">
                    <Avatar className="h-8 w-8 sm:h-10 sm:w-10">
                        <AvatarImage src={user?.photoURL || undefined} />
                        <AvatarFallback>{user?.displayName?.charAt(0) || 'C'}</AvatarFallback>
                    </Avatar>
                    <div className="w-full space-y-3">
                        <Textarea
                            value={logMessage}
                            onChange={(e) => setLogMessage(e.target.value)}
                            placeholder="Escribe un comentario..."
                        />
                        {logFiles.length > 0 && (
                            <div className="space-y-2">
                                {logFiles.map((file, index) => (
                                    <div key={index} className="flex items-center justify-between text-sm p-2 rounded-md border bg-muted/50">
                                        <span className="truncate">{file.name}</span>
                                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setLogFiles(prev => prev.filter((_, i) => i !== index))}>
                                            <X className="h-4 w-4" />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        )}
                        <div className="flex justify-between items-center">
                             <Button type="button" variant="ghost" size="sm" asChild>
                                <label className="cursor-pointer flex items-center gap-2">
                                    <Paperclip className="h-4 w-4" /> Adjuntar
                                    <Input type="file" multiple onChange={handleLogFileChange} className="hidden" />
                                </label>
                            </Button>
                            <Button onClick={handleAddLog} disabled={isSubmittingLog || (!logMessage.trim() && logFiles.length === 0)}>
                                {isSubmittingLog ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                                Enviar
                            </Button>
                        </div>
                    </div>
                </div>
                )}
            </CardContent>
        </Card>
    );
};


export default function ServiceDetailPage() {
    const params = useParams();
    const serviceId = params.serviceId as string;
    const driverId = params.driverId as string;
    const firestore = useFirestore();
    const { user } = useUser();
    const [isClient, setIsClient] = useState(false);
    const [isExpenseDialogOpen, setIsExpenseDialogOpen] = useState(false);
    const [isEditContactOpen, setIsEditContactOpen] = useState(false);

    const COORDINATOR_UID = 'qTIQeKOi2VRF43A6tLCCOgRwZqW2';
    const isCoordinator = user?.uid === COORDINATOR_UID;

    useEffect(() => {
        setIsClient(true);
    }, []);

    const serviceRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'services', serviceId) : null, [firestore, user, serviceId]);
    const { data: serviceData, isLoading: isLoadingService } = useDoc<Service>(serviceRef);
    
    const fullServiceData = serviceData;
    const isLoading = isLoadingService;

    const isWashService = useMemo(() => fullServiceData?.serviceTypeName?.toUpperCase() === 'LAVADO', [fullServiceData]);
    const isTerminal = useMemo(() => fullServiceData ? terminalStatuses.includes(fullServiceData.status) : false, [fullServiceData]);

    if (isLoading && isClient) {
       return (
         <main className="p-4 pb-20">
             <header className="mb-6">
                <Skeleton className="h-5 w-48 mb-2" />
                <Skeleton className="h-9 w-64" />
                <Skeleton className="h-4 w-40 mt-1" />
            </header>
            <div className="space-y-6">
                <Card>
                    <CardHeader><Skeleton className="h-6 w-40" /></CardHeader>
                    <CardContent className="space-y-4">
                        <Skeleton className="h-10 w-full" />
                        <Skeleton className="h-10 w-full" />
                        <Skeleton className="h-10 w-full" />
                    </CardContent>
                </Card>
                 <Separator />
                 <Card>
                    <CardHeader><Skeleton className="h-6 w-40" /></CardHeader>
                    <CardContent><Skeleton className="h-48 w-full" /></CardContent>
                </Card>
            </div>
        </main>
       )
    }

    if (!fullServiceData && !isLoading) {
        return <div className="p-4 text-center">Servicio no encontrado o datos incompletos.</div>
    }
    
    if (!fullServiceData) {
        return null;
    }
    
    const { scheduledStartTime, origin, destination, serviceTypeName, vehicleManufacturerName, vehicleModelName, prestacionIdentifier, companyName, contract, vehiclePlateNumber, clientName, clientPhone, clientEmail } = fullServiceData;

    const infoItems: {
        icon: React.ElementType;
        label: string;
        value: string | undefined | null;
        href?: string;
        editable?: boolean;
        isEmail?: boolean;
        hideForCoordinator?: boolean;
    }[] = [
        { icon: Clock, label: 'Hora', value: scheduledStartTime ? format(new Date(scheduledStartTime), 'HH:mm', { locale: es }) : 'N/A' },
        { icon: FileText, label: 'ID Prestación', value: prestacionIdentifier || 'N/A' },
        { icon: User, label: 'Cliente', value: clientName || 'N/A', editable: true },
        { icon: Briefcase, label: 'Empresa', value: companyName || 'N/A' },
        { icon: Briefcase, label: 'Contrato', value: contract || 'N/A' },
        { icon: Phone, label: 'Teléfono Cliente', value: clientPhone, href: `tel:${clientPhone}`, editable: true },
        { icon: Mail, label: 'Email Cliente', value: clientEmail, href: `mailto:${clientEmail}`, editable: true, isEmail: true },
        { icon: MapPin, label: 'Origen', value: origin },
        { icon: MapPin, label: 'Destino', value: destination },
        { icon: Car, label: 'Vehículo', value: `${vehicleManufacturerName || ''} ${vehicleModelName || ''}`.trim() || 'N/A' },
        { icon: FileText, label: 'Patente', value: vehiclePlateNumber || 'N/A' },
        { icon: Wrench, label: 'Servicio', value: serviceTypeName || 'N/A' },
        { icon: DollarSign, label: 'Valor Cliente', value: fullServiceData.totalPrice?.toLocaleString('es-CL'), hideForCoordinator: true },
    ];


    return (
        <>
            <main className="p-4 pb-20">
                <header className="mb-6">
                    <Link href={`/driver/${driverId}`} className="text-sm text-primary hover:underline mb-2 block">&larr; Volver a mis servicios</Link>
                    <h1 className="text-3xl font-bold tracking-tight">Detalle del Servicio</h1>
                    <p className="text-muted-foreground">#{fullServiceData.id}</p>
                </header>

                <div className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle>Información del Servicio</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {infoItems.map((item, index) => {
                                if (isCoordinator && item.hideForCoordinator) return null;
                                return (
                                <div key={index} className="flex items-start justify-between gap-4 text-sm">
                                    <div className="flex items-start gap-4">
                                        <item.icon className="h-5 w-5 text-muted-foreground mt-0.5 flex-shrink-0" />
                                        <div className="flex flex-col">
                                            <span className="text-muted-foreground">{item.label}</span>
                                            {item.href && item.value ? (
                                                <a href={item.href} className={cn("font-medium text-primary hover:underline", item.isEmail && "lowercase")}>{item.value}</a>
                                            ) : (
                                                <span className={cn("font-medium", item.isEmail && "lowercase")}>{item.value || 'N/A'}</span>
                                            )}
                                        </div>
                                    </div>
                                    {item.editable && (
                                        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={() => setIsEditContactOpen(true)}>
                                            <Pencil className="h-4 w-4" />
                                        </Button>
                                    )}
                                </div>
                            )})}
                        </CardContent>
                    </Card>

                    {origin && destination && !isWashService && (
                        <ServiceMap origin={origin} destination={destination} />
                    )}
                    
                    {isCoordinator && <CoordinatorCostView service={fullServiceData} />}
                    
                    <Separator />
                    
                    {isTerminal ? (
                        <Card>
                            <CardHeader><CardTitle className="flex items-center gap-2"><CheckCircle className="text-green-500" /> Servicio Concluido</CardTitle></CardHeader>
                            <CardContent className="space-y-4">
                                <p className="text-sm text-muted-foreground">Este servicio ya ha sido concluido (Estado: {fullServiceData.status}).</p>
                                {fullServiceData.reportUrl && (
                                    <Button asChild className="w-full" variant="secondary">
                                        <a href={fullServiceData.reportUrl} target="_blank" rel="noopener noreferrer">
                                            <FileText className="mr-2 h-4 w-4" /> Ver Reporte Generado
                                        </a>
                                    </Button>
                                )}
                            </CardContent>
                        </Card>
                    ) : !isCoordinator ? (
                        <>
                         {isWashService ? (
                            <WashCompletionForm service={fullServiceData} />
                         ) : (
                            <ServiceCompletionForm service={fullServiceData} driverId={driverId} />
                         )}
                        </>
                    ) : null}

                    {!isWashService && !isCoordinator && (
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><DollarSign className="h-5 w-5 text-primary"/>Rendición de Gastos</CardTitle>
                                <CardDescription>Añade gastos asociados a este servicio, como peajes o estacionamiento.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Button className="w-full" variant="outline" onClick={() => setIsExpenseDialogOpen(true)}>
                                    Añadir Gasto
                                </Button>
                            </CardContent>
                        </Card>
                    )}

                    <ServiceLogSection serviceId={serviceId} isCoordinator={isCoordinator} />
                </div>
            </main>
            <ExpenseFormDialog 
                isOpen={isExpenseDialogOpen} 
                setIsOpen={setIsExpenseDialogOpen} 
                service={fullServiceData} 
            />
            <EditContactDialog
                isOpen={isEditContactOpen}
                setIsOpen={setIsEditContactOpen}
                service={fullServiceData}
            />
        </>
    );
}
