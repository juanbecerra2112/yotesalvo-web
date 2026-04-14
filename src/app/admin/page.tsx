'use client';

import { useMemo, useState, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import { format, startOfMonth, endOfMonth, getYear, getMonth, setYear, setMonth, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import type { Service, Driver, Company, ServiceType } from '@/lib/types';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';

const COLORS = ['#1755CC', '#FF8042', '#44CCEB', '#FFBB28', '#0088FE', '#00C49F', '#FF00FF', '#FF5733'];

const formatCurrency = (value: number) => {
    if (typeof value !== 'number' || isNaN(value)) {
        return '$0';
    }
    return value.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' });
};

const CustomTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-background border border-border p-2 rounded-md shadow-lg">
        <p className="font-bold">{`${payload[0].name}`}</p>
        <p className="text-sm">{`Servicios: ${payload[0].value}`}</p>
        <p className="text-sm">{`Valor: ${formatCurrency(payload[0].payload.totalValue)}`}</p>
      </div>
    );
  }
  return null;
};

function DashboardLoader() {
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Panel de Control</h1>
        <p className="text-muted-foreground">Analíticas de rendimiento y participación.</p>
      </header>
       <Card>
        <CardHeader>
          <Skeleton className="h-6 w-32" />
        </CardHeader>
        <CardContent className="flex gap-4">
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-10 w-32" />
        </CardContent>
      </Card>
      <div className="grid gap-6 md:grid-cols-1 lg:grid-cols-3">
        <Card>
            <CardHeader><Skeleton className="h-6 w-40 mb-2" /></CardHeader>
            <CardContent className="flex flex-col items-center gap-4">
                <Skeleton className="h-48 w-48 rounded-full" />
                <Skeleton className="h-32 w-full" />
            </CardContent>
        </Card>
        <Card>
            <CardHeader><Skeleton className="h-6 w-40 mb-2" /></CardHeader>
            <CardContent className="flex flex-col items-center gap-4">
                <Skeleton className="h-48 w-48 rounded-full" />
                <Skeleton className="h-32 w-full" />
            </CardContent>
        </Card>
        <Card>
            <CardHeader><Skeleton className="h-6 w-40 mb-2" /></CardHeader>
            <CardContent className="flex flex-col items-center gap-4">
                <Skeleton className="h-48 w-48 rounded-full" />
                <Skeleton className="h-32 w-full" />
            </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const firestore = useFirestore();
  const [currentDate, setCurrentDate] = useState(new Date());

  const servicesQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'services')) : null, [firestore]);
  const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
  const companiesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'companies') : null, [firestore]);
  
  const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);
  const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);
  const { data: companies, isLoading: isLoadingCompanies } = useCollection<Company>(companiesQuery);

  const isLoading = isLoadingServices || isLoadingDrivers || isLoadingCompanies;

  const monthOptions = Array.from({ length: 12 }, (_, i) => ({
    value: i,
    label: format(setMonth(new Date(), i), 'MMMM', { locale: es }),
  }));

  const yearOptions = Array.from({ length: 5 }, (_, i) => getYear(new Date()) - i);

  const filteredServices = useMemo(() => {
    if (!services) return [];
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(currentDate);
    return services.filter(service => {
        const serviceDate = parseISO(service.scheduledStartTime);
        return serviceDate >= monthStart && serviceDate <= monthEnd;
    });
  }, [services, currentDate]);

  const { driverStats, companyStats, serviceTypeStats } = useMemo(() => {
    const driverStats: { [key: string]: { name: string; count: number; totalValue: number } } = {};
    const companyStats: { [key: string]: { name: string; count: number; totalValue: number } } = {};
    const serviceTypeStats: { [key: string]: { name: string; count: number; totalValue: number } } = {};

    for (const service of filteredServices) {
        // Driver Stats
        const driverName = service.driverName || 'POR ASIGNAR';
        if (!driverStats[driverName]) driverStats[driverName] = { name: driverName, count: 0, totalValue: 0 };
        driverStats[driverName].count++;
        driverStats[driverName].totalValue += service.valorColaborador || 0;

        // Company Stats
        const companyName = service.companyName || 'YOTESALVO.CL';
        if (!companyStats[companyName]) companyStats[companyName] = { name: companyName, count: 0, totalValue: 0 };
        companyStats[companyName].count++;
        companyStats[companyName].totalValue += service.totalPrice || 0;

        // Service Type Stats
        const serviceTypeName = service.serviceTypeName || 'Sin Tipo';
        if (!serviceTypeStats[serviceTypeName]) serviceTypeStats[serviceTypeName] = { name: serviceTypeName, count: 0, totalValue: 0 };
        serviceTypeStats[serviceTypeName].count++;
        serviceTypeStats[serviceTypeName].totalValue += service.totalPrice || 0;
    }

    return { 
        driverStats: Object.values(driverStats).sort((a,b) => b.count - a.count),
        companyStats: Object.values(companyStats).sort((a,b) => b.count - a.count),
        serviceTypeStats: Object.values(serviceTypeStats).sort((a,b) => b.count - a.count),
    };
  }, [filteredServices]);

  const totalDriverValue = useMemo(() => driverStats.reduce((sum, item) => sum + item.totalValue, 0), [driverStats]);
  const totalCompanyValue = useMemo(() => companyStats.reduce((sum, item) => sum + item.totalValue, 0), [companyStats]);
  const totalServiceTypeValue = useMemo(() => serviceTypeStats.reduce((sum, item) => sum + item.totalValue, 0), [serviceTypeStats]);

  const totalDriverServices = useMemo(() => driverStats.reduce((sum, item) => sum + item.count, 0), [driverStats]);
  const totalCompanyServices = useMemo(() => companyStats.reduce((sum, item) => sum + item.count, 0), [companyStats]);
  const totalServiceTypeServices = useMemo(() => serviceTypeStats.reduce((sum, item) => sum + item.count, 0), [serviceTypeStats]);

  if (isLoading) {
    return <DashboardLoader />;
  }

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Panel de Control</h1>
        <p className="text-muted-foreground">Analíticas de rendimiento y participación.</p>
      </header>
      
      <Card>
        <CardHeader><CardTitle>Filtro de Fecha</CardTitle></CardHeader>
        <CardContent className="flex gap-4">
            <Select
                value={String(getMonth(currentDate))}
                onValueChange={(value) => setCurrentDate(setMonth(currentDate, Number(value)))}
            >
                <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                <SelectContent>
                    {monthOptions.map(option => (
                        <SelectItem key={option.value} value={String(option.value)}>{option.label}</SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <Select
                 value={String(getYear(currentDate))}
                 onValueChange={(value) => setCurrentDate(setYear(currentDate, Number(value)))}
            >
                <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                <SelectContent>
                    {yearOptions.map(year => (
                        <SelectItem key={year} value={String(year)}>{year}</SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Driver Stats */}
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Asignación Colaboradores</CardTitle>
            <CardDescription>{format(currentDate, "MMMM yyyy", { locale: es })}</CardDescription>
          </CardHeader>
          <CardContent className="flex-grow flex flex-col">
            <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                    <Pie data={driverStats} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                         {driverStats.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                    <Legend />
                </PieChart>
            </ResponsiveContainer>
             <div className="mt-4 overflow-auto">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Colaborador</TableHead>
                            <TableHead className="text-right">Servicios</TableHead>
                            <TableHead className="text-right">Valor Ganado</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {driverStats.map((item, index) => (
                            <TableRow key={index}>
                                <TableCell className="font-medium">{item.name}</TableCell>
                                <TableCell className="text-right">{item.count}</TableCell>
                                <TableCell className="text-right">{formatCurrency(item.totalValue)}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                    <tfoot className="font-bold">
                        <TableRow>
                            <TableCell>Total</TableCell>
                            <TableCell className="text-right">{totalDriverServices}</TableCell>
                            <TableCell className="text-right">{formatCurrency(totalDriverValue)}</TableCell>
                        </TableRow>
                    </tfoot>
                </Table>
            </div>
          </CardContent>
        </Card>

        {/* Company Stats */}
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Participación Empresas</CardTitle>
            <CardDescription>{format(currentDate, "MMMM yyyy", { locale: es })}</CardDescription>
          </CardHeader>
          <CardContent className="flex-grow flex flex-col">
             <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                    <Pie data={companyStats} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                         {companyStats.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                    <Legend />
                </PieChart>
            </ResponsiveContainer>
             <div className="mt-4 overflow-auto">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Empresa</TableHead>
                            <TableHead className="text-right">Servicios</TableHead>
                            <TableHead className="text-right">Valor Venta</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {companyStats.map((item, index) => (
                            <TableRow key={index}>
                                <TableCell className="font-medium">{item.name}</TableCell>
                                <TableCell className="text-right">{item.count}</TableCell>
                                <TableCell className="text-right">{formatCurrency(item.totalValue)}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                     <tfoot className="font-bold">
                        <TableRow>
                            <TableCell>Total</TableCell>
                            <TableCell className="text-right">{totalCompanyServices}</TableCell>
                            <TableCell className="text-right">{formatCurrency(totalCompanyValue)}</TableCell>
                        </TableRow>
                    </tfoot>
                </Table>
            </div>
          </CardContent>
        </Card>

        {/* Service Type Stats */}
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Participación Servicios</CardTitle>
             <CardDescription>{format(currentDate, "MMMM yyyy", { locale: es })}</CardDescription>
          </CardHeader>
          <CardContent className="flex-grow flex flex-col">
             <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                    <Pie data={serviceTypeStats} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                         {serviceTypeStats.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                    </Pie>
                    <Tooltip content={<CustomTooltip />} />
                    <Legend />
                </PieChart>
            </ResponsiveContainer>
            <div className="mt-4 overflow-auto">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Prestación</TableHead>
                            <TableHead className="text-right">Cantidad</TableHead>
                            <TableHead className="text-right">Valor Venta</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {serviceTypeStats.map((item, index) => (
                            <TableRow key={index}>
                                <TableCell className="font-medium">{item.name}</TableCell>
                                <TableCell className="text-right">{item.count}</TableCell>
                                <TableCell className="text-right">{formatCurrency(item.totalValue)}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                     <tfoot className="font-bold">
                        <TableRow>
                            <TableCell>Total</TableCell>
                            <TableCell className="text-right">{totalServiceTypeServices}</TableCell>
                            <TableCell className="text-right">{formatCurrency(totalServiceTypeValue)}</TableCell>
                        </TableRow>
                    </tfoot>
                </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
