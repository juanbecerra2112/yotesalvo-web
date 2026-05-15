
'use client';

import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { 
    collection, 
    query, 
    orderBy, 
    doc, 
    updateDoc, 
    serverTimestamp, 
    writeBatch, 
    where, 
    getDoc, 
    addDoc, 
    limit, 
    startAfter, 
    endBefore, 
    limitToLast, 
    onSnapshot as fsOnSnapshot,
    QueryDocumentSnapshot,
    DocumentData
} from 'firebase/firestore';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { useJsApiLoader } from '@react-google-maps/api';
import { PlacesAutocomplete } from '@/components/ui/places-autocomplete';

import type { Service, Client, Vehicle, VehicleModel, VehicleManufacturer, ServiceStatus, Driver, ServiceType, Company } from '@/lib/types';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoreHorizontal, PlusCircle, Trash2, Clock, User, MapPin, Flag, History, FileText, Car, Wrench, Phone, Mail, DollarSign, RefreshCw, Building2, Save, Loader2, Calendar, UserCheck, ChevronLeft, ChevronRight, Shield } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import Link from 'next/link';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import AnularServicioDialog from '@/components/ui/anular-servicio-dialog';
import { cn } from '@/lib/utils';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
    DialogClose,
} from '@/components/ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Textarea } from '@/components/ui/textarea';
import { Combobox } from '@/components/ui/combobox';

const MAP_LIBRARIES: ("places" | "drawing" | "geometry" | "localContext" | "visualization")[] = ['places'];

type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & {
    id: string;
    clientId: string;
    driverId: string;
    vehicleId: string;
    companyName?: string;
    expedienteId?: string;
    clientInternalId?: string;
    prestacionIdentifier?: string;
    status: ServiceStatus;
    createdAt?: string;
};

type FullService = RawService & {
    client: Client;
    driver?: Driver;
    serviceTypeName?: string;
    vehicle: {
        id: string;
        plateNumber: string;
        model: {
            id: string;
            name: string;
            manufacturer: {
                id: string;
                name: string;
            }
        }
    }
};

type ExpedienteStatus = 'PENDIENTE REALIZAR' | 'EN EJECUCION' | 'FINALIZADO';

type Expediente = {
    id: string;
    mainService: FullService;
    services: FullService[];
    prestacionesCount: number;
    latestDate: string;
    expedienteStatus: ExpedienteStatus;
    isAnnulled: boolean;
};

const expedienteStatusColors: Record<ExpedienteStatus, string> = {
    'FINALIZADO': 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300 border border-transparent',
    'EN EJECUCION': 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border border-transparent',
    'PENDIENTE REALIZAR': 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-300 border border-transparent',
};

const serviceStatuses: ServiceStatus[] = [
  'POR ASIGNAR', 'ASIGNADO', 'EN CURSO', 'FINALIZADO', 'FALLIDO',
  'ANULADO', 'CERRADO', 'PENDIENTE REVISION', 'PENDIENTE REVISION TAXI', 'SOLICITADO', 'SOLICITADU'
];

/**
 * MODAL DE EDICIÓN AVANZADA V3 (ARRAY DINÁMICO)
 */
function EditExpedienteDialog({ 
    isOpen, 
    setIsOpen, 
    expediente,
    drivers,
    serviceTypes,
    companies
}: { 
    isOpen: boolean, 
    setIsOpen: (open: boolean) => void, 
    expediente: Expediente | null,
    drivers: Driver[],
    serviceTypes: ServiceType[],
    companies: Company[]
}) {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const [isSaving, setIsSaving] = useState(false);
    
    // Header States
    const [clientName, setClientName] = useState('');
    const [clientLastName1, setClientLastName1] = useState('');
    const [clientLastName2, setClientLastName2] = useState('');
    const [clientRut, setClientRut] = useState('');
    const [clientEmail, setClientEmail] = useState('');
    const [clientPhone, setClientPhone] = useState('');
    const [companyId, setCompanyId] = useState('');
    const [companyName, setCompanyName] = useState('');
    const [contract, setContract] = useState('');
    const [clientInternalId, setClientInternalId] = useState('');
    
    const [plateNumber, setPlateNumber] = useState('');
    const [manufacturer, setManufacturer] = useState('');
    const [model, setModel] = useState('');
    const [color, setColor] = useState('');
    
    // Prestaciones State (Dynamic Array)
    const [prestaciones, setPrestaciones] = useState<any[]>([]);

    useEffect(() => {
        if (expediente && isOpen) {
            const main = expediente.mainService;
            const client = main.client;
            
            // Header
            setClientName(client?.name?.split(' ')[0] || '');
            setClientLastName1(client?.name?.split(' ')[1] || '');
            setClientLastName2(client?.name?.split(' ').slice(2).join(' ') || '');
            setClientRut(client?.rut || '');
            setClientEmail(client?.email || '');
            setClientPhone(client?.phone || '');
            setCompanyName(main.companyName || '');
            setContract(main.contract || '');
            setClientInternalId(main.clientInternalId || '');
            setPlateNumber(main.vehiclePlateNumber || '');
            setManufacturer(main.vehicleManufacturerName || '');
            setModel(main.vehicleModelName || '');
            setColor(main.vehicle?.color || '');

            const foundCompany = companies?.find(c => (c.name || '').toUpperCase() === (main.companyName || '').toUpperCase());
            if (foundCompany) setCompanyId(foundCompany.id);

            // Detailed Mapping of lines
            setPrestaciones(expediente.services.map(s => {
                const date = s.scheduledStartTime ? parseISO(s.scheduledStartTime) : new Date();
                return {
                    id: s.id,
                    serviceTypeId: s.serviceTypeId || '',
                    serviceTypeName: s.serviceTypeName || '',
                    prestacionIdentifier: s.prestacionIdentifier || '',
                    status: s.status || 'POR ASIGNAR',
                    driverId: s.driverId || '',
                    scheduledDate: format(date, 'yyyy-MM-dd'),
                    scheduledTime: format(date, 'HH:mm'),
                    origin: s.origin || '',
                    destination: s.destination || '',
                    totalPrice: s.totalPrice || 0,
                    valorColaborador: s.valorColaborador || 0,
                    notes: s.notes || '',
                    isNew: false
                };
            }));
        }
    }, [expediente, isOpen, companies]);

    const handleAddPrestacion = () => {
        const last = prestaciones[prestaciones.length - 1];
        setPrestaciones([...prestaciones, {
            id: `temp-${Date.now()}`,
            serviceTypeId: last?.serviceTypeId || '',
            serviceTypeName: last?.serviceTypeName || '',
            prestacionIdentifier: last?.prestacionIdentifier ? `${last.prestacionIdentifier}-N` : '',
            status: 'POR ASIGNAR',
            driverId: '',
            scheduledDate: last?.scheduledDate || format(new Date(), 'yyyy-MM-dd'),
            scheduledTime: last?.scheduledTime || '08:00',
            origin: last?.origin || '',
            destination: last?.destination || '',
            totalPrice: last?.totalPrice || 0,
            valorColaborador: last?.valorColaborador || 0,
            notes: '',
            isNew: true
        }]);
    };

    const handleRemovePrestacion = (index: number) => {
        if (prestaciones.length <= 1) return;
        setPrestaciones(prestaciones.filter((_, i) => i !== index));
    };

    const handleSave = async () => {
        if (!firestore || !expediente || !user) return;
        setIsSaving(true);
        
        try {
            const batch = writeBatch(firestore);
            const clientId = expediente.mainService.clientId;
            const clientFullName = [clientName, clientLastName1, clientLastName2].filter(Boolean).join(' ').toUpperCase();
            const currentCompany = companies.find(c => c.id === companyId);
            const resolvedCompanyName = currentCompany?.name?.toUpperCase() || companyName.toUpperCase() || 'PARTICULAR';

            // 1. Update Client Record
            batch.update(doc(firestore, 'clients', clientId), {
                name: clientFullName,
                rut: clientRut.toUpperCase(),
                email: clientEmail.toLowerCase(),
                phone: clientPhone,
                company: resolvedCompanyName
            });

            // 2. Update/Verify Vehicle
            const vehicleId = expediente.mainService.vehicleId;
            if (vehicleId) {
                batch.update(doc(firestore, 'vehicles', vehicleId), {
                    color: color.toUpperCase(),
                    plateNumber: plateNumber.toUpperCase()
                });
            }

            // 3. Process Services (Prestaciones)
            const initialIds = expediente.services.map(s => s.id);
            const keptIds = prestaciones.map(p => p.id).filter(id => !id.startsWith('temp-'));
            
            // Delete removed services
            initialIds.forEach(id => {
                if (!keptIds.includes(id)) {
                    batch.delete(doc(firestore, 'services', id));
                }
            });

            // Add or Update services
            prestaciones.forEach(p => {
                const sType = serviceTypes.find(st => st.id === p.serviceTypeId);
                const driver = drivers.find(d => d.id === p.driverId);
                
                let startISO = new Date().toISOString();
                if (p.scheduledDate && p.scheduledTime) {
                    try {
                        const date = new Date(`${p.scheduledDate}T${p.scheduledTime}:00`);
                        if (!isNaN(date.getTime())) startISO = date.toISOString();
                    } catch (e) {}
                }

                const payload: any = {
                    clientName: clientFullName,
                    clientEmail: clientEmail.toLowerCase(),
                    clientPhone: clientPhone,
                    companyName: resolvedCompanyName,
                    contract: contract.toUpperCase(),
                    clientInternalId: clientInternalId.toUpperCase(),
                    vehiclePlateNumber: plateNumber.toUpperCase(),
                    vehicleManufacturerName: manufacturer.toUpperCase(),
                    vehicleModelName: model.toUpperCase(),
                    
                    serviceTypeId: p.serviceTypeId,
                    serviceTypeName: sType?.name || p.serviceTypeName,
                    prestacionIdentifier: p.prestacionIdentifier.toUpperCase(),
                    status: p.status,
                    driverId: p.driverId || null,
                    driverName: driver ? `${driver.name} ${driver.lastName1 || ''}`.trim().toUpperCase() : 'POR ASIGNAR',
                    scheduledStartTime: startISO,
                    origin: p.origin.toUpperCase(),
                    destination: p.destination.toUpperCase(),
                    totalPrice: Number(p.totalPrice) || 0,
                    valorColaborador: Number(p.valorColaborador) || 0,
                    notes: p.notes.toUpperCase(),
                    updatedAt: serverTimestamp()
                };

                if (p.isNew) {
                    const newRef = doc(collection(firestore, 'services'));
                    batch.set(newRef, {
                        ...payload,
                        id: newRef.id,
                        expedienteId: expediente.id,
                        clientId: clientId,
                        vehicleId: vehicleId,
                        createdAt: serverTimestamp()
                    });
                    batch.set(doc(collection(firestore, 'services', newRef.id, 'logs')), {
                        serviceId: newRef.id,
                        userId: user.uid,
                        userName: user.displayName || user.email,
                        timestamp: serverTimestamp(),
                        eventType: 'CREACION',
                        description: 'Prestación añadida vía edición avanzada de expediente.'
                    });
                } else {
                    batch.update(doc(firestore, 'services', p.id), payload);
                }
            });

            await batch.commit();
            toast({ title: "Sincronización Exitosa", description: "El expediente ha sido actualizado íntegramente." });
            setIsOpen(false);
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error de Sincronización", description: error.message });
        } finally {
            setIsSaving(false);
        }
    };

    const driverOptions = useMemo(() => drivers.filter(d => d.isActive).map(d => ({ value: d.id, label: `${d.name} ${d.lastName1 || ''}`.trim() })), [drivers]);
    const companyOptions = companies.map(c => ({ value: c.id, label: c.name }));
    const serviceTypeOptions = serviceTypes.map(st => ({ value: st.id, label: st.name }));

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent 
                className="max-w-5xl max-h-[90vh] flex flex-col p-0 overflow-hidden shadow-2xl"
                onPointerDownOutside={(e) => {
                    const target = e.target as HTMLElement;
                    // FIX: Si el clic es sobre las sugerencias de Google Maps, NO cerrar el modal
                    if (target.closest('.pac-container')) {
                        e.preventDefault();
                    }
                }}
            >
                <DialogHeader className="p-6 bg-[#0f172a] text-white shrink-0">
                    <div className="flex justify-between items-center">
                        <div className="space-y-1">
                            <DialogTitle className="text-2xl font-black uppercase tracking-tighter flex items-center gap-2">
                                <Shield className="h-6 w-6 text-primary-foreground" />
                                Gestión de Expediente V3
                            </DialogTitle>
                            <DialogDescription className="text-slate-400 font-mono text-xs">SISTEMA GÉNESIS • ID: {expediente?.id}</DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                <div className="flex-1 overflow-y-auto bg-slate-50/50">
                    <div className="p-8 space-y-10 pb-20">
                        
                        {/* SECCIÓN 1: DATOS DEL SERVICIO */}
                        <div className="space-y-4">
                            <h3 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] flex items-center gap-2">
                                <Building2 className="h-3.5 w-3.5" /> Datos del Servicio
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                <div className="space-y-2">
                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Empresa / Contrato</Label>
                                    <Combobox options={companyOptions} value={companyId} onChange={setCompanyId} placeholder="Seleccionar..." />
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Contrato Específico</Label>
                                    <Input value={contract} onChange={e => setContract(e.target.value)} />
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">ID Interno Cliente</Label>
                                    <Input value={clientInternalId} onChange={e => setClientInternalId(e.target.value)} className="font-mono" />
                                </div>
                            </div>
                        </div>

                        <Separator />

                        {/* SECCIÓN 2: CLIENTE */}
                        <div className="space-y-4">
                            <h3 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] flex items-center gap-2">
                                <User className="h-3.5 w-3.5" /> Ficha del Cliente
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                                <div className="space-y-2"><Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">RUT</Label><Input value={clientRut} onChange={e => setClientRut(e.target.value)} /></div>
                                <div className="space-y-2"><Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Nombres</Label><Input value={clientName} onChange={e => setClientName(e.target.value)} /></div>
                                <div className="space-y-2"><Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Paterno</Label><Input value={clientLastName1} onChange={e => setClientLastName1(e.target.value)} /></div>
                                <div className="space-y-2"><Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Materno</Label><Input value={clientLastName2} onChange={e => setClientLastName2(e.target.value)} /></div>
                                <div className="md:col-span-2 space-y-2"><Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Email</Label><Input value={clientEmail} onChange={e => setClientEmail(e.target.value)} /></div>
                                <div className="md:col-span-2 space-y-2"><Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Teléfono</Label><Input value={clientPhone} onChange={e => setClientPhone(e.target.value)} /></div>
                            </div>
                        </div>

                        <Separator />

                        {/* SECCIÓN 3: VEHÍCULO */}
                        <div className="space-y-4">
                            <h3 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] flex items-center gap-2">
                                <Car className="h-3.5 w-3.5" /> Datos del Vehículo
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                                <div className="space-y-2"><Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Patente</Label><Input value={plateNumber} onChange={e => setPlateNumber(e.target.value)} className="font-mono font-black" /></div>
                                <div className="space-y-2"><Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Color</Label><Input value={color} onChange={e => setColor(e.target.value)} /></div>
                                <div className="space-y-2"><Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Marca</Label><Input value={manufacturer} onChange={e => setManufacturer(e.target.value)} /></div>
                                <div className="space-y-2"><Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Modelo</Label><Input value={model} onChange={e => setModel(e.target.value)} /></div>
                            </div>
                        </div>

                        <Separator />

                        {/* SECCIÓN 4: PRESTACIONES DINÁMICAS */}
                        <div className="space-y-6">
                            <div className="flex items-center justify-between">
                                <h3 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] flex items-center gap-2">
                                    <Wrench className="h-3.5 w-3.5" /> Desglose de Prestaciones
                                </h3>
                                <Button type="button" onClick={handleAddPrestacion} size="sm" className="bg-primary hover:bg-primary/90 font-bold">
                                    <PlusCircle className="mr-2 h-4 w-4" /> Agregar Prestación
                                </Button>
                            </div>

                            <div className="space-y-6">
                                {prestaciones.map((p, idx) => (
                                    <Card key={p.id} className="relative border-2 border-slate-200 overflow-hidden shadow-md">
                                        <div className="absolute top-0 left-0 h-1 w-full bg-primary/20" />
                                        <CardHeader className="py-3 bg-muted/30 flex flex-row items-center justify-between space-y-0">
                                            <div className="flex items-center gap-4">
                                                <Badge variant="outline" className="font-mono text-[10px]">LINEA #{idx + 1}</Badge>
                                                <span className="text-xs font-bold text-slate-500 uppercase">{p.id.startsWith('temp-') ? 'NUEVO REGISTRO' : `ID: ${p.id}`}</span>
                                            </div>
                                            <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:bg-destructive/10" onClick={() => handleRemovePrestacion(idx)}>
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </CardHeader>
                                        <CardContent className="p-6 space-y-6">
                                            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                                                <div className="md:col-span-4 space-y-1.5">
                                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground">Tipo de Prestación</Label>
                                                    <Combobox options={serviceTypeOptions} value={p.serviceTypeId} onChange={val => {
                                                        const next = [...prestaciones];
                                                        next[idx].serviceTypeId = val;
                                                        setPrestaciones(next);
                                                    }} />
                                                </div>
                                                <div className="md:col-span-3 space-y-1.5">
                                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground">ID Prestación Cliente</Label>
                                                    <Input value={p.prestacionIdentifier} onChange={e => {
                                                        const next = [...prestaciones];
                                                        next[idx].prestacionIdentifier = e.target.value;
                                                        setPrestaciones(next);
                                                    }} className="h-9 font-bold" />
                                                </div>
                                                <div className="md:col-span-2 space-y-1.5">
                                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground">Fecha</Label>
                                                    <Input type="date" value={p.scheduledDate} onChange={e => {
                                                        const next = [...prestaciones];
                                                        next[idx].scheduledDate = e.target.value;
                                                        setPrestaciones(next);
                                                    }} className="h-9" />
                                                </div>
                                                <div className="md:col-span-1 space-y-1.5">
                                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground">Hora</Label>
                                                    <Input type="time" value={p.scheduledTime} onChange={e => {
                                                        const next = [...prestaciones];
                                                        next[idx].scheduledTime = e.target.value;
                                                        setPrestaciones(next);
                                                    }} className="h-9" />
                                                </div>
                                                <div className="md:col-span-2 space-y-1.5">
                                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground">Estado</Label>
                                                    <Select value={p.status} onValueChange={v => {
                                                        const next = [...prestaciones];
                                                        next[idx].status = v;
                                                        setPrestaciones(next);
                                                    }}>
                                                        <SelectTrigger className="h-9 font-bold text-xs"><SelectValue /></SelectTrigger>
                                                        <SelectContent>{serviceStatuses.map(s => <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>)}</SelectContent>
                                                    </Select>
                                                </div>

                                                <div className="md:col-span-6 space-y-1.5">
                                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground flex items-center gap-1"><MapPin className="h-2.5 w-2.5" /> Dirección Origen</Label>
                                                    <PlacesAutocomplete value={p.origin} onChange={val => {
                                                        const next = [...prestaciones];
                                                        next[idx].origin = val;
                                                        setPrestaciones(next);
                                                    }} className="h-9 text-xs" />
                                                </div>
                                                <div className="md:col-span-6 space-y-1.5">
                                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground flex items-center gap-1"><Flag className="h-2.5 w-2.5" /> Dirección Destino</Label>
                                                    <PlacesAutocomplete value={p.destination} onChange={val => {
                                                        const next = [...prestaciones];
                                                        next[idx].destination = val;
                                                        setPrestaciones(next);
                                                    }} className="h-9 text-xs" />
                                                </div>

                                                <div className="md:col-span-4 space-y-1.5">
                                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground">Asignar Conductor</Label>
                                                    <Combobox options={driverOptions} value={p.driverId} onChange={val => {
                                                        const next = [...prestaciones];
                                                        next[idx].driverId = val;
                                                        setPrestaciones(next);
                                                    }} placeholder="-- Por Asignar --" />
                                                </div>
                                                <div className="md:col-span-2 space-y-1.5">
                                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground">Valor Cliente (Neto)</Label>
                                                    <div className="relative">
                                                        <DollarSign className="absolute left-2 top-2.5 h-3 w-3 text-muted-foreground" />
                                                        <Input type="number" value={p.totalPrice} onChange={e => {
                                                            const next = [...prestaciones];
                                                            next[idx].totalPrice = e.target.value;
                                                            setPrestaciones(next);
                                                        }} className="pl-6 h-9 font-mono text-xs" />
                                                    </div>
                                                </div>
                                                <div className="md:col-span-2 space-y-1.5">
                                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground">Valor Colaborador</Label>
                                                    <div className="relative">
                                                        <DollarSign className="absolute left-2 top-2.5 h-3 w-3 text-muted-foreground" />
                                                        <Input type="number" value={p.valorColaborador} onChange={e => {
                                                            const next = [...prestaciones];
                                                            next[idx].valorColaborador = e.target.value;
                                                            setPrestaciones(next);
                                                        }} className="pl-6 h-9 font-mono text-xs" />
                                                    </div>
                                                </div>
                                                <div className="md:col-span-4 space-y-1.5">
                                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground">Obs. Prestación</Label>
                                                    <Textarea value={p.notes} onChange={e => {
                                                        const next = [...prestaciones];
                                                        next[idx].notes = e.target.value;
                                                        setPrestaciones(next);
                                                    }} rows={1} className="min-h-0 h-9 py-2 text-xs" />
                                                </div>
                                            </div>
                                        </CardContent>
                                    </Card>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                <DialogFooter className="p-6 bg-slate-900 border-t flex items-center justify-between shrink-0 shadow-[0_-4px_20px_rgba(0,0,0,0.1)]">
                    <div className="text-[10px] text-slate-400 italic max-w-[400px] leading-tight hidden md:block">
                        La sincronización actualizará el perfil del cliente, los datos del vehículo y todos los servicios vinculados de forma atómica.
                    </div>
                    <div className="flex gap-4">
                        <DialogClose asChild><Button variant="ghost" className="text-white hover:bg-white/10 font-bold">Cancelar</Button></DialogClose>
                        <Button onClick={handleSave} disabled={isSaving} className="bg-primary text-white font-black px-10 hover:bg-primary/90 h-11">
                            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            Sincronizar Expediente
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default function ServicesPage() {
    const router = useRouter();
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const [searchTerm, setSearchTerm] = useState('');
    const [isAnularDialogOpen, setIsAnularDialogOpen] = useState(false);
    const [expedienteToAnular, setExpedienteToAnular] = useState<Expediente | null>(null);
    
    // Estado para edición avanzada
    const [isEditAdvancedOpen, setIsEditAdvancedOpen] = useState(false);
    const [expedienteToEdit, setExpedienteToEdit] = useState<Expediente | null>(null);

    // --- ESTADOS DE PAGINACIÓN ---
    const [services, setServices] = useState<RawService[]>([]);
    const [isLoadingServices, setIsLoadingServices] = useState(true);
    const [page, setPage] = useState(1);
    const [cursors, setCursors] = useState<(QueryDocumentSnapshot<DocumentData> | null)[]>([null]);
    const PAGE_SIZE = 100;

    const { isLoaded } = useJsApiLoader({
        id: 'google-maps-script',
        googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
        libraries: MAP_LIBRARIES,
    });

    const adminRoleRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'roles_admin', user.uid) : null, [firestore, user]);
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = !!adminRole;

    // --- EFECTO DE CARGA PAGINADA REAL-TIME ---
    useEffect(() => {
        if (!firestore || !isAdmin) return;

        setIsLoadingServices(true);
        let q = query(
            collection(firestore, 'services'),
            orderBy('createdAt', 'desc'),
            limit(PAGE_SIZE)
        );

        const currentCursor = cursors[page - 1];
        if (page > 1 && currentCursor) {
            q = query(
                collection(firestore, 'services'),
                orderBy('createdAt', 'desc'),
                startAfter(currentCursor),
                limit(PAGE_SIZE)
            );
        }

        const unsubscribe = fsOnSnapshot(q, (snapshot) => {
            const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as RawService));
            setServices(data);
            
            const lastDoc = snapshot.docs[snapshot.docs.length - 1];
            if (lastDoc) {
                setCursors(prev => {
                    const next = [...prev];
                    next[page] = lastDoc;
                    return next;
                });
            }
            
            setIsLoadingServices(false);
        }, (error) => {
            console.error("Error fetching services:", error);
            setIsLoadingServices(false);
        });

        return () => unsubscribe();
    }, [firestore, isAdmin, page]);

    const handleNextPage = () => {
        if (services.length === PAGE_SIZE) {
            setPage(prev => prev + 1);
        }
    };

    const handlePrevPage = () => {
        if (page > 1) {
            setPage(prev => prev - 1);
        }
    };

    const clientsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'clients') : null, [firestore, isAdmin]);
    const driversQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'drivers') : null, [firestore, isAdmin]);
    const vehiclesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicles') : null, [firestore, isAdmin]);
    const modelsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleModels') : null, [firestore, isAdmin]);
    const manufacturersQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, isAdmin]);
    const serviceTypesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'serviceTypes') : null, [firestore, isAdmin]);
    const companiesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'companies') : null, [firestore, isAdmin]);

    const { data: clients } = useCollection<Client>(clientsQuery);
    const { data: drivers } = useCollection<Driver>(driversQuery);
    const { data: vehicles } = useCollection<any>(vehiclesQuery);
    const { data: models } = useCollection<any>(modelsQuery);
    const { data: manufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
    const { data: serviceTypes } = useCollection<ServiceType>(serviceTypesQuery);
    const { data: companies } = useCollection<Company>(companiesQuery);

    const isLoading = isLoadingRole || isLoadingServices;

    const expedientesData = useMemo(() => {
        if (!services || !clients || !vehicles || !models || !manufacturers) return { active: [], annulled: [] };

        const clientMap = new Map(clients.map(c => [c.id, c]));
        const driverMap = new Map(drivers?.map(d => [d.id, d]) || []);
        const vehicleMap = new Map(vehicles.map((v: any) => [v.id, v]));
        const modelMap = new Map(models.map((m: any) => [m.id, m]));
        const manufacturerMap = new Map(manufacturers.map(m => [m.id, m]));

        const grouped = new Map<string, FullService[]>();

        services.forEach(s => {
            const client = clientMap.get(s.clientId);
            const vehicle = vehicleMap.get(s.vehicleId);
            const model = vehicle ? modelMap.get(vehicle.modelId) : undefined;
            const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;

            if (client && vehicle && model && manufacturer) {
                const fs = { ...s, client, driver: driverMap.get(s.driverId), vehicle: { ...vehicle, model: { ...model, manufacturer } } } as FullService;
                const eId = fs.expedienteId || fs.id;
                if (!grouped.has(eId)) grouped.set(eId, []);
                grouped.get(eId)!.push(fs);
            }
        });

        const all = Array.from(grouped.entries()).map(([id, list]) => {
            const main = list[0];
            const annulled = list.some(s => s.status === 'ANULADO');
            const finished = list.every(s => ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'].includes(s.status));
            const inProgress = list.some(s => ['EN CURSO', 'ASIGNADO'].includes(s.status));
            
            return {
                id, mainService: main, services: list, prestacionesCount: list.length,
                latestDate: format(new Date(main.createdAt || Date.now()), "dd-MM-yyyy HH:mm"),
                expedienteStatus: finished ? 'FINALIZADO' : inProgress ? 'EN EJECUCION' : 'PENDIENTE REALIZAR',
                isAnnulled: annulled
            } as Expediente;
        });

        const filtered = !searchTerm.trim() ? all : all.filter(e => {
            const searchStr = [e.id, e.mainService.client.name, e.mainService.vehicle.plateNumber, e.mainService.companyName, e.mainService.clientInternalId].join(' ').toLowerCase();
            return searchStr.includes(searchTerm.toLowerCase());
        });

        return { active: filtered.filter(e => !e.isAnnulled), annulled: filtered.filter(e => e.isAnnulled) };
    }, [services, clients, drivers, vehicles, models, manufacturers, searchTerm]);

    const renderTable = (list: Expediente[], isAnnulled: boolean) => (
        <Table>
            <TableHeader className="bg-muted/50">
                <TableRow>
                    <TableHead className="w-[180px]">ID Cliente</TableHead>
                    <TableHead>Empresa</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Vehículo</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {isLoading ? Array.from({ length: 5 }).map((_, i) => (<TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-6 w-full" /></TableCell></TableRow>))
                : list.map((e) => {
                    const vehicleInfo = [
                        e.mainService.vehicle.plateNumber,
                        e.mainService.vehicleManufacturerName || e.mainService.vehicle.model.manufacturer.name,
                        e.mainService.vehicleModelName || e.mainService.vehicle.model.name
                    ].filter(Boolean).join(' - ').toUpperCase();

                    return (
                        <TableRow key={e.id} className="cursor-pointer hover:bg-muted/50" onClick={() => router.push(`/admin/services/${e.mainService.id}`)}>
                            <TableCell className="py-3">
                                <div className="flex flex-col gap-1">
                                    <span className="font-mono text-[11px] font-black text-primary uppercase">{e.mainService.clientInternalId || e.id.substring(0, 8)}</span>
                                    <div className="flex flex-col gap-0.5">
                                        {e.services.map((s) => (
                                            <div key={s.id} className="flex items-center gap-1.5 text-[9px] text-muted-foreground uppercase font-semibold">
                                                <div className="w-1.5 h-1.5 rounded-full bg-slate-300" />
                                                {s.serviceTypeName}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </TableCell>
                            <TableCell>
                                <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase">
                                    <Building2 className="h-3.5 w-3.5 text-slate-400" />
                                    {e.mainService.companyName || 'PARTICULAR'}
                                </div>
                            </TableCell>
                            <TableCell>
                                <div className="flex items-center gap-2 text-xs font-bold uppercase">
                                    <User className="h-3.5 w-3.5 text-slate-400" />
                                    {e.mainService.client.name}
                                </div>
                            </TableCell>
                            <TableCell>
                                <div className="flex items-center gap-2 text-xs font-bold font-mono text-slate-600 uppercase">
                                    <Car className="h-3.5 w-3.5 text-slate-400" />
                                    {vehicleInfo}
                                </div>
                            </TableCell>
                            <TableCell>
                                <Badge className={cn('text-[9px] h-5 py-0 px-2 font-bold uppercase', isAnnulled ? 'bg-red-50 text-red-700' : expedienteStatusColors[e.expedienteStatus])}>
                                    {isAnnulled ? 'ANULADO' : e.expedienteStatus}
                                </Badge>
                            </TableCell>
                            <TableCell className="text-right" onClick={c => c.stopPropagation()}>
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                        <DropdownMenuItem onSelect={() => { setExpedienteToEdit(e); setIsEditAdvancedOpen(true); }}>
                                            Editar Expediente
                                        </DropdownMenuItem>
                                        <DropdownMenuItem onSelect={() => router.push(`/admin/services/${e.mainService.id}`)}>Ver Bitácora / Detalle</DropdownMenuItem>
                                        {!isAnnulled && <DropdownMenuItem className="text-destructive" onSelect={() => { setExpedienteToAnular(e); setIsAnularDialogOpen(true); }}>Anular</DropdownMenuItem>}
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </TableCell>
                        </TableRow>
                    );
                })}
            </TableBody>
        </Table>
    );

    return (
        <div className="flex flex-col gap-6">
            <header className="flex items-center justify-between">
                <div><h1 className="text-3xl font-bold tracking-tight">Expedientes</h1></div>
                <div className="flex gap-2">
                    <Input placeholder="Buscar por ID, Cliente, Patente o Empresa..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-80" />
                    <Button asChild><Link href="/admin/services/new"><PlusCircle className="mr-2 h-4 w-4" /> Nuevo</Link></Button>
                </div>
            </header>
            
            <Tabs defaultValue="activos">
                <TabsList className="grid w-full grid-cols-2"><TabsTrigger value="activos">Activos</TabsTrigger><TabsTrigger value="anulados">Anulados</TabsTrigger></TabsList>
                <TabsContent value="activos"><Card><CardContent className="p-0">{renderTable(expedientesData.active, false)}</CardContent></Card></TabsContent>
                <TabsContent value="anulados"><Card><CardContent className="p-0">{renderTable(expedientesData.annulled, true)}</CardContent></Card></TabsContent>
            </Tabs>

            <div className="flex items-center justify-center gap-4 py-6">
                <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={handlePrevPage} 
                    disabled={page === 1 || isLoadingServices}
                    className="font-bold"
                >
                    <ChevronLeft className="mr-2 h-4 w-4" /> Anterior
                </Button>
                <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="px-3 py-1 font-bold">Página {page}</Badge>
                </div>
                <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={handleNextPage} 
                    disabled={services.length < PAGE_SIZE || isLoadingServices}
                    className="font-bold"
                >
                    Siguiente <ChevronRight className="ml-2 h-4 w-4" />
                </Button>
            </div>

             <AnularServicioDialog isOpen={isAnularDialogOpen} setIsOpen={setIsAnularDialogOpen} serviceIds={expedienteToAnular ? expedienteToAnular.services.map(s => s.id) : []} onSuccess={() => { setExpedienteToAnular(null); }} />
             
             <EditExpedienteDialog 
                isOpen={isEditAdvancedOpen} 
                setIsOpen={setIsEditAdvancedOpen} 
                expediente={expedienteToEdit} 
                drivers={drivers || []}
                serviceTypes={serviceTypes || []}
                companies={companies || []}
             />
        </div>
    );
}

function Shield(props: any) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
    </svg>
  )
}
