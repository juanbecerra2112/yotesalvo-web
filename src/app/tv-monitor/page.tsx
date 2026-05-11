'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useFirestore } from '@/firebase';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { subHours, format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, Clock, Car, MapPin, Flag, User, AlertTriangle, CloudSun } from 'lucide-react';
import type { Service } from '@/lib/types';

/**
 * TV Monitor Page - Diseño Corporativo Adaptable
 */
function MonitorContent() {
  const firestore = useFirestore();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');

  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [referenceTime, setReferenceTime] = useState<Date | null>(null);
  const [currentTime, setCurrentTime] = useState<Date | null>(null);

  const isAuthorized = token === 'yotesalvo_monitor_2026';

  useEffect(() => {
    if (!isAuthorized) return;

    const now = new Date();
    setReferenceTime(now);
    setCurrentTime(now);

    const queryRefreshTimer = setInterval(() => setReferenceTime(new Date()), 300000);
    const clockTimer = setInterval(() => setCurrentTime(new Date()), 1000);

    return () => {
      clearInterval(queryRefreshTimer);
      clearInterval(clockTimer);
    };
  }, [isAuthorized]);

  useEffect(() => {
    if (!firestore || !isAuthorized || !referenceTime) return;

    const cutoffDate = subHours(referenceTime, 2).toISOString();
    
    const q = query(
      collection(firestore, 'services'),
      where('scheduledStartTime', '>=', cutoffDate),
      orderBy('scheduledStartTime', 'asc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Service));
      setServices(data);
      setLoading(false);
    }, (error) => {
      console.error("Error en monitor:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [firestore, isAuthorized, referenceTime]);

  // FILTRADO ESTRICTO Y CORREGIDO
  const columns = useMemo(() => {
    const categories = { porIniciar: [] as Service[], enRuta: [] as Service[], finalizados: [] as Service[] };

    services.forEach(s => {
      const typeName = (s.serviceTypeName || '').toLowerCase();
      const status = (s.status || '').toUpperCase();

      // 1. Exclusiones Absolutas
      if (status === 'ANULADO') return;
      if (typeName.includes('lavado') || typeName.includes('taxi')) return;

      // 2. Inclusiones Permitidas (Atrapa con o sin paréntesis)
      const isAllowed = typeName.includes('aeropuerto') || 
                        typeName.includes('revision') || 
                        typeName.includes('revisión') || 
                        typeName.includes('mantencion') || 
                        typeName.includes('mantención');
      
      if (!isAllowed) return;

      // 3. Mapeo a Columnas
      if (['POR ASIGNAR', 'ASIGNADO', 'SOLICITADO'].includes(status)) {
        categories.porIniciar.push(s);
      } else if (['EN CURSO'].includes(status)) {
        categories.enRuta.push(s);
      } else if (['FINALIZADO', 'CERRADO', 'PENDIENTE REVISION'].includes(status)) {
        categories.finalizados.push(s);
      }
    });

    return categories;
  }, [services]);

  if (!isAuthorized) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-slate-100 text-slate-800 p-10">
        <div className="text-center space-y-4">
          <AlertTriangle className="h-20 w-20 text-red-600 mx-auto" />
          <h1 className="text-4xl font-bold">ACCESO DENEGADO</h1>
          <p className="text-xl">Requiere token de autorización para la sala de descanso.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen w-full bg-slate-100 text-slate-800 overflow-hidden">
      {/* HEADER CORPORATIVO YOTESALVO */}
      <header className="flex items-center justify-between px-6 py-4 2xl:py-5 bg-[#0f172a] text-white shadow-lg z-10">
        <div className="flex items-center gap-6 2xl:gap-8">
          <div className="bg-white text-[#0f172a] px-4 py-1.5 2xl:px-6 2xl:py-2 rounded-xl text-2xl 2xl:text-3xl font-black tracking-tight shadow-sm">
            YOTESALVO
          </div>
          <div className="h-8 2xl:h-10 w-px bg-white/20"></div>
          <div className="flex items-center gap-2 2xl:gap-3 text-lg 2xl:text-xl font-medium text-slate-200">
            <CloudSun className="h-6 w-6 2xl:h-8 2xl:w-8 text-yellow-400" />
            <span>Santiago</span>
          </div>
        </div>
        
        <div className="flex items-center gap-4 2xl:gap-6">
          <Badge className="text-sm 2xl:text-xl py-1 px-3 2xl:px-4 bg-green-500/20 text-green-400 border border-green-500/50 animate-pulse">
            LIVE KIOSK
          </Badge>
          <div className="text-right">
            <p className="text-3xl 2xl:text-5xl font-mono font-black tracking-wider leading-none">
              {currentTime ? format(currentTime, 'HH:mm:ss') : '--:--:--'}
            </p>
            <p className="text-sm 2xl:text-lg text-slate-400 uppercase tracking-widest font-semibold mt-1">
              {currentTime ? format(currentTime, "EEEE d 'de' MMMM", { locale: es }) : 'Cargando...'}
            </p>
          </div>
        </div>
      </header>

      {/* ÁREA DE COLUMNAS */}
      <main className="flex-1 flex overflow-hidden p-4 2xl:p-6 gap-4 2xl:gap-6 bg-slate-100">
        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="h-16 w-16 animate-spin text-blue-600" />
          </div>
        ) : (
          <>
            {/* COLUMNA 1: POR INICIAR */}
            <section className="flex-1 flex flex-col bg-slate-200/50 rounded-2xl border border-slate-300 shadow-inner overflow-hidden">
              <div className="p-3 2xl:p-5 bg-amber-100 border-b-4 border-amber-400">
                <h2 className="text-xl 2xl:text-3xl font-black text-amber-800 uppercase flex items-center justify-between">
                  Por Iniciar
                  <span className="bg-amber-400 text-amber-900 rounded-full h-8 w-8 2xl:h-10 2xl:w-10 flex items-center justify-center text-lg 2xl:text-xl">{columns.porIniciar.length}</span>
                </h2>
              </div>
              <div className="flex-1 overflow-y-auto p-3 2xl:p-4 space-y-3 2xl:space-y-4 custom-scrollbar">
                {columns.porIniciar.map(s => <MonitorCard key={s.id} service={s} variant="warning" />)}
              </div>
            </section>

            {/* COLUMNA 2: EN EJECUCIÓN */}
            <section className="flex-1 flex flex-col bg-slate-200/50 rounded-2xl border border-slate-300 shadow-inner overflow-hidden">
              <div className="p-3 2xl:p-5 bg-blue-100 border-b-4 border-blue-500">
                <h2 className="text-xl 2xl:text-3xl font-black text-blue-800 uppercase flex items-center justify-between">
                  En Ejecución
                  <span className="bg-blue-600 text-white rounded-full h-8 w-8 2xl:h-10 2xl:w-10 flex items-center justify-center text-lg 2xl:text-xl">{columns.enRuta.length}</span>
                </h2>
              </div>
              <div className="flex-1 overflow-y-auto p-3 2xl:p-4 space-y-3 2xl:space-y-4 custom-scrollbar">
                {columns.enRuta.map(s => <MonitorCard key={s.id} service={s} variant="info" />)}
              </div>
            </section>

            {/* COLUMNA 3: FINALIZADOS */}
            <section className="flex-1 flex flex-col bg-slate-200/50 rounded-2xl border border-slate-300 shadow-inner overflow-hidden">
              <div className="p-3 2xl:p-5 bg-emerald-100 border-b-4 border-emerald-500">
                <h2 className="text-xl 2xl:text-3xl font-black text-emerald-800 uppercase flex items-center justify-between">
                  Finalizados
                  <span className="bg-emerald-600 text-white rounded-full h-8 w-8 2xl:h-10 2xl:w-10 flex items-center justify-center text-lg 2xl:text-xl">{columns.finalizados.length}</span>
                </h2>
              </div>
              <div className="flex-1 overflow-y-auto p-3 2xl:p-4 space-y-3 2xl:space-y-4 custom-scrollbar">
                {columns.finalizados.map(s => <MonitorCard key={s.id} service={s} variant="success" />)}
              </div>
            </section>
          </>
        )}
      </main>

      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar { width: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: rgba(0,0,0,0.05); border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.2); border-radius: 10px; }
      `}</style>
    </div>
  );
}

/**
 * Tarjeta de servicio adaptable: Usa clases md: y 2xl: para escalar texto e iconos
 */
function MonitorCard({ service, variant }: { service: Service, variant: 'warning' | 'info' | 'success' }) {
  const startTime = service.scheduledStartTime ? parseISO(service.scheduledStartTime) : new Date();
  
  const cardStyles = {
    warning: 'border-l-amber-400 bg-white text-slate-800',
    info: 'border-l-blue-500 bg-white text-slate-800',
    success: 'border-l-emerald-500 bg-slate-50 text-slate-500 opacity-95'
  };

  const timeColor = {
    warning: 'text-amber-600',
    info: 'text-blue-600',
    success: 'text-emerald-600'
  };

  return (
    <Card className={cn(
      "border-y-0 border-r-0 border-l-[8px] 2xl:border-l-[12px] shadow-md rounded-xl overflow-hidden transition-all duration-300 transform hover:scale-[1.02]",
      cardStyles[variant]
    )}>
      <CardContent className="p-3 2xl:p-5 space-y-2 2xl:space-y-3">
        {/* FILA 1: HORA Y PATENTE */}
        <div className="flex justify-between items-center border-b border-slate-200 pb-2 2xl:pb-3">
          <div className="flex items-center gap-2 2xl:gap-3">
            <Clock className={cn("h-5 w-5 2xl:h-8 2xl:w-8", timeColor[variant])} />
            <span className="text-2xl 2xl:text-4xl font-black font-mono">{format(startTime, 'HH:mm')}</span>
          </div>
          <Badge className="text-sm 2xl:text-xl px-2 py-0.5 2xl:px-4 2xl:py-1 bg-slate-800 text-white font-black font-mono tracking-widest rounded-md 2xl:rounded-lg">
            {service.vehiclePlateNumber || 'SIN INFO'}
          </Badge>
        </div>

        {/* FILA 2: CLIENTE Y TIPO DE SERVICIO */}
        <div className="space-y-0.5 2xl:space-y-1 pt-1">
          <p className="text-base 2xl:text-2xl font-black text-slate-900 uppercase truncate">
            {service.clientName}
          </p>
          <p className={cn("text-sm 2xl:text-xl font-bold uppercase flex items-center gap-1.5 2xl:gap-2", timeColor[variant])}>
            <Car className="h-4 w-4 2xl:h-6 2xl:w-6" /> {service.serviceTypeName}
          </p>
        </div>

        {/* FILA 3: DIRECCIONES */}
        <div className="grid grid-cols-1 gap-1 2xl:gap-1.5 pt-1 2xl:pt-2">
           <div className="flex items-start gap-2 2xl:gap-3">
              <MapPin className="h-4 w-4 2xl:h-6 2xl:w-6 text-slate-400 shrink-0 mt-0.5" />
              <span className="text-xs 2xl:text-lg text-slate-600 font-medium truncate uppercase">{service.origin}</span>
           </div>
           {service.destination && (
             <div className="flex items-start gap-2 2xl:gap-3">
                <Flag className="h-4 w-4 2xl:h-6 2xl:w-6 text-slate-800 shrink-0 mt-0.5" />
                <span className="text-xs 2xl:text-lg font-bold text-slate-800 truncate uppercase">{service.destination}</span>
             </div>
           )}
        </div>

        {/* FILA 4: CONDUCTOR Y ESTADO */}
        <div className="flex justify-between items-center pt-2 2xl:pt-3 mt-1 2xl:mt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5 2xl:gap-2">
                <User className="h-4 w-4 2xl:h-6 2xl:w-6 text-slate-400" />
                <span className="text-sm 2xl:text-xl font-black text-slate-700 uppercase">
                  {service.driverName || 'POR ASIGNAR'}
                </span>
            </div>
            <Badge variant="outline" className="text-xs 2xl:text-base px-2 py-0.5 2xl:px-3 2xl:py-1 font-bold border-slate-300 text-slate-600">
                {service.status}
            </Badge>
        </div>
      </CardContent>
    </Card>
  );
}

export default function MonitorPage() {
  return (
    <Suspense fallback={<div className="h-screen w-full bg-slate-100 flex items-center justify-center"><Loader2 className="h-16 w-16 animate-spin text-blue-600" /></div>}>
      <MonitorContent />
    </Suspense>
  );
}
