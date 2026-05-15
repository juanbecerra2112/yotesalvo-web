'use client';

import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Map, Navigation } from 'lucide-react';
import { GoogleMap, useJsApiLoader, DirectionsRenderer } from '@react-google-maps/api';
import React, { useState, useEffect } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';

interface ServiceMapProps {
  origin?: string;
  destination?: string;
}

const containerStyle = {
  width: '100%',
  height: '100%',
};

const center = {
  lat: -33.45694,
  lng: -70.64827
};

const MAP_LIBRARIES: ("places" | "drawing" | "geometry" | "localContext" | "visualization")[] = ['places', 'geometry'];

export default function ServiceMap({ origin, destination }: ServiceMapProps) {
  const { isLoaded, loadError } = useJsApiLoader({
    id: 'google-maps-script',
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
    libraries: MAP_LIBRARIES,
  });

  const [directionsResponse, setDirectionsResponse] = useState<google.maps.DirectionsResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!origin || !destination) {
      setDirectionsResponse(null);
      return;
    }

    if (!isLoaded) return;

    const directionsService = new window.google.maps.DirectionsService();
    directionsService.route(
      {
        origin: origin,
        destination: destination,
        travelMode: window.google.maps.TravelMode.DRIVING,
      },
      (result, status) => {
        if (status === window.google.maps.DirectionsStatus.OK && result) {
          setDirectionsResponse(result);
          setError(null);
        } else {
          console.error(`Error fetching directions: ${status}`);
          setError(`No se pudo trazar la ruta. Razón: ${status}`);
          setDirectionsResponse(null);
        }
      }
    );
  }, [isLoaded, origin, destination]);

  const wazeUrl = destination 
    ? `https://waze.com/ul?q=${encodeURIComponent(destination)}&navigate=yes`
    : '#';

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
           {loadError && <p className="p-4 text-sm text-destructive">Error al cargar el mapa. Verifica la API Key.</p>}
           {!isLoaded && !loadError && <Skeleton className="h-full w-full" />}
           {isLoaded && !loadError && (
             <GoogleMap
                mapContainerStyle={containerStyle}
                center={center}
                zoom={10}
                options={{
                    streetViewControl: false,
                    mapTypeControl: false,
                    fullscreenControl: false,
                }}
             >
                {directionsResponse && <DirectionsRenderer directions={directionsResponse} />}
                {!directionsResponse && error && <p className="p-4 text-center text-sm text-muted-foreground">{error}</p>}
             </GoogleMap>
           )}
        </div>
      </CardContent>
      {destination && (
        <CardFooter className="p-4">
            <Button asChild className="w-full text-white" style={{ backgroundColor: '#33CCFF' }}>
                <a href={wazeUrl} target="_blank" rel="noopener noreferrer">
                    <Navigation className="mr-2 h-4 w-4" />
                    Waze Destino
                </a>
            </Button>
        </CardFooter>
      )}
    </Card>
  );
}
