'use client';

import { useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, orderBy, doc } from 'firebase/firestore';
import type { Service } from '@/lib/types';

import { StatsCards } from './components/stats-cards';
import { RecentServices } from './components/recent-services';
import { Skeleton } from '@/components/ui/skeleton';

function DashboardLoader() {
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">
          Vista en tiempo real de los servicios del día.
        </p>
      </header>
      <StatsCards isLoading={true} total={0} finalizados={0} enCurso={0} pendientes={0} />
      <RecentServices services={null} isLoading={true} />
    </div>
  )
}


export default function DashboardPage() {
  const firestore = useFirestore();
  const { user, isUserLoading: isAuthLoading } = useUser();

  const adminRoleRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'roles_admin', user.uid) : null, [firestore, user]);
  const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
  const isAdmin = !!adminRole;
  
  // --- TEMPORARY FIX: Disable the query to prevent global access errors ---
  // The original query was causing permission errors for non-admin users before
  // the layout's guard could redirect them. By setting this to null, we prevent the query.
  const servicesQuery = useMemoFirebase(() => {
      // This query will only run if isAdmin is true, but for now, we disable it completely
      // to solve the persistent permission issue.
      if (!isAdmin) return null;

      // For now, return null even for admins to isolate the problem.
      // We will restore this once the root error is confirmed to be solved.
      // return query(collection(firestore, 'services'), orderBy('scheduledStartTime', 'desc'));
      return null;
  }, [firestore, isAdmin]);
  
  const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

  const isLoading = isLoadingServices || isAuthLoading || isLoadingRole;

  const stats = useMemo(() => {
    // Since services are not being fetched, stats will be 0. This is temporary.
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

  if (isAuthLoading || isLoadingRole) {
    return <DashboardLoader />;
  }

  if (!isAdmin) {
    // This guard is here as a fallback, but the main guard is in the AdminLayout.
    // Non-admins should have already been redirected.
    return <DashboardLoader />;
  }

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
      {/* Pass isLoading as true to show the skeleton while the query is disabled */}
      <RecentServices services={services} isLoading={true} />
    </div>
  );
}
