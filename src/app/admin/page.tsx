'use client';

import React, { useMemo, useState } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, doc } from 'firebase/firestore';
import { 
    startOfMonth, endOfMonth, subYears, getYear, getMonth, setYear, setMonth, 
    format, eachDayOfInterval, parseISO, isWithinInterval 
} from 'date-fns';
import { es } from 'date-fns/locale';
import { 
    LineChart, BarChart, ResponsiveContainer, XAxis, YAxis, CartesianGrid, 
    Tooltip, Legend, Line, Bar 
} from 'recharts';
import { TrendingUp, TrendingDown, DollarSign, Wrench, Users, BarChart as BarChartIcon, Filter, Trophy } from 'lucide-react';
import type { Service, ServiceType, Driver, ServiceStatus, Company } from '@/lib/types';
import { cn } from '@/lib/utils';

import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';

// Helper function to format currency
const formatCurrency = (value: number) => {
    if (isNaN(value)) return '$0';
    return Math.round(value).toLocaleString('es-CL', { style: 'currency', currency: 'CLP' });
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
          <p className={cn("text-xs flex items-center gap-1 mt-1", isPositive ? "text-green-600" : "text-destructive")}>
              <TrendIcon className="h-3 w-3"/>
              {change.toFixed(1)}% vs año ant.
          </p>
        </CardContent>
      </Card>
    );
};

const CustomTooltip = ({ active, payload, label, formatAsCurrency }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="rounded-lg border bg-background p-3 shadow-md">
            <p className="text-sm font-bold mb-2 border-b pb-1">{label}</p>
            <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-4">
                    <span className="text-[0.70rem] uppercase text-primary font-bold">Este Mes:</span>
                    <span className="font-bold text-sm">
                        {formatAsCurrency ? formatCurrency(payload[0].value) : payload[0].value.toLocaleString('es-CL')}
                    </span>
                </div>
                {payload[1] && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="text-[0.70rem] uppercase text-muted-foreground">Año Anterior:</span>
                        <span className="font-medium text-sm text-muted-foreground">
                            {formatAsCurrency ? formatCurrency(payload[1].value) : payload[1].value.toLocaleString('es-CL')}
                        </span>
                    </div>
                )}
            </div>
        </div>
      );
    }
    return null;
};

// --- Main Page Component ---
export default function DashboardPage() {
    const firestore = useFirestore();
    
    // 1. States for Global Filters
    const [currentDate, setCurrentDate] = useState(new Date());
    const [filterCollabType, setFilterCollaboratorType] = useState('all'); // all, taxis, conductores
    const [filterStatus, setFilterStatus] = useState('completed'); // all, completed, cancelled

    // 2. Data Fetching
    const servicesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'services') : null, [firestore]);
    const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const companiesQuery = useMemoFirebase(() => (firestore) ? collection(firestore, 'companies') : null, [firestore]);
    const { data: companies } = useCollection<Company>(companiesQuery);

    const isLoading = isLoadingServices || isLoadingServiceTypes || isLoadingDrivers;

    const monthOptions = Array.from({ length: 12 }, (_, i) => ({ value: i, label: format(setMonth(new Date(), i), 'MMMM', { locale: es }) }));
    const yearOptions = Array.from({ length: 5 }, (_, i) => getYear(new Date()) - i);

    // 3. Logic for Business Model Classification
    const isTaxiService = (service: Service) => {
        const taxiKeywords = ['TAXI', 'YOTESALVO', 'AUXILIA'];
        const name = (service.serviceTypeName || '').toUpperCase();
        return taxiKeywords.some(kw => name.includes(kw)) || !!service.assignedMovilId;
    };

    // 4. MAIN DATA FILTERING ENGINE (The "BI" Core)
    const { currentPeriodData, previousPeriodData, topCollaborators } = useMemo(() => {
        if (!services) return { currentPeriodData: null, previousPeriodData: null, topCollaborators: [] };

        const currentStart = startOfMonth(currentDate);
        const currentEnd = endOfMonth(currentDate);
        const previousDate = subYears(currentDate, 1);
        const previousStart = startOfMonth(previousDate);
        const previousEnd = endOfMonth(previousDate);

        const terminalCompleted: ServiceStatus[] = ['FINALIZADO', 'CERRADO'];
        const terminalCancelled: ServiceStatus[] = ['ANULADO', 'FALLIDO'];

        const applyFilters = (s: Service) => {
            // Filter by Collaborator Type
            if (filterCollabType === 'taxis' && !isTaxiService(s)) return false;
            if (filterCollabType === 'conductores' && isTaxiService(s)) return false;

            // Filter by Status
            if (filterStatus === 'completed' && !terminalCompleted.includes(s.status)) return false;
            if (filterStatus === 'cancelled' && !terminalCancelled.includes(s.status)) return false;

            return true;
        };

        const processStats = (periodServices: Service[]) => {
            const filtered = periodServices.filter(applyFilters);
            const totalRevenue = filtered.reduce((sum, s) => sum + (s.totalPrice || 0), 0);
            const totalCost = filtered.reduce((sum, s) => sum + (s.valorColaborador || 0), 0);
            const serviceCount = filtered.length;
            const avgTicket = serviceCount > 0 ? totalRevenue / serviceCount : 0;
            const profit = totalRevenue - totalCost;

            return { totalRevenue, serviceCount, avgTicket, profit, services: filtered };
        };

        const currentServicesRaw = services.filter(s => {
            const serviceDate = parseISO(s.scheduledStartTime);
            return isWithinInterval(serviceDate, { start: currentStart, end: currentEnd });
        });
        
        const previousServicesRaw = services.filter(s => {
            const serviceDate = parseISO(s.scheduledStartTime);
            return isWithinInterval(serviceDate, { start: previousStart, end: previousEnd });
        });

        const currentProcessed = processStats(currentServicesRaw);

        // Calculate Ranking (Top 10)
        const revenueByDriver: Record<string, { name: string, amount: number, count: number }> = {};
        currentProcessed.services.forEach(s => {
            const id = s.driverId || 'unassigned';
            const name = s.driverName || 'Sin Asignar';
            if (!revenueByDriver[id]) revenueByDriver[id] = { name, amount: 0, count: 0 };
            revenueByDriver[id].amount += (s.totalPrice || 0);
            revenueByDriver[id].count += 1;
        });

        const ranking = Object.values(revenueByDriver)
            .filter(d => d.amount > 0)
            .sort((a, b) => b.amount - a.amount)
            .slice(0, 10);

        return {
            currentPeriodData: currentProcessed,
            previousPeriodData: processStats(previousServicesRaw),
            topCollaborators: ranking
        };
    }, [services, currentDate, filterCollabType, filterStatus]);

    // Chart Data calculations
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
        }).filter(Boolean).sort((a,b) => (b!.current + b!.previous) - (a!.current + a!.previous)).slice(0, 8);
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
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Dashboard Dinámico</h1>
                    <p className="text-muted-foreground text-sm">Inteligencia de negocios y análisis financiero operativo.</p>
                </div>
                <div className="flex items-center gap-2">
                     <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 px-3 py-1">
                        <Filter className="h-3 w-3 mr-2" />
                        BI Engine Activo
                    </Badge>
                </div>
            </header>

            {/* --- FILTROS GLOBALES --- */}
            <Card className="border-primary/20 shadow-sm">
                <CardHeader className="pb-3 bg-muted/20">
                    <CardTitle className="text-sm font-bold flex items-center gap-2">
                        <Filter className="h-4 w-4" /> Filtros de Análisis
                    </CardTitle>
                </CardHeader>
                <CardContent className="pt-4 flex flex-wrap gap-4">
                    <div className="flex flex-col gap-1.5">
                        <Label className="text-[10px] uppercase text-muted-foreground font-bold ml-1">Mes</Label>
                        <Select value={String(getMonth(currentDate))} onValueChange={(v) => setCurrentDate(setMonth(currentDate, Number(v)))}>
                            <SelectTrigger className="w-40 h-9"><SelectValue /></SelectTrigger>
                            <SelectContent>{monthOptions.map(o => <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label className="text-[10px] uppercase text-muted-foreground font-bold ml-1">Año</Label>
                        <Select value={String(getYear(currentDate))} onValueChange={(v) => setCurrentDate(setYear(currentDate, Number(v)))}>
                            <SelectTrigger className="w-28 h-9"><SelectValue /></SelectTrigger>
                            <SelectContent>{yearOptions.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>

                    <Separator orientation="vertical" className="h-10 mx-2 hidden lg:block" />

                    <div className="flex flex-col gap-1.5">
                        <Label className="text-[10px] uppercase text-muted-foreground font-bold ml-1">Tipo de Colaborador</Label>
                        <Select value={filterCollabType} onValueChange={setFilterCollaboratorType}>
                            <SelectTrigger className="w-44 h-9 font-semibold"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todos los modelos</SelectItem>
                                <SelectItem value="taxis">Solo Taxis / Móviles</SelectItem>
                                <SelectItem value="conductores">Solo Conductores</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label className="text-[10px] uppercase text-muted-foreground font-bold ml-1">Estado de Servicio</Label>
                        <Select value={filterStatus} onValueChange={setFilterStatus}>
                            <SelectTrigger className="w-44 h-9"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todos los estados</SelectItem>
                                <SelectItem value="completed">Solo Completados</SelectItem>
                                <SelectItem value="cancelled">Solo Anulados/Fallidos</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </CardContent>
            </Card>
            
            {/* --- KPIs --- */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <KpiCard title="Ingresos Netos" value={currentPeriodData?.totalRevenue || 0} previousValue={previousPeriodData?.totalRevenue || 0} icon={DollarSign} formatAsCurrency />
                <KpiCard title="Volumen de Servicios" value={currentPeriodData?.serviceCount || 0} previousValue={previousPeriodData?.serviceCount || 0} icon={Wrench} />
                <KpiCard title="Ticket Promedio" value={currentPeriodData?.avgTicket || 0} previousValue={previousPeriodData?.avgTicket || 0} icon={Users} formatAsCurrency />
                <KpiCard title="Utilidad Estimada" value={currentPeriodData?.profit || 0} previousValue={previousPeriodData?.profit || 0} icon={BarChartIcon} formatAsCurrency />
            </div>

            {/* --- CHARTS ROW 1 --- */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="col-span-1 lg:col-span-2">
                    <CardHeader>
                        <CardTitle className="text-lg">Rendimiento Diario</CardTitle>
                        <CardDescription>Comparativa de facturación día a día vs año anterior.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <ResponsiveContainer width="100%" height={350}>
                            <LineChart data={dailyChartData}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                <XAxis dataKey="day" stroke="#888888" fontSize={10} tickLine={false} axisLine={false} />
                                <YAxis stroke="#888888" fontSize={10} tickLine={false} axisLine={false} tickFormatter={(value) => `$${(value / 1000).toLocaleString('es-CL')}k`} />
                                <Tooltip content={<CustomTooltip formatAsCurrency />} />
                                <Legend iconType="circle" />
                                <Line type="monotone" dataKey="current" name="Este Mes" stroke="hsl(var(--primary))" strokeWidth={3} dot={false} activeDot={{ r: 6 }} />
                                <Line type="monotone" dataKey="previous" name="Año Anterior" stroke="#cbd5e1" strokeWidth={2} strokeDasharray="5 5" dot={false} />
                            </LineChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg flex items-center gap-2">
                            <Trophy className="h-5 w-5 text-yellow-500" />
                            Ranking Colaboradores
                        </CardTitle>
                        <CardDescription>Top 10 por ingresos generados.</CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="px-6 space-y-4">
                            {topCollaborators.length > 0 ? (
                                <div className="space-y-4 pt-2">
                                    {topCollaborators.map((driver, index) => (
                                        <div key={index} className="flex items-center justify-between group">
                                            <div className="flex items-center gap-3">
                                                <div className={cn(
                                                    "w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold",
                                                    index === 0 ? "bg-yellow-100 text-yellow-700" : 
                                                    index === 1 ? "bg-slate-200 text-slate-700" : 
                                                    index === 2 ? "bg-orange-100 text-orange-700" : "bg-muted text-muted-foreground"
                                                )}>
                                                    {index + 1}
                                                </div>
                                                <div className="flex flex-col">
                                                    <span className="text-xs font-bold uppercase truncate max-w-[120px]">{driver.name}</span>
                                                    <span className="text-[10px] text-muted-foreground">{driver.count} serv.</span>
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <p className="text-xs font-bold text-primary">{formatCurrency(driver.amount)}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="py-12 text-center text-muted-foreground text-sm italic">
                                    No hay datos para este segmento.
                                </div>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* --- CHARTS ROW 2 --- */}
            <div className="grid grid-cols-1 lg:grid-cols-1 gap-6">
                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg">Distribución por Prestación</CardTitle>
                        <CardDescription>Ingresos segmentados por tipo de servicio solicitado.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <ResponsiveContainer width="100%" height={300}>
                            <BarChart data={serviceTypeChartData} layout="vertical" margin={{ left: 20 }}>
                                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                                <XAxis type="number" stroke="#888888" fontSize={10} tickLine={false} axisLine={false} tickFormatter={(value) => `$${(value / 1000)}k`} />
                                <YAxis type="category" width={140} dataKey="name" stroke="#888888" fontSize={9} tickLine={false} axisLine={false} />
                                <Tooltip content={<CustomTooltip formatAsCurrency />} />
                                <Legend iconType="rect" />
                                <Bar dataKey="current" name="Este Mes" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} barSize={20} />
                                <Bar dataKey="previous" name="Año Anterior" fill="#e2e8f0" radius={[0, 4, 4, 0]} barSize={20} />
                            </BarChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}

const Label = ({ children, className }: { children: React.ReactNode, className?: string }) => (
    <span className={cn("text-sm font-medium leading-none", className)}>
        {children}
    </span>
);
