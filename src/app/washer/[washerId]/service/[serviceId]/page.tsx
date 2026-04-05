import { services } from '@/lib/data';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Clock, Car, Wrench, User } from 'lucide-react';
import Link from 'next/link';
import WashCompletionForm from '@/app/washer/components/wash-completion-form';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

export default function WashServiceDetailPage({ params }: { params: { serviceId: string, washerId: string } }) {
    const service = services.find(s => s.id === params.serviceId && s.driver.id === params.washerId);

    if (!service) {
        return <div className="p-4 text-center">Servicio de lavado no encontrado.</div>
    }

    const infoItems = [
        { icon: Clock, label: 'Hora Agendada', value: format(new Date(service.startTime), "d 'de' MMMM, HH:mm 'hrs'", { locale: es }) },
        { icon: Car, label: 'Vehículo', value: `${service.vehicle.model.manufacturer.name} ${service.vehicle.model.model}` },
        { icon: Car, label: 'Patente', value: service.vehicle.licensePlate },
        { icon: User, label: 'Cliente', value: service.client.name },
        { icon: Wrench, label: 'Servicio', value: service.serviceType.name },
    ];

    return (
        <main className="p-4 pb-20">
             <header className="mb-6">
                <Link href={`/washer/${params.washerId}`} className="text-sm text-primary hover:underline mb-2 block">&larr; Volver a mi agenda</Link>
                <h1 className="text-3xl font-bold tracking-tight">Detalle del Lavado</h1>
                <p className="text-muted-foreground">ID Servicio: #{service.id}</p>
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
                                    <span className="font-medium">{item.value}</span>
                                </div>
                            </div>
                        ))}
                    </CardContent>
                </Card>
                
                <WashCompletionForm service={service} />
            </div>
        </main>
    );
}
