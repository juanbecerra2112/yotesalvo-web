import { services } from '@/lib/data';
import { StatsCards } from './components/stats-cards';
import { RecentServices } from './components/recent-services';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Dashboard | Ruta Segura',
};


export default function DashboardPage() {
  const todayServices = services; // In a real app, you'd filter this
  const finalizadosCount = todayServices.filter(s => s.status === 'FINALIZADO' || s.status === 'CERRADO').length;
  const enCursoCount = todayServices.filter(s => s.status === 'EN CURSO').length;
  const pendientesCount = todayServices.filter(s => s.status === 'POR ASIGNAR' || s.status === 'ASIGNADO').length;
  
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">
          Vista en tiempo real de los servicios del día.
        </p>
      </header>
      <StatsCards
        finalizados={finalizadosCount}
        enCurso={enCursoCount}
        pendientes={pendientesCount}
        total={todayServices.length}
      />
      <RecentServices services={todayServices} />
    </div>
  );
}
