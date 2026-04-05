'use client';

import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { CheckCircle, Clock, Loader, Wrench } from 'lucide-react';

interface StatsCardsProps {
  isLoading: boolean;
  total: number;
  finalizados: number;
  enCurso: number;
  pendientes: number;
}

export function StatsCards({ isLoading, total, finalizados, enCurso, pendientes }: StatsCardsProps) {
  const stats = [
    { title: 'Total de Servicios', value: total, icon: Wrench, color: 'text-primary' },
    { title: 'Finalizados', value: finalizados, icon: CheckCircle, color: 'text-green-500' },
    { title: 'En Curso', value: enCurso, icon: Loader, color: 'text-yellow-500' },
    { title: 'Pendientes', value: pendientes, icon: Clock, color: 'text-orange-500' },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {stats.map((stat) => (
        <Card key={stat.title}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
            <stat.icon className={`h-4 w-4 text-muted-foreground ${stat.color}`} />
          </CardHeader>
          <CardContent>
             {isLoading ? (
                <Skeleton className="h-7 w-12" />
            ) : (
                <div className="text-2xl font-bold">{stat.value}</div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
