
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, doc, updateDoc, where } from 'firebase/firestore';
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
  Driver,
  ServiceType,
  ServiceStatus,
  TaxiMovil,
} from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription as DialogDescriptionComponent,
  DialogFooter,
  DialogClose
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  AlertTriangle,
  Loader2,
  CarTaxiFront,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Combobox } from '@/components/ui/combobox';
import { Badge } from '@/components/ui/badge';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";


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
};

// Simplified version for this component's needs
type FullService = RawService;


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
    
    const movilOptions = useMemo(() => moviles.filter(m => m.activo).map(m => ({ value: m.id, label: `${m.nombreMovil} (${m.patente})` })), [moviles]);

    const handleSave = async () => {
        if (!service || !firestore || !selectedMovilId) return;
        
        setIsSubmitting(true);
        try {
            const serviceRef = doc(firestore, 'services', service.id);
            const dataToUpdate: any = { 
                assignedMovilId: selectedMovilId,
            };

            // If the service was unassigned, also set movilStatus to PENDIENTE
            if (!service.assignedMovilId) {
                dataToUpdate.movilStatus = 'PENDIENTE';
            }

            await updateDoc(serviceRef, dataToUpdate);

            toast({ title: "Móvil Asignado", description: "El servicio ha sido asignado al móvil." });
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
                    <DialogDescriptionComponent>
                        Servicio: {service.serviceTypeName} para {service.clientName}
                    </DialogDescriptionComponent>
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

export default function CoordinatorDashboard({ coordinatorId }: { coordinatorId: string }) {
  const firestore = useFirestore();
  const [dateFrom, setDateFrom] = useState<Date | undefined>();
  const [dateTo, setDateTo] = useState<Date | undefined>();
  const [searchTerm, setSearchTerm] = useState('');
  const [isAssignMovilDialogOpen, setIsAssignMovilDialogOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<FullService | null>(null);

  const movilesQuery = useMemoFirebase(() => (firestore && coordinatorId) ? query(collection(firestore, 'taxi_moviles'), where('coordinatorUid', '==', coordinatorId)) : null, [firestore, coordinatorId]);
  const { data: moviles, isLoading: isLoadingMoviles } = useCollection<TaxiMovil>(movilesQuery);
  const movilMap = useMemo(() => new Map(moviles?.map(m => [m.id, m.nombreMovil])), [moviles]);

  const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
  const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

  const taxiServiceTypeIds = useMemo(() => {
    if (!serviceTypes) return null;
    const taxiServiceNames = ['TAXI SOS IDA', 'TAXI SOS VUELTA', 'TAXI AEROPUERTO IDA', 'TAXI AEROPUERTO VUELTA', 'TAXI GRUA', 'SERVICIO YOTESALVO'];
    return serviceTypes.filter(st => st.name && taxiServiceNames.includes(st.name.toUpperCase())).map(st => st.id);
  }, [serviceTypes]);

  const servicesQuery = useMemoFirebase(() => {
    if (!firestore || !coordinatorId || !taxiServiceTypeIds || taxiServiceTypeIds.length === 0) return null;
    return query(collection(firestore, 'services'), where('driverId', '==', coordinatorId), where('serviceTypeId', 'in', taxiServiceTypeIds));
  }, [firestore, coordinatorId, taxiServiceTypeIds]);
  
  const { data: rawServices, isLoading: isLoadingServices } = useCollection<RawService>(servicesQuery);

  const processedServices = useMemo(() => {
    if (!rawServices) return [];
    return rawServices as FullService[];
  }, [rawServices]);
  

  const filteredAndSortedServices = useMemo(() => {
    if (!processedServices) return [];

    const now = new Date();
    const today = startOfDay(now);
    const terminalStatuses: ServiceStatus[] = ['FINALIZADO', 'CERRADO', 'ANULADO', 'FALLIDO'];

    const filteredList = processedServices.filter(service => {
        if (dateFrom) {
            const serviceDate = parseISO(service.scheduledStartTime);
            if (isNaN(serviceDate.getTime())) return false;
            const filterStart = startOfDay(dateFrom);
            const filterEnd = dateTo ? endOfDay(dateTo) : new Date(8640000000000000);
            if (!isWithinInterval(serviceDate, { start: filterStart, end: filterEnd })) {
                return false;
            }
        }

        if (searchTerm) {
             const lowerSearchTerm = searchTerm.toLowerCase();
             const searchableText = [
                service.clientName,
                service.prestacionIdentifier,
                service.origin,
                service.destination,
                movilMap.get(service.assignedMovilId || '')
             ].filter(Boolean).join(' ').toLowerCase();
             if(!searchableText.includes(lowerSearchTerm)) return false;
        }
        return true;
    });

    const servicesToShow = (dateFrom || dateTo)
      ? filteredList
      : filteredList.filter(service => !terminalStatuses.includes(service.status));
      
    const overdueServices: FullService[] = [];
    const regularServices: FullService[] = [];
    for (const service of servicesToShow) {
      const serviceDate = parseISO(service.scheduledStartTime);
      const isOverdue = serviceDate < today && !terminalStatuses.includes(service.status);
      if (isOverdue) overdueServices.push(service);
      else regularServices.push(service);
    }
    overdueServices.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
    regularServices.sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
    return [...overdueServices, ...regularServices];
  }, [processedServices, dateFrom, dateTo, searchTerm, movilMap]);

  const servicesByDay = useMemo(() => {
    const grouped = new Map<string, FullService[]>();
    filteredAndSortedServices.forEach(service => {
        const dayKey = format(parseISO(service.scheduledStartTime), 'yyyy-MM-dd');
        if (!grouped.has(dayKey)) grouped.set(dayKey, []);
        grouped.get(dayKey)!.push(service);
    });
    return Array.from(grouped.entries());
  }, [filteredAndSortedServices]);

  const isLoading = isLoadingServices || isLoadingMoviles || isLoadingServiceTypes;

  return (
    <>
      <div className="space-y-6">
        <Card>
            <CardHeader><CardTitle>Filtros</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <DatePicker date={dateFrom} setDate={setDateFrom} />
                <DatePicker date={dateTo} setDate={setDateTo} />
                <Input placeholder="Buscar..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
            </CardContent>
        </Card>
        {isLoading ? <Skeleton className="h-96 w-full" /> : 
        servicesByDay.length > 0 ? (
            servicesByDay.map(([day, servicesInDay]) => (
                <Accordion type="single" collapsible defaultValue="item-1" key={day}>
                    <AccordionItem value="item-1">
                        <AccordionTrigger className="font-semibold text-lg text-foreground capitalize p-2">
                             {format(parseISO(day), "EEEE, d 'de' MMMM", { locale: es })}
                        </AccordionTrigger>
                         <AccordionContent>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
                                {servicesInDay.map(service => (
                                  <Card key={service.id}>
                                    <CardHeader>
                                        <div className="flex justify-between items-start">
                                            <CardTitle className="text-base">{service.serviceTypeName}</CardTitle>
                                            <Badge>{service.status}</Badge>
                                        </div>
                                        <CardDescription>{service.clientName}</CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-2 text-sm">
                                      <p><span className="font-semibold">Origen:</span> {service.origin}</p>
                                      <p><span className="font-semibold">Destino:</span> {service.destination}</p>
                                      <p className="pt-2"><span className="font-semibold">Móvil Asignado:</span> {service.assignedMovilId ? movilMap.get(service.assignedMovilId) : 'Sin Asignar'}</p>
                                    </CardContent>
                                    <CardFooter>
                                       <Button size="sm" className="w-full" onClick={() => { setSelectedService(service); setIsAssignMovilDialogOpen(true); }}>
                                            <CarTaxiFront className="mr-2 h-4 w-4" />
                                            {service.assignedMovilId ? 'Re-Asignar Móvil' : 'Asignar Móvil'}
                                        </Button>
                                    </CardFooter>
                                  </Card>
                                ))}
                            </div>
                        </AccordionContent>
                    </AccordionItem>
                </Accordion>
            ))
        ) : <p className="text-center text-muted-foreground py-10">No hay servicios para mostrar.</p>
        }
      </div>
       <AssignMovilDialog
            isOpen={isAssignMovilDialogOpen}
            setIsOpen={setIsAssignMovilDialogOpen}
            service={selectedService}
            moviles={moviles ?? []}
        />
    </>
  )
}

    