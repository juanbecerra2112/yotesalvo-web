
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, orderBy, doc, updateDoc, where, getDocs, writeBatch, addDoc, serverTimestamp, getDoc } from 'firebase/firestore';
import {
  startOfDay,
  endOfDay,
  isWithinInterval,
  format,
  parseISO,
} from 'date-fns';
import { es } from 'date-fns/locale';

import type {
  Service,
  Client,
  Driver,
  Vehicle,
  VehicleManufacturer,
  VehicleModel,
  ServiceType,
  Company,
  ServiceStatus,
  Notification,
  TaxiMovil,
} from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose
} from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import {
  FileText,
  AlertTriangle,
  Loader2,
  UserCheck,
  ChevronDown,
  PlusCircle,
  Car,
} from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { Combobox } from '@/components/ui/combobox';
import AnularServicioDialog from '@/components/ui/anular-servicio-dialog';


type RawService = Omit<
  Service,
  'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'
> & {
  id: string;
  clientId: string;
  driverId: string;
  vehicleId: string;
  companyName?: string;
  destination?: string;
  totalPrice?: number;
  valorColaborador?: number;
  notes?: string;
  assignedMovilId?: string;
  assignedMovilPlate?: string;
  assignedMovilDriverName?: string;
};

type FullVehicle = Vehicle & {
  model: VehicleModel & { manufacturer: VehicleManufacturer };
};

type FullService = RawService & {
    client: Client;
    driver: Driver | undefined;
    vehicle: FullVehicle;
    serviceType: ServiceType;
    emailNotified?: boolean;
    whatsAppNotified?: boolean;
};

function AssignMovilDialog({
  isOpen,
  setIsOpen,
  service,
  moviles,
}: {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  service: FullService | null;
  moviles: TaxiMovil[];
}) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [selectedMovilId, setSelectedMovilId] = useState<string>('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    
    useEffect(() => {
        if (service) {
            setSelectedMovilId(service.assignedMovilId || '');
        }
    }, [service]);
    
    const movilOptions = useMemo(() => moviles.filter(m => m.activo).map(m => ({ value: m.id, label: `${m.patente} - ${m.nombreConductor}` })), [moviles]);

    const handleSave = async () => {
        if (!service || !firestore || !selectedMovilId) return;
        
        setIsSubmitting(true);
        try {
            const serviceRef = doc(firestore, 'services', service.id);
            const selectedMovil = moviles.find(m => m.id === selectedMovilId);

            if (!selectedMovil) {
              throw new Error("Móvil no encontrado.");
            }

            // CRÍTICO: No sobrescribir driverId ni driverName. Guardar en campos de sub-asignación.
            const dataToUpdate: any = { 
                assignedMovilId: selectedMovilId,
                assignedMovilPlate: selectedMovil.patente,
                assignedMovilDriverName: (selectedMovil.nombreConductor || '').toUpperCase(),
            };

            if (!service.assignedMovilId) {
                dataToUpdate.movilStatus = 'PENDIENTE';
            }

            await updateDoc(serviceRef, dataToUpdate);

            toast({ title: "Móvil Asignado", description: `El servicio ha sido asignado a ${selectedMovil.nombreConductor}.` });
            setIsOpen(false);
        } catch (error: any) {
            console.error("Error assigning movil:", error);
            toast({ variant: 'destructive', title: "Error", description: `No se pudo asignar el móvil: ${error.message}` });
        } finally {
            setIsSubmitting(false);
        }
    };

    if (!service) return null;

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Asignar Móvil (Taxi)</DialogTitle>
                    <DialogDescription>
                        Servicio: {service.serviceType.name} para {service.client.name}
                    </DialogDescription>
                </DialogHeader>
                <div className="py-4">
                    <Label>Móvil</Label>
                    <Combobox
                        options={movilOptions}
                        value={selectedMovilId}
                        onChange={setSelectedMovilId}
                        placeholder="-- Seleccionar Móvil --"
                        searchPlaceholder="Buscar móvil..."
                    />
                </div>
                <DialogFooter>
                    <DialogClose asChild><Button type="button" variant="outline">Cancelar</Button></DialogClose>
                    <Button onClick={handleSave} disabled={isSubmitting || !selectedMovilId}>
                        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Asignar Móvil
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default function TaxiMonitorPage() {
  const firestore = useFirestore();
  const { user, isUserLoading: isAuthLoading } = useUser();

  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoadingRole, setIsLoadingRole] = useState(true);

  // Filters State
  const [dateFrom, setDateFrom] = useState<Date | undefined>();
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [searchTerm, setSearchTerm] = useState('');
  
  // Dialog State
  const [isAssignMovilDialogOpen, setIsAssignMovilDialogOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<FullService | null>(null);

  useEffect(() => {
    setDateFrom(new Date());
    setDateTo(undefined);
  }, []);
  
  useEffect(() => {
    const checkAdmin = async () => {
        if (user && firestore) {
            const adminRoleRef = doc(firestore, 'roles_admin', user.uid);
            const adminDoc = await getDoc(adminRoleRef);
            setIsAdmin(adminDoc.exists());
        }
        setIsLoadingRole(false);
    };
    checkAdmin();
  }, [user, firestore]);

  // Data fetching from Firestore
  const serviceTypesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'serviceTypes') : null, [firestore, isAdmin]);
  const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

  const taxiServiceTypeIds = useMemo(() => {
      if (!serviceTypes) return null;
      const taxiServiceNames = [
        'TAXI SOS IDA', 'TAXI SOS VUELTA', 'TAXI AEROPUERTO IDA',
        'TAXI AEROPUERTO VUELTA', 'TAXI GRUA', 'SERVICIO YOTESALVO'
      ];
      return serviceTypes
        .filter(st => st.name && taxiServiceNames.includes((st.name || '').toUpperCase()))
        .map(st => st.id);
  }, [serviceTypes]);

  const servicesQuery = useMemoFirebase(() => {
    if (!firestore || isAuthLoading || isLoadingRole || !isAdmin || taxiServiceTypeIds === null) return null;
    if (taxiServiceTypeIds.length === 0) return query(collection(firestore, 'services'), where('serviceTypeId', '==', 'dummy-id-for-empty-result'));
    
    return query(
        collection(firestore, 'services'),
        where('serviceTypeId', 'in', taxiServiceTypeIds)
    );
  }, [firestore, isAdmin, isAuthLoading, isLoadingRole, taxiServiceTypeIds]);
  
  const clientsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'clients') : null, [firestore, isAdmin]);
  const driversQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'drivers') : null, [firestore, isAdmin]);
  const vehiclesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicles') : null, [firestore, isAdmin]);
  const modelsQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleModels') : null, [firestore, isAdmin]);
  const manufacturersQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, isAdmin]);
  const taxiMovilesQuery = useMemoFirebase(() => (firestore && isAdmin) ? collection(firestore, 'taxi_moviles') : null, [firestore, isAdmin]);

  const { data: services, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);
  const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
  const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);
  const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<Omit<Vehicle, 'model'> & { modelId: string }>(vehiclesQuery);
  const { data: models, isLoading: isLoadingModels } = useCollection<Omit<VehicleModel, 'manufacturer'> & { manufacturerId: string }>(modelsQuery);
  const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
  const { data: taxiMoviles, isLoading: isLoadingTaxiMoviles } = useCollection<TaxiMovil>(taxiMovilesQuery);
  
  const isLoading =
    isAuthLoading || isLoadingRole || isLoadingServiceTypes || isLoadingServices || isLoadingClients || isLoadingDrivers || isLoadingVehicles || isLoadingModels || isLoadingManufacturers || isLoadingTaxiMoviles;

  const clientMap = useMemo(() => new Map(clients?.map((c) => [c.id, c])), [clients]);
  const driverMap = useMemo(() => new Map(drivers?.map((d) => [d.id, d])), [drivers]);
  const serviceTypeMap = useMemo(() => new Map(serviceTypes?.map((st) => [st.id, st])), [serviceTypes]);
  const modelMap = useMemo(() => new Map(models?.map((m) => [m.id, m])), [models]);
  const manufacturerMap = useMemo(() => new Map(manufacturers?.map((m) => [m.id, m])), [manufacturers]);
  const movilMap = useMemo(() => new Map(taxiMoviles?.map(m => [m.id, m])), [taxiMoviles]);
  
  const resolvedVehiclesMap = useMemo(() => {
    const map = new Map<string, FullVehicle>();
    if (vehicles && models && manufacturers) {
      vehicles.forEach((vehicle) => {
        const model = modelMap.get(vehicle.modelId);
        const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;
        if (model && manufacturer) {
          map.set(vehicle.id, { ...vehicle, model: { ...model, manufacturer: manufacturer } } as FullVehicle);
        }
      });
    }
    return map;
  }, [vehicles, models, manufacturers, modelMap, manufacturerMap]);

  const processedServices = useMemo(() => {
    if (!services) return [];
    return services
      .map((service) => {
        const client = clientMap.get(service.clientId);
        const driver = driverMap.get(service.driverId);
        const vehicle = resolvedVehiclesMap.get(service.vehicleId);
        const serviceType = serviceTypeMap.get(service.serviceTypeId);
        if (client && vehicle && serviceType) {
          return {
            ...service, client, driver, vehicle, serviceType
          } as FullService;
        }
        return null;
      })
      .filter((s): s is FullService => s !== null);
  }, [services, clientMap, driverMap, resolvedVehiclesMap, serviceTypeMap]);

  const filteredAndSortedServices = useMemo(() => {
    if (!processedServices || !dateFrom) return [];

    const now = new Date();
    const today = startOfDay(now);
    const filterStart = startOfDay(dateFrom);
    const filterEnd = dateTo ? endOfDay(dateTo) : new Date(8640000000000000);
    
    const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

    const filteredList = processedServices.filter(service => {
        if (!service.scheduledStartTime || typeof service.scheduledStartTime !== 'string') return false;
        const serviceDate = parseISO(service.scheduledStartTime);
        if (isNaN(serviceDate.getTime())) return false;
        if (!isWithinInterval(serviceDate, { start: filterStart, end: filterEnd || new Date(8640000000000000) })) return false;
        
        if (searchTerm) {
            const lowerSearchTerm = (searchTerm || '').toLowerCase();
            const searchableText = [
                service.client.name, service.companyName, service.client.company,
                service.prestacionIdentifier, service.serviceType.name,
                service.vehicle.plateNumber, service.vehicle.model.name,
                service.vehicle.model.manufacturer.name,
                service.driver ? service.driver.name : 'por asignar', service.origin,
                service.assignedMovilPlate,
                service.assignedMovilDriverName,
            ].filter(Boolean).join(' ').toLowerCase();
            if(!searchableText.includes(lowerSearchTerm)) return false;
        }
        return true;
    });

    const overdueServices: FullService[] = [];
    const regularServices: FullService[] = [];

    for (const service of filteredList) {
        const serviceDate = parseISO(service.scheduledStartTime);
        const isOverdue = serviceDate < today && !terminalStatuses.includes(service.status);
        if (isOverdue) {
            overdueServices.push(service);
        } else {
            regularServices.push(service);
        }
    }

    overdueServices.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
    regularServices.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());

    return [...overdueServices, ...regularServices];
  }, [processedServices, dateFrom, dateTo, searchTerm]);

  return (
    <>
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <div>
            <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2"><Car /> Monitor de Taxis</h1>
            <p className="text-muted-foreground">
              Visualización de todas las prestaciones de taxi.
            </p>
        </div>
         <Button asChild>
            <Link href="/admin/services/new">
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar servicio
            </Link>
          </Button>
      </header>

      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
             <Input 
              type="date" 
              value={dateFrom ? format(dateFrom, 'yyyy-MM-dd') : ''} 
              onChange={(e) => setDateFrom(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)}
            />
            <Input 
              type="date" 
              value={dateTo ? format(dateTo, 'yyyy-MM-dd') : ''} 
              onChange={(e) => setDateTo(e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined)}
            />
            <Input 
              placeholder="Buscar..." 
              value={searchTerm} 
              onChange={(e) => setSearchTerm(e.target.value)} 
              className="lg:col-span-2"
            />
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className='whitespace-nowrap'>Hora</TableHead>
                  <TableHead className='whitespace-nowrap'>Prestación</TableHead>
                  <TableHead className='whitespace-nowrap'>Estado Prestación</TableHead>
                  <TableHead className='whitespace-nowrap'>Cliente</TableHead>
                  <TableHead className='whitespace-nowrap'>Origen</TableHead>
                  <TableHead className='whitespace-nowrap'>Coordinador</TableHead>
                  <TableHead className='whitespace-nowrap'>Móvil / Conductor</TableHead>
                  <TableHead className='whitespace-nowrap'>Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                    Array.from({length: 10}).map((_, i) => (
                        <TableRow key={i}><TableCell colSpan={8}><Skeleton className="h-6 w-full" /></TableCell></TableRow>
                    ))
                ) : filteredAndSortedServices.length > 0 ? (
                    filteredAndSortedServices.map((service) => {
                        return (
                        <TableRow key={service.id}>
                            <TableCell className="whitespace-nowrap">{format(parseISO(service.scheduledStartTime), 'HH:mm', { locale: es })}</TableCell>
                            <TableCell className="whitespace-nowrap">{service.serviceType.name}</TableCell>
                            <TableCell className="whitespace-nowrap">{service.status}</TableCell>
                            <TableCell className="whitespace-nowrap">{service.client.name}</TableCell>
                            <TableCell className="max-w-xs truncate">{service.origin}</TableCell>
                            <TableCell className="whitespace-nowrap">{service.driverName || 'N/A'}</TableCell>
                            <TableCell className="whitespace-nowrap">
                                {service.assignedMovilId ? (
                                    <div>
                                        <span className="font-semibold">{service.assignedMovilPlate}</span>
                                        <p className="text-xs text-muted-foreground uppercase">{service.assignedMovilDriverName}</p>
                                    </div>
                                ) : (
                                    <Badge variant="destructive" className="bg-red-800 hover:bg-red-900">Sin Asignar</Badge>
                                )}
                            </TableCell>
                            <TableCell>
                                <Button variant="outline" size="sm" onClick={() => { setSelectedService(service); setIsAssignMovilDialogOpen(true); }}>
                                    Asignar Móvil
                                </Button>
                            </TableCell>
                        </TableRow>
                        );
                    })
                ) : (
                    <TableRow>
                        <TableCell colSpan={8} className="text-center text-muted-foreground py-10">
                            No se encontraron servicios de taxi para los filtros seleccionados.
                        </TableCell>
                    </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
    <AssignMovilDialog
        isOpen={isAssignMovilDialogOpen}
        setIsOpen={setIsAssignMovilDialogOpen}
        service={selectedService}
        moviles={taxiMoviles ?? []}
    />
    </>
  );
}
