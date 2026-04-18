'use client';

import React, { useMemo, useState } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection } from 'firebase/firestore';
import { 
    startOfMonth, endOfMonth, subYears, getYear, getMonth, setYear, setMonth, 
    format, getDaysInMonth, eachDayOfInterval, parseISO, isWithinInterval 
} from 'date-fns';
import { es } from 'date-fns/locale';
import { 
    LineChart, BarChart, ResponsiveContainer, XAxis, YAxis, CartesianGrid, 
    Tooltip, Legend, Line, Bar 
} from 'recharts';
import { ArrowUp, ArrowDown, TrendingUp, TrendingDown, DollarSign, Wrench, Users, BarChart as BarChartIcon } from 'lucide-react';
import type { Service, ServiceType } from '@/lib/types';
import { cn } from '@/lib/utils';

import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';

// Helper function to format currency
const formatCurrency = (value: number) => {
    if (isNaN(value)) return '$0';
    return value.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' });
};

// Helper function to calculate percentage change
const getPercentageChange = (current: number, previous: number) => {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  return ((current - previous) / previous) * 100;
};

// --- Sub-Components for the Dashboard ---

const KpiCard = ({ title, value, previousValue, formatAsCurrency, icon: Icon }: { title: string, value: number, previousValue: number, formatAsCurrency?: boolean, icon: React.ElementType }) => {
    const change = getPercentageChange(value, previousValue);
    const isPositive = change >= 0;
    const TrendIcon = isPositive ? TrendingUp : TrendingDown;
  
    return (
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">{title}</CardTitle>
          <Icon className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">
            {formatAsCurrency ? formatCurrency(value) : value.toLocaleString('es-CL')}
          </div>
          <p className={cn("text-xs", isPositive ? "text-green-600" : "text-destructive")}>
            <span className="flex items-center gap-1">
              <TrendIcon className="h-4 w-4"/>
              {change.toFixed(1)}% vs año anterior
            </span>
          </p>
        </CardContent>
      </Card>
    );
};

const MainChart = ({ data }: { data: any[] }) => (
    <Card className="col-span-1 lg:col-span-2">
        <CardHeader>
            <CardTitle>Rendimiento Diario</CardTitle>
            <CardDescription>Comparativa de ingresos diarios del mes actual vs el mismo mes del año anterior.</CardDescription>
        </CardHeader>
        <CardContent>
            <ResponsiveContainer width="100%" height={350}>
                <LineChart data={data}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="day" stroke="#888888" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis stroke="#888888" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `$${(value / 1000).toLocaleString('es-CL')}k`} />
                    <Tooltip content={<CustomTooltip formatAsCurrency />} />
                    <Legend />
                    <Line type="monotone" dataKey="current" name="Este Mes" stroke="hsl(var(--primary))" strokeWidth={2} />
                    <Line type="monotone" dataKey="previous" name="Año Anterior" stroke="hsl(var(--muted-foreground))" strokeWidth={2} strokeDasharray="5 5" />
                </LineChart>
            </ResponsiveContainer>
        </CardContent>
    </Card>
);

const ComparisonBars = ({ data }: { data: any[] }) => (
    <Card className="col-span-1 lg:col-span-1">
        <CardHeader>
            <CardTitle>Ingresos por Prestación</CardTitle>
            <CardDescription>Comparativa de ingresos por tipo de servicio.</CardDescription>
        </CardHeader>
        <CardContent>
             <ResponsiveContainer width="100%" height={350}>
                <BarChart data={data} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" stroke="#888888" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `$${(value / 1000)}k`} />
                    <YAxis type="category" width={110} dataKey="name" stroke="#888888" fontSize={12} tickLine={false} axisLine={false} />
                    <Tooltip content={<CustomTooltip formatAsCurrency />} />
                    <Legend />
                    <Bar dataKey="current" name="Este Mes" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
                    <Bar dataKey="previous" name="Año Anterior" fill="hsl(var(--muted))" radius={[0, 4, 4, 0]} />
                </BarChart>
            </ResponsiveContainer>
        </CardContent>
    </Card>
);

const CustomTooltip = ({ active, payload, label, formatAsCurrency }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="rounded-lg border bg-background p-2 shadow-sm">
            <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col space-y-1">
                    <span className="text-[0.70rem] uppercase text-muted-foreground">
                        {payload[0].name === 'current' ? 'Este Mes' : payload[0].name}
                    </span>
                    <span className="font-bold text-primary">
                        {formatAsCurrency ? formatCurrency(payload[0].value) : payload[0].value.toLocaleString('es-CL')}
                    </span>
                </div>
                {payload[1] && (
                    <div className="flex flex-col space-y-1">
                        <span className="text-[0.70rem] uppercase text-muted-foreground">
                            {payload[1].name === 'previous' ? 'Año Anterior' : payload[1].name}
                        </span>
                        <span className="font-bold text-muted-foreground">
                            {formatAsCurrency ? formatCurrency(payload[1].value) : payload[1].value.toLocaleString('es-CL')}
                        </span>
                    </div>
                )}
            </div>
            <p className="text-sm text-muted-foreground mt-2">{label}</p>
        </div>
      );
    }
    return null;
};

// --- Main Page Component ---
export default function DashboardProPage() {
    const firestore = useFirestore();
    const [currentDate, setCurrentDate] = useState(new Date());

    const servicesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'services') : null, [firestore]);
    const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const isLoading = isLoadingServices || isLoadingServiceTypes;

    const monthOptions = Array.from({ length: 12 }, (_, i) => ({ value: i, label: format(setMonth(new Date(), i), 'MMMM', { locale: es }) }));
    const yearOptions = Array.from({ length: 5 }, (_, i) => getYear(new Date()) - i);

    const processPeriodData = (periodServices: Service[]) => {
        const totalRevenue = periodServices.reduce((sum, s) => sum + (s.totalPrice || 0), 0);
        const totalCost = periodServices.reduce((sum, s) => sum + (s.valorColaborador || 0), 0);
        const serviceCount = periodServices.length;
        const avgTicket = serviceCount > 0 ? totalRevenue / serviceCount : 0;
        const profit = totalRevenue - totalCost;

        return { totalRevenue, serviceCount, avgTicket, profit, services: periodServices };
    };

    const { currentPeriodData, previousPeriodData } = useMemo(() => {
        if (!services) return { currentPeriodData: null, previousPeriodData: null };

        const currentStart = startOfMonth(currentDate);
        const currentEnd = endOfMonth(currentDate);
        const previousDate = subYears(currentDate, 1);
        const previousStart = startOfMonth(previousDate);
        const previousEnd = endOfMonth(previousDate);
        
        const currentServices = services.filter(s => {
            const serviceDate = parseISO(s.scheduledStartTime);
            return isWithinInterval(serviceDate, { start: currentStart, end: currentEnd });
        });
        
        const previousServices = services.filter(s => {
            const serviceDate = parseISO(s.scheduledStartTime);
            return isWithinInterval(serviceDate, { start: previousStart, end: previousEnd });
        });

        return {
            currentPeriodData: processPeriodData(currentServices),
            previousPeriodData: processPeriodData(previousServices)
        };
    }, [services, currentDate]);

    const dailyChartData = useMemo(() => {
        if (!currentPeriodData || !previousPeriodData) return [];
        const daysInMonth = eachDayOfInterval({ start: startOfMonth(currentDate), end: endOfMonth(currentDate) });
        
        return daysInMonth.map(day => {
            const dayOfMonth = format(day, 'd');
            const currentDayServices = currentPeriodData.services.filter(s => format(parseISO(s.scheduledStartTime), 'd') === dayOfMonth);
            const prevDayServices = previousPeriodData.services.filter(s => format(parseISO(s.scheduledStartTime), 'd') === dayOfMonth);
            return {
                day: dayOfMonth,
                current: currentDayServices.reduce((sum, s) => sum + (s.totalPrice || 0), 0),
                previous: prevDayServices.reduce((sum, s) => sum + (s.totalPrice || 0), 0),
            };
        });
    }, [currentDate, currentPeriodData, previousPeriodData]);

    const serviceTypeChartData = useMemo(() => {
        if (!serviceTypes || !currentPeriodData || !previousPeriodData) return [];
        return serviceTypes.map(st => {
            const currentRevenue = currentPeriodData.services
                .filter(s => s.serviceTypeId === st.id)
                .reduce((sum, s) => sum + (s.totalPrice || 0), 0);
            const previousRevenue = previousPeriodData.services
                .filter(s => s.serviceTypeId === st.id)
                .reduce((sum, s) => sum + (s.totalPrice || 0), 0);
            
            if (currentRevenue === 0 && previousRevenue === 0) return null;

            return { name: st.name, current: currentRevenue, previous: previousRevenue };
        }).filter(Boolean).sort((a,b) => (b!.current + b!.previous) - (a!.current + a!.previous));
    }, [serviceTypes, currentPeriodData, previousPeriodData]);

    if (isLoading) {
        return (
            <div className="space-y-6">
                <Skeleton className="h-10 w-64" />
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4"><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6"><Skeleton className="lg:col-span-2 h-96" /><Skeleton className="h-96" /></div>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-6">
            <header>
                <h1 className="text-3xl font-bold tracking-tight">Dashboard PRO</h1>
                <p className="text-muted-foreground">Análisis de rendimiento histórico y comparativas.</p>
            </header>

            <Card>
                <CardHeader><CardTitle>Filtro de Fecha</CardTitle></CardHeader>
                <CardContent className="flex gap-4">
                    <Select value={String(getMonth(currentDate))} onValueChange={(v) => setCurrentDate(setMonth(currentDate, Number(v)))}>
                        <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                        <SelectContent>{monthOptions.map(o => <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>)}</SelectContent>
                    </Select>
                    <Select value={String(getYear(currentDate))} onValueChange={(v) => setCurrentDate(setYear(currentDate, Number(v)))}>
                        <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                        <SelectContent>{yearOptions.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
                    </Select>
                </CardContent>
            </Card>
            
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <KpiCard title="Ingresos Totales" value={currentPeriodData?.totalRevenue || 0} previousValue={previousPeriodData?.totalRevenue || 0} icon={DollarSign} formatAsCurrency />
                <KpiCard title="Servicios Totales" value={currentPeriodData?.serviceCount || 0} previousValue={previousPeriodData?.serviceCount || 0} icon={Wrench} />
                <KpiCard title="Ticket Promedio" value={currentPeriodData?.avgTicket || 0} previousValue={previousPeriodData?.avgTicket || 0} icon={Users} formatAsCurrency />
                <KpiCard title="Beneficio Neto" value={currentPeriodData?.profit || 0} previousValue={previousPeriodData?.profit || 0} icon={BarChartIcon} formatAsCurrency />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <MainChart data={dailyChartData} />
                <ComparisonBars data={serviceTypeChartData} />
            </div>
        </div>
    );
}