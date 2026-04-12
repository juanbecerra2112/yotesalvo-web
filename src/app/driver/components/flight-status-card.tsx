'use client';

import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Plane, Loader2, AlertCircle, Clock, CheckCircle } from 'lucide-react';
import { getFlightInfo, type GetFlightInfoOutput } from '@/ai/flows/get-flight-info-flow';
import { useToast } from '@/hooks/use-toast';
import { Separator } from '@/components/ui/separator';

interface FlightStatusCardProps {
  flightNumber: string;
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


export default function FlightStatusCard({ flightNumber }: FlightStatusCardProps) {
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [flightInfo, setFlightInfo] = useState<GetFlightInfoOutput | null>(null);
    const { toast } = useToast();

    const handleFetchFlightInfo = async () => {
        setIsLoading(true);
        setError(null);
        try {
            const result = await getFlightInfo({ flightNumber });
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

    const InfoRow = ({ label, value }: { label: string; value?: string | null }) => {
        if (!value) return null;
        return (
            <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{label}</span>
                <span className="font-medium">{value}</span>
            </div>
        );
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-3">
                    <Plane className="h-5 w-5 text-primary" />
                    <span>Vuelo {flightNumber}</span>
                </CardTitle>
                 <CardDescription>
                    Información de vuelo en tiempo real.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                {error && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Error</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}

                {flightInfo && (
                    <div className="space-y-3 animate-in fade-in-50">
                        <div className="flex items-center gap-2 p-3 rounded-lg bg-muted">
                            {getStatusIcon(flightInfo.status)}
                            <span className="text-base font-bold">{flightInfo.status}</span>
                        </div>
                        <div className="space-y-2 text-sm">
                           <InfoRow label="Programado" value={flightInfo.scheduledTime} />
                           <InfoRow label="Estimado" value={flightInfo.estimatedTime} />
                           <InfoRow label="Real" value={flightInfo.actualTime} />
                        </div>
                        <Separator />
                        <div className="flex justify-between text-sm">
                           <InfoRow label="Terminal" value={flightInfo.terminal} />
                           <InfoRow label="Puerta" value={flightInfo.gate} />
                        </div>
                    </div>
                )}
                
                <Button onClick={handleFetchFlightInfo} disabled={isLoading} className="w-full">
                    {isLoading ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                       <Plane className="mr-2 h-4 w-4" />
                    )}
                    {isLoading ? 'Buscando...' : (flightInfo ? 'Actualizar Estado' : 'Ver Estado del Vuelo')}
                </Button>

                <Alert>
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Información Referencial</AlertTitle>
                    <AlertDescription>
                        El estado del vuelo es solo para fines informativos y no modifica la hora programada del servicio.
                    </AlertDescription>
                </Alert>
            </CardContent>
        </Card>
    );
}
