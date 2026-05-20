'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useStorage, useUser, useDoc } from '@/firebase';
import { collection, writeBatch, doc, query, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { startOfMonth, endOfMonth, format, startOfDay, endOfDay, isValid } from 'date-fns';
import { es } from 'date-fns/locale';
import * as XLSX from 'xlsx';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

import type { Service, Client, ServiceType, Company, Vehicle, VehicleManufacturer, VehicleModel, Driver, ServiceStatus } from '@/lib/types';

// Components
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Download, FileText, Loader2, ChevronDown, Pencil, Check, X, Building2, MapPin, Flag } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

// Raw types from firestore
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & {
    id: string;
    clientId: string;
    driverId: string;
    vehicleId: string;
    preInvoiceNumber?: string;
    invoiceNumber?: string;
    invoiceUrl?: string;
    isInvoiceGenerated?: boolean;
    expedienteId?: string;
    actualStartTime?: any;
    actualEndTime?: any;
    kmsRecorridos?: number;
};
type RawVehicle = Omit<Vehicle, 'id' | 'model'> & { id: string, modelId: string };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer'> & { id: string, manufacturerId: string };
type FullVehicle = Vehicle & { model: VehicleModel & { manufacturer: VehicleManufacturer } };


// Combined type
type FullService = RawService & {
    client: Client;
    serviceType: ServiceType;
    vehicle: FullVehicle;
};

const statusColors: Record<ServiceStatus, string> = {
    'FINALIZADO': 'bg-green-100 text-green-800 border-green-200',
    'CERRADO': 'bg-green-100 text-green-800 border-green-200',
    'EN CURSO': 'bg-blue-100 text-blue-800 border-blue-200',
    'ASIGNADO': 'bg-sky-100 text-sky-800 border-sky-200',
    'POR ASIGNAR': 'bg-yellow-100 text-yellow-800 border-yellow-200',
    'ANULADO': 'bg-red-100 text-red-800 border-red-200',
    'FALLIDO': 'bg-red-100 text-red-800 border-red-200',
    'PENDIENTE REVISION': 'bg-gray-100 text-gray-800 border-gray-200',
    'PENDIENTE REVISION TAXI': 'bg-gray-100 text-gray-800 border-gray-200',
    'SOLICITADO': 'bg-gray-100 text-gray-800 border-gray-200',
    'SOLICITADU': 'bg-gray-100 text-gray-800 border-gray-200',
};

// LISTA DE EMPRESAS REALES (ESTRICTO)
const CORPORATE_COMPANIES = [
    "AUXILIA CLUB ASISTENCIA S.A.",
    "BESALCO MAQUINARIAS",
    "YOTESALVO.CL"
];


export default function PreInvoicesPage() {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user, isUserLoading } = useUser();
    const { toast } = useToast();
    const [isClient, setIsClient] = useState(false);

    const adminRoleRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'roles_admin', user.uid) : null, [firestore, user]);
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = !!adminRole;

    // Filters
    const [startDate, setStartDate] = useState<Date | undefined>();
    const [endDate, setEndDate] = useState<Date | undefined>();
    
    // Persistent Filter State
    const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);
    const [selectedServiceTypes, setSelectedServiceTypes] = useState<string[]>([]);
    const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
    
    const [minValue, setMinValue] = useState('');
    const [maxValue, setMaxValue] = useState('');

    // State for invoicing
    const [selectedServices, setSelectedServices] = useState<string[]>([]);
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [preInvoiceNumber, setPreInvoiceNumber] = useState('');
    const [invoiceNumber, setInvoiceNumber] = useState('');
    const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
    const [isGenerating, setIsGenerating] = useState(false);

    // State for Inline Editing
    const [editingRowId, setEditingRowId] = useState<string | null>(null);
    const [editValues, setEditValues] = useState<{ number: string, price: string }>({ number: '', price: '' });
    const [isSavingInline, setIsSavingInline] = useState(false);

    // Mount logic: Load saved filters and set dates
    useEffect(() => {
        setIsClient(true);
        const now = new Date();
        setStartDate(startOfMonth(now));
        setEndDate(endOfMonth(now));

        // Persistence Restoration
        if (typeof window !== 'undefined') {
            const savedCompanies = localStorage.getItem('preInvoices_selectedCompanies');
            const savedTypes = localStorage.getItem('preInvoices_selectedServiceTypes');
            const savedStatuses = localStorage.getItem('preInvoices_selectedStatuses');

            if (savedCompanies) {
                try {
                    setSelectedCompanies(JSON.parse(savedCompanies));
                } catch (e) {
                    console.error("Error parsing saved companies:", e);
                }
            }
            if (savedTypes) {
                try {
                    setSelectedServiceTypes(JSON.parse(savedTypes));
                } catch (e) {
                    console.error("Error parsing saved service types:", e);
                }
            }
            if (savedStatuses) {
                try {
                    setSelectedStatuses(JSON.parse(savedStatuses));
                } catch (e) {
                    console.error("Error parsing saved statuses:", e);
                }
            }
        }
    }, []);

    // Save to localStorage when filters change
    useEffect(() => {
        if (isClient && typeof window !== 'undefined') {
            localStorage.setItem('preInvoices_selectedCompanies', JSON.stringify(selectedCompanies));
            localStorage.setItem('preInvoices_selectedServiceTypes', JSON.stringify(selectedServiceTypes));
            localStorage.setItem('preInvoices_selectedStatuses', JSON.stringify(selectedStatuses));
        }
    }, [selectedCompanies, selectedServiceTypes, selectedStatuses, isClient]);

    // Data fetching
    const servicesQuery = useMemoFirebase(() => {
        if (!firestore || isUserLoading || isLoadingRole || !isAdmin) return null;
        return collection(firestore, 'services');
    }, [firestore, isAdmin, isUserLoading, isLoadingRole]);
    const clientsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'clients') : null, [firestore, isAdmin]);
    const companiesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'companies') : null, [firestore, isAdmin]);
    const serviceTypesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'serviceTypes') : null, [firestore, isAdmin]);
    const vehiclesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicles') : null, [firestore, isAdmin]);
    const modelsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleModels') : null, [firestore, isAdmin]);
    const manufacturersQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, isAdmin]);


    const { data: services, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);
    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    const { data: companies, isLoading: isLoadingCompanies } = useCollection<Company>(companiesQuery);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<RawVehicle>(vehiclesQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);

    const isLoading = isUserLoading || isLoadingRole || isLoadingServices || isLoadingClients || isLoadingCompanies || isLoadingServiceTypes || isLoadingVehicles || isLoadingModels || isLoadingManufacturers;

    // Data processing and filtering
    const clientMap = useMemo(() => new Map(clients?.map(c => [c.id, c])), [clients]);
    const serviceTypeMap = useMemo(() => new Map(serviceTypes?.map(st => [st.id, st])), [serviceTypes]);
    const companyMap = useMemo(() => new Map(companies?.map(c => [c.id, c])), [companies]);
    const companyNameToIdMap = useMemo(() => new Map(companies?.filter(c => c.name).map(c => [(c.name || '').toUpperCase(), c.id])), [companies]);

    const modelMap = useMemo(() => new Map(models?.map((m) => [m.id, m])), [models]);
    const manufacturerMap = useMemo(() => new Map(manufacturers?.map((m) => [m.id, m])),[manufacturers]);
    
    const uniqueStatuses = useMemo(() => {
        if (!services) return [];
        const statusSet = new Set(services.map(s => s.status));
        return Array.from(statusSet).sort();
    }, [services]);

    const resolvedVehiclesMap = useMemo(() => {
        const map = new Map<string, FullVehicle>();
        if (vehicles && modelMap.size > 0 && manufacturerMap.size > 0) {
            vehicles.forEach((vehicle) => {
                const model = modelMap.get(vehicle.modelId);
                const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;
                if (model && manufacturer) {
                map.set(vehicle.id, {
                    ...vehicle,
                    model: {
                    ...model,
                    manufacturer: manufacturer,
                    },
                } as FullVehicle);
                }
            });
        }
        return map;
    }, [vehicles, modelMap, manufacturerMap]);

    const filteredServices = useMemo(() => {
        if (!services || !startDate) return [];

        const min = minValue ? parseFloat(minValue) : -Infinity;
        const max = maxValue ? parseFloat(maxValue) : Infinity;
        
        return services
            .map(service => {
                const client = clientMap.get(service.clientId);
                const serviceType = serviceTypeMap.get(service.serviceTypeId);
                const vehicle = resolvedVehiclesMap.get(service.vehicleId);
                if (!client || !serviceType || !vehicle) return null;
                
                return { ...service, client, serviceType, vehicle } as FullService;
            })
            .filter((s): s is FullService => {
                if (s === null) return false;

                // Date filter
                const serviceDate = new Date(s.scheduledStartTime);
                if (startDate && serviceDate < startOfDay(startDate)) return false;
                if (endDate && serviceDate > endOfDay(endDate)) return false;

                // Company filter (Selection Multiple)
                if (selectedCompanies.length > 0) {
                    const serviceCompanyName = (s.companyName || s.client.company || '').toUpperCase();
                    if (!serviceCompanyName) return false;
                    const serviceCompanyId = companyNameToIdMap.get(serviceCompanyName);
                    if (!serviceCompanyId || !selectedCompanies.includes(serviceCompanyId)) return false;
                }
                
                // Service Type filter (Selection Multiple)
                if (selectedServiceTypes.length > 0 && !selectedServiceTypes.includes(s.serviceTypeId)) return false;

                // Status filter (Selection Multiple)
                if (selectedStatuses.length > 0 && !selectedStatuses.includes(s.status)) return false;

                // Value filter
                const serviceValue = s.totalPrice || 0;
                if (serviceValue < min || serviceValue > max) return false;
                
                return true;
            })
            .sort((a, b) => {
                const idA = a.prestacionIdentifier || '';
                const idB = b.prestacionIdentifier || '';
                
                const partsA = idA.split('-');
                const partsB = idB.split('-');

                const prefA = parseInt(partsA[0], 10) || 0;
                const prefB = parseInt(partsB[0], 10) || 0;

                if (prefA !== prefB) {
                    return prefA - prefB;
                }

                const numA = parseInt(partsA[1], 10) || 0;
                const numB = parseInt(partsB[1], 10) || 0;

                return numA - numB;
            });

    }, [services, startDate, endDate, selectedCompanies, selectedServiceTypes, selectedStatuses, minValue, maxValue, clientMap, serviceTypeMap, companyNameToIdMap, resolvedVehiclesMap]);
    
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
        const dataToExport = filteredServices.map(s => {
            const idParts = (s.prestacionIdentifier || '').split('-');
            
            const safeTime = (val: any) => {
                if (!val || val === 'N/A') return '00:00';
                try {
                    const date = val.toDate ? val.toDate() : new Date(val);
                    if (!isValid(date)) return '00:00';
                    return format(date, 'HH:mm');
                } catch {
                    return '00:00';
                }
            };

            return {
                'Fecha': format(new Date(s.scheduledStartTime), 'dd-MM-yyyy'),
                'Empresa': (s.companyName || s.client.company || 'PARTICULAR').toUpperCase(),
                'Prefijo': idParts[0] || '',
                'Nº Expediente': idParts[1] || '',
                'Servicio': s.serviceType.name,
                'Cliente': s.client.name,
                'Marca': s.vehicle.model.manufacturer.name,
                'Matricula': s.vehicle.plateNumber,
                'Modelo': s.vehicle.model.name,
                'Hora Llegada': safeTime(s.actualStartTime),
                'Hora Termino': safeTime(s.actualEndTime),
                'KMS Recorridos': Number(s.kmsRecorridos) || 0,
                'Costo Servicio NETO': s.totalPrice || 0,
            };
        });

        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Prefactura");
        const monthName = startDate ? format(startDate, 'MMMM-yyyy', {locale: es}) : format(new Date(), 'MMMM-yyyy', {locale: es});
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

    const handleMultiSelectChange = (setter: React.Dispatch<React.SetStateAction<string[]>>) => (id: string, checked: boolean) => {
        setter(prev => {
            if (checked) {
                return [...prev, id];
            } else {
                return prev.filter(item => item !== id);
            }
        });
    };

    // Inline Editing Handlers
    const handleStartEdit = (service: FullService) => {
        const parts = (service.prestacionIdentifier || '').split('-');
        const num = parts.length > 1 ? parts.slice(1).join('-') : (service.clientInternalId || service.id.substring(0, 7));
        setEditingRowId(service.id);
        setEditValues({
            number: String(num),
            price: String(service.totalPrice || 0)
        });
    };

    const handleSaveInline = async (service: FullService) => {
        if (!firestore) return;
        setIsSavingInline(true);
        try {
            const parts = (service.prestacionIdentifier || '').split('-');
            const prefix = parts[0] || 'SRV';
            const newIdentifier = `${prefix}-${editValues.number}`;
            
            const serviceRef = doc(firestore, 'services', service.id);
            await updateDoc(serviceRef, {
                prestacionIdentifier: newIdentifier,
                totalPrice: parseFloat(editValues.price) || 0
            });
            
            toast({ title: "Registro actualizado" });
            setEditingRowId(null);
        } catch (error: any) {
            console.error("Error updating service inline:", error);
            toast({ variant: 'destructive', title: "Error", description: error.message });
        } finally {
            setIsSavingInline(false);
        }
    };

    const handleCompanyChange = async (serviceId: string, newCompanyName: string) => {
        if (!firestore) return;
        try {
            const serviceRef = doc(firestore, 'services', serviceId);
            await updateDoc(serviceRef, { companyName: newCompanyName.toUpperCase() });
            toast({ title: "Empresa actualizada", description: `Asignado correctamente a ${newCompanyName}` });
        } catch (error: any) {
            console.error("Error updating company inline:", error);
            toast({ variant: 'destructive', title: "Error", description: error.message });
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
                <div className="space-y-2 col-span-1 lg:col-span-2 grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label>Fecha de Inicio</Label>
                        {isClient && <Input
                            type="date"
                            value={startDate ? format(startDate, 'yyyy-MM-dd') : ''}
                            onChange={(e) => setStartDate(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)}
                        />}
                    </div>
                    <div className="space-y-2">
                        <Label>Fecha de Término</Label>
                        {isClient && <Input
                            type="date"
                            value={endDate ? format(endDate, 'yyyy-MM-dd') : ''}
                            onChange={(e) => setEndDate(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)}
                        />}
                    </div>
                </div>
                 <div className="space-y-2">
                    <Label>Valor Prestación</Label>
                    <div className="flex items-center gap-2">
                        <Input type="number" placeholder="Mín." value={minValue} onChange={e => setMinValue(e.target.value)} className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"/>
                        <Input type="number" placeholder="Máx." value={maxValue} onChange={e => setMaxValue(e.target.value)} className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"/>
                    </div>
                </div>
                <div className="space-y-2">
                    <Label>Empresa</Label>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="outline" className="w-full justify-between">
                                <span>{selectedCompanies.length > 0 ? `${selectedCompanies.length} seleccionada(s)` : 'Todas las empresas'}</span>
                                <ChevronDown className="h-4 w-4 opacity-50" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="w-[--radix-popover-trigger-width]">
                             {[...(companies || [])].sort((a,b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })).map(company => (
                                <DropdownMenuCheckboxItem
                                    key={company.id}
                                    checked={selectedCompanies.includes(company.id)}
                                    onCheckedChange={(checked) => handleMultiSelectChange(setSelectedCompanies)(company.id, !!checked)}
                                >
                                    {company.name}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
                <div className="space-y-2">
                    <Label>Tipo de Prestación</Label>
                     <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="outline" className="w-full justify-between">
                                <span>{selectedServiceTypes.length > 0 ? `${selectedServiceTypes.length} seleccionada(s)` : 'Todas las prestaciones'}</span>
                                <ChevronDown className="h-4 w-4 opacity-50" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="w-[--radix-popover-trigger-width]">
                             {[...(serviceTypes || [])].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })).map(st => (
                                <DropdownMenuCheckboxItem
                                    key={st.id}
                                    checked={selectedServiceTypes.includes(st.id)}
                                    onCheckedChange={(checked) => handleMultiSelectChange(setSelectedServiceTypes)(st.id, !!checked)}
                                >
                                    {st.name}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
                <div className="space-y-2">
                    <Label>Estado</Label>
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="outline" className="w-full justify-between">
                                <span>{selectedStatuses.length > 0 ? `${selectedStatuses.length} seleccionado(s)` : 'Todos los estados'}</span>
                                <ChevronDown className="h-4 w-4 opacity-50" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent className="w-[--radix-popover-trigger-width]">
                             {uniqueStatuses.map(status => (
                                <DropdownMenuCheckboxItem
                                    key={status}
                                    checked={selectedStatuses.includes(status)}
                                    onCheckedChange={(checked) => handleMultiSelectChange(setSelectedStatuses)(status, !!checked)}
                                >
                                    {status}
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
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
                <div className="relative w-full overflow-auto">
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
                                <TableHead>Prefijo</TableHead>
                                <TableHead>Nº Expediente</TableHead>
                                <TableHead>Servicio</TableHead>
                                <TableHead>Estado</TableHead>
                                <TableHead>Empresa</TableHead>
                                <TableHead>Cliente</TableHead>
                                <TableHead>Marca</TableHead>
                                <TableHead>Matricula</TableHead>
                                <TableHead>Modelo</TableHead>
                                <TableHead>Hora Llegada</TableHead>
                                <TableHead>Hora Termino</TableHead>
                                <TableHead>KMS Recorridos</TableHead>
                                <TableHead className="text-right">Costo Servicio NETO</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                Array.from({length: 5}).map((_, i) => (
                                    <TableRow key={i}><TableCell colSpan={15}><Skeleton className="h-5 w-full" /></TableCell></TableRow>
                                ))
                            ) : filteredServices.length > 0 ? (
                                filteredServices.map(service => {
                                    const parts = (service.prestacionIdentifier || '').split('-');
                                    const prefix = parts[0] || 'SRV';
                                    const number = parts.length > 1 ? parts.slice(1).join('-') : (service.clientInternalId || service.id.substring(0, 7));
                                    const isEditing = editingRowId === service.id;
                                    const currentCompanyName = (service.companyName || service.client.company || 'PARTICULAR').toUpperCase();

                                    return (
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
                                            <TableCell className="whitespace-nowrap">{format(new Date(service.scheduledStartTime), 'dd-MM-yyyy')}</TableCell>
                                            <TableCell className="font-bold text-primary">{prefix}</TableCell>
                                            <TableCell>
                                                {isEditing ? (
                                                    <div className="flex items-center gap-1">
                                                        <Input 
                                                            className="h-8 w-20 font-mono text-xs" 
                                                            value={editValues.number} 
                                                            onChange={e => setEditValues({...editValues, number: e.target.value})}
                                                        />
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center gap-2 group cursor-pointer" onClick={() => handleStartEdit(service)}>
                                                        <span className="font-mono text-xs">{number}</span>
                                                        <Pencil className="h-3 w-3 opacity-0 group-hover:opacity-50 transition-opacity" />
                                                    </div>
                                                )}
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap">
                                                <div className="font-medium">{service.serviceType.name}</div>
                                                {(service.origin || service.destination) && (
                                                    <Popover>
                                                        <PopoverTrigger asChild>
                                                            <div className="text-[10px] text-blue-500 hover:underline cursor-pointer flex items-center gap-1 mt-1 font-normal">
                                                                <MapPin className="h-3 w-3 flex-shrink-0" />
                                                                <span>Ver Ruta</span>
                                                            </div>
                                                        </PopoverTrigger>
                                                        <PopoverContent className="w-80 p-4 shadow-xl border-primary/10">
                                                            <div className="space-y-4">
                                                                <h4 className="font-black text-[10px] border-b pb-2 uppercase tracking-[0.2em] text-primary flex items-center gap-2">
                                                                    <Building2 className="h-3.5 w-3.5" />
                                                                    Detalle de Ruta
                                                                </h4>
                                                                <div className="space-y-4">
                                                                    <div className="flex items-start gap-3">
                                                                        <div className="bg-green-100 p-1.5 rounded-full shrink-0">
                                                                            <MapPin className="h-3.5 w-3.5 text-green-700" />
                                                                        </div>
                                                                        <div className="flex flex-col gap-0.5">
                                                                            <span className="text-[9px] font-black text-muted-foreground uppercase tracking-wider">Dirección de Origen</span>
                                                                            <p className="text-xs font-semibold leading-snug break-words uppercase">{service.origin || 'N/A'}</p>
                                                                        </div>
                                                                    </div>
                                                                    <div className="flex items-start gap-3">
                                                                        <div className="bg-red-100 p-1.5 rounded-full shrink-0">
                                                                            <Flag className="h-3.5 w-3.5 text-red-700" />
                                                                        </div>
                                                                        <div className="flex flex-col gap-0.5">
                                                                            <span className="text-[9px] font-black text-muted-foreground uppercase tracking-wider">Dirección de Destino</span>
                                                                            <p className="text-xs font-semibold leading-snug break-words uppercase">{service.destination || 'N/A'}</p>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </PopoverContent>
                                                    </Popover>
                                                )}
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant="outline" className={cn("text-[10px] font-bold uppercase", statusColors[service.status])}>
                                                    {service.status}
                                                </Badge>
                                            </TableCell>
                                            <TableCell>
                                                <Select 
                                                    defaultValue={currentCompanyName} 
                                                    onValueChange={(val) => handleCompanyChange(service.id, val)}
                                                    disabled={!!service.isInvoiceGenerated}
                                                >
                                                    <SelectTrigger className="h-8 w-[200px] text-[10px] font-bold uppercase border-muted/50">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {CORPORATE_COMPANIES.map(company => (
                                                            <SelectItem key={company} value={company} className="text-[10px] uppercase font-bold">
                                                                {company}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </TableCell>
                                            <TableCell className="whitespace-nowrap font-medium text-[11px] uppercase">{service.client.name}</TableCell>
                                            <TableCell>{service.vehicle.model.manufacturer.name}</TableCell>
                                            <TableCell className="font-mono">{service.vehicle.plateNumber}</TableCell>
                                            <TableCell>{service.vehicle.model.name}</TableCell>
                                            <TableCell>{service.actualStartTime?.toDate ? format(service.actualStartTime.toDate(), 'HH:mm') : 'N/A'}</TableCell>
                                            <TableCell>{service.actualEndTime?.toDate ? format(service.actualEndTime.toDate(), 'HH:mm') : 'N/A'}</TableCell>
                                            <TableCell>{service.kmsRecorridos ?? 'N/A'}</TableCell>
                                            <TableCell className="text-right">
                                                {isEditing ? (
                                                    <div className="flex items-center justify-end gap-1">
                                                        <Input 
                                                            className="h-8 w-24 text-right font-mono" 
                                                            type="number"
                                                            value={editValues.price} 
                                                            onChange={e => setEditValues({...editValues, price: e.target.value})}
                                                        />
                                                        <Button variant="ghost" size="icon" className="h-7 w-7 text-green-600" onClick={() => handleSaveInline(service)} disabled={isSavingInline}>
                                                            {isSavingInline ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-4 w-4" />}
                                                        </Button>
                                                        <Button variant="ghost" size="icon" className="h-7 w-7 text-red-600" onClick={() => setEditingRowId(null)}>
                                                            <X className="h-4 w-4" />
                                                        </Button>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center justify-end gap-2 group cursor-pointer" onClick={() => handleStartEdit(service)}>
                                                        <span className="font-mono font-bold">
                                                            {(service.totalPrice || 0).toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}
                                                        </span>
                                                        <Pencil className="h-3 w-3 opacity-0 group-hover:opacity-50 transition-opacity" />
                                                    </div>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    );
                                })
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={15} className="text-center text-muted-foreground py-10">
                                        No se encontraron servicios con los filtros seleccionados.
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </div>
            </CardContent>
            </Card>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Generar Factura</DialogTitle>
                    <DialogDescription>
                        Asigna un número de prefactura, factura y suber el archivo para los {selectedServices.length} servicios seleccionados.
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
