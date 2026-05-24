'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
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

const centerDefault = {
  lat: -33.45694,
  lng: -70.64827
};

const LIBRARIES: ("places" | "drawing" | "geometry" | "localContext" | "visualization")[] = ['places', 'geometry'];

export default function CollaboratorMap() {
    const firestore = useFirestore();
    const firebaseApp = useFirebaseApp();
    const mapRef = useRef<google.maps.Map | null>(null);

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

    // 3. Lógica de Auto-centrado de cámara (fitBounds)
    useEffect(() => {
        if (!isLoaded || !mapRef.current) return;

        const hasInternal = locations && locations.length > 0;
        const hasExternal = traccarPositions && traccarPositions.length > 0;

        if (hasInternal || hasExternal) {
            const bounds = new google.maps.LatLngBounds();
            
            locations?.forEach(loc => bounds.extend({ lat: loc.location.latitude, lng: loc.location.longitude }));
            traccarPositions.forEach(pos => bounds.extend({ lat: pos.latitude, lng: pos.longitude }));

            mapRef.current.fitBounds(bounds);
        }
    }, [isLoaded, locations, traccarPositions]);
    
    if (loadError) {
        return <div>Error al cargar el mapa. Revisa la clave de API de Google Maps.</div>;
    }

    if (!isLoaded || isLoadingLocations || isLoadingDrivers) {
        return <Skeleton className="h-full w-full" />;
    }

    return (
        <GoogleMap
            mapContainerStyle={containerStyle}
            center={centerDefault}
            zoom={11}
            onLoad={(map) => { mapRef.current = map; }}
            options={{
                streetViewControl: false,
                mapTypeControl: false,
                fullscreenControl: false
            }}
        >
            {/* Marcadores Internos (App Conductor) */}
            {locations?.map(loc => {
                const driver = driverMap.get(loc.id);
                if (!driver) return null;
                
                return (
                    <MarkerF
                        key={loc.id}
                        position={{ lat: loc.location.latitude, lng: loc.location.longitude }}
                        icon={{
                            url: '/car-top-view.png',
                            scaledSize: new google.maps.Size(40, 40),
                            anchor: new google.maps.Point(20, 20)
                        }}
                        title={`${driver.name} ${driver.lastName1 || ''}`}
                        onClick={() => setSelectedDriver({
                            id: loc.id,
                            name: `${driver.name} ${driver.lastName1 || ''}`,
                            timestamp: loc.timestamp.toDate(),
                            source: 'App Interna',
                            lat: loc.location.latitude,
                            lng: loc.location.longitude
                        })}
                    />
                )
            })}

            {/* Marcadores Externos (Traccar GPS) */}
            {traccarPositions.map(pos => {
                const speedKmh = (pos.speed * 1.852).toFixed(1);
                const isIgnitionOn = pos.attributes?.ignition === true;

                return (
                    <MarkerF
                        key={`traccar-${pos.id}`}
                        position={{ lat: pos.latitude, lng: pos.longitude }}
                        icon={{
                            url: '/car-top-view.png',
                            scaledSize: new google.maps.Size(40, 40),
                            anchor: new google.maps.Point(20, 20)
                        }}
                        title={`GPS Móvil ID: ${pos.deviceId}`}
                        onClick={() => setSelectedDriver({
                            id: pos.deviceId,
                            name: `GPS Móvil #${pos.deviceId}`,
                            timestamp: new Date(pos.fixTime),
                            source: 'Traccar Externo',
                            speed: speedKmh,
                            ignition: isIgnitionOn,
                            lat: pos.latitude,
                            lng: pos.longitude
                        })}
                    />
                )
            })}

            {selectedDriver && (
                <InfoWindowF
                    position={{ lat: selectedDriver.lat, lng: selectedDriver.lng }}
                    onCloseClick={() => setSelectedDriver(null)}
                >
                    <div className="p-3 min-w-[180px] space-y-2">
                        <div className="flex justify-between items-center border-b pb-1">
                            <span className="text-[9px] font-black uppercase text-primary tracking-tighter">{selectedDriver.source}</span>
                            {selectedDriver.ignition !== undefined && (
                                <Badge variant="outline" className={cn("text-[9px] h-4", selectedDriver.ignition ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700")}>
                                    Motor: {selectedDriver.ignition ? "ENCENDIDO 🟢" : "APAGADO 🔴"}
                                </Badge>
                            )}
                        </div>
                        <h3 className="font-bold text-sm uppercase">{selectedDriver.name}</h3>
                        {selectedDriver.speed && (
                            <p className="text-xs font-bold text-blue-700 bg-blue-50 p-1 rounded border border-blue-100 flex justify-between">
                                <span>Velocidad Actual:</span>
                                <span>{selectedDriver.speed} km/h</span>
                            </p>
                        )}
                        <p className="text-[10px] text-muted-foreground italic text-right pt-1">
                            Sincronizado {formatDistanceToNow(selectedDriver.timestamp, { addSuffix: true, locale: es })}
                        </p>
                    </div>
                </InfoWindowF>
            )}
        </GoogleMap>
    )
}
