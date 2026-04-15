'use client';

import React from 'react';
import { useTaxiAuth } from './layout';
import TaxiDashboardPage from './dashboard/page';
import TaxiLoginScreen from './components/TaxiLoginScreen';

export default function TaxiPage() {
    const { movilId, setMovilId } = useTaxiAuth();

    // El "Gatekeeper": Si no hay un móvil verificado, muestra la pantalla de inicio de sesión.
    if (!movilId) {
        return <TaxiLoginScreen onLoginSuccess={(id) => setMovilId(id)} />;
    }

    // Si ya hay un móvil verificado, muestra el dashboard de servicios.
    return <TaxiDashboardPage />;
}
