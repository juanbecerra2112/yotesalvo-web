
'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { useFirestore } from '@/firebase';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { subHours, format, parseISO, differenceInMinutes } from 'date-fns';
import { es } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, Clock, Car, MapPin, Flag, User, AlertTriangle, Plane, X, ExternalLink } from 'lucide-react';
import type { Service } from '@/lib/types';
import { StatusBar } from '@/components/ui/status-bar';
import { Button } from '@/components/ui/button';

/**
 * TV Monitor Page - Diseño de Monitor de Aeropuerto Profesional
 */
function MonitorContent() {
  const firestore = useFirestore();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');

  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [referenceTime, setReferenceTime] = useState<Date | null>(null);
  const [currentTime, setCurrentTime] = useState<Date | null>(null);

  const isAuthorized = token === 'yotesalvo_monitor_2026';

  useEffect(() => {
    if (!isAuthorized) return;

    const now = new Date();
    setReferenceTime(now);
    setCurrentTime(now);

    // Actualiza la query cada 5 minutos para mover la ventana de tiempo
    const queryRefreshTimer = setInterval(() => setReferenceTime(new Date()), 300000);
    // Actualiza el reloj cada segundo para fluidez visual
    const clockTimer = setInterval(() => setCurrentTime(new Date()), 1000);

    return () => {
      clearInterval(queryRefreshTimer);
      clearInterval(clockTimer);
    };
  }, [isAuthorized]);

  useEffect(() => {
    if (!firestore || !isAuthorized || !referenceTime) return;

    // Ventana deslizante: Servicios desde hace 2 horas en adelante
    const cutoffDate = subHours(referenceTime, 2).toISOString();
    
    const q = query(
      collection(firestore, 'services'),
      where('scheduledStartTime', '>=', cutoffDate),
      orderBy('scheduledStartTime', 'asc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Service));
      setServices(data);
      setDbError(null);
      setLoading(false);
    }, (error) => {
      console.error("Error en monitor real-time:", error);
      setDbError(error.message || "Error desconocido al conectar con la base de datos.");
      setLoading(false);
    });

    return () => unsubscribe();
  }, [firestore, isAuthorized, referenceTime]);

  const columns = useMemo(() => {
    const categories = { porIniciar: [] as Service[], enRuta: [] as Service[], finalizados: [] as Service[] };

    services.forEach(s => {
      const typeName = (s.serviceTypeName || '').toLowerCase();
      const status = (s.status || '').toUpperCase();

      // Filtros de exclusión solicitados
      if (status === 'ANULADO') return;
      if (typeName.includes('lavado') || typeName.includes('taxi')) return;

      // Filtros de inclusión logística
      const isAllowed = typeName.includes('aeropuerto') || 
                        typeName.includes('revision') || 
                        typeName.includes('revisión') || 
                        typeName.includes('mantencion') || 
                        typeName.includes('mantención');
      
      if (!isAllowed) return;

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
          <h1 className="text-4xl font-bold uppercase tracking-tighter">Acceso Denegado</h1>
          <p className="text-xl font-medium text-slate-500">Se requiere token de autorización operativo.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen w-full bg-slate-100 text-slate-900 overflow-hidden font-sans">
      {/* HEADER CORPORATIVO OFICIAL */}
      <header className="flex items-center justify-between px-8 py-3 bg-[#0f172a] text-white shadow-2xl z-20 border-b border-white/10">
        <div className="flex items-center gap-8">
            <Image
                src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/LOGO%20YOTESALVO%20bLANCO.png?alt=media&token=e0779ece-4338-4159-802b-94e-e4a7334d"
                alt="YOTESALVO.CL Logo"
                width={180}
                height={48}
                priority
                className="brightness-110"
            />
          <div className="h-8 w-px bg-white/20"></div>
          <StatusBar />
        </div>
        
        <div className="flex items-center gap-8">
          <div className="text-right border-r border-white/20 pr-8">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-[0.2em] mb-1">Hora Local</p>
            <p className="text-4xl font-mono font-black tabular-nums tracking-tighter">
              {currentTime ? format(currentTime, 'HH:mm:ss') : '--:--:--'}
            </p>
          </div>
          <div className="text-left">
            <p className="text-xs font-bold text-slate-400 uppercase tracking-[0.2em] mb-1">Fecha Actual</p>
            <p className="text-lg font-bold uppercase tracking-tight">
              {currentTime ? format(currentTime, "EEEE d 'de' MMMM", { locale: es }) : 'Cargando...'}
            </p>
          </div>
        </div>
      </header>

      {/* TABLERO DE OPERACIONES 24/7 */}
      <main className="flex-1 flex overflow-hidden p-6 gap-6 bg-slate-200/50 relative">
        {/* CAPA DE DIAGNÓSTICO DE ERRORES PARA SMART TV */}
        {dbError && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 w-full max-w-2xl animate-in slide-in-from-top-4 duration-300">
             <div className="bg-red-600 text-white p-4 rounded-xl shadow-2xl flex items-center gap-4 border-2 border-white/20">
                <div className="bg-white/20 p-2 rounded-full">
                  <AlertTriangle className="h-6 w-6 text-white" />
                </div>
                <div className="flex-1">
                  <p className="font-black text-sm uppercase tracking-wider">Error de Conexión</p>
                  <p className="text-xs font-mono opacity-90 break-all">{dbError}</p>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setDbError(null)} className="text-white hover:bg-white/20">
                  <X className="h-5 w-5" />
                </Button>
             </div>
          </div>
        )}

        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="h-12 w-12 animate-spin text-primary" />
          </div>
        ) : (
          <>
            {/* COLUMNA 1: PROGRAMADOS / POR INICIAR */}
            <section className="flex-1 flex flex-col bg-white/40 rounded-2xl border border-slate-300 shadow-sm overflow-hidden">
              <div className="px-6 py-4 bg-slate-800 text-white flex items-center justify-between shadow-md">
                <h2 className="text-xl font-black uppercase tracking-widest">Programados</h2>
                <Badge className="bg-amber-500 text-amber-950 font-black px-3">{columns.porIniciar.length}</Badge>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4 no-scrollbar">
                {columns.porIniciar.map(s => <MonitorCard key={s.id} service={s} variant="pending" currentTime={currentTime} />)}
                {columns.porIniciar.length === 0 && <p className="text-center text-slate-400 text-sm mt-10 italic">No hay servicios programados</p>}
              </div>
            </section>

            {/* COLUMNA 2: EN EJECUCIÓN */}
            <section className="flex-1 flex flex-col bg-white/40 rounded-2xl border border-slate-300 shadow-sm overflow-hidden">
              <div className="px-6 py-4 bg-blue-700 text-white flex items-center justify-between shadow-md">
                <h2 className="text-xl font-black uppercase tracking-widest">En Ejecución</h2>
                <Badge className="bg-white text-blue-900 font-black px-3">{columns.enRuta.length}</Badge>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4 no-scrollbar">
                {columns.enRuta.map(s => <MonitorCard key={s.id} service={s} variant="active" currentTime={currentTime} />)}
                {columns.enRuta.length === 0 && <p className="text-center text-slate-400 text-sm mt-10 italic">No hay servicios en curso</p>}
              </div>
            </section>

            {/* COLUMNA 3: FINALIZADOS */}
            <section className="flex-1 flex flex-col bg-white/40 rounded-2xl border border-slate-300 shadow-sm overflow-hidden">
              <div className="px-6 py-4 bg-emerald-700 text-white flex items-center justify-between shadow-md">
                <h2 className="text-xl font-black uppercase tracking-widest">Finalizados</h2>
                <Badge className="bg-white text-emerald-900 font-black px-3">{columns.finalizados.length}</Badge>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4 no-scrollbar">
                {columns.finalizados.map(s => <MonitorCard key={s.id} service={s} variant="success" currentTime={currentTime} />)}
                {columns.finalizados.length === 0 && <p className="text-center text-slate-400 text-sm mt-10 italic">No hay servicios finalizados</p>}
              </div>
            </section>
          </>
        )}
      </main>

      <style jsx global>{`
        .no-scrollbar::-webkit-scrollbar {
          display: none;
        }
        .no-scrollbar {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
      `}</style>
    </div>
  );
}

/**
 * Tarjeta de servicio optimizada para alta densidad visual (Estilo Kiosco)
 */
function MonitorCard({ 
    service, 
    variant, 
    currentTime 
}: { 
    service: Service, 
    variant: 'pending' | 'active' | 'success',
    currentTime: Date | null
}) {
  const startTime = service.scheduledStartTime ? parseISO(service.scheduledStartTime) : new Date();
  
  // Lógica de alerta visual: 30 minutos o menos para iniciar (solo para servicios pendientes)
  const isAlert = useMemo(() => {
    if (!currentTime || variant !== 'pending') return false;
    const diff = differenceInMinutes(startTime, currentTime);
    return diff <= 30 && diff >= -60; // Muestra alerta hasta 1 hora pasado el inicio si sigue pendiente
  }, [startTime, currentTime, variant]);

  const variants = {
    pending: isAlert 
        ? "border-l-[10px] border-red-500 bg-red-50 animate-pulse shadow-[0_0_20px_rgba(239,68,68,0.3)] ring-2 ring-red-500/20" 
        : "border-l-[10px] border-amber-400 bg-white",
    active: "border-l-[10px] border-blue-600 bg-white shadow-lg",
    success: "border-l-[10px] border-emerald-500 bg-emerald-50/50 opacity-80"
  };

  const textTimeColor = isAlert ? "text-red-600" : "text-slate-900";
  const isAirportService = service.serviceTypeName?.toUpperCase().includes('AEROPUERTO');

  return (
    <Card className={cn(
      "border-y-0 border-r-0 rounded-xl overflow-hidden transition-all duration-500",
      variants[variant]
    )}>
      <CardContent className="p-4 space-y-3">
        {/* CABECERA TARJETA: TIEMPO Y VEHÍCULO */}
        <div className="flex justify-between items-start">
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
                <Clock className={cn("h-5 w-5", isAlert ? "text-red-500" : "text-slate-400")} />
                <span className={cn("text-3xl font-black font-mono leading-none tracking-tighter", textTimeColor)}>
                    {format(startTime, 'HH:mm')}
                </span>
            </div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Horario</p>
          </div>
          
          <div className="flex flex-col items-end">
            <Badge className="bg-slate-900 text-white font-black font-mono tracking-widest text-lg px-3 py-1 rounded-lg border-0">
                {service.vehiclePlateNumber || '---'}
            </Badge>
            <p className="text-[10px] font-bold text-slate-500 uppercase mt-1">
                {service.vehicleManufacturerName} {service.vehicleModelName}
            </p>
          </div>
        </div>

        {/* CONTENIDO PRINCIPAL: CLIENTE Y PRESTACIÓN */}
        <div className="space-y-1">
          <h3 className="text-xl font-black text-slate-900 uppercase truncate tracking-tight">
            {service.clientName}
          </h3>
          <div className="flex items-center gap-2 text-primary font-black uppercase text-xs tracking-wider">
            <Car className="h-3.5 w-3.5" />
            {service.serviceType?.name || service.serviceTypeName}
          </div>
          
          {/* RASTREO DE VUELO - INTEGRACIÓN TÁCTICA HACKEADA PARA TV */}
          {isAirportService && service.flightNumber && (
            <div className="mt-3 space-y-2">
              <a 
                  href={`https://www.google.com/search?q=vuelo+${service.flightNumber.replace(/\s+/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 text-sky-700 font-black text-[12px] uppercase bg-sky-100 hover:bg-sky-200 transition-all w-fit px-3 py-1.5 rounded-lg border border-sky-200 shadow-sm group/flight no-underline"
              >
                  <Plane className="h-4 w-4 animate-pulse group-hover/flight:scale-110 transition-transform" />
                  <span>Vuelo: {service.flightNumber}</span>
                  <ExternalLink className="h-3 w-3 opacity-50 ml-1" />
              </a>

              {/* IFRAME DE ALTA DENSIDAD: CENTRADO MEDIANTE CLIP VIEWPORT */}
              {(isAlert || variant === 'active') && (
                <div className="w-full mt-2 rounded-xl border-2 border-sky-200 bg-white overflow-hidden shadow-inner relative" style={{ height: '180px' }}>
                    <iframe
                        src={`https://www.google.com/search?q=vuelo+${service.flightNumber.replace(/\s+/g, '')}&igu=1`}
                        style={{
                            position: 'absolute',
                            top: '-315px', // Ajustado para ocultar pestañas de fecha
                            left: '-10px',  // Ajuste para centrar el gráfico
                            width: '112%', // Compensación para el scale de 0.9
                            height: '600px',
                            transform: 'scale(0.9)',
                            transformOrigin: '0 0',
                            border: 'none',
                            pointerEvents: 'none'
                        }}
                        title="Estado de Vuelo en Tiempo Real"
                        loading="lazy"
                    />
                </div>
              )}
            </div>
          )}
        </div>

        {/* RUTA: ORIGEN Y DESTINO */}
        <div className="bg-slate-50 rounded-lg p-2.5 space-y-1.5 border border-slate-100">
           <div className="flex items-center gap-2 overflow-hidden">
              <MapPin className="h-4 w-4 text-slate-400 shrink-0" />
              <span className="text-xs text-slate-500 font-bold truncate uppercase">{service.origin}</span>
           </div>
           {service.destination && (
             <div className="flex items-center gap-2 overflow-hidden">
                <Flag className="h-4 w-4 text-slate-900 shrink-0" />
                <span className="text-xs font-black text-slate-800 truncate uppercase">{service.destination}</span>
             </div>
           )}
        </div>

        {/* PIE DE TARJETA: COLABORADOR Y ALERTAS */}
        <div className="flex justify-between items-center pt-1 border-t border-slate-100">
            <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-full bg-slate-200 flex items-center justify-center">
                    <User className="h-4 w-4 text-slate-500" />
                </div>
                <span className="text-xs font-black text-slate-600 uppercase truncate max-w-[150px]">
                  {service.driverName || 'Por Asignar'}
                </span>
            </div>
            {isAlert && <Badge className="bg-red-600 text-white animate-bounce text-[10px] font-black uppercase border-0">¡Próximo!</Badge>}
        </div>
      </CardContent>
    </Card>
  );
}

export default function MonitorPage() {
  return (
    <Suspense fallback={<div className="h-screen w-full bg-slate-100 flex items-center justify-center"><Loader2 className="h-12 w-12 animate-spin text-primary" /></div>}>
      <MonitorContent />
    </Suspense>
  );
}
