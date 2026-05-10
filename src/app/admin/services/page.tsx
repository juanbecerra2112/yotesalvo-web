'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, orderBy, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';

import type { Service, Client, Vehicle, VehicleModel, VehicleManufacturer, ServiceStatus, Driver } from '@/lib/types';

import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoreHorizontal, PlusCircle, Trash2, Clock, User, MapPin, Flag, History, FileText, Car, Wrench, Phone, Mail, DollarSign, RefreshCw } from 'lucide-react';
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
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';


// Raw types to match Firestore structure to avoid breaking changes in lib/types.ts
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & {
    id: string;
    clientId: string;
    driverId: string;
    vehicleId: string;
    companyName?: string;
    expedienteId?: string;
    clientInternalId?: string;
    prestacionIdentifier?: string;
    contract?: string;
    status: ServiceStatus;
    createdAt?: string; // Ensure this is here for ordering
};
type RawVehicle = Omit<Vehicle, 'id' | 'model'> & { id: string, modelId: string, plateNumber: string };
type RawVehicleModel = Omit<VehicleModel, 'id' | 'manufacturer'> & { id: string, manufacturerId: string };

// Combined "full" type for display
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
    'FINALIZADO': 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900/40 dark:text-green-300 dark:border-green-700',
    'CERRADO': 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900/40 dark:text-green-300 dark:border-green-700',
    'EN CURSO': 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700',
    'ASIGNADO': 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-900/40 dark:text-sky-300 dark:border-sky-700',
    'POR ASIGNAR': 'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/40 dark:text-yellow-300 dark:border-yellow-700',
    'ANULADO': 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700',
    'FALLIDO': 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/40 dark:text-red-300 dark:border-red-700',
    'PENDIENTE REVISION': 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700',
    'SOLICITADO': 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700',
    'SOLICITADU': 'bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700',
};


function ServiceDetailDialog({ isOpen, setIsOpen, service }: { isOpen: boolean, setIsOpen: (open: boolean) => void, service: FullService | null }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    
    if (!service) return null;

    const handleRegenerateReport = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();

        if (!window.confirm("¿Deseas solicitar la regeneración manual del informe PDF para este servicio?")) return;
        
        if (!firestore || !service.id) return;

        const serviceRef = doc(firestore, 'services', service.id);
        const updateData = {
            status: 'REGENERAR_MANUAL',
            lastModifiedBy: 'ADMIN_PORTAL',
            updatedAt: serverTimestamp(),
        };

        updateDoc(serviceRef, updateData)
            .then(() => {
                toast({ title: 'Petición enviada', description: 'El servidor procesará el nuevo informe en breve.' });
                setIsOpen(false);
            })
            .catch(async (error) => {
                const permissionError = new FirestorePermissionError({
                    path: serviceRef.path,
                    operation: 'update',
                    requestResourceData: updateData,
                });
                errorEmitter.emit('permission-error', permissionError);
            });
    };

    const InfoRow = ({ icon: Icon, label, value }: { icon: React.ElementType, label: string, value: string | React.ReactNode }) => (
        <div className="flex items-start gap-3 text-sm">
            <Icon className="h-4 w-4 text-muted-foreground mt-1 flex-shrink-0" />
            <div className="flex flex-col">
                <span className="text-muted-foreground">{label}</span>
                <span className="font-medium break-words">{value || 'N/A'}</span>
            </div>
        </div>
    );
  
    const formatCurrency = (value?: number) => {
        if (typeof value !== 'number') return '$0';
        return value.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' });
    };

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent className="max-w-xl">
                <DialogHeader>
                    <DialogTitle>{service.serviceTypeName || 'Detalle de Prestación'}</DialogTitle>
                    <DialogDescription>
                        ID: {service.prestacionIdentifier || service.id}
                    </DialogDescription>
                </DialogHeader>
                 <div className="py-4 space-y-6 max-h-[70vh] overflow-y-auto pr-4">
                    {/* Main Section */}
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <span className="text-sm text-muted-foreground">Estado</span>
                            <Badge className={cn('border font-normal', statusColors[service.status])}>{service.status}</Badge>
                        </div>
                        <InfoRow icon={Clock} label="Fecha y Hora" value={format(parseISO(service.scheduledStartTime), "d 'de' MMMM, yyyy HH:mm 'hrs.'", { locale: es })} />
                        <InfoRow icon={User} label="Colaborador Asignado" value={service.driver?.name ? `${service.driver.name} ${service.driver.lastName1 || ''}`.trim() : 'POR ASIGNAR'} />
                        <InfoRow icon={MapPin} label="Origen" value={service.origin || 'No especificado'} />
                        <InfoRow icon={Flag} label="Destino" value={service.destination || 'No especificado'} />
                    </div>

                    <Separator />

                    {/* Client Section */}
                    <div className="space-y-4">
                        <h4 className="font-semibold text-base">Cliente</h4>
                        <InfoRow icon={User} label="Nombre" value={service.client.name} />
                        <InfoRow icon={Phone} label="Teléfono" value={service.client.phone} />
                        <InfoRow icon={Mail} label="Email" value={service.client.email} />
                    </div>

                    <Separator />

                    {/* Vehicle Section */}
                    <div className="space-y-4">
                        <h4 className="font-semibold text-base">Vehículo</h4>
                        <InfoRow icon={Car} label="Patente" value={service.vehicle.plateNumber} />
                        <InfoRow icon={Wrench} label="Marca / Modelo" value={`${service.vehicle.model.manufacturer.name} ${service.vehicle.model.name}`} />
                    </div>

                    <Separator />

                    {/* Financial Section */}
                    <div className="space-y-4">
                        <h4 className="font-semibold text-base">Valores</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <InfoRow icon={DollarSign} label="Valor Cliente" value={formatCurrency(service.totalPrice)} />
                            <InfoRow icon={DollarSign} label="Valor Colaborador" value={formatCurrency(service.valorColaborador)} />
                        </div>
                    </div>

                </div>
                <DialogFooter className="gap-2 sm:justify-end">
                    {(service.status === 'PENDIENTE REVISION' || service.status === 'FINALIZADO') && (
                        <Button variant="outline" className="border-orange-500 text-orange-600 hover:bg-orange-50" onClick={handleRegenerateReport}>
                            <RefreshCw className="mr-2 h-4 w-4" />
                            Regenerar Informe
                        </Button>
                    )}
                    <Button asChild variant="secondary">
                        <Link href={`/admin/services/${service.id}#log`} onClick={() => setIsOpen(false)}>
                            <History className="mr-2 h-4 w-4" />
                            Ver Bitácora
                        </Link>
                    </Button>
                    {(service.status === 'FINALIZADO' || service.status === 'CERRADO') && service.reportUrl && (
                        <Button asChild>
                            <a href={service.reportUrl} target="_blank" rel="noopener noreferrer">
                                <FileText className="mr-2 h-4 w-4" />
                                Ver Formulario
                            </a>
                        </Button>
                    )}
                    <DialogClose asChild>
                        <Button variant="outline">Cerrar</Button>
                    </DialogClose>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default function ServicesPage() {
    const router = useRouter();
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();
    const [searchTerm, setSearchTerm] = useState('');
    
    const [isAnularDialogOpen, setIsAnularDialogOpen] = useState(false);
    const [expedienteToAnular, setExpedienteToAnular] = useState<Expediente | null>(null);

    const [isDetailOpen, setIsDetailOpen] = useState(false);
    const [selectedService, setSelectedService] = useState<FullService | null>(null);

    const adminRoleRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'roles_admin', user.uid) : null, [firestore, user]);
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = !!adminRole;

    // Data fetching
    const servicesQuery = useMemoFirebase(() => {
      if (!firestore || isAuthLoading || isLoadingRole || !isAdmin) return null;
      return query(collection(firestore, 'services'), orderBy('createdAt', 'desc'));
    }, [firestore, isAdmin, isAuthLoading, isLoadingRole]);

    const clientsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'clients') : null, [firestore, isAdmin]);
    const driversQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'drivers') : null, [firestore, isAdmin]);
    const vehiclesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicles') : null, [firestore, isAdmin]);
    const modelsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleModels') : null, [firestore, isAdmin]);
    const manufacturersQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, isAdmin]);

    const { data: services, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);
    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<RawVehicle>(vehiclesQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);

    const isLoading = isAuthLoading || isLoadingRole || isLoadingServices || isLoadingClients || isLoadingDrivers || isLoadingVehicles || isLoadingModels || isLoadingManufacturers;

    // Data processing
    const { activeExpedientes, annulledExpedientes } = useMemo(() => {
        if (!services || !clients || !drivers || !vehicles || !models || !manufacturers) {
            return { activeExpedientes: [], annulledExpedientes: [] };
        }

        const clientMap = new Map(clients.map(c => [c.id, c]));
        const driverMap = new Map(drivers.map(d => [d.id, d]));
        const vehicleMap = new Map(vehicles.map(v => [v.id, v]));
        const modelMap = new Map(models.map(m => [m.id, m]));
        const manufacturerMap = new Map(manufacturers.map(m => [m.id, m]));

        const fullServices = services.map(service => {
            const client = clientMap.get(service.clientId);
            const driver = driverMap.get(service.driverId);
            const vehicle = vehicleMap.get(service.vehicleId);
            const model = vehicle ? modelMap.get(vehicle.modelId) : undefined;
            const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;

            if (client && vehicle && model && manufacturer) {
                return {
                    ...service,
                    client,
                    driver,
                    vehicle: {
                        ...vehicle,
                        model: {
                            ...model,
                            manufacturer
                        }
                    }
                } as FullService;
            }
            return null;
        }).filter((s): s is FullService => s !== null);

        const expedientesMap = new Map<string, FullService[]>();

        for (const service of fullServices) {
            const expedienteId = service.expedienteId || service.id;
            if (!expedientesMap.has(expedienteId)) {
                expedientesMap.set(expedienteId, []);
            }
            expedientesMap.get(expedienteId)!.push(service);
        }

        const allExpedientes = Array.from(expedientesMap.entries()).map(([id, services]) => {
            const mainService = services[0];
            const isAnnulled = services.some(s => s.status === 'ANULADO');
            
            const terminalPrestacionStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];
            const totalPrestaciones = services.length;
            const finalizadasCount = services.filter(s => terminalPrestacionStatuses.includes(s.status)).length;
            
            let expedienteStatus: ExpedienteStatus;
            if (finalizadasCount === totalPrestaciones) {
                expedienteStatus = 'FINALIZADO';
            } else if (finalizadasCount > 0) {
                expedienteStatus = 'EN EJECUCION';
            } else {
                expedienteStatus = 'PENDIENTE REALIZAR';
            }

            return {
                id,
                mainService,
                services,
                prestacionesCount: services.length,
                latestDate: mainService.createdAt ? format(new Date(mainService.createdAt), "dd-MM-yyyy HH:mm", { locale: es }) : 'N/A',
                expedienteStatus,
                isAnnulled
            } as Expediente;
        });

        const filteredExpedientes = !searchTerm.trim() ? allExpedientes : allExpedientes.filter(expediente => {
            if (expediente.id.toLowerCase().includes(searchTerm.toLowerCase())) return true;
            return expediente.services.some(service => {
                const checks = [
                    service.client?.name,
                    service.client?.rut,
                    service.vehicle?.plateNumber,
                    service.prestacionIdentifier,
                    service.contract,
                    service.driver?.name,
                    service.driver?.lastName1,
                    service.driver?.rut,
                ];
                return checks.some(field => field && field.toLowerCase().includes(searchTerm.toLowerCase()));
            });
        });

        const active = filteredExpedientes.filter(e => !e.isAnnulled);
        const annulled = filteredExpedientes.filter(e => e.isAnnulled);

        return { activeExpedientes: active, annulledExpedientes: annulled };

    }, [services, clients, drivers, vehicles, models, manufacturers, searchTerm]);

    const renderTable = (expedientesToRender: Expediente[], isAnnulledTab: boolean) => (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>ID Interno Cliente</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Patente</TableHead>
                    <TableHead>Prestaciones</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Última Actualización</TableHead>
                    <TableHead><span className="sr-only">Acciones</span></TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {isLoading ? (
                    Array.from({ length: 10 }).map((_, i) => (
                        <TableRow key={i}>
                            <TableCell colSpan={7}><Skeleton className="h-5 w-full" /></TableCell>
                        </TableRow>
                    ))
                ) : (
                    expedientesToRender.map((expediente) => (
                        <TableRow key={expediente.id} className="cursor-pointer hover:bg-muted/50" onClick={() => router.push(`/admin/services/${expediente.mainService.id}`)}>
                            <TableCell className="font-mono text-xs">{expediente.mainService.clientInternalId || 'N/A'}</TableCell>
                            <TableCell>{expediente.mainService.client.name}</TableCell>
                            <TableCell>{expediente.mainService.vehicle.plateNumber}</TableCell>
                            <TableCell>
                                <div className="flex flex-col items-start gap-1">
                                    {expediente.services.map(service => (
                                        <Button
                                            key={service.id}
                                            variant="outline"
                                            size="sm"
                                            className={cn(
                                                "h-auto px-2 py-0.5 text-xs font-normal",
                                                statusColors[service.status]
                                            )}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setSelectedService(service);
                                                setIsDetailOpen(true);
                                            }}
                                        >
                                            {service.serviceTypeName || 'Servicio'}
                                        </Button>
                                    ))}
                                </div>
                            </TableCell>
                            <TableCell>
                                <Badge className={cn(isAnnulledTab ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300 border border-transparent' : expedienteStatusColors[expediente.expedienteStatus])}>
                                    {isAnnulledTab ? 'ANULADO' : expediente.expedienteStatus}
                                </Badge>
                            </TableCell>
                            <TableCell>{expediente.latestDate}</TableCell>
                            <TableCell onClick={(e) => e.stopPropagation()}>
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button aria-haspopup="true" size="icon" variant="ghost" className="float-right">
                                            <MoreHorizontal className="h-4 w-4" />
                                            <span className="sr-only">Toggle menu</span>
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                        <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                                        <DropdownMenuItem onSelect={() => router.push(`/admin/services/${expediente.mainService.id}`)}>
                                            Ver/Editar
                                        </DropdownMenuItem>
                                        {isAnnulledTab ? (
                                            <DropdownMenuItem disabled>Reactivar</DropdownMenuItem>
                                        ) : (
                                            <DropdownMenuItem
                                                className="text-destructive"
                                                onSelect={(e) => {
                                                    e.preventDefault();
                                                    setExpedienteToAnular(expediente);
                                                    setIsAnularDialogOpen(true);
                                                }}
                                            >
                                                <Trash2 className="mr-2 h-4 w-4" />
                                                Anular Expediente
                                            </DropdownMenuItem>
                                        )}
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </TableCell>
                        </TableRow>
                    ))
                )}
                {!isLoading && expedientesToRender.length === 0 && (
                    <TableRow>
                        <TableCell colSpan={7} className="h-24 text-center">
                            No se encontraron expedientes.
                        </TableCell>
                    </TableRow>
                )}
            </TableBody>
        </Table>
    );

    return (
        <>
            <div className="flex flex-col gap-6">
                <header className="flex items-center justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-bold tracking-tight">Expedientes de Servicio</h1>
                        <p className="text-muted-foreground">
                            Gestiona todos los expedientes de la plataforma.
                        </p>
                    </div>
                    <div className="flex items-center gap-4">
                        <Input
                            placeholder="Buscar por patente, RUT, cliente..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full max-w-xs"
                        />
                        <Button asChild>
                            <Link href="/admin/services/new">
                                <PlusCircle className="mr-2 h-4 w-4" />
                                Añadir Expediente
                            </Link>
                        </Button>
                    </div>
                </header>
                
                <Tabs defaultValue="activos">
                    <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="activos">Activos</TabsTrigger>
                        <TabsTrigger value="anulados">Anulados</TabsTrigger>
                    </TabsList>
                    <TabsContent value="activos">
                        <Card>
                            <CardContent className="pt-6">
                                {renderTable(activeExpedientes, false)}
                            </CardContent>
                        </Card>
                    </TabsContent>
                    <TabsContent value="anulados">
                        <Card>
                            <CardContent className="pt-6">
                                {renderTable(annulledExpedientes, true)}
                            </CardContent>
                        </Card>
                    </TabsContent>
                </Tabs>
            </div>
             <AnularServicioDialog
                isOpen={isAnularDialogOpen}
                setIsOpen={setIsAnularDialogOpen}
                serviceIds={expedienteToAnular ? expedienteToAnular.services.map(s => s.id) : []}
                onSuccess={() => {
                    setExpedienteToAnular(null);
                }}
            />
             <ServiceDetailDialog
                isOpen={isDetailOpen}
                setIsOpen={setIsDetailOpen}
                service={selectedService}
            />
        </>
    );
}
