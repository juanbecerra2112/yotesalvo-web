
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase, useStorage, useUser, useDoc } from '@/firebase';
import { collection, writeBatch, doc, query, where, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { startOfMonth, endOfMonth, format, subMonths, isWithinInterval, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { Service, TaxiMovil, ServiceType } from '@/lib/types';
import { useTaxiAuth } from '../layout';

// Components
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Download, FileText, Loader2, DollarSign, Calendar, ArrowLeft, Edit2, History, Car, Clock, Flag, MapPin, User, Activity, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { FormattedNumberInput } from '@/components/ui/formatted-number-input';
import ServiceLogDialog from '../../components/ServiceLogDialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';


const formatCurrency = (value: number) => {
    if (typeof value !== 'number' || isNaN(value)) {
        return '$0';
    }
    return value.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' });
};

// Define a local type for the editable data structure
type EditableServiceData = Service & {
    // any local-only editable fields can go here if needed
};

const ServiceDetailDialog = ({ isOpen, setIsOpen, service, movil }: { isOpen: boolean, setIsOpen: (open: boolean) => void, service: Service | null, movil: TaxiMovil | null }) => {
    if (!service) return null;

    const InfoRow = ({ icon: Icon, label, value }: { icon: React.ElementType, label: string, value: React.ReactNode }) => (
        <div className="flex items-start gap-3 text-sm">
            <Icon className="h-4 w-4 text-muted-foreground mt-1 flex-shrink-0" />
            <div className="flex flex-col">
                <span className="text-muted-foreground">{label}</span>
                <span className="font-medium break-words">{value || 'N/A'}</span>
            </div>
        </div>
    );

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-lg">
            <DialogHeader>
            <DialogTitle>{service.serviceTypeName || 'Detalle de Prestación'}</DialogTitle>
            <DialogDescription>ID de Servicio: {service.prestacionIdentifier || service.id.substring(0, 7)}</DialogDescription>
            </DialogHeader>
            <div className="py-4 space-y-4 max-h-[60vh] overflow-y-auto pr-4">
                <InfoRow icon={Clock} label="Fecha y Hora" value={format(parseISO(service.scheduledStartTime), "d 'de' MMMM, yyyy HH:mm 'hrs.'", { locale: es })} />
                <InfoRow icon={User} label="Cliente" value={service.clientName} />
                <InfoRow icon={MapPin} label="Origen" value={service.origin} />
                <InfoRow icon={Flag} label="Destino" value={service.destination} />
                <Separator />
                <InfoRow icon={Car} label="Móvil Asignado" value={movil?.nombreMovil || 'Sin Asignar'} />
                <Separator />
                <h4 className="font-semibold">Notas y Observaciones</h4>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">{service.notes || 'Sin notas.'}</p>
            </div>
            <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cerrar</Button></DialogClose>
            </DialogFooter>
        </DialogContent>
        </Dialog>
    );
};


export default function DriverProductionPage() {
    const params = useParams();
    const driverId = params.driverId as string;
    const firestore = useFirestore();
    const storage = useStorage();
    const { user, isUserLoading } = useUser();
    const { toast } = useToast();

    const COORDINATOR_UID = 'qTIQeKOi2VRF43A6tLCCOgRwZqW2';
    const isCoordinator = driverId === COORDINATOR_UID;

    const [selectedMonth, setSelectedMonth] = useState(startOfMonth(new Date()));
    const [tableData, setTableData] = useState<EditableServiceData[]>([]);
    const [selectedServices, setSelectedServices] = useState<string[]>([]);
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [invoiceNumber, setInvoiceNumber] = useState('');
    const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const [editingService, setEditingService] = useState<string | null>(null);
    const [detailService, setDetailService] = useState<Service | null>(null);
    const [logServiceId, setLogServiceId] = useState<string | null>(null);
    
    // --- Data Fetching ---
    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const taxiServiceTypeIds = useMemo(() => {
        if (!serviceTypes) return null;
        const taxiServiceNames = ['TAXI GRUA', 'TAXI SOS (IDA)', 'TAXI SOS (VUELTA)', 'TAXI AEROPUERTO (IDA)', 'TAXI AEROPUERTO (VUELTA)', 'SERVICIO YOTESALVO'];
        return serviceTypes.filter(st => st.name && taxiServiceNames.includes(st.name.toUpperCase())).map(st => st.id);
    }, [serviceTypes]);

    const servicesQuery = useMemoFirebase(() => {
        if (!firestore || !driverId) return null;
        if (isCoordinator) {
            if (!taxiServiceTypeIds || taxiServiceTypeIds.length === 0) return null;
            return query(
                collection(firestore, 'services'),
                where('driverId', '==', driverId),
                where('serviceTypeId', 'in', taxiServiceTypeIds)
            );
        } else {
            return query(
                collection(firestore, 'services'),
                where('driverId', '==', driverId),
                where('status', 'in', ['FINALIZADO', 'CERRADO', 'FALLIDO'])
            );
        }
    }, [firestore, driverId, isCoordinator, taxiServiceTypeIds]);
    const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

    const movilesQuery = useMemoFirebase(() => (firestore && isCoordinator) ? query(collection(firestore, 'taxi_moviles'), where('coordinatorUid', '==', driverId)) : null, [firestore, isCoordinator, driverId]);
    const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);
    
    const isLoading = isUserLoading || isLoadingServices || (isCoordinator && (isLoadingMoviles || isLoadingServiceTypes));

    const movilMap = useMemo(() => new Map(moviles?.map(m => [m.id, m])), [moviles]);

    // --- Data Processing ---
    const sortedServices = useMemo(() => {
        if (!services) return [];
        const monthStart = selectedMonth;
        const monthEnd = endOfMonth(selectedMonth);

        return services
            .filter(service => {
                if (!service.scheduledStartTime) return false;
                const serviceDate = parseISO(service.scheduledStartTime);
                return isWithinInterval(serviceDate, { start: monthStart, end: monthEnd });
            })
            .sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
    }, [services, selectedMonth]);

    useEffect(() => {
        setTableData(sortedServices);
        setSelectedServices(sortedServices.map(s => s.id));
    }, [sortedServices]);

    const handleValorChange = (serviceId: string, newValue: number | undefined) => {
        setTableData(prevData => prevData.map(service => service.id === serviceId ? { ...service, valorColaborador: newValue ?? 0 } : service));
    };

    const handleSaveValue = async (serviceId: string, newValue: number | undefined) => {
        if (!firestore) return;
        setEditingService(null);
        const valueToSave = newValue ?? 0;
        handleValorChange(serviceId, valueToSave);
        try {
            await updateDoc(doc(firestore, 'services', serviceId), { valorColaborador: valueToSave });
        } catch (error) {
            toast({ variant: 'destructive', title: 'Error', description: 'No se pudo guardar el nuevo valor.' });
            const originalService = sortedServices.find(s => s.id === serviceId);
            if (originalService) handleValorChange(serviceId, originalService.valorColaborador);
        }
    };
    
    const productionData = useMemo(() => {
        if (!isCoordinator) return [];
        const grouped = new Map<string, Service[]>();
        
        const terminalStatuses = ['FINALIZADO', 'CERRADO', 'FALLIDO'];

        for (const service of tableData) {
            const movilIdKey = service.assignedMovilId || (terminalStatuses.includes(service.status) ? 'sin-movil' : null);
            
            if (movilIdKey) {
                if (!grouped.has(movilIdKey)) {
                    grouped.set(movilIdKey, []);
                }
                const serviceWithValue = service.status === 'ANULADO' ? { ...service, valorColaborador: 0 } : service;
                grouped.get(movilIdKey)!.push(serviceWithValue);
            }
        }
        
        return Array.from(grouped.entries()).map(([movilId, movilServices]) => {
            const movil = movilMap.get(movilId);
            const total = movilServices.reduce((acc, s) => acc + (s.valorColaborador || 0), 0);
            return {
                movilId,
                movilName: movil ? movil.nombreMovil : (movilId === 'sin-movil' ? 'GESTIÓN MANUAL / SIN MÓVIL' : 'Móvil Desconocido'),
                conductorName: movil ? movil.nombreConductor : (movilId === 'sin-movil' ? 'VARIOS' : 'N/A'),
                services: movilServices,
                total,
            };
        }).sort((a, b) => b.total - a.total);
    }, [isCoordinator, tableData, movilMap]);

    const { overallTotals, selectedTotals } = useMemo(() => {
        const calculateTotals = (servicesToSum: Service[]) => {
            const neto = servicesToSum.reduce((acc, s) => acc + (s.valorColaborador || 0), 0);
            const iva = neto * 0.19;
            const total = neto + iva;
            return { neto, iva, total };
        };
        const selectedServicesData = tableData.filter(s => selectedServices.includes(s.id));
        return {
            overallTotals: calculateTotals(tableData),
            selectedTotals: calculateTotals(selectedServicesData)
        };
    }, [tableData, selectedServices]);

    // Métrica de Eficiencia de Cierre
    const closureStats = useMemo(() => {
        const total = tableData.length;
        if (total === 0) return { withMovilPct: 0, manualPct: 0, withMovilCount: 0, manualCount: 0 };
        
        const withMovilCount = tableData.filter(s => !!s.assignedMovilId).length;
        const manualCount = total - withMovilCount;
        
        return {
            withMovilPct: Number(((withMovilCount / total) * 100).toFixed(1)),
            manualPct: Number(((manualCount / total) * 100).toFixed(1)),
            withMovilCount,
            manualCount
        };
    }, [tableData]);

    const monthOptions = useMemo(() => {
        const options = [];
        let currentDate = new Date();
        for (let i = 0; i < 12; i++) {
            const monthStart = startOfMonth(currentDate);
            options.push({ value: monthStart.toISOString(), label: format(monthStart, "MMMM yyyy", { locale: es }) });
            currentDate = subMonths(currentDate, 1);
        }
        return options;
    }, []);

    const handleGenerateInvoice = async () => {
        if (!firestore || !storage || selectedServices.length === 0 || !invoiceNumber || !invoiceFile) {
            toast({ variant: 'destructive', title: 'Error', description: 'Faltan datos para generar la factura.' });
            return;
        }
        setIsGenerating(true);
        try {
            const batch = writeBatch(firestore);
            const storageRef = ref(storage, `taxi_invoices/${invoiceNumber}-${invoiceFile.name}`);
            await uploadBytes(storageRef, invoiceFile);
            const invoiceUrl = await getDownloadURL(storageRef);
            selectedServices.forEach(serviceId => {
                const serviceRef = doc(firestore, 'services', serviceId);
                const serviceData = tableData.find(s => s.id === serviceId);
                batch.update(serviceRef, {
                    taxiInvoiceNumber: invoiceNumber,
                    taxiInvoiceUrl: invoiceUrl,
                    valorColaborador: serviceData?.valorColaborador ?? 0,
                });
            });
            await batch.commit();
            toast({ title: 'Éxito', description: `Factura ${invoiceNumber} generada para ${selectedServices.length} servicios.` });
            setSelectedServices([]);
            setInvoiceNumber('');
            setInvoiceFile(null);
            setIsDialogOpen(false);
        } catch (error: any) {
            console.error("Error generating invoice:", error);
            toast({ variant: 'destructive', title: 'Error', description: `No se pudo generar la factura: ${error.message}` });
        } finally {
            setIsGenerating(false);
        }
    };
    
    // --- RENDER LOGIC ---

    if (isCoordinator) {
        return (
            <>
                <div className="flex flex-col gap-6">
                    <header className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                            <Button asChild variant="outline" size="icon" className="h-9 w-9">
                                <Link href={`/driver/${user?.uid}`}>
                                    <ArrowLeft className="h-4 w-4" />
                                    <span className="sr-only">Volver al Monitor</span>
                                </Link>
                            </Button>
                            <div>
                                <h1 className="text-3xl font-bold tracking-tight">Producción de Taxis</h1>
                                <p className="text-muted-foreground">Revisa la producción mensual de los móviles y gestiona la facturación.</p>
                            </div>
                        </div>
                    </header>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-6">
                         <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                <CardTitle className="text-sm font-medium">Mes de Producción</CardTitle>
                                <Calendar className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent>
                                 <Select value={selectedMonth.toISOString()} onValueChange={(value) => setSelectedMonth(new Date(value))}>
                                    <SelectTrigger className="w-full"><SelectValue placeholder="Seleccionar mes..." /></SelectTrigger>
                                    <SelectContent>
                                        {monthOptions.map(option => (<SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>))}
                                    </SelectContent>
                                </Select>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                <CardTitle className="text-sm font-medium">Tipo de Cierre</CardTitle>
                                <Activity className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent className="space-y-2">
                                <div className="flex justify-between text-xs font-bold">
                                    <span className="text-green-600 uppercase">Vía App: {closureStats.withMovilPct}%</span>
                                    <span className="text-red-600 uppercase">Manual: {closureStats.manualPct}%</span>
                                </div>
                                <Progress 
                                    value={closureStats.withMovilPct} 
                                    className="h-2 bg-red-100" 
                                    style={{ '--progress-foreground': 'hsl(142 76% 36%)' } as React.CSSProperties}
                                />
                                <p className="text-[10px] text-muted-foreground text-center">Base: {tableData.length} servicios realizados.</p>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Total Neto</CardTitle><DollarSign className="h-4 w-4 text-muted-foreground" /></CardHeader>
                            <CardContent>{isLoading ? <Skeleton className="h-8 w-24" /> : <div className="text-2xl font-bold">{formatCurrency(selectedTotals.neto)}</div>}</CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">IVA (19%)</CardTitle><DollarSign className="h-4 w-4 text-muted-foreground" /></CardHeader>
                            <CardContent>{isLoading ? <Skeleton className="h-8 w-24" /> : <div className="text-2xl font-bold">{formatCurrency(selectedTotals.iva)}</div>}</CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Total General</CardTitle><DollarSign className="h-4 w-4 text-muted-foreground" /></CardHeader>
                            <CardContent>{isLoading ? <Skeleton className="h-8 w-24" /> : <div className="text-2xl font-bold">{formatCurrency(selectedTotals.total)}</div>}</CardContent>
                        </Card>
                    </div>
                    <Card>
                        <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between">
                            <div><CardTitle>Detalle por Móvil</CardTitle><CardDescription>{selectedServices.length} de {tableData.length} servicios seleccionados para facturar.</CardDescription></div>
                            <Button onClick={() => setIsDialogOpen(true)} disabled={selectedServices.length === 0}><FileText className="mr-2 h-4 w-4" />Facturar ({selectedServices.length})</Button>
                        </CardHeader>
                        <CardContent>
                            {isLoading ? <div className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
                            : productionData.length > 0 ? (
                                <Accordion type="multiple" className="w-full">
                                    {productionData.map(({ movilId, movilName, conductorName, services, total }) => (
                                        <AccordionItem key={movilId} value={movilId}>
                                            <AccordionTrigger>
                                                <div className="flex justify-between w-full pr-4"><span>{movilName} - {conductorName}</span><span className="font-mono">{formatCurrency(total)}</span></div>
                                            </AccordionTrigger>
                                            <AccordionContent>
                                                <Table>
                                                    <TableHeader>
                                                        <TableRow>
                                                            <TableHead className="w-12"><Checkbox 
                                                                checked={services.length > 0 && services.every(s => selectedServices.includes(s.id))}
                                                                onCheckedChange={(checked) => {
                                                                    const serviceIds = services.map(s => s.id);
                                                                    if (checked) {
                                                                        setSelectedServices(prev => [...new Set([...prev, ...serviceIds])]);
                                                                    } else {
                                                                        setSelectedServices(prev => prev.filter(id => !serviceIds.includes(id)));
                                                                    }
                                                                }}
                                                            /></TableHead>
                                                            <TableHead>Fecha</TableHead>
                                                            <TableHead>Tipo Servicio</TableHead>
                                                            <TableHead>ID Cliente</TableHead>
                                                            <TableHead>Cliente</TableHead>
                                                            <TableHead>Estado</TableHead>
                                                            <TableHead className="text-right">Valor</TableHead>
                                                            <TableHead className="text-right">Acciones</TableHead>
                                                        </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                        {services.map(service => (
                                                            <TableRow key={service.id} data-state={selectedServices.includes(service.id) ? 'selected' : 'unselected'} className={cn("transition-opacity duration-200", !selectedServices.includes(service.id) && "opacity-40 hover:opacity-100")}>
                                                                <TableCell><Checkbox 
                                                                    checked={selectedServices.includes(service.id)}
                                                                    onCheckedChange={(checked) => {
                                                                        if (checked) {
                                                                            setSelectedServices(prev => [...prev, service.id]);
                                                                        } else {
                                                                            setSelectedServices(prev => prev.filter(id => id !== service.id));
                                                                        }
                                                                    }}
                                                                /></TableCell>
                                                                <TableCell>{format(parseISO(service.scheduledStartTime), 'dd-MM-yy HH:mm')}</TableCell>
                                                                <TableCell>{service.serviceTypeName}</TableCell>
                                                                <TableCell>{service.clientInternalId || 'N/A'}</TableCell>
                                                                <TableCell>{service.clientName}</TableCell>
                                                                <TableCell>{service.status}</TableCell>
                                                                <TableCell className="text-right">
                                                                    {editingService === service.id ? (
                                                                        <FormattedNumberInput
                                                                            value={service.valorColaborador}
                                                                            onValueChange={(val) => handleValorChange(service.id, val)}
                                                                            onBlur={(e) => handleSaveValue(service.id, parseCurrency(e.target.value))}
                                                                            onKeyDown={(e) => {
                                                                                if (e.key === 'Enter') handleSaveValue(service.id, parseCurrency((e.target as HTMLInputElement).value));
                                                                                if (e.key === 'Escape') setEditingService(null);
                                                                            }}
                                                                            autoFocus
                                                                            className="w-28 text-right"
                                                                        />
                                                                    ) : (
                                                                        <div className="flex items-center justify-end gap-1"><span className="font-mono">{formatCurrency(service.valorColaborador || 0)}</span><Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setEditingService(service.id)}><Edit2 className="h-3 w-3" /></Button></div>
                                                                    )}
                                                                </TableCell>
                                                                 <TableCell className="text-right">
                                                                    <div className="flex items-center justify-end gap-1">
                                                                        <Button variant="outline" size="sm" onClick={() => setDetailService(service)}>Detalle</Button>
                                                                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setLogServiceId(service.id)}><History className="h-4 w-4" /></Button>
                                                                    </div>
                                                                </TableCell>
                                                            </TableRow>
                                                        ))}
                                                    </TableBody>
                                                </Table>
                                            </AccordionContent>
                                        </AccordionItem>
                                    ))}
                                </Accordion>
                            ) : <p className="text-center text-muted-foreground py-10">No hay producción para el mes seleccionado.</p>}
                        </CardContent>
                    </Card>
                </div>
                <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Generar Factura para Taxis</DialogTitle>
                            <DialogDescription>Asigna un número de factura y sube el archivo para los {selectedServices.length} servicios seleccionados.</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-4">
                            <div className="space-y-2"><Label htmlFor="invoice-num">Número de Factura</Label><Input id="invoice-num" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="Ej: FVE-9999" /></div>
                            <div className="space-y-2"><Label htmlFor="invoice-file">Archivo de la Factura (PDF)</Label><Input id="invoice-file" type="file" accept=".pdf" onChange={(e) => setInvoiceFile(e.target.files ? e.target.files[0] : null)} /></div>
                        </div>
                        <DialogFooter><DialogClose asChild><Button variant="outline" type="button">Cancelar</Button></DialogClose><Button onClick={handleGenerateInvoice} disabled={isGenerating || !invoiceNumber || !invoiceFile}>{isGenerating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar Factura</Button></DialogFooter>
                    </DialogContent>
                </Dialog>
                <ServiceDetailDialog isOpen={!!detailService} setIsOpen={() => setDetailService(null)} service={detailService} movil={detailService ? movilMap.get(detailService.assignedMovilId || '') || null : null} />
                <ServiceLogDialog isOpen={!!logServiceId} setIsOpen={() => setLogServiceId(null)} serviceId={logServiceId} />
            </>
        );
    }
    
    // --- Regular Driver View ---
    const { totalServicios, totalGanado } = useMemo(() => {
        const totalGanado = sortedServices.reduce((acc, service) => acc + (service.valorColaborador || 0), 0);
        return { totalServicios: sortedServices.length, totalGanado };
    }, [sortedServices]);

    return (
        <main className="p-4 flex flex-col gap-6 pb-20">
            <header className="flex items-center gap-4">
                <Button asChild variant="outline" size="icon" className="h-9 w-9"><Link href={`/driver/${driverId}`}><ArrowLeft className="h-4 w-4" /><span className="sr-only">Volver</span></Link></Button>
                <div><h1 className="text-2xl font-bold">Mi Producción</h1><p className="text-muted-foreground">Resumen de tus servicios completados.</p></div>
            </header>
            <Card>
                <CardHeader><CardTitle>Filtro por Mes</CardTitle></CardHeader>
                <CardContent><Select value={selectedMonth.toISOString()} onValueChange={(value) => setSelectedMonth(new Date(value))}><SelectTrigger><SelectValue placeholder="Seleccionar mes..." /></SelectTrigger><SelectContent>{monthOptions.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></CardContent>
            </Card>
            <div className="grid grid-cols-2 gap-4">
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Servicios Realizados</CardTitle><Wrench className="h-4 w-4 text-muted-foreground" /></CardHeader>
                    <CardContent>{isLoading ? <Skeleton className="h-8 w-16" /> : <div className="text-2xl font-bold">{totalServicios}</div>}</CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2"><CardTitle className="text-sm font-medium">Total Ganado</CardTitle><DollarSign className="h-4 w-4 text-muted-foreground" /></CardHeader>
                    <CardContent>{isLoading ? <Skeleton className="h-8 w-24" /> : <div className="text-2xl font-bold">{formatCurrency(totalGanado)}</div>}</CardContent>
                </Card>
            </div>
            <section className="space-y-4">
                <h2 className="text-xl font-semibold">Detalle de Servicios</h2>
                {isLoading ? <div className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>
                : sortedServices.length > 0 ? (
                    <div className="space-y-4">
                        {sortedServices.map(service => {
                            const isFailed = service.status === 'FALLIDO';
                            return (
                            <Card key={service.id}>
                                <CardHeader>
                                    <div className="flex justify-between items-start">
                                        <CardTitle className="text-base">{service.serviceTypeName}</CardTitle>
                                        <Badge variant={isFailed ? 'destructive' : 'secondary'}>{service.status}</Badge>
                                    </div>
                                    <CardDescription>Patente: {service.vehiclePlateNumber}</CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-1 text-sm"><p className="font-medium">Cliente: {service.clientName}</p></CardContent>
                                <CardFooter className="flex justify-between items-center pt-4">
                                    <div className={cn("text-lg font-bold", isFailed ? 'text-destructive' : 'text-primary')}>{formatCurrency(service.valorColaborador || 0)}</div>
                                    <Button asChild variant="outline" size="sm"><Link href={`/driver/${driverId}/service/${service.id}`}><FileText className="mr-2 h-4 w-4" />Ver Detalle</Link></Button>
                                </CardFooter>
                            </Card>
                            )
                        })}
                    </div>
                ) : <Card className="text-center p-8"><p className="text-muted-foreground">No se encontraron servicios para el mes seleccionado.</p></Card>}
            </section>
        </main>
    );
}

const parseCurrency = (str: string): number | undefined => {
  const cleaned = str.replace(/\D/g, '');
  if (cleaned === '') return undefined;
  const num = parseInt(cleaned, 10);
  return isNaN(num) ? undefined : num;
};
