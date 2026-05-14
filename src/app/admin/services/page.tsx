'use client';

import React, { useMemo, useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, orderBy, doc, updateDoc, serverTimestamp, writeBatch, where, getDoc } from 'firebase/firestore';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

import type { Service, Client, Vehicle, VehicleModel, VehicleManufacturer, ServiceStatus, Driver } from '@/lib/types';

import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoreHorizontal, PlusCircle, Trash2, Clock, User, MapPin, Flag, History, FileText, Car, Wrench, Phone, Mail, DollarSign, RefreshCw, Building2, Save, Loader2 } from 'lucide-react';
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
 * MODAL DE EDICIÓN RÁPIDA (ADMIN V1)
 */
function EditExpedienteDialog({ isOpen, setIsOpen, expediente }: { isOpen: boolean, setIsOpen: (open: boolean) => void, expediente: Expediente | null }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [isSaving, setIsSaving] = useState(false);
    
    // Estados locales para los campos editables
    const [clientName, setClientName] = useState('');
    const [companyName, setCompanyName] = useState('');
    const [clientInternalId, setClientInternalId] = useState('');
    const [plateNumber, setPlateNumber] = useState('');
    const [manufacturer, setManufacturer] = useState('');
    const [model, setModel] = useState('');
    const [status, setStatus] = useState<ServiceStatus>('POR ASIGNAR');
    
    // Estado para prestaciones individuales
    const [prestaciones, setPrestaciones] = useState<{ id: string, name: string }[]>([]);

    useEffect(() => {
        if (expediente && isOpen) {
            const main = expediente.mainService;
            setClientName(main.clientName || main.client.name || '');
            setCompanyName(main.companyName || '');
            setClientInternalId(main.clientInternalId || '');
            setPlateNumber(main.vehiclePlateNumber || main.vehicle.plateNumber || '');
            setManufacturer(main.vehicleManufacturerName || main.vehicle.model.manufacturer.name || '');
            setModel(main.vehicleModelName || main.vehicle.model.name || '');
            setStatus(main.status);
            setPrestaciones(expediente.services.map(s => ({ id: s.id, name: s.serviceTypeName || '' })));
        }
    }, [expediente, isOpen]);

    const handleSave = async () => {
        if (!firestore || !expediente) return;
        setIsSaving(true);
        
        try {
            const batch = writeBatch(firestore);
            
            // 1. Datos del expediente (Se actualizan en TODOS los servicios del grupo para mantener consistencia)
            const updates: any = {};
            const main = expediente.mainService;

            if (clientName !== (main.clientName || main.client.name)) updates.clientName = clientName.toUpperCase();
            if (companyName !== main.companyName) updates.companyName = companyName.toUpperCase();
            if (clientInternalId !== main.clientInternalId) updates.clientInternalId = clientInternalId.toUpperCase();
            if (plateNumber !== (main.vehiclePlateNumber || main.vehicle.plateNumber)) updates.vehiclePlateNumber = plateNumber.toUpperCase();
            if (manufacturer !== (main.vehicleManufacturerName || main.vehicle.model.manufacturer.name)) updates.vehicleManufacturerName = manufacturer.toUpperCase();
            if (model !== (main.vehicleModelName || main.vehicle.model.name)) updates.vehicleModelName = model.toUpperCase();
            if (status !== main.status) updates.status = status;

            expediente.services.forEach(s => {
                const sRef = doc(firestore, 'services', s.id);
                // Buscar si el nombre de esta prestación cambió específicamente
                const prestacionInfo = prestaciones.find(p => p.id === s.id);
                const localUpdates = { ...updates };
                if (prestacionInfo && prestacionInfo.name !== s.serviceTypeName) {
                    localUpdates.serviceTypeName = prestacionInfo.name.toUpperCase();
                }

                if (Object.keys(localUpdates).length > 0) {
                    batch.update(sRef, { ...localUpdates, updatedAt: serverTimestamp() });
                }
            });

            await batch.commit();
            toast({ title: "Expediente Actualizado", description: "Los cambios han sido guardados exitosamente." });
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
            <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0">
                <DialogHeader className="p-6 pb-0">
                    <DialogTitle className="text-xl font-bold flex items-center gap-2">
                        <FileText className="h-5 w-5 text-primary" />
                        Edición Rápida de Expediente
                    </DialogTitle>
                    <DialogDescription>ID: {expediente.id}</DialogDescription>
                </DialogHeader>

                <ScrollArea className="flex-1 px-6 py-4">
                    <div className="space-y-6">
                        {/* SECCIÓN 1: CLIENTE Y EMPRESA */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="space-y-2">
                                <Label className="text-[10px] uppercase font-bold text-muted-foreground">ID Cliente (Interno)</Label>
                                <Input value={clientInternalId} onChange={e => setClientInternalId(e.target.value)} placeholder="N/A" />
                            </div>
                            <div className="space-y-2 md:col-span-2">
                                <Label className="text-[10px] uppercase font-bold text-muted-foreground">Empresa / Contrato</Label>
                                <Input value={companyName} onChange={e => setCompanyName(e.target.value)} placeholder="PARTICULAR" />
                            </div>
                            <div className="space-y-2 md:col-span-3">
                                <Label className="text-[10px] uppercase font-bold text-muted-foreground">Nombre del Cliente</Label>
                                <Input value={clientName} onChange={e => setClientName(e.target.value)} placeholder="NOMBRE COMPLETO" />
                            </div>
                        </div>

                        <Separator />

                        {/* SECCIÓN 2: VEHÍCULO */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="space-y-2">
                                <Label className="text-[10px] uppercase font-bold text-muted-foreground">Patente</Label>
                                <Input value={plateNumber} onChange={e => setPlateNumber(e.target.value)} className="font-mono uppercase" placeholder="AAAA00" />
                            </div>
                            <div className="space-y-2">
                                <Label className="text-[10px] uppercase font-bold text-muted-foreground">Marca</Label>
                                <Input value={manufacturer} onChange={e => setManufacturer(e.target.value)} placeholder="MARCA" />
                            </div>
                            <div className="space-y-2">
                                <Label className="text-[10px] uppercase font-bold text-muted-foreground">Modelo</Label>
                                <Input value={model} onChange={e => setModel(e.target.value)} placeholder="MODELO" />
                            </div>
                        </div>

                        <Separator />

                        {/* SECCIÓN 3: ESTADO Y PRESTACIONES */}
                        <div className="space-y-4">
                            <div className="space-y-2 w-full md:w-1/2">
                                <Label className="text-[10px] uppercase font-bold text-muted-foreground">Estado del Expediente</Label>
                                <Select value={status} onValueChange={(v: any) => setStatus(v)}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {Object.keys(statusColors).map(s => (
                                            <SelectItem key={s} value={s}>{s}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-3 bg-muted/30 p-4 rounded-lg border">
                                <Label className="text-[10px] uppercase font-bold text-muted-foreground flex items-center gap-2">
                                    <Wrench className="h-3 w-3" />
                                    Detalle de Prestaciones
                                </Label>
                                <div className="space-y-3">
                                    {prestaciones.map((p, idx) => (
                                        <div key={p.id} className="flex items-center gap-2">
                                            <span className="text-[10px] font-bold text-muted-foreground w-6">#{idx+1}</span>
                                            <Input 
                                                value={p.name} 
                                                onChange={e => {
                                                    const updated = [...prestaciones];
                                                    updated[idx].name = e.target.value;
                                                    setPrestaciones(updated);
                                                }} 
                                                placeholder="Nombre de la prestación..."
                                                className="h-8 text-xs"
                                            />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </ScrollArea>

                <DialogFooter className="p-6 bg-muted/20 border-t">
                    <DialogClose asChild>
                        <Button variant="outline">Cancelar</Button>
                    </DialogClose>
                    <Button onClick={handleSave} disabled={isSaving}>
                        {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Guardar Cambios
                    </Button>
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
    
    // Estado para edición rápida
    const [isEditQuickOpen, setIsEditQuickOpen] = useState(false);
    const [expedienteToEdit, setExpedienteToEdit] = useState<Expediente | null>(null);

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
            const searchStr = [e.id, e.mainService.client.name, e.mainService.vehicle.plateNumber, e.mainService.companyName].join(' ').toLowerCase();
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
                                        <DropdownMenuItem onSelect={() => { setExpedienteToEdit(e); setIsEditQuickOpen(true); }}>
                                            Editar Rápido
                                        </DropdownMenuItem>
                                        <DropdownMenuItem onSelect={() => router.push(`/admin/services/${e.mainService.id}`)}>Ver Expediente Completo</DropdownMenuItem>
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
             
             {/* MODAL DE EDICIÓN RÁPIDA */}
             <EditExpedienteDialog 
                isOpen={isEditQuickOpen} 
                setIsOpen={setIsEditQuickOpen} 
                expediente={expedienteToEdit} 
             />
        </div>
    );
}
