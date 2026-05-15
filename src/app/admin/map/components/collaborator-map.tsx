'use client';

import { useState, useMemo } from 'react';
import { GoogleMap, useJsApiLoader, MarkerF, InfoWindowF } from '@react-google-maps/api';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, where, GeoPoint } from 'firebase/firestore';
import type { Driver } from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';

interface DriverLocation {
    id: string;
    location: GeoPoint;
    timestamp: any;
    isActive: boolean;
}

const containerStyle = {
  width: '100%',
  height: '100%',
};

const center = {
  lat: -33.45694,
  lng: -70.64827
};

const LIBRARIES: ("places" | "drawing" | "geometry" | "localContext" | "visualization")[] = ['places', 'geometry'];

export default function CollaboratorMap() {
    const firestore = useFirestore();
    const { isLoaded, loadError } = useJsApiLoader({
        id: 'google-maps-script',
        googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
        libraries: LIBRARIES,
    });

    const [selectedDriver, setSelectedDriver] = useState<DriverLocation | null>(null);

    const locationsQuery = useMemoFirebase(() => 
        firestore ? query(collection(firestore, 'driverLocations'), where('isActive', '==', true)) : null,
        [firestore]
    );
    const { data: locations, isLoading: isLoadingLocations } = useCollection<DriverLocation>(locationsQuery);

    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const driverMap = useMemo(() => new Map(drivers?.map(d => [d.id, d])), [drivers]);
    
    if (loadError) {
        return <div>Error al cargar el mapa. Revisa la clave de API de Google Maps.</div>;
    }

    if (!isLoaded || isLoadingLocations || isLoadingDrivers) {
        return <Skeleton className="h-full w-full" />;
    }

    return (
        <GoogleMap
            mapContainerStyle={containerStyle}
            center={center}
            zoom={11}
        >
            {locations?.map(loc => {
                const driver = driverMap.get(loc.id);
                if (!driver) return null;
                
                return (
                    <MarkerF
                        key={loc.id}
                        position={{ lat: loc.location.latitude, lng: loc.location.longitude }}
                        label={driver.name.charAt(0)}
                        title={`${driver.name} ${driver.lastName1 || ''}`}
                        onClick={() => setSelectedDriver(loc)}
                    />
                )
            })}

            {selectedDriver && driverMap.has(selectedDriver.id) && (
                <InfoWindowF
                    position={{ lat: selectedDriver.location.latitude, lng: selectedDriver.location.longitude }}
                    onCloseClick={() => setSelectedDriver(null)}
                >
                    <div className="p-1">
                        <h3 className="font-bold">{driverMap.get(selectedDriver.id)?.name} {driverMap.get(selectedDriver.id)?.lastName1}</h3>
                        <p className="text-xs text-muted-foreground">
                            Última actualización: {formatDistanceToNow(selectedDriver.timestamp.toDate(), { addSuffix: true, locale: es })}
                        </p>
                    </div>
                </InfoWindowF>
            )}
        </GoogleMap>
    )
}
