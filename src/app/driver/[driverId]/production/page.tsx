'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase, useStorage, useUser } from '@/firebase';
import { collection, writeBatch, doc, query, where } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { startOfMonth, endOfMonth, format, subMonths, isWithinInterval, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { Service, TaxiMovil } from '@/lib/types';

// Components
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Download, FileText, Loader2, DollarSign, Calendar, ArrowLeft } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { FormattedNumberInput } from '@/components/ui/formatted-number-input';


const formatCurrency = (value: number) => {
    if (typeof value !== 'number' || isNaN(value)) {
        return '$0';
    }
    return value.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' });
};

// Define a local type for the editable data structure
type EditableMovilData = {
    movilId: string;
    movilName: string;
    conductorName: string;
    services: Service[];
    total: number;
};

export default function TaxiProductionPage() {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user, isUserLoading } = useUser();
    const { toast } = useToast();

    // Filters
    const [selectedMonth, setSelectedMonth] = useState(startOfMonth(new Date()));
    
    // State for local table data and selections
    const [tableData, setTableData] = useState<EditableMovilData[]>([]);
    const [selectedServices, setSelectedServices] = useState<string[]>([]);
    
    // State for invoicing
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [invoiceNumber, setInvoiceNumber] = useState('');
    const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);

    // Data fetching
    const servicesQuery = useMemoFirebase(() => {
        if (!firestore || isUserLoading) return null;
        return query(collection(firestore, 'services'), where('assignedMovilId', '!=', null));
    }, [firestore, isUserLoading]);
    const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);
    
    const movilesQuery = useMemoFirebase(() => {
        if (!firestore || isUserLoading) return null;
        return collection(firestore, 'taxi_moviles');
    }, [firestore, isUserLoading]);
    const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);

    const isLoading = isUserLoading || isLoadingServices || isLoadingMoviles;

    // Data processing and filtering
    const movilMap = useMemo(() => new Map(moviles?.map(m => [m.id, m])), [moviles]);

    // This memo calculates the raw production data from Firestore
    const productionData = useMemo(() => {
        if (!services || !moviles) return [];
        
        const monthStart = selectedMonth;
        const monthEnd = endOfMonth(selectedMonth);

        const servicesInMonth = services.filter(service => {
            if (!service.scheduledStartTime) return false;
            const serviceDate = parseISO(service.scheduledStartTime);
            return isWithinInterval(serviceDate, { start: monthStart, end: monthEnd });
        });

        const grouped = new Map<string, Service[]>();
        for (const service of servicesInMonth) {
            if (service.assignedMovilId) {
                if (!grouped.has(service.assignedMovilId)) {
                    grouped.set(service.assignedMovilId, []);
                }
                const serviceWithValue = service.status === 'ANULADO' ? { ...service, valorColaborador: 0 } : service;
                grouped.get(service.assignedMovilId)!.push(serviceWithValue);
            }
        }
        
        return Array.from(grouped.entries()).map(([movilId, movilServices]) => {
            const movil = movilMap.get(movilId);
            const total = movilServices.reduce((acc, s) => acc + (s.valorColaborador || 0), 0);
            return {
                movilId,
                movilName: movil?.nombreMovil || 'Móvil Desconocido',
                conductorName: movil?.nombreConductor || 'N/A',
                services: movilServices,
                total,
            };
        }).sort((a,b) => b.total - a.total);
    }, [services, moviles, selectedMonth, movilMap]);

    // Effect to initialize tableData and default selections when raw data changes
    useEffect(() => {
        setTableData(productionData);
        const allServiceIds = productionData.flatMap(movil => movil.services.map(s => s.id));
        setSelectedServices(allServiceIds);
    }, [productionData]);

    const handleValorChange = (movilIndex: number, serviceIndex: number, newValue: number | undefined) => {
        const newData = [...tableData];
        const movilData = newData[movilIndex];
        
        movilData.services[serviceIndex] = {
            ...movilData.services[serviceIndex],
            valorColaborador: newValue ?? 0
        };
        
        movilData.total = movilData.services.reduce((acc, s) => acc + (s.valorColaborador || 0), 0);
        setTableData(newData);
    };

    const { overallTotals, selectedTotals } = useMemo(() => {
        const allServicesInTable = tableData.flatMap(movil => movil.services);
        const selectedServicesInTable = allServicesInTable.filter(s => selectedServices.includes(s.id));

        const calculateTotals = (servicesToSum: Service[]) => {
            const neto = servicesToSum.reduce((acc, s) => acc + (s.valorColaborador || 0), 0);
            const iva = neto * 0.19;
            const total = neto + iva;
            return { neto, iva, total };
        };

        return {
            overallTotals: calculateTotals(allServicesInTable),
            selectedTotals: calculateTotals(selectedServicesInTable)
        };
    }, [tableData, selectedServices]);

    const monthOptions = useMemo(() => {
        const options = [];
        let currentDate = new Date();
        for (let i = 0; i < 12; i++) {
            const monthStart = startOfMonth(currentDate);
            options.push({
                value: monthStart.toISOString(),
                label: format(monthStart, "MMMM yyyy", { locale: es }),
            });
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
                const serviceData = tableData.flatMap(m => m.services).find(s => s.id === serviceId);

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

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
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
                            <CardTitle className="text-sm font-medium">Total Neto</CardTitle>
                            <DollarSign className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                            {isLoading ? <Skeleton className="h-8 w-24" /> : <div className="text-2xl font-bold">{formatCurrency(overallTotals.neto)}</div>}
                        </CardContent>
                    </Card>
                     <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-sm font-medium">IVA (19%)</CardTitle>
                            <DollarSign className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                             {isLoading ? <Skeleton className="h-8 w-24" /> : <div className="text-2xl font-bold">{formatCurrency(overallTotals.iva)}</div>}
                        </CardContent>
                    </Card>
                     <Card>
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                            <CardTitle className="text-sm font-medium">Total General</CardTitle>
                            <DollarSign className="h-4 w-4 text-muted-foreground" />
                        </CardHeader>
                        <CardContent>
                             {isLoading ? <Skeleton className="h-8 w-24" /> : <div className="text-2xl font-bold">{formatCurrency(overallTotals.total)}</div>}
                        </CardContent>
                    </Card>
                </div>
                
                <Card>
                    <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between">
                         <div>
                            <CardTitle>Detalle por Móvil</CardTitle>
                            <CardDescription>Servicios realizados en el mes seleccionado.</CardDescription>
                            {selectedServices.length > 0 && (
                                <div className="mt-2 text-primary text-sm font-semibold space-x-4">
                                    <span>Neto Selección: {formatCurrency(selectedTotals.neto)}</span>
                                    <span>Total Selección: {formatCurrency(selectedTotals.total)}</span>
                                </div>
                            )}
                         </div>
                         <Button onClick={() => setIsDialogOpen(true)} disabled={selectedServices.length === 0}>
                            <FileText className="mr-2 h-4 w-4" />
                            Facturar ({selectedServices.length})
                        </Button>
                    </CardHeader>
                    <CardContent>
                        {isLoading ? (
                            <div className="space-y-2">
                                <Skeleton className="h-12 w-full" />
                                <Skeleton className="h-12 w-full" />
                            </div>
                        ) : tableData.length > 0 ? (
                             <Accordion type="multiple" className="w-full" defaultValue={tableData.map(m => m.movilId)}>
                                {tableData.map(({ movilId, movilName, conductorName, services, total }, movilIndex) => (
                                    <AccordionItem key={movilId} value={movilId}>
                                        <AccordionTrigger>
                                            <div className="flex justify-between w-full pr-4">
                                                <span>{movilName} - {conductorName}</span>
                                                <span className="font-mono">{formatCurrency(total)}</span>
                                            </div>
                                        </AccordionTrigger>
                                        <AccordionContent>
                                            <div className="overflow-x-auto">
                                                <Table>
                                                    <TableHeader>
                                                        <TableRow>
                                                            <TableHead className="w-12"><Checkbox 
                                                                checked={services.every(s => selectedServices.includes(s.id))}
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
                                                            <TableHead>Cliente</TableHead>
                                                            <TableHead>ID Cliente</TableHead>
                                                            <TableHead>Estado</TableHead>
                                                            <TableHead className="text-right">Valor</TableHead>
                                                        </TableRow>
                                                    </TableHeader>
                                                    <TableBody>
                                                        {services.map((service, serviceIndex) => (
                                                            <TableRow key={service.id} data-state={selectedServices.includes(service.id) ? 'selected' : 'unselected'}>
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
                                                                <TableCell>{service.clientName}</TableCell>
                                                                <TableCell>{service.clientInternalId || 'N/A'}</TableCell>
                                                                <TableCell>{service.status}</TableCell>
                                                                <TableCell className="text-right">
                                                                    <FormattedNumberInput 
                                                                        value={service.valorColaborador}
                                                                        onValueChange={(val) => handleValorChange(movilIndex, serviceIndex, val)}
                                                                        className="w-28 text-right"
                                                                    />
                                                                </TableCell>
                                                            </TableRow>
                                                        ))}
                                                    </TableBody>
                                                </Table>
                                            </div>
                                        </AccordionContent>
                                    </AccordionItem>
                                ))}
                            </Accordion>
                        ) : (
                            <p className="text-center text-muted-foreground py-10">No hay producción para el mes seleccionado.</p>
                        )}
                    </CardContent>
                </Card>
            </div>
            
            <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Generar Factura para Taxis</DialogTitle>
                        <DialogDescription>
                            Asigna un número de factura y sube el archivo para los {selectedServices.length} servicios seleccionados.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="space-y-2">
                            <Label htmlFor="invoice-num">Número de Factura</Label>
                            <Input id="invoice-num" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="Ej: FVE-9999" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="invoice-file">Archivo de la Factura (PDF)</Label>
                            <Input id="invoice-file" type="file" accept=".pdf" onChange={(e) => setInvoiceFile(e.target.files ? e.target.files[0] : null)} />
                        </div>
                    </div>
                    <DialogFooter>
                        <DialogClose asChild><Button variant="outline" type="button">Cancelar</Button></DialogClose>
                        <Button onClick={handleGenerateInvoice} disabled={isGenerating || !invoiceNumber || !invoiceFile}>
                            {isGenerating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Guardar Factura
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
