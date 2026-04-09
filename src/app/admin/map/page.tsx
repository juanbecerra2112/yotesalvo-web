'use client';

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import CollaboratorMap from './components/collaborator-map';

export default function CollaboratorMapPage() {
  return (
    <div className="flex flex-col gap-6 h-full">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Mapa de Colaboradores</h1>
        <p className="text-muted-foreground">
          Ubicación en tiempo real de los colaboradores activos.
        </p>
      </header>
      <Card className="flex-1 w-full">
        <CardContent className="p-0 h-full w-full">
            <CollaboratorMap />
        </CardContent>
      </Card>
    </div>
  );
}
