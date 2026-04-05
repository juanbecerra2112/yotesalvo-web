'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection } from 'firebase/firestore';
import { startOfMonth, endOfMonth, format } from 'date-fns';
import { es } from 'date-fns/locale';
import * as XLSX from 'xlsx';

import type { Service, Client, ServiceType, Company } from '@/lib/types';

// Components
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Download } from 'lucide-react';
import { Label } from '@/components/ui/label';

// Raw types from firestore
type RawService = Omit<Service, 'id' | 'client' | 'driver' | 'vehicle' | 'serviceType'> & { id: string; clientId: string; driverId: string; vehicleId: string; serviceTypeId: string; };

// Combined type
type FullService = RawService & {
    client: Client;
    serviceType: ServiceType;
};


export default function PreInvoicesPage() {
    const firestore = useFirestore();
    const [isClient, setIsClient] = useState(false);

    // Filters
    const [date, setDate] = useState<Date | undefined>();
    const [companyId, setCompanyId] = useState<string>('all');
    const [serviceTypeId, setServiceTypeId] = useState<string>('all');
    const [minValue, setMinValue] = useState('');
    const [maxValue, setMaxValue] = useState('');
    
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
            .sort((a, b) => new Date(a.scheduledStartTime).getTime() - new Date(b.scheduledStartTime).getTime());

    }, [services, date, companyId, serviceTypeId, minValue, maxValue, clientMap, serviceTypeMap, companyMap]);
    
    const totalAmount = useMemo(() => {
        return filteredServices.reduce((acc, service) => acc + (service.totalPrice || 0), 0);
    }, [filteredServices]);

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
            'Destino': s.destination
        }));

        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Prefactura");
        const monthName = date ? format(date, 'MMMM-yyyy', {locale: es}) : format(new Date(), 'MMMM-yyyy', {locale: es});
        XLSX.writeFile(workbook, `Prefactura_${monthName}.xlsx`);
    };

    return (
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
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Resultados</CardTitle>
              <CardDescription>
                {filteredServices.length} servicio(s) encontrado(s).
                Total: <span className="font-semibold">{totalAmount.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}</span>
              </CardDescription>
            </div>
            <Button onClick={handleExport} disabled={filteredServices.length === 0}>
                <Download className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
          </CardHeader>
          <CardContent>
             <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Fecha</TableHead>
                        <TableHead>Empresa</TableHead>
                        <TableHead>Cliente</TableHead>
                        <TableHead>Prestación</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead className="text-right">Valor</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {isLoading ? (
                        Array.from({length: 5}).map((_, i) => (
                            <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-5 w-full" /></TableCell></TableRow>
                        ))
                    ) : filteredServices.length > 0 ? (
                        filteredServices.map(service => (
                            <TableRow key={service.id}>
                                <TableCell>{format(new Date(service.scheduledStartTime), 'dd MMM yyyy, HH:mm', { locale: es })}</TableCell>
                                <TableCell>{service.client.company || 'N/A'}</TableCell>
                                <TableCell>{service.client.name}</TableCell>
                                <TableCell>{service.serviceType.name}</TableCell>
                                <TableCell>{service.status}</TableCell>
                                <TableCell className="text-right font-mono">
                                    {(service.totalPrice || 0).toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}
                                </TableCell>
                            </TableRow>
                        ))
                    ) : (
                        <TableRow>
                            <TableCell colSpan={6} className="text-center text-muted-foreground py-10">
                                No se encontraron servicios con los filtros seleccionados.
                            </TableCell>
                        </TableRow>
                    )}
                </TableBody>
             </Table>
          </CardContent>
        </Card>
      </div>
    );
}
