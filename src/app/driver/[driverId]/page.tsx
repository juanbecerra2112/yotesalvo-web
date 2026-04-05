import { services, drivers } from '@/lib/data';
import Link from 'next/link';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ArrowRight, Clock, MapPin } from 'lucide-react';
import { ServiceStatus } from '@/lib/types';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

const statusColors: Record<ServiceStatus, string> = {
    'FINALIZADO': 'bg-green-500',
    'CERRADO': 'bg-green-700',
    'EN CURSO': 'bg-yellow-500',
    'ASIGNADO': 'bg-blue-500',
    'POR ASIGNAR': 'bg-orange-500',
    'ANULADO': 'bg-red-500',
    'FALLIDO': 'bg-red-700',
    'PENDIENTE REVISION': 'bg-gray-500',
    'SOLICITADO': 'bg-gray-500',
    'SOLICITADU': 'bg-gray-500',
};

const activeServiceStatuses: ServiceStatus[] = ['POR ASIGNAR', 'ASIGNADO', 'EN CURSO', 'PENDIENTE REVISION'];

export default function DriverDashboard({ params }: { params: { driverId: string }}) {
    const driver = drivers.find(d => d.id === params.driverId);
    if (!driver) {
        return <div className="p-4 text-center">Conductor no encontrado.</div>
    }

    const driverServices = services.filter(s => 
        s.driverId === params.driverId && 
        activeServiceStatuses.includes(s.status)
    );

    return (
        <main className="p-4 flex flex-col gap-6 pb-20">
            <header className="flex items-center gap-4">
                <Avatar className="h-16 w-16 border-2 border-primary">
                    <AvatarImage src={driver.profilePictureUrl} alt={driver.name} />
                    <AvatarFallback>{driver.name.substring(0,2)}</AvatarFallback>
                </Avatar>
                <div>
                    <p className="text-muted-foreground">Bienvenido,</p>
                    <h1 className="text-2xl font-bold">{driver.name}</h1>
                </div>
            </header>

            <section>
                <h2 className="text-xl font-semibold mb-4">Mis Servicios Asignados</h2>
                {driverServices.length > 0 ? (
                    <div className="space-y-4">
                    {driverServices.map(service => (
                        <Link href={`/driver/${driver.id}/service/${service.id}`} key={service.id} className="block group">
                            <Card className="transition-all duration-300 ease-in-out hover:border-primary">
                                <CardHeader>
                                    <div className="flex justify-between items-start">
                                        <CardTitle className="text-lg">{service.serviceTypeName}</CardTitle>
                                        <Badge variant={service.status === 'EN CURSO' ? 'secondary' : 'outline'}>
                                            <span className={`mr-2 h-2 w-2 rounded-full ${statusColors[service.status]}`}></span>
                                            {service.status}
                                        </Badge>
                                    </div>
                                    <p className="text-sm text-muted-foreground">{service.clientName}</p>
                                </CardHeader>
                                <CardContent className="space-y-3 text-sm">
                                    <div className="flex items-center gap-3">
                                        <Clock className="h-4 w-4 text-muted-foreground" />
                                        <span>{format(new Date(service.scheduledStartTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es })}</span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <MapPin className="h-4 w-4 text-muted-foreground" />
                                        <span>Desde: {service.origin}</span>
                                    </div>
                                </CardContent>
                                <CardFooter className="text-xs text-primary flex justify-end items-center">
                                    Ver detalles <ArrowRight className="h-4 w-4 ml-2 transition-transform group-hover:translate-x-1" />
                                </CardFooter>
                            </Card>
                        </Link>
                    ))}
                    </div>
                ) : (
                    <Card className="text-center p-8">
                        <p className="text-muted-foreground">No tienes servicios pendientes.</p>
                    </Card>
                )}
            </section>
        </main>
    );
}

    