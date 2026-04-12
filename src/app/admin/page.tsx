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
  
  // PRIMARY GUARD: Do not proceed to defining the query if the user's role is not yet confirmed as admin.
  // This prevents the global `services` query from ever being created for non-admin users.
  const servicesQuery = useMemoFirebase(() => {
      if (!firestore || isAuthLoading || isLoadingRole || !isAdmin) return null;
      // This query will only be created if the user is a confirmed admin.
      return query(collection(firestore, 'services'), orderBy('scheduledStartTime', 'desc'));
  }, [firestore, isAdmin, isAuthLoading, isLoadingRole]);
  
  const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

  const isLoading = isLoadingServices || isAuthLoading || isLoadingRole;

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

  // SECONDARY GUARD: If the component is still rendering while role checks are pending, show a loader.
  if (isAuthLoading || isLoadingRole) {
    return <DashboardLoader />;
  }

  // TERTIARY GUARD: This should theoretically not be reached due to the AdminLayout guard, but it's a failsafe.
  if (!isAdmin) {
    return <DashboardLoader />; // Or a dedicated "Access Denied" component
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
      <RecentServices services={services} isLoading={isLoading} />
    </div>
  );
}
