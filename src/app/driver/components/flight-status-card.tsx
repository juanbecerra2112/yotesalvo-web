'use client';

import { Plane } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function BotonRastrearVuelo({ flightNumber }: { flightNumber: string }) {
  if (!flightNumber) return null;

  const rastrearEnGoogle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // This opens a tab directly with the exact Google Flights card
    window.open(`https://www.google.com/search?q=estado+vuelo+${flightNumber.replace(/\s+/g, '')}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <Button 
        variant="outline" 
        className="w-full mt-4 border-blue-200 hover:bg-blue-50 text-blue-700"
        onClick={rastrearEnGoogle}
    >
        <Plane className="mr-2 h-4 w-4" />
        Ver Estado del Vuelo en Vivo
    </Button>
  );
}
