'use client';

import { useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, orderBy, doc, where } from 'firebase/firestore';
import type { Service, Driver } from '@/lib/types';

import { StatsCards } from './components/stats-cards';
import { RecentServices } from './components/recent-services';

export default function DashboardPage() {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();

  // Get user profile to check for admin role
  const driverProfileRef = useMemoFirebase(
    () => (firestore && user?.uid) ? doc(firestore, 'drivers', user.uid) : null,
    [firestore, user]
  );
  const { data: driverProfile, isLoading: isLoadingRole } = useDoc<Driver>(driverProfileRef);
  const isAdmin = driverProfile?.collaboratorType === 'ADMINISTRADOR';

  const servicesQuery = useMemoFirebase(() => {
      // Wait until we know the user's role before creating the query
      if (!firestore || !user || isLoadingRole) {
          return null;
      }
      
      // If user is admin, fetch all services.
      // Otherwise, just fetch their own services to avoid permission errors on this admin-focused page.
      const baseQuery = isAdmin
        ? query(collection(firestore, 'services'), orderBy('scheduledStartTime', 'desc'))
        : query(
            collection(firestore, 'services'),
            where('driverId', '==', user.uid),
            orderBy('scheduledStartTime', 'desc')
          );
      
      return baseQuery;
  }, [firestore, user, isLoadingRole, isAdmin]);
  
  const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

  const isLoading = isUserLoading || isLoadingServices || isLoadingRole;

  const stats = useMemo(() => {
    if (!services) return { total: 0, finalizados: 0, enCurso: 0, pendientes: 0 };
    
    const finalizadosCount = services.filter(s => s.status === 'FINALIZADO' || s.status === 'CERRADO').length;
    const enCursoCount = services.filter(s => s.status === 'EN CURSO').length;
    const pendientesCount = services.filter(s => ['POR ASIGNAR', 'ASIGNADO', 'PENDIENTE REVISION', 'SOLICITADO', 'SOLICITADU'].includes(s.status)).length;
    
    return {
      total: services.length,
      finalizados: finalizadosCount,
      enCurso: enCursoCount,
      pendientes: pendientesCount
    };
  }, [services]);

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">
          Vista en tiempo real de los servicios del día.
        </p>
      </header>
      <StatsCards
        isLoading={isLoading}
        total={stats.total}
        finalizados={stats.finalizados}
        enCurso={stats.enCurso}
        pendientes={stats.pendientes}
      />
      <RecentServices services={services} isLoading={isLoading} />
    </div>
  );
}
