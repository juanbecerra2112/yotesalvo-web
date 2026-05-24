'use client';

import { useState, useMemo, useEffect } from 'react';
import { GoogleMap, useJsApiLoader, MarkerF, InfoWindowF } from '@react-google-maps/api';
import { useFirestore, useCollection, useMemoFirebase, useFirebaseApp } from '@/firebase';
import { collection, query, where, GeoPoint } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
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
    const firebaseApp = useFirebaseApp();
    const { isLoaded, loadError } = useJsApiLoader({
        id: 'google-maps-script',
        googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
        libraries: LIBRARIES,
    });

    const [selectedDriver, setSelectedDriver] = useState<any | null>(null);
    const [traccarPositions, setTraccarPositions] = useState<any[]>([]);

    // 1. Polling de Traccar cada 10 segundos
    useEffect(() => {
        if (!firebaseApp) return;

        const functions = getFunctions(firebaseApp.firebaseApp);
        const getPositions = httpsCallable(functions, 'getTraccarPositions');

        const fetchPositions = async () => {
            try {
                const result = await getPositions();
                if (Array.isArray(result.data)) {
                    setTraccarPositions(result.data);
                }
            } catch (err) {
                console.error("Error al obtener posiciones de Traccar:", err);
            }
        };

        fetchPositions();
        const interval = setInterval(fetchPositions, 10000);
        return () => clearInterval(interval);
    }, [firebaseApp]);

    // 2. Consulta de ubicaciones internas (Portal Conductor)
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
            {/* Renderizar conductores internos (App) */}
            {locations?.map(loc => {
                const driver = driverMap.get(loc.id);
                if (!driver) return null;
                
                return (
                    <MarkerF
                        key={loc.id}
                        position={{ lat: loc.location.latitude, lng: loc.location.longitude }}
                        label={{
                            text: driver.name.charAt(0).toUpperCase(),
                            color: 'white',
                            fontWeight: 'bold'
                        }}
                        title={`${driver.name} ${driver.lastName1 || ''}`}
                        onClick={() => setSelectedDriver({
                            id: loc.id,
                            name: `${driver.name} ${driver.lastName1 || ''}`,
                            timestamp: loc.timestamp.toDate(),
                            source: 'App Interna'
                        })}
                    />
                )
            })}

            {/* Renderizar posiciones de Traccar Externo */}
            {traccarPositions.map(pos => (
                <MarkerF
                    key={`traccar-${pos.id}`}
                    position={{ lat: pos.latitude, lng: pos.longitude }}
                    icon={{
                        url: 'http://maps.google.com/mapfiles/ms/icons/blue-dot.png'
                    }}
                    title={`Móvil GPS ID: ${pos.deviceId}`}
                    onClick={() => setSelectedDriver({
                        id: pos.deviceId,
                        name: `Móvil GPS #${pos.deviceId}`,
                        timestamp: new Date(pos.fixTime),
                        source: 'Traccar Externo',
                        speed: `${(pos.speed * 1.852).toFixed(1)} km/h`
                    })}
                />
            ))}

            {selectedDriver && (
                <InfoWindowF
                    position={
                        selectedDriver.source === 'Traccar Externo'
                        ? { lat: traccarPositions.find(p => p.deviceId === selectedDriver.id)?.latitude || 0, lng: traccarPositions.find(p => p.deviceId === selectedDriver.id)?.longitude || 0 }
                        : { lat: locations?.find(l => l.id === selectedDriver.id)?.location.latitude || 0, lng: locations?.find(l => l.id === selectedDriver.id)?.location.longitude || 0 }
                    }
                    onCloseClick={() => setSelectedDriver(null)}
                >
                    <div className="p-2 min-w-[150px]">
                        <p className="text-[10px] font-black uppercase text-primary mb-1 tracking-tighter">{selectedDriver.source}</p>
                        <h3 className="font-bold text-sm">{selectedDriver.name}</h3>
                        {selectedDriver.speed && <p className="text-xs font-bold text-blue-600">Velocidad: {selectedDriver.speed}</p>}
                        <p className="text-[10px] text-muted-foreground mt-1 border-t pt-1">
                            Sincronizado: {formatDistanceToNow(selectedDriver.timestamp, { addSuffix: true, locale: es })}
                        </p>
                    </div>
                </InfoWindowF>
            )}
        </GoogleMap>
    )
}
