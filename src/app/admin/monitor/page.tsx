'use client';

import React, { useState, useMemo, useEffect } from 'react';
import type { Metadata } from 'next';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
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
} from '@/lib/types';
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
import { DatePicker } from '@/components/ui/date-picker';
import { Skeleton } from '@/components/ui/skeleton';
import {
  FileText,
  MapPin,
  MessageSquare,
  User,
  PlusCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import Link from 'next/link';

// export const metadata: Metadata = {
//   title: 'Monitor | Ruta Segura',
// };

type RawService = Omit<
  Service,
  'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'
> & {
  id: string;
  clientId: string;
  driverId: string;
  vehicleId: string;
  serviceTypeId: string;
};

type FullVehicle = Vehicle & {
  model: VehicleModel & { manufacturer: VehicleManufacturer };
};

type FullService = Service & {
  vehicle: FullVehicle;
};

export default function MonitorPage() {
  const firestore = useFirestore();

  const [dateFrom, setDateFrom] = useState<Date | undefined>(new Date());
  const [dateTo, setDateTo] = useState<Date | undefined>(new Date());
  const [searchTerm, setSearchTerm] = useState('');

  // Data fetching from Firestore
  const servicesQuery = useMemoFirebase(
    () =>
      firestore
        ? query(collection(firestore, 'services'), orderBy('scheduledStartTime'))
        : null,
    [firestore]
  );
  const clientsQuery = useMemoFirebase(
    () => (firestore ? collection(firestore, 'clients') : null),
    [firestore]
  );
  const driversQuery = useMemoFirebase(
    () => (firestore ? collection(firestore, 'drivers') : null),
    [firestore]
  );
  const vehiclesQuery = useMemoFirebase(
    () => (firestore ? collection(firestore, 'vehicles') : null),
    [firestore]
  );
  const modelsQuery = useMemoFirebase(
    () => (firestore ? collection(firestore, 'vehicleModels') : null),
    [firestore]
  );
  const manufacturersQuery = useMemoFirebase(
    () => (firestore ? collection(firestore, 'vehicleManufacturers') : null),
    [firestore]
  );
  const serviceTypesQuery = useMemoFirebase(
    () => (firestore ? collection(firestore, 'serviceTypes') : null),
    [firestore]
  );

  const { data: services, isLoading: isLoadingServices } =
    useCollection<RawService>(servicesQuery);
  const { data: clients, isLoading: isLoadingClients } =
    useCollection<Client>(clientsQuery);
  const { data: drivers, isLoading: isLoadingDrivers } =
    useCollection<Driver>(driversQuery);
  const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<
    Omit<Vehicle, 'model'> & { modelId: string }
  >(vehiclesQuery);
  const { data: models, isLoading: isLoadingModels } = useCollection<
    Omit<VehicleModel, 'manufacturer'> & { manufacturerId: string }
  >(modelsQuery);
  const { data: manufacturers, isLoading: isLoadingManufacturers } =
    useCollection<VehicleManufacturer>(manufacturersQuery);
  const { data: serviceTypes, isLoading: isLoadingServiceTypes } =
    useCollection<ServiceType>(serviceTypesQuery);

  const isLoading =
    isLoadingServices ||
    isLoadingClients ||
    isLoadingDrivers ||
    isLoadingVehicles ||
    isLoadingModels ||
    isLoadingManufacturers ||
    isLoadingServiceTypes;

  // Memoized lookup maps
  const clientMap = useMemo(
    () => new Map(clients?.map((c) => [c.id, c])),
    [clients]
  );
  const driverMap = useMemo(
    () => new Map(drivers?.map((d) => [d.id, d])),
    [drivers]
  );
  const serviceTypeMap = useMemo(
    () => new Map(serviceTypes?.map((st) => [st.id, st])),
    [serviceTypes]
  );
  const modelMap = useMemo(
    () => new Map(models?.map((m) => [m.id, m])),
    [models]
  );
  const manufacturerMap = useMemo(
    () => new Map(manufacturers?.map((m) => [m.id, m])),
    [manufacturers]
  );

  const resolvedVehiclesMap = useMemo(() => {
    const map = new Map<string, FullVehicle>();
    if (vehicles && models && manufacturers) {
      vehicles.forEach((vehicle) => {
        const model = modelMap.get(vehicle.modelId);
        const manufacturer = model
          ? manufacturerMap.get(model.manufacturerId)
          : undefined;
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
  }, [vehicles, models, manufacturers, modelMap, manufacturerMap]);

  const filteredAndSortedServices = useMemo(() => {
    if (!services) return [];

    const start = dateFrom ? startOfDay(dateFrom) : new Date(0);
    const end = dateTo ? endOfDay(dateTo) : new Date();

    return services
      .map((service) => {
        const client = clientMap.get(service.clientId);
        const driver = driverMap.get(service.driverId);
        const vehicle = resolvedVehiclesMap.get(service.vehicleId);
        const serviceType = serviceTypeMap.get(service.serviceTypeId);

        if (client && driver && vehicle && serviceType) {
          return {
            ...service,
            client,
            driver,
            vehicle,
            serviceType,
          } as FullService;
        }
        return null;
      })
      .filter((s): s is FullService => {
        if (!s) return false;
        const serviceDate = parseISO(s.scheduledStartTime);
        return isWithinInterval(serviceDate, { start, end });
      });
  }, [
    services,
    dateFrom,
    dateTo,
    clientMap,
    driverMap,
    resolvedVehiclesMap,
    serviceTypeMap,
  ]);
  
  const groupedServices = useMemo(() => {
    return filteredAndSortedServices.reduce((acc, service) => {
      const dateKey = format(parseISO(service.scheduledStartTime), 'EEEE, dd-MM-yyyy', { locale: es });
      if (!acc[dateKey]) {
        acc[dateKey] = [];
      }
      acc[dateKey].push(service);
      return acc;
    }, {} as Record<string, FullService[]>);
  }, [filteredAndSortedServices]);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Monitor</h1>
        <p className="text-muted-foreground">
          Visualización de las prestaciones del día.
        </p>
      </header>

      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-4 mb-6">
            <DatePicker date={dateFrom} setDate={setDateFrom} />
            <DatePicker date={dateTo} setDate={setDateTo} />
            
            <Select>
              <SelectTrigger><SelectValue placeholder="Prestación..." /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
              </SelectContent>
            </Select>

            <Select>
              <SelectTrigger><SelectValue placeholder="Colaborador..." /></SelectTrigger>
               <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
              </SelectContent>
            </Select>
            <Select>
              <SelectTrigger><SelectValue placeholder="Empresa..." /></SelectTrigger>
               <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
              </SelectContent>
            </Select>
            <Select>
              <SelectTrigger><SelectValue placeholder="Estado..." /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex gap-2">
                <Button variant="outline" className="w-full" onClick={() => {
                    setDateFrom(new Date());
                    setDateTo(new Date());
                }}>Limpiar</Button>
                <Button className="w-full">Filtrar</Button>
            </div>
          </div>
          <div className="flex justify-between items-center mb-4">
            <div className='flex gap-4 items-center'>
                <p className='text-sm text-muted-foreground'>Show <Input className='inline-flex w-16 h-8 mx-1' type='number' defaultValue={100}/> entries</p>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <Input
                  placeholder="Buscar..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-64"
                />
              </div>
              <Button asChild>
                <Link href="/admin/services/new">
                  <PlusCircle />
                  Agregar servicio
                </Link>
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className='whitespace-nowrap'>Hora Pactada</TableHead>
                  <TableHead className='whitespace-nowrap'>Empresa</TableHead>
                  <TableHead className='whitespace-nowrap'>N Servicio Empresa</TableHead>
                  <TableHead className='whitespace-nowrap'>Prestación</TableHead>
                  <TableHead className='whitespace-nowrap'>Estado</TableHead>
                  <TableHead className='whitespace-nowrap'>Cliente</TableHead>
                  <TableHead className='whitespace-nowrap'>Origen</TableHead>
                  <TableHead className='whitespace-nowrap'>Patente</TableHead>
                  <TableHead className='whitespace-nowrap'>Marca</TableHead>
                  <TableHead className='whitespace-nowrap'>Modelo</TableHead>
                  <TableHead className='whitespace-nowrap'>Colaborador</TableHead>
                  <TableHead className='whitespace-nowrap'>Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                    Array.from({length: 10}).map((_, i) => (
                        <TableRow key={i}>
                            <TableCell colSpan={12}><Skeleton className="h-6 w-full" /></TableCell>
                        </TableRow>
                    ))
                ) : (
                    Object.entries(groupedServices).map(([date, servicesInGroup]) => (
                        <React.Fragment key={date}>
                             <TableRow className="bg-muted/50 hover:bg-muted/50">
                                <TableCell colSpan={12} className="font-bold text-muted-foreground">
                                    {date}
                                </TableCell>
                            </TableRow>
                            {servicesInGroup.map((service) => (
                                 <TableRow key={service.id}>
                                    <TableCell>{format(parseISO(service.scheduledStartTime), 'HH:mm', { locale: es })}</TableCell>
                                    <TableCell>{service.client.company || 'N/A'}</TableCell>
                                    <TableCell className="font-mono text-xs">{service.id}</TableCell>
                                    <TableCell>{service.serviceType.name}</TableCell>
                                    <TableCell>{service.status}</TableCell>
                                    <TableCell>{service.client.name}</TableCell>
                                    <TableCell className="max-w-xs truncate">{service.startLocation}</TableCell>
                                    <TableCell>{service.vehicle.plateNumber}</TableCell>
                                    <TableCell>{service.vehicle.model.manufacturer.name}</TableCell>
                                    <TableCell>{service.vehicle.model.name}</TableCell>
                                    <TableCell>{service.driver.name}</TableCell>
                                    <TableCell>
                                    <div className="flex gap-1">
                                        <Button variant="ghost" size="icon" className="h-7 w-7 bg-green-100 text-green-700 hover:bg-green-200 hover:text-green-800"><FileText className="h-4 w-4" /></Button>
                                        <Button variant="ghost" size="icon" className="h-7 w-7 bg-red-100 text-red-700 hover:bg-red-200 hover:text-red-800"><MapPin className="h-4 w-4" /></Button>
                                        <Button variant="ghost" size="icon" className="h-7 w-7 bg-yellow-100 text-yellow-700 hover:bg-yellow-200 hover:text-yellow-800"><MessageSquare className="h-4 w-4" /></Button>
                                        <Button variant="ghost" size="icon" className="h-7 w-7 bg-orange-100 text-orange-700 hover:bg-orange-200 hover:text-orange-800"><User className="h-4 w-4" /></Button>
                                        <Button variant="ghost" size="icon" className="h-7 w-7 bg-blue-100 text-blue-700 hover:bg-blue-200 hover:text-blue-800"><User className="h-4 w-4" /></Button>
                                    </div>
                                    </TableCell>
                                </TableRow>
                            ))
                            }
                        </React.Fragment>
                    ))
                )}
                {!isLoading && filteredAndSortedServices.length === 0 && (
                    <TableRow>
                        <TableCell colSpan={12} className="text-center text-muted-foreground">
                            No se encontraron servicios para las fechas seleccionadas.
                        </TableCell>
                    </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
