'use client';

import { useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, query, orderBy, doc, limit } from 'firebase/firestore';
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

  const adminRoleRef = useMemoFirebase(() => (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null, [firestore, user]);
  const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
  const isAdmin = !!adminRole;
  
  const servicesQuery = useMemoFirebase(() => {
      // This query is now safe. It will not run until `isAdmin` is true.
      // If the user is not an admin, `isAdmin` will be false, and the query will be null.
      if (!isAdmin) {
        return null;
      }
      // Only execute the query if the user is a confirmed admin.
      return query(collection(firestore, 'services'), orderBy('createdAt', 'desc'), limit(5));
  }, [firestore, isAdmin]); // Depends on firestore and the isAdmin flag.
  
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

  // This guard is here as a fallback, but the main guard is in the AdminLayout.
  if (!isAdmin) {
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
      <RecentServices services={services} isLoading={isLoading} />
    </div>
  );
}
