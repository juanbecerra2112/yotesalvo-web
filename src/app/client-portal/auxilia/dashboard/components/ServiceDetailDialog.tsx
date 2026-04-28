'use client';

import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import type { Service, ServiceStatus } from '@/lib/types';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { Clock, Flag, MapPin, Wrench } from 'lucide-react';
import { GoogleMap, useJsApiLoader, DirectionsRenderer } from '@react-google-maps/api';

const statusColors: Record<ServiceStatus, string> = {
    'FINALIZADO': 'bg-green-100 text-green-800 border-green-200',
    'CERRADO': 'bg-green-100 text-green-800 border-green-200',
    'EN CURSO': 'bg-blue-100 text-blue-800 border-blue-200',
    'ASIGNADO': 'bg-sky-100 text-sky-800 border-sky-200',
    'POR ASIGNAR': 'bg-yellow-100 text-yellow-800 border-yellow-200',
    'ANULADO': 'bg-red-100 text-red-800 border-red-200',
    'FALLIDO': 'bg-red-100 text-red-800 border-red-200',
    'PENDIENTE REVISION': 'bg-gray-100 text-gray-800 border-gray-200',
    'SOLICITADO': 'bg-gray-100 text-gray-800 border-gray-200',
    'SOLICITADU': 'bg-gray-100 text-gray-800 border-gray-200',
};

const mapContainerStyle = {
  width: '100%',
  height: '100%',
};

const center = {
  lat: -33.45694,
  lng: -70.64827
};

interface ServiceDetailDialogProps {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  service: Service | null;
}

const InfoRow = ({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: React.ReactNode }) => (
    <div className="flex items-start gap-3 text-sm">
        <Icon className="h-4 w-4 text-muted-foreground mt-1 flex-shrink-0" />
        <div className="flex flex-col">
            <span className="text-muted-foreground">{label}</span>
            <span className="font-medium break-words">{value || 'N/A'}</span>
        </div>
    </div>
);

export default function ServiceDetailDialog({ isOpen, setIsOpen, service }: ServiceDetailDialogProps) {
  const { isLoaded, loadError } = useJsApiLoader({
    id: 'google-maps-script',
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
    libraries: ['places'],
  });

  const [directionsResponse, setDirectionsResponse] = useState<google.maps.DirectionsResult | null>(null);

  useEffect(() => {
    if (isOpen && isLoaded && service?.origin && service?.destination && service.origin !== service.destination) {
      const directionsService = new window.google.maps.DirectionsService();
      directionsService.route(
        {
          origin: service.origin,
          destination: service.destination,
          travelMode: window.google.maps.TravelMode.DRIVING,
        },
        (result, status) => {
          if (status === window.google.maps.DirectionsStatus.OK && result) {
            setDirectionsResponse(result);
          } else {
            console.error(`Error fetching directions: ${status}`);
            setDirectionsResponse(null);
          }
        }
      );
    } else {
      setDirectionsResponse(null);
    }
  }, [isOpen, isLoaded, service]);

  if (!service) return null;

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{service.serviceTypeName}</DialogTitle>
          <DialogDescription>
            ID Prestación: {service.prestacionIdentifier || service.id}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-4 max-h-[70vh] overflow-y-auto pr-4">
            <div className="space-y-4">
                 <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Estado</span>
                    <Badge className={statusColors[service.status]}>{service.status}</Badge>
                </div>
                <InfoRow icon={Clock} label="Fecha y Hora" value={format(parseISO(service.scheduledStartTime), "d 'de' MMMM, yyyy HH:mm 'hrs.'", { locale: es })} />
                 <Separator />
                <InfoRow icon={Wrench} label="Prestación" value={service.serviceTypeName} />
                <InfoRow icon={MapPin} label="Origen" value={service.origin} />
                <InfoRow icon={Flag} label="Destino" value={service.destination} />
            </div>
            <div className="aspect-video w-full overflow-hidden rounded-md border bg-muted">
                {loadError && <p>Error al cargar mapa.</p>}
                {isLoaded ? (
                    <GoogleMap mapContainerStyle={mapContainerStyle} center={center} zoom={10} options={{ streetViewControl: false, mapTypeControl: false, fullscreenControl: false }}>
                        {directionsResponse && <DirectionsRenderer directions={directionsResponse} />}
                    </GoogleMap>
                ) : <Skeleton className="h-full w-full" />}
            </div>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cerrar</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
