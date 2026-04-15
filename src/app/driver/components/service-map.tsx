
'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Map } from 'lucide-react';

interface ServiceMapProps {
  origin?: string;
  destination?: string;
}

export default function ServiceMap({ origin, destination }: ServiceMapProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

  if (!apiKey) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Map className="h-5 w-5" />
            Mapa de Ruta
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            La clave de API de Google Maps no está configurada. Por favor, añádela al archivo .env para mostrar el mapa.
          </p>
        </CardContent>
      </Card>
    );
  }

  let mapSrc: string;
  const isSameLocation = !origin || !destination || origin.trim().toLowerCase() === destination.trim().toLowerCase();

  if (isSameLocation) {
    // If origin and destination are the same, use 'place' mode and set a reasonable zoom level.
    mapSrc = `https://www.google.com/maps/embed/v1/place?key=${apiKey}&q=${encodeURIComponent(origin || destination || 'Santiago, Chile')}&zoom=14`;
  } else {
    // If they are different, use 'directions' mode. The API will handle zoom and centering.
    mapSrc = `https://www.google.com/maps/embed/v1/directions?key=${apiKey}&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}`;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Map className="h-5 w-5" />
          Mapa de Ruta
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="aspect-video w-full overflow-hidden rounded-md border">
          <iframe
            width="100%"
            height="100%"
            style={{ border: 0 }}
            loading="lazy"
            allowFullScreen
            referrerPolicy="no-referrer-when-downgrade"
            src={mapSrc}
          ></iframe>
        </div>
      </CardContent>
    </Card>
  );
}
