'use client';

import CoordinatorDashboard from '@/app/driver/components/CoordinatorDashboard';

// The hardcoded UID for the taxi coordinator (Ana Tosta).
// This ensures the admin sees the exact same data and services.
const COORDINATOR_UID = 'qTIQeKOi2VRF43A6tLCCOgRwZqW2';

export default function AdminTaxiManagementPage() {
  return (
    <div className="space-y-6">
       <header>
          <h1 className="text-3xl font-bold tracking-tight">Centro de Control Taxis (Vista Admin)</h1>
          <p className="text-muted-foreground">
            Este es un espejo del portal de la coordinadora de taxis, disponible como medida de contingencia operativa.
          </p>
      </header>
      <CoordinatorDashboard coordinatorId={COORDINATOR_UID} />
    </div>
  );
}
