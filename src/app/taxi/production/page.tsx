
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useFirestore, useCollection, useMemoFirebase, useStorage, useUser, useDoc } from '@/firebase';
import { collection, writeBatch, doc, query, where, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { startOfMonth, endOfMonth, format, subMonths, isWithinInterval, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { Service, TaxiMovil } from '@/lib/types';
import { useTaxiAuth } from '../layout';

// Components
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Download, FileText, Loader2, DollarSign, Calendar, ArrowLeft, Edit2, History, MapPin, Flag, User, Clock, Car, Wrench } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FormattedNumberInput } from '@/components/ui/formatted-number-input';
import { Badge } from '@/components/ui/badge';
import ServiceLogDialog from '../../driver/components/ServiceLogDialog';
import { Separator } from '@/components/ui/separator';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";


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

export default function TaxiProductionPage() {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user, isUserLoading } = useUser();
    const { toast } = useToast();
    const { movilId } = useTaxiAuth();

    // Filters
    const [selectedMonth, setSelectedMonth] = useState(startOfMonth(new Date()));
    
    // State for local table data and selections
    const [tableData, setTableData] = useState<EditableServiceData[]>([]);
    const [selectedServices, setSelectedServices] = useState<string[]>([]);
    
    // State for invoicing
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [invoiceNumber, setInvoiceNumber] = useState('');
    const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);

    // New state for UI interactions
    const [editingService, setEditingService] = useState<string | null>(null);
    const [detailService, setDetailService] = useState<Service | null>(null);
    const [logServiceId, setLogServiceId] = useState<string | null>(null);

    // Data fetching
    const servicesQuery = useMemoFirebase(() => {
        if (!firestore || isUserLoading || !movilId) return null;
        return query(collection(firestore, 'services'), where('assignedMovilId', '==', movilId));
    }, [firestore, isUserLoading, movilId]);
    const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);
    
    const movilesQuery = useMemoFirebase(() => {
        if (!firestore || isUserLoading) return null;
        return collection(firestore, 'taxi_moviles');
    }, [firestore, isUserLoading]);
    const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);

    const isLoading = isUserLoading || isLoadingServices || isLoadingMoviles;

    // Data processing and filtering
    const movilMap = useMemo(() => new Map(moviles?.map(m => [m.id, m])), [moviles]);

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
    
    return (
        <>
            <div className="flex flex-col gap-6">
                <header className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <Button asChild variant="outline" size="icon" className="h-9 w-9">
                            <Link href="/taxi">
                                <ArrowLeft className="h-4 w-4" />
                                <span className="sr-only">Volver al Monitor</span>
                            </Link>
                        </Button>
                        <div>
                            <h1 className="text-3xl font-bold tracking-tight">Mi Producción</h1>
                            <p className="text-muted-foreground">Resumen de tus servicios completados.</p>
                        </div>
                    </div>
                </header>

                 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-sm font-medium">Mes de Producción</CardTitle>
                            <Calendar className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                            <Select
                                value={selectedMonth.toISOString()}
                                onValueChange={(value) => setSelectedMonth(new Date(value))}
                            >
                                <SelectTrigger className="w-full">
                                    <SelectValue placeholder="Seleccionar mes..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {monthOptions.map(option => (
                                        <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-sm font-medium">Servicios Realizados</CardTitle>
                            <Wrench className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                            {isLoading ? <Skeleton className="h-8 w-16" /> : (
                                <div className="text-2xl font-bold">{sortedServices.length}</div>
                            )}
                        </CardContent>
                    </Card>
                </div>
                
                <Card>
                    <CardHeader>
                         <div>
                            <CardTitle>Detalle de Servicios</CardTitle>
                            <CardDescription>
                                Servicios realizados en el mes seleccionado.
                            </CardDescription>
                         </div>
                    </CardHeader>
                    <CardContent>
                        {isLoading ? <div className="space-y-2"><Skeleton className="h-12 w-full" /></div>
                        : tableData.length > 0 ? (
                             <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Fecha</TableHead>
                                            <TableHead>Tipo Servicio</TableHead>
                                            <TableHead>Cliente</TableHead>
                                            <TableHead>Estado</TableHead>
                                            <TableHead className="text-right">Acciones</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {tableData.map((service) => {
                                            const movil = movilMap.get(service.assignedMovilId || '');
                                            return (
                                                <TableRow key={service.id}>
                                                    <TableCell>{format(parseISO(service.scheduledStartTime), 'dd-MM-yy HH:mm')}</TableCell>
                                                    <TableCell>{service.serviceTypeName}</TableCell>
                                                    <TableCell>{service.clientName}</TableCell>
                                                    <TableCell><Badge variant="secondary">{service.status}</Badge></TableCell>
                                                    <TableCell className="text-right">
                                                        <Button variant="outline" size="sm" onClick={() => setDetailService(service)}>Detalle</Button>
                                                    </TableCell>
                                                </TableRow>
                                            )
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        ) : <p className="text-center text-muted-foreground py-10">No hay producción para el mes seleccionado.</p>}
                    </CardContent>
                </Card>
            </div>
            <ServiceDetailDialog isOpen={!!detailService} setIsOpen={() => setDetailService(null)} service={detailService} movil={detailService ? movilMap.get(detailService.assignedMovilId || '') || null : null} />
        </>
    );
}
