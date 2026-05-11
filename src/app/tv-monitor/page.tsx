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
import { Loader2, Clock, Car, MapPin, Flag, User, AlertTriangle } from 'lucide-react';
import type { Service } from '@/lib/types';

/**
 * TV Monitor Page - Diseñado para visualización en Smart TVs / Centros de Control.
 * Utiliza una ventana de tiempo deslizante (Rolling Window) de 24/7.
 */
function MonitorContent() {
  const firestore = useFirestore();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');

  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [referenceTime, setReferenceTime] = useState<Date | null>(null);
  const [currentTime, setCurrentTime] = useState<Date | null>(null);

  // 1. Seguridad de acceso
  const isAuthorized = token === 'yotesalvo_monitor_2026';

  // 2. Refresh de la ventana deslizante cada 5 minutos y reloj visual
  useEffect(() => {
    if (!isAuthorized) return;

    // Inicializamos el tiempo solo en el cliente para evitar errores de hidratación
    const now = new Date();
    setReferenceTime(now);
    setCurrentTime(now);

    // Timer para la ventana deslizante (Query de Firestore)
    const queryRefreshTimer = setInterval(() => {
      setReferenceTime(new Date());
    }, 300000); // 5 minutos

    // Timer para el reloj visual (Segundero)
    const clockTimer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => {
      clearInterval(queryRefreshTimer);
      clearInterval(clockTimer);
    };
  }, [isAuthorized]);

  // 3. Suscripción a Firestore en Tiempo Real (onSnapshot)
  useEffect(() => {
    if (!firestore || !isAuthorized || !referenceTime) return;

    // Filtramos servicios desde hace 2 horas para que el monitor siempre tenga contexto reciente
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
      console.error("Error en monitor tiempo real:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [firestore, isAuthorized, referenceTime]);

  // 4. Lógica de Triage (Agrupación por columnas)
  const columns = useMemo(() => {
    const categories = {
      porIniciar: [] as Service[],
      enRuta: [] as Service[],
      finalizados: [] as Service[]
    };

    services.forEach(s => {
      const status = s.status?.toUpperCase();
      if (['POR ASIGNAR', 'ASIGNADO', 'SOLICITADO', 'SOLICITADU'].includes(status)) {
        categories.porIniciar.push(s);
      } else if (['EN CURSO', 'PENDIENTE REVISION'].includes(status)) {
        categories.enRuta.push(s);
      } else if (['FINALIZADO', 'CERRADO', 'FALLIDO', 'ANULADO'].includes(status)) {
        categories.finalizados.push(s);
      }
    });

    return categories;
  }, [services]);

  if (!isAuthorized) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-black text-white p-10">
        <div className="text-center space-y-4">
          <AlertTriangle className="h-20 w-20 text-red-600 mx-auto" />
          <h1 className="text-4xl font-bold">ACCESO DENEGADO</h1>
          <p className="text-xl text-muted-foreground">Token de monitor inválido o expirado.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen w-full bg-black text-white overflow-hidden">
      {/* HEADER DE ALTA VISIBILIDAD */}
      <header className="flex items-center justify-between px-8 py-6 border-b border-white/10 bg-zinc-900/50">
        <div className="flex items-center gap-6">
          <h1 className="text-5xl font-black tracking-tighter text-primary">MONITOR OPERATIVO</h1>
          <Badge variant="outline" className="text-2xl py-2 px-4 border-green-500 text-green-500 animate-pulse">
            LIVE 24/7
          </Badge>
        </div>
        <div className="text-right">
          <p className="text-5xl font-mono font-bold">
            {currentTime ? format(currentTime, 'HH:mm:ss') : '--:--:--'}
          </p>
          <p className="text-xl text-muted-foreground uppercase tracking-widest">
            {currentTime ? format(currentTime, "EEEE d 'de' MMMM", { locale: es }) : 'Cargando...'}
          </p>
        </div>
      </header>

      {/* ÁREA DE COLUMNAS (TRIAGE) */}
      <main className="flex-1 flex overflow-hidden p-4 gap-4">
        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="h-16 w-16 animate-spin text-primary" />
          </div>
        ) : (
          <>
            {/* COLUMNA 1: POR INICIAR */}
            <section className="flex-1 flex flex-col bg-zinc-900/30 rounded-xl border border-white/5 overflow-hidden">
              <div className="p-4 bg-yellow-600/20 border-b border-yellow-600/30">
                <h2 className="text-4xl font-black text-yellow-500 uppercase flex items-center justify-between">
                  Por Iniciar
                  <span className="bg-yellow-500 text-black rounded-full h-12 w-12 flex items-center justify-center">{columns.porIniciar.length}</span>
                </h2>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
                {columns.porIniciar.map(s => <MonitorCard key={s.id} service={s} variant="warning" />)}
              </div>
            </section>

            {/* COLUMNA 2: EN RUTA / PLANTA */}
            <section className="flex-1 flex flex-col bg-zinc-900/30 rounded-xl border border-white/5 overflow-hidden">
              <div className="p-4 bg-blue-600/20 border-b border-blue-600/30">
                <h2 className="text-4xl font-black text-blue-500 uppercase flex items-center justify-between">
                  En Ejecución
                  <span className="bg-blue-500 text-white rounded-full h-12 w-12 flex items-center justify-center">{columns.enRuta.length}</span>
                </h2>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
                {columns.enRuta.map(s => <MonitorCard key={s.id} service={s} variant="info" />)}
              </div>
            </section>

            {/* COLUMNA 3: FINALIZADOS RECIENTES */}
            <section className="flex-1 flex flex-col bg-zinc-900/30 rounded-xl border border-white/5 overflow-hidden">
              <div className="p-4 bg-green-600/20 border-b border-green-600/30">
                <h2 className="text-4xl font-black text-green-500 uppercase flex items-center justify-between">
                  Finalizados
                  <span className="bg-green-500 text-white rounded-full h-12 w-12 flex items-center justify-center">{columns.finalizados.length}</span>
                </h2>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
                {columns.finalizados.map(s => <MonitorCard key={s.id} service={s} variant="success" />)}
              </div>
            </section>
          </>
        )}
      </main>

      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar { width: 8px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: rgba(255,255,255,0.05); }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.2); border-radius: 10px; }
      `}</style>
    </div>
  );
}

/**
 * Tarjeta de servicio de alta visibilidad
 */
function MonitorCard({ service, variant }: { service: Service, variant: 'warning' | 'info' | 'success' }) {
  const startTime = service.scheduledStartTime ? parseISO(service.scheduledStartTime) : new Date();
  
  const borderColors = {
    warning: 'border-yellow-500/50',
    info: 'border-blue-500/50',
    success: 'border-green-500/50'
  };

  return (
    <Card className={cn(
      "bg-zinc-900 border-2 transition-all duration-500 transform hover:scale-[1.02]",
      borderColors[variant]
    )}>
      <CardContent className="p-6 space-y-4">
        {/* FILA 1: HORA Y PATENTE */}
        <div className="flex justify-between items-center border-b border-white/10 pb-3">
          <div className="flex items-center gap-3">
            <Clock className="h-8 w-8 text-primary" />
            <span className="text-5xl font-black font-mono">{format(startTime, 'HH:mm')}</span>
          </div>
          <div className="text-right">
            <Badge className="text-2xl px-4 py-1 bg-white text-black font-black font-mono">
              {service.vehiclePlateNumber || 'SIN PATENTE'}
            </Badge>
          </div>
        </div>

        {/* FILA 2: CLIENTE Y SERVICIO */}
        <div className="space-y-1">
          <p className="text-3xl font-bold uppercase truncate leading-tight">
            {service.clientName}
          </p>
          <p className="text-xl text-primary font-bold uppercase flex items-center gap-2">
            <Car className="h-5 w-5" /> {service.serviceTypeName}
          </p>
        </div>

        {/* FILA 3: RUTA (ORIGEN -> DESTINO) */}
        <div className="grid grid-cols-1 gap-2 pt-2">
           <div className="flex items-start gap-3">
              <MapPin className="h-6 w-6 text-green-500 shrink-0 mt-1" />
              <span className="text-2xl text-muted-foreground truncate uppercase">{service.origin}</span>
           </div>
           {service.destination && (
             <div className="flex items-start gap-3">
                <Flag className="h-6 w-6 text-red-500 shrink-0 mt-1" />
                <span className="text-2xl font-semibold truncate uppercase">{service.destination}</span>
             </div>
           )}
        </div>

        {/* FILA 4: CONDUCTOR Y ESTADO */}
        <div className="flex justify-between items-center pt-2">
            <div className="flex items-center gap-2">
                <User className="h-5 w-5 text-muted-foreground" />
                <span className="text-xl font-medium text-muted-foreground uppercase">{service.driverName || 'POR ASIGNAR'}</span>
            </div>
            <Badge variant="secondary" className="text-lg px-3 py-0.5">
                {service.status}
            </Badge>
        </div>
      </CardContent>
    </Card>
  );
}

// Wrapper con Suspense para manejar searchParams
export default function MonitorPage() {
  return (
    <Suspense fallback={<div className="h-screen w-full bg-black flex items-center justify-center text-white"><Loader2 className="h-12 w-12 animate-spin" /></div>}>
      <MonitorContent />
    </Suspense>
  );
}