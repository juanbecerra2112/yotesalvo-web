'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Plane, Loader2, AlertCircle, Clock, CheckCircle } from 'lucide-react';
import { getFlightInfo, type GetFlightInfoOutput } from '@/ai/flows/get-flight-info-flow';
import { useToast } from '@/hooks/use-toast';

interface FlightStatusCardProps {
  flightNumber: string;
  scheduledDate: string;
  origin?: string;
  destination?: string;
}

const statusIcons: Record<string, React.ReactNode> = {
    'aterrizó': <CheckCircle className="h-4 w-4 text-green-500" />,
    'en horario': <Clock className="h-4 w-4 text-blue-500" />,
    'retrasado': <Clock className="h-4 w-4 text-yellow-500" />,
    'cancelado': <AlertCircle className="h-4 w-4 text-red-500" />,
};

const getStatusIcon = (status: string) => {
    const lowerStatus = status.toLowerCase();
    for (const key in statusIcons) {
        if (lowerStatus.includes(key)) {
            return statusIcons[key];
        }
    }
    return <Plane className="h-4 w-4 text-muted-foreground" />;
};


export default function FlightStatusCard({ flightNumber, scheduledDate, origin, destination }: FlightStatusCardProps) {
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [flightInfo, setFlightInfo] = useState<GetFlightInfoOutput | null>(null);
    const { toast } = useToast();

    const handleFetchFlightInfo = async (e: React.MouseEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.stopPropagation();
        
        setIsLoading(true);
        setError(null);
        try {
            const result = await getFlightInfo({ 
                flightNumber, 
                scheduledDate,
                originCity: origin,
                destinationCity: destination
            });
            setFlightInfo(result);
        } catch (err: any) {
            console.error("Error fetching flight info:", err);
            setError("No se pudo obtener la información del vuelo. Inténtalo de nuevo.");
            toast({
                variant: 'destructive',
                title: 'Error de Búsqueda',
                description: err.message || 'No se pudo contactar al asistente de vuelos.',
            });
        } finally {
            setIsLoading(false);
        }
    };
    
    const hasTimeConflict = flightInfo?.scheduledTime && (flightInfo?.estimatedTime || flightInfo?.actualTime) && flightInfo.scheduledTime !== (flightInfo?.estimatedTime || flightInfo?.actualTime);
    const arrivalTime = flightInfo?.actualTime || flightInfo?.estimatedTime || flightInfo?.scheduledTime;

    return (
        <div className="space-y-3">
             <div className="flex items-center gap-3">
                <Plane className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                <div>
                    <p className="text-muted-foreground text-xs">Vuelo de Referencia</p>
                    <p className="font-semibold">{flightNumber}</p>
                </div>
            </div>

            {error && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}

            {flightInfo ? (
                <div className="p-3 rounded-lg bg-muted/50 space-y-2 animate-in fade-in-50">
                    <div className="flex justify-between items-center text-sm">
                        <span className="font-medium flex items-center gap-2">
                           {getStatusIcon(flightInfo.status)}
                           {flightInfo.status}
                        </span>
                        {flightInfo.scheduledTime && hasTimeConflict ? (
                            <div className="flex flex-col items-end">
                                <span className="text-xs text-muted-foreground line-through">{flightInfo.scheduledTime}</span>
                                <span className="font-bold text-base text-destructive">{arrivalTime}</span>
                            </div>
                        ) : (
                             <span className="font-bold text-base">{arrivalTime}</span>
                        )}
                    </div>
                     {flightInfo.originCity && flightInfo.destinationCity && (
                        <div className="text-xs text-muted-foreground flex items-center justify-between">
                            <span>{flightInfo.originCity} &rarr; {flightInfo.destinationCity}</span>
                             <div>
                                {flightInfo.terminal && <span className="mr-2">Terminal: {flightInfo.terminal}</span>}
                                {flightInfo.gate && <span>Puerta: {flightInfo.gate}</span>}
                            </div>
                        </div>
                    )}
                </div>
            ) : (
                 <Button onClick={handleFetchFlightInfo} disabled={isLoading} className="w-full">
                    {isLoading ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                       <Plane className="mr-2 h-4 w-4" />
                    )}
                    {isLoading ? 'Buscando...' : 'Ver Estado del Vuelo'}
                </Button>
            )}

            <p className="text-xs text-muted-foreground text-center">
                El estado del vuelo es referencial y no cambia la hora del servicio.
            </p>
        </div>
    );
}
