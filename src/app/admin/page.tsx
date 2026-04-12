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
  
  // Stricter, component-level guard. Hooks below this line will NOT run if the condition is met.
  if (isAuthLoading || isLoadingRole || !isAdmin) {
    return <DashboardLoader />;
  }

  // --- Hooks are now safe to call ---

  const servicesQuery = useMemoFirebase(() => {
      // This check is now redundant but kept for clarity. The main guard is above.
      if (!isAdmin) return null;
      return query(collection(firestore, 'services'), orderBy('createdAt', 'desc'), limit(5));
  }, [firestore, isAdmin]); // Depends on firestore and the isAdmin flag.
  
  const { data: services, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

  // isLoading is now only for the services query itself, as other loading states are handled by the guard above.
  const isLoading = isLoadingServices;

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
