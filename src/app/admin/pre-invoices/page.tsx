'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useStorage } from '@/firebase';
import { collection, writeBatch, doc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { startOfMonth, endOfMonth, format } from 'date-fns';
import { es } from 'date-fns/locale';
import * as XLSX from 'xlsx';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

import type { Service, Client, ServiceType, Company } from '@/lib/types';

// Components
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Download, FileText, Loader2 } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';


// Raw types from firestore
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & {
    id: string;
    clientId: string;
    driverId: string;
    vehicleId: string;
    serviceTypeId: string;
    preInvoiceNumber?: string;
    invoiceNumber?: string;
    invoiceUrl?: string;
    isInvoiceGenerated?: boolean;
};

// Combined type
type FullService = RawService & {
    client: Client;
    serviceType: ServiceType;
};


export default function PreInvoicesPage() {
    const firestore = useFirestore();
    const storage = useStorage();
    const { toast } = useToast();
    const [isClient, setIsClient] = useState(false);

    // Filters
    const [date, setDate] = useState<Date | undefined>();
    const [companyId, setCompanyId] = useState<string>('all');
    const [serviceTypeId, setServiceTypeId] = useState<string>('all');
    const [minValue, setMinValue] = useState('');
    const [maxValue, setMaxValue] = useState('');

    // State for invoicing
    const [selectedServices, setSelectedServices] = useState<string[]>([]);
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [preInvoiceNumber, setPreInvoiceNumber] = useState('');
    const [invoiceNumber, setInvoiceNumber] = useState('');
    const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);

    useEffect(() => {
        setIsClient(true);
        setDate(new Date()); // Initialize date on client
    }, []);

    // Data fetching
    const servicesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'services') : null, [firestore]);
    const clientsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'clients') : null, [firestore]);
    const companiesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'companies') : null, [firestore]);
    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);

    const { data: services, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);
    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    const { data: companies, isLoading: isLoadingCompanies } = useCollection<Company>(companiesQuery);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const isLoading = isLoadingServices || isLoadingClients || isLoadingCompanies || isLoadingServiceTypes;

    // Data processing and filtering
    const clientMap = useMemo(() => new Map(clients?.map(c => [c.id, c])), [clients]);
    const serviceTypeMap = useMemo(() => new Map(serviceTypes?.map(st => [st.id, st])), [serviceTypes]);
    const companyMap = useMemo(() => new Map(companies?.map(c => [c.id, c])), [companies]);

    const filteredServices = useMemo(() => {
        if (!services || !date) return [];

        const startDate = startOfMonth(date);
        const endDate = endOfMonth(date);
        const selectedCompanyName = companyId !== 'all' ? companyMap.get(companyId)?.name.toUpperCase() : null;
        const min = minValue ? parseFloat(minValue) : -Infinity;
        const max = maxValue ? parseFloat(maxValue) : Infinity;
        
        return services
            .map(service => {
                const client = clientMap.get(service.clientId);
                const serviceType = serviceTypeMap.get(service.serviceTypeId);
                if (!client || !serviceType) return null;
                
                return { ...service, client, serviceType } as FullService;
            })
            .filter((s): s is FullService => {
                if (s === null) return false;

                // Date filter (for the selected month)
                const serviceDate = new Date(s.scheduledStartTime);
                if (serviceDate < startDate || serviceDate > endDate) return false;

                // Company filter
                if (selectedCompanyName && s.client.company?.toUpperCase() !== selectedCompanyName) return false;
                
                // Service Type filter
                if (serviceTypeId !== 'all' && s.serviceTypeId !== serviceTypeId) return false;

                // Value filter
                const serviceValue = s.totalPrice || 0;
                if (serviceValue < min || serviceValue > max) return false;
                
                return true;
            })
            .sort((a, b) => {
                if (a.isInvoiceGenerated && !b.isInvoiceGenerated) return 1;
                if (!a.isInvoiceGenerated && b.isInvoiceGenerated) return -1;
                return new Date(a.scheduledStartTime).getTime() - new Date(b.scheduledStartTime).getTime();
            });

    }, [services, date, companyId, serviceTypeId, minValue, maxValue, clientMap, serviceTypeMap, companyMap]);
    
    const totals = useMemo(() => {
        const neto = filteredServices.reduce((acc, service) => acc + (service.totalPrice || 0), 0);
        const iva = neto * 0.19;
        const total = neto + iva;
        return { neto, iva, total };
    }, [filteredServices]);

    const selectedTotals = useMemo(() => {
        const neto = filteredServices
            .filter(s => selectedServices.includes(s.id))
            .reduce((acc, service) => acc + (service.totalPrice || 0), 0);
        const iva = neto * 0.19;
        const total = neto + iva;
        return { neto, iva, total };
    }, [filteredServices, selectedServices]);

    const handleSelectAll = (checked: boolean | 'indeterminate') => {
        if (checked) {
            const uninvoicedIds = filteredServices
                .filter(s => !s.isInvoiceGenerated)
                .map(s => s.id);
            setSelectedServices(uninvoicedIds);
        } else {
            setSelectedServices([]);
        }
    };
    
    const isAllSelected = useMemo(() => {
        const uninvoicedCount = filteredServices.filter(s => !s.isInvoiceGenerated).length;
        if (uninvoicedCount === 0) return false;
        return selectedServices.length === uninvoicedCount;
    }, [selectedServices, filteredServices]);

    const isSomeSelected = useMemo(() => {
        return selectedServices.length > 0 && !isAllSelected;
    }, [selectedServices, isAllSelected]);

    const handleExport = () => {
        const dataToExport = filteredServices.map(s => ({
            'ID Servicio': s.id,
            'Fecha': format(new Date(s.scheduledStartTime), 'dd-MM-yyyy HH:mm'),
            'Empresa': s.client.company || 'N/A',
            'Cliente': s.client.name,
            'Prestación': s.serviceType.name,
            'Valor': s.totalPrice || 0,
            'Estado': s.status,
            'Origen': s.origin,
            'Destino': s.destination,
            'Facturado': s.isInvoiceGenerated ? 'Sí' : 'No',
            'Nº Factura': s.invoiceNumber || ''
        }));

        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Prefactura");
        const monthName = date ? format(date, 'MMMM-yyyy', {locale: es}) : format(new Date(), 'MMMM-yyyy', {locale: es});
        XLSX.writeFile(workbook, `Prefactura_${monthName}.xlsx`);
    };

    const handleGenerateInvoice = async () => {
        if (!firestore || !storage || selectedServices.length === 0 || !preInvoiceNumber || !invoiceNumber || !invoiceFile) {
            toast({ variant: 'destructive', title: 'Error', description: 'Faltan datos para generar la factura. Revisa el número de prefactura, factura y el archivo.' });
            return;
        }
        setIsGenerating(true);
    
        try {
            const batch = writeBatch(firestore);
    
            // 1. Upload file
            const storageRef = ref(storage, `invoices/${invoiceNumber}-${invoiceFile.name}`);
            await uploadBytes(storageRef, invoiceFile);
            const invoiceUrl = await getDownloadURL(storageRef);
    
            // 2. Batch update services
            selectedServices.forEach(serviceId => {
                const serviceRef = doc(firestore, 'services', serviceId);
                batch.update(serviceRef, {
                    preInvoiceNumber,
                    invoiceNumber,
                    invoiceUrl,
                    isInvoiceGenerated: true,
                    status: 'CERRADO'
                });
            });
    
            // 3. Commit batch
            await batch.commit();
    
            toast({ title: 'Éxito', description: `Factura ${invoiceNumber} generada para ${selectedServices.length} servicios.` });
            
            // 4. Reset state
            setSelectedServices([]);
            setPreInvoiceNumber('');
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
            <header>
            <h1 className="text-3xl font-bold tracking-tight">PreFacturas</h1>
            <p className="text-muted-foreground">
                Genera un precierre de los servicios para un período determinado.
            </p>
            </header>

            <Card>
            <CardHeader>
                <CardTitle>Filtros</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <div className="space-y-2">
                    <Label>Mes de Facturación</Label>
                    {isClient && <DatePicker date={date} setDate={setDate} />}
                </div>
                <div className="space-y-2">
                    <Label>Empresa</Label>
                    <Select value={companyId} onValueChange={setCompanyId} disabled={isLoadingCompanies}>
                        <SelectTrigger><SelectValue placeholder="Todas" /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Todas</SelectItem>
                            {companies?.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
                <div className="space-y-2">
                    <Label>Tipo de Prestación</Label>
                    <Select value={serviceTypeId} onValueChange={setServiceTypeId} disabled={isLoadingServiceTypes}>
                        <SelectTrigger><SelectValue placeholder="Todas" /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Todas</SelectItem>
                            {serviceTypes?.map(st => <SelectItem key={st.id} value={st.id}>{st.name}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
                <div className="space-y-2">
                    <Label>Valor Prestación</Label>
                    <div className="flex items-center gap-2">
                        <Input type="number" placeholder="Mín." value={minValue} onChange={e => setMinValue(e.target.value)} className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"/>
                        <Input type="number" placeholder="Máx." value={maxValue} onChange={e => setMaxValue(e.target.value)} className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"/>
                    </div>
                </div>
            </CardContent>
            </Card>

            <Card>
            <CardHeader className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div>
                    <CardTitle>Resultados</CardTitle>
                    <CardDescription>
                        {filteredServices.length} servicio(s) encontrado(s).
                    </CardDescription>
                     <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm mt-2">
                        <div>Neto: <span className="font-semibold">{totals.neto.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}</span></div>
                        <div>IVA (19%): <span className="font-semibold">{totals.iva.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}</span></div>
                        <div className="font-medium">Total: <span className="font-semibold">{totals.total.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}</span></div>
                    </div>
                    {selectedServices.length > 0 && (
                        <div className="mt-2 text-primary">
                            <p className="text-sm font-medium">{selectedServices.length} seleccionado(s).</p>
                            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm mt-1">
                                <div>Neto: <span className="font-semibold">{selectedTotals.neto.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}</span></div>
                                <div>IVA (19%): <span className="font-semibold">{selectedTotals.iva.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}</span></div>
                                <div className="font-medium">Total: <span className="font-semibold">{selectedTotals.total.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}</span></div>
                            </div>
                        </div>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    <Button onClick={() => setIsDialogOpen(true)} disabled={selectedServices.length === 0}>
                        <FileText className="mr-2 h-4 w-4" />
                        Generar Factura
                    </Button>
                    <Button onClick={handleExport} disabled={filteredServices.length === 0}>
                        <Download className="mr-2 h-4 w-4" />
                        Exportar a Excel
                    </Button>
                </div>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead className="w-12">
                                <Checkbox
                                    onCheckedChange={handleSelectAll}
                                    checked={isAllSelected ? true : isSomeSelected ? 'indeterminate' : false}
                                    disabled={filteredServices.filter(s => !s.isInvoiceGenerated).length === 0}
                                />
                            </TableHead>
                            <TableHead>Fecha</TableHead>
                            <TableHead>Empresa</TableHead>
                            <TableHead>Cliente</TableHead>
                            <TableHead>Prestación</TableHead>
                            <TableHead>Nº Factura</TableHead>
                            <TableHead className="text-right">Valor</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {isLoading ? (
                            Array.from({length: 5}).map((_, i) => (
                                <TableRow key={i}><TableCell colSpan={7}><Skeleton className="h-5 w-full" /></TableCell></TableRow>
                            ))
                        ) : filteredServices.length > 0 ? (
                            filteredServices.map(service => (
                                <TableRow key={service.id} 
                                    data-state={selectedServices.includes(service.id) ? 'selected' : undefined}
                                    className={cn(service.isInvoiceGenerated && "bg-muted/50 text-muted-foreground")}
                                >
                                    <TableCell>
                                        <Checkbox 
                                            checked={selectedServices.includes(service.id)}
                                            onCheckedChange={(checked) => {
                                                setSelectedServices(
                                                    checked 
                                                        ? [...selectedServices, service.id] 
                                                        : selectedServices.filter((id) => id !== service.id)
                                                )
                                            }}
                                            disabled={!!service.isInvoiceGenerated}
                                        />
                                    </TableCell>
                                    <TableCell>{format(new Date(service.scheduledStartTime), 'dd MMM yyyy, HH:mm', { locale: es })}</TableCell>
                                    <TableCell>{service.client.company || 'N/A'}</TableCell>
                                    <TableCell>{service.client.name}</TableCell>
                                    <TableCell>{service.serviceType.name}</TableCell>
                                    <TableCell>
                                        {service.invoiceUrl ? (
                                            <Button asChild variant="link" className="p-0 h-auto font-mono text-xs">
                                                <a href={service.invoiceUrl} target="_blank" rel="noopener noreferrer">
                                                    {service.invoiceNumber || 'Ver Factura'}
                                                </a>
                                            </Button>
                                        ) : service.preInvoiceNumber ? (
                                            <span className="font-mono text-xs text-muted-foreground">{service.preInvoiceNumber}</span>
                                        ) : null}
                                    </TableCell>
                                    <TableCell className="text-right font-mono">
                                        {(service.totalPrice || 0).toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}
                                    </TableCell>
                                </TableRow>
                            ))
                        ) : (
                            <TableRow>
                                <TableCell colSpan={7} className="text-center text-muted-foreground py-10">
                                    No se encontraron servicios con los filtros seleccionados.
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </CardContent>
            </Card>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Generar Factura</DialogTitle>
                    <DialogDescription>
                        Asigna un número de prefactura, factura y sube el archivo para los {selectedServices.length} servicios seleccionados.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                    <div className="space-y-2">
                        <Label htmlFor="pre-invoice-num">Número de Prefactura</Label>
                        <Input id="pre-invoice-num" value={preInvoiceNumber} onChange={(e) => setPreInvoiceNumber(e.target.value)} placeholder="Ej: PRE-00123" />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="invoice-num">Número de Factura Real</Label>
                        <Input id="invoice-num" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="Ej: FVE-5678" />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="invoice-file">Archivo de la Factura (PDF, Imagen, etc.)</Label>
                        <Input id="invoice-file" type="file" onChange={(e) => setInvoiceFile(e.target.files ? e.target.files[0] : null)} />
                    </div>
                </div>
                <DialogFooter>
                    <DialogClose asChild>
                        <Button variant="outline" type="button">Cancelar</Button>
                    </DialogClose>
                    <Button onClick={handleGenerateInvoice} disabled={isGenerating || !preInvoiceNumber || !invoiceNumber || !invoiceFile}>
                        {isGenerating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Guardar y Facturar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
      </>
    );
}
