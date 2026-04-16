'use client';

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { MapPin } from 'lucide-react';

interface AddressMapTooltipProps {
  origin?: string;
  destination?: string;
}

export function AddressMapTooltip({ origin, destination }: AddressMapTooltipProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  if (!origin || !apiKey) {
    return <span>{origin || 'N/A'}</span>;
  }

  let mapSrc: string;
  const sameLocation = !destination || origin.trim().toLowerCase() === destination.trim().toLowerCase();

  if (sameLocation) {
    mapSrc = `https://www.google.com/maps/embed/v1/place?key=${apiKey}&q=${encodeURIComponent(origin)}&zoom=14`;
  } else {
    mapSrc = `https://www.google.com/maps/embed/v1/directions?key=${apiKey}&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}`;
  }

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="flex items-center gap-1 cursor-pointer hover:text-primary">
             <MapPin className="h-4 w-4 flex-shrink-0" />
            <span className="truncate">{origin}</span>
          </span>
        </TooltipTrigger>
        <TooltipContent className="p-0 border-0 w-[32rem] h-96" side="top" align="center">
          <iframe
            width="100%"
            height="100%"
            style={{ border: 0, borderRadius: 'var(--radius)' }}
            loading="lazy"
            allowFullScreen
            referrerPolicy="no-referrer-when-downgrade"
            src={mapSrc}
          ></iframe>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
