'use client';

import React from 'react';
import { useUser } from '@/firebase';
import CoordinatorDashboard from '@/app/driver/components/CoordinatorDashboard';

export default function TaxiManagementPage() {
  const { user } = useUser();
  const coordinatorId = user?.uid;

  if (!coordinatorId) {
    return <div>Cargando...</div>;
  }
  
  return <CoordinatorDashboard coordinatorId={coordinatorId} isAdminView={true} />;
}
