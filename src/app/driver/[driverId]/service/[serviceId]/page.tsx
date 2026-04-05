import { services } from '@/lib/data';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Clock, MapPin, User, Car, Wrench, Phone } from 'lucide-react';
import Link from 'next/link';
import ServiceCompletionForm from '@/app/driver/components/service-completion-form';

export default function ServiceDetailPage({ params }: { params: { serviceId: string, driverId: string } }) {
    const service = services.find(s => s.id === params.serviceId);

    if (!service) {
        return <div className="p-4 text-center">Servicio no encontrado.</div>
    }

    const infoItems = [
        { icon: Clock, label: 'Hora', value: new Date(service.scheduledStartTime).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' }) },
        { icon: User, label: 'Cliente', value: service.clientName },
        { icon: Phone, label: 'Teléfono Cliente', value: service.client?.phone, href: `tel:${service.client?.phone}`},
        { icon: MapPin, label: 'Origen', value: service.origin },
        { icon: MapPin, label: 'Destino', value: service.destination },
        { icon: Car, label: 'Vehículo', value: `${service.vehicleManufacturerName} ${service.vehicleModelName}` },
        { icon: Wrench, label: 'Servicio', value: service.serviceTypeName },
    ];

    return (
        <main className="p-4 pb-20">
             <header className="mb-6">
                <Link href={`/driver/${params.driverId}`} className="text-sm text-primary hover:underline mb-2 block">&larr; Volver a mis servicios</Link>
                <h1 className="text-3xl font-bold tracking-tight">Detalle del Servicio</h1>
                <p className="text-muted-foreground">#{service.id}</p>
            </header>

            <div className="space-y-6">
                <Card>
                    <CardHeader>
                        <CardTitle>Información del Servicio</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {infoItems.map((item, index) => (
                            <div key={index} className="flex items-start gap-4 text-sm">
                                <item.icon className="h-5 w-5 text-muted-foreground mt-0.5 flex-shrink-0" />
                                <div className="flex flex-col">
                                    <span className="text-muted-foreground">{item.label}</span>
                                    {item.href ? (
                                        <a href={item.href} className="font-medium text-primary hover:underline">{item.value}</a>
                                    ) : (
                                        <span className="font-medium">{item.value}</span>
                                    )}
                                </div>
                            </div>
                        ))}
                    </CardContent>
                </Card>

                <Separator />
                
                <ServiceCompletionForm service={service} />
            </div>
        </main>
    );
}

    