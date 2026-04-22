'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Map } from 'lucide-react';
import Image from 'next/image';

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

  const markers: string[] = [];
  if (origin) {
    markers.push(`markers=color:green%7Clabel:O%7C${encodeURIComponent(origin)}`);
  }
  if (destination && origin?.toLowerCase() !== destination.toLowerCase()) {
    markers.push(`markers=color:red%7Clabel:D%7C${encodeURIComponent(destination)}`);
  }

  // The Static map will center automatically based on markers.
  // If no markers, it needs a center point.
  const centerPoint = origin || destination || 'Santiago, Chile';

  // Note: The Static Map API won't draw a route with just origin/destination strings.
  // It requires a pre-calculated encoded polyline, which needs a separate Directions API call.
  // For simplicity and to avoid extra API calls, we are showing markers for start and end.
  const mapSrc = `https://maps.googleapis.com/maps/api/staticmap?center=${encodeURIComponent(centerPoint)}&size=600x400&maptype=roadmap&${markers.join('&')}&key=${apiKey}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Map className="h-5 w-5" />
          Mapa de Ruta
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="aspect-video w-full overflow-hidden rounded-md border bg-muted">
          <Image
            src={mapSrc}
            alt="Mapa de la ruta del servicio"
            width={600}
            height={400}
            className="w-full h-full object-cover"
            priority // Load map image eagerly
          />
        </div>
      </CardContent>
    </Card>
  );
}
