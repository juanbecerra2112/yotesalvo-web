'use client';

import { useTaxiAuth } from './layout';
import TaxiLoginPage from './dashboard/page';

export default function TaxiPage() {
    const { movilId } = useTaxiAuth();

    // The dashboard page now contains the logic to show the login or the dashboard
    return <TaxiLoginPage />;
}
