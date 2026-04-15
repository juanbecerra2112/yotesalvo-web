'use client';

import TaxiDashboardPage from './dashboard/page';

export default function TaxiPage() {
    // This component now just acts as an entry point.
    // The dashboard page itself contains the logic to show the login or the dashboard
    // based on the auth context.
    return <TaxiDashboardPage />;
}
