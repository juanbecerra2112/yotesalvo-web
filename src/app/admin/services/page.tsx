'use client';

import React, { useMemo, useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, orderBy, doc, updateDoc, serverTimestamp, writeBatch, where, getDoc } from 'firebase/firestore';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { useJsApiLoader } from '@react-google-maps/api';
import { PlacesAutocomplete } from '@/components/ui/places-autocomplete';

import type { Service, Client, Vehicle, VehicleModel, VehicleManufacturer, ServiceStatus, Driver } from '@/lib/types';

import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoreHorizontal, PlusCircle, Trash2, Clock, User, MapPin, Flag, History, FileText, Car, Wrench, Phone, Mail, DollarSign, RefreshCw, Building2, Save, Loader2, Calendar } from 'lucide-react';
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

/**
 * MODAL DE EDICIÓN AVANZADA (ADMIN V2)
 */
function EditExpedienteDialog({ isOpen, setIsOpen, expediente }: { isOpen: boolean, setIsOpen: (open: boolean) => void, expediente: Expediente | null }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [isSaving, setIsSaving] = useState(false);
    
    // Header States
    const [clientName, setClientName] = useState('');
    const [companyName, setCompanyName] = useState('');
    const [clientInternalId, setClientInternalId] = useState('');
    const [plateNumber, setPlateNumber] = useState('');
    const [manufacturer, setManufacturer] = useState('');
    const [model, setModel] = useState('');
    const [status, setStatus] = useState<ServiceStatus>('POR ASIGNAR');
    
    // Detailed Prestaciones State
    const [prestaciones, setPrestaciones] = useState<any[]>([]);

    useEffect(() => {
        if (expediente && isOpen) {
            const main = expediente.mainService;
            setClientName(main.clientName || main.client?.name || '');
            setCompanyName(main.companyName || '');
            setClientInternalId(main.clientInternalId || '');
            setPlateNumber(main.vehiclePlateNumber || main.vehicle?.plateNumber || '');
            setManufacturer(main.vehicleManufacturerName || main.vehicle?.model?.manufacturer?.name || '');
            setModel(main.vehicleModelName || main.vehicle?.model?.name || '');
            setStatus(main.status);

            // Mapear servicios a estado editable detallado
            setPrestaciones(expediente.services.map(s => {
                const date = s.scheduledStartTime ? parseISO(s.scheduledStartTime) : new Date();
                return {
                    id: s.id,
                    serviceTypeName: s.serviceTypeName || '',
                    scheduledDate: format(date, 'yyyy-MM-dd'),
                    scheduledTime: format(date, 'HH:mm'),
                    origin: s.origin || '',
                    destination: s.destination || '',
                    status: s.status || 'POR ASIGNAR'
                };
            }));
        }
    }, [expediente, isOpen]);

    const handleSave = async () => {
        if (!firestore || !expediente) return;
        setIsSaving(true);
        
        try {
            const batch = writeBatch(firestore);
            
            // Datos comunes del encabezado
            const headerUpdates = {
                clientName: clientName.toUpperCase(),
                companyName: companyName.toUpperCase(),
                clientInternalId: clientInternalId.toUpperCase(),
                vehiclePlateNumber: plateNumber.toUpperCase(),
                vehicleManufacturerName: manufacturer.toUpperCase(),
                vehicleModelName: model.toUpperCase(),
                updatedAt: serverTimestamp()
            };

            // Procesar cada prestación individualmente
            prestaciones.forEach(p => {
                const sRef = doc(firestore, 'services', p.id);
                
                // Construir timestamp ISO
                let startISO = new Date().toISOString();
                if (p.scheduledDate && p.scheduledTime) {
                    try {
                        const date = new Date(`${p.scheduledDate}T${p.scheduledTime}:00`);
                        if (!isNaN(date.getTime())) startISO = date.toISOString();
                    } catch (e) {}
                }

                const individualUpdate = {
                    ...headerUpdates,
                    serviceTypeName: p.serviceTypeName.toUpperCase(),
                    scheduledStartTime: startISO,
                    origin: p.origin.toUpperCase(),
                    destination: p.destination.toUpperCase(),
                    status: p.status
                };

                batch.update(sRef, individualUpdate);
            });

            await batch.commit();
            toast({ title: "Expediente Actualizado", description: "Todos los servicios del grupo han sido sincronizados." });
            setIsOpen(false);
        } catch (error: any) {
            console.error("Error al actualizar expediente:", error);
            toast({ variant: 'destructive', title: "Error", description: error.message });
        } finally {
            setIsSaving(false);
        }
    };

    if (!expediente) return null;

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 overflow-hidden shadow-2xl border-primary/10">
                <DialogHeader className="p-6 pb-4 bg-slate-900 text-white shrink-0">
                    <div className="flex justify-between items-start">
                        <div>
                            <DialogTitle className="text-xl font-black flex items-center gap-2 uppercase tracking-tighter">
                                <FileText className="h-6 w-6 text-primary-foreground" />
                                Gestión Avanzada de Expediente
                            </DialogTitle>
                            <DialogDescription className="text-slate-400 font-mono text-xs mt-1">
                                SISTEMA GÉNESIS • ID: {expediente.id}
                            </DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                <div className="flex-1 overflow-y-auto">
                    <div className="p-8 space-y-8 pb-12">
                        {/* SECCIÓN 1: DATOS CORPORATIVOS */}
                        <div className="space-y-4">
                            <h3 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] flex items-center gap-2">
                                <Building2 className="h-3 w-3" />
                                Información de Contrato y Cliente
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-2">
                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Empresa / Contrato</Label>
                                    <Input value={companyName} onChange={e => setCompanyName(e.target.value)} placeholder="PARTICULAR" className="bg-muted/5 font-bold border-slate-200" />
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">ID Cliente (Interno)</Label>
                                    <Input value={clientInternalId} onChange={e => setClientInternalId(e.target.value)} placeholder="N/A" className="font-mono bg-muted/5 border-slate-200" />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Nombre Completo del Cliente</Label>
                                <Input value={clientName} onChange={e => setClientName(e.target.value)} placeholder="NOMBRE COMPLETO" className="font-black text-slate-800 border-slate-300" />
                            </div>
                        </div>

                        <Separator className="bg-slate-100" />

                        {/* SECCIÓN 2: VEHÍCULO */}
                        <div className="space-y-4">
                            <h3 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] flex items-center gap-2">
                                <Car className="h-3 w-3" />
                                Identificación del Vehículo
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                <div className="space-y-2">
                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Patente</Label>
                                    <Input value={plateNumber} onChange={e => setPlateNumber(e.target.value)} className="font-mono uppercase font-black bg-slate-50 border-slate-300 text-lg h-11" placeholder="AAAA00" />
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Marca</Label>
                                    <Input value={manufacturer} onChange={e => setManufacturer(e.target.value)} placeholder="MARCA" className="border-slate-200" />
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Modelo</Label>
                                    <Input value={model} onChange={e => setModel(e.target.value)} placeholder="MODELO" className="border-slate-200" />
                                </div>
                            </div>
                        </div>

                        <Separator className="bg-slate-100" />

                        {/* SECCIÓN 3: ESTADO GLOBAL */}
                        <div className="bg-primary/5 p-6 rounded-2xl border border-primary/10">
                            <div className="space-y-2 w-full md:w-1/2">
                                <Label className="text-[10px] uppercase font-black text-primary ml-1 tracking-widest">Estado Global del Expediente</Label>
                                <Select value={status} onValueChange={(v: any) => setStatus(v)}>
                                    <SelectTrigger className="font-black h-11 bg-white border-primary/20 shadow-sm">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {Object.keys(statusColors).map(s => (
                                            <SelectItem key={s} value={s} className="font-bold">{s}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        {/* SECCIÓN 4: DETALLE DE PRESTACIONES (FORMATO LÍNEA) */}
                        <div className="space-y-6">
                            <div className="flex items-center justify-between">
                                <h3 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] flex items-center gap-2">
                                    <Wrench className="h-3 w-3" />
                                    Desglose de Prestaciones
                                </h3>
                                <Badge variant="secondary" className="font-bold">{prestaciones.length} Servicios</Badge>
                            </div>

                            <div className="space-y-4">
                                {prestaciones.map((p, idx) => (
                                    <div key={p.id} className="p-6 border-2 border-slate-100 rounded-2xl bg-white hover:border-primary/20 transition-all duration-300 shadow-sm relative group">
                                        <div className="absolute -top-3 left-4 bg-primary text-white px-3 py-1 rounded-full text-[9px] font-black tracking-tighter uppercase">
                                            Línea #{idx + 1}
                                        </div>
                                        
                                        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 mt-2">
                                            <div className="md:col-span-4 space-y-2">
                                                <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Nombre Prestación</Label>
                                                <Input 
                                                    value={p.serviceTypeName} 
                                                    onChange={e => {
                                                        const next = [...prestaciones];
                                                        next[idx].serviceTypeName = e.target.value;
                                                        setPrestaciones(next);
                                                    }}
                                                    className="font-bold text-xs"
                                                />
                                            </div>
                                            <div className="md:col-span-3 space-y-2">
                                                <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Fecha</Label>
                                                <Input 
                                                    type="date"
                                                    value={p.scheduledDate}
                                                    onChange={e => {
                                                        const next = [...prestaciones];
                                                        next[idx].scheduledDate = e.target.value;
                                                        setPrestaciones(next);
                                                    }}
                                                    className="h-9 text-xs"
                                                />
                                            </div>
                                            <div className="md:col-span-2 space-y-2">
                                                <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Hora</Label>
                                                <Input 
                                                    type="time"
                                                    value={p.scheduledTime}
                                                    onChange={e => {
                                                        const next = [...prestaciones];
                                                        next[idx].scheduledTime = e.target.value;
                                                        setPrestaciones(next);
                                                    }}
                                                    className="h-9 text-xs"
                                                />
                                            </div>
                                            <div className="md:col-span-3 space-y-2">
                                                <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1">Estado Línea</Label>
                                                <Select 
                                                    value={p.status} 
                                                    onValueChange={(v: any) => {
                                                        const next = [...prestaciones];
                                                        next[idx].status = v;
                                                        setPrestaciones(next);
                                                    }}
                                                >
                                                    <SelectTrigger className="h-9 text-[10px] font-bold">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {serviceStatuses.map(s => <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>)}
                                                    </SelectContent>
                                                </Select>
                                            </div>

                                            <div className="md:col-span-6 space-y-2">
                                                <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1 flex items-center gap-1">
                                                    <MapPin className="h-2 w-2" /> Origen
                                                </Label>
                                                <PlacesAutocomplete 
                                                    value={p.origin}
                                                    onChange={val => {
                                                        const next = [...prestaciones];
                                                        next[idx].origin = val;
                                                        setPrestaciones(next);
                                                    }}
                                                    className="h-9 text-xs"
                                                />
                                            </div>
                                            <div className="md:col-span-6 space-y-2">
                                                <Label className="text-[9px] uppercase font-bold text-muted-foreground ml-1 flex items-center gap-1">
                                                    <Flag className="h-2 w-2" /> Destino
                                                </Label>
                                                <PlacesAutocomplete 
                                                    value={p.destination}
                                                    onChange={val => {
                                                        const next = [...prestaciones];
                                                        next[idx].destination = val;
                                                        setPrestaciones(next);
                                                    }}
                                                    className="h-9 text-xs"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                <DialogFooter className="p-6 bg-slate-50 border-t flex items-center justify-between shrink-0">
                    <div className="text-[10px] text-muted-foreground italic max-w-[300px] hidden md:block leading-tight">
                        La actualización sincronizará todos los cambios en los documentos del grupo de forma atómica.
                    </div>
                    <div className="flex gap-3">
                        <DialogClose asChild>
                            <Button variant="outline" className="font-bold">Cancelar</Button>
                        </DialogClose>
                        <Button onClick={handleSave} disabled={isSaving} className="font-black px-8">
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
    const [searchTerm, setSearchTerm] = useState('');
    const [isAnularDialogOpen, setIsAnularDialogOpen] = useState(false);
    const [expedienteToAnular, setExpedienteToAnular] = useState<Expediente | null>(null);
    
    // Estado para edición avanzada
    const [isEditAdvancedOpen, setIsEditAdvancedOpen] = useState(false);
    const [expedienteToEdit, setExpedienteToEdit] = useState<Expediente | null>(null);

    const { isLoaded } = useJsApiLoader({
        id: 'google-maps-script',
        googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
        libraries: MAP_LIBRARIES,
    });

    const adminRoleRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'roles_admin', user.uid) : null, [firestore, user]);
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = !!adminRole;

    const servicesQuery = useMemoFirebase(() => (firestore && isAdmin) ? query(collection(firestore, 'services'), orderBy('createdAt', 'desc')) : null, [firestore, isAdmin]);
    const clientsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'clients') : null, [firestore, isAdmin]);
    const driversQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'drivers') : null, [firestore, isAdmin]);
    const vehiclesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicles') : null, [firestore, isAdmin]);
    const modelsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleModels') : null, [firestore, isAdmin]);
    const manufacturersQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, isAdmin]);

    const { data: services, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);
    const { data: clients } = useCollection<Client>(clientsQuery);
    const { data: drivers } = useCollection<Driver>(driversQuery);
    const { data: vehicles } = useCollection<any>(vehiclesQuery);
    const { data: models } = useCollection<any>(modelsQuery);
    const { data: manufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);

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
                                        {e.services.map((s, idx) => (
                                            <div key={s.id} className="flex items-center gap-1.5 text-[9px] text-muted-foreground uppercase font-semibold">
                                                <div className="w-1 h-1 rounded-full bg-slate-300" />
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

             <AnularServicioDialog isOpen={isAnularDialogOpen} setIsOpen={setIsAnularDialogOpen} serviceIds={expedienteToAnular ? expedienteToAnular.services.map(s => s.id) : []} onSuccess={() => { setExpedienteToAnular(null); }} />
             
             {/* MODAL DE EDICIÓN AVANZADA V2 */}
             <EditExpedienteDialog 
                isOpen={isEditAdvancedOpen} 
                setIsOpen={setIsEditAdvancedOpen} 
                expediente={expedienteToEdit} 
             />
        </div>
    );
}
