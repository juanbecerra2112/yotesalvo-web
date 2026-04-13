'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link'; // Import Link
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Eye, Loader2, Sparkles, ArrowRight, RefreshCw } from 'lucide-react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { createServiceFromBooking } from '@/ai/flows/create-service-from-booking-flow';
import { FirestorePermissionError } from '@/firebase/errors';
import { cn } from '@/lib/utils';


// Mock data structure based on WooCommerce API and image
interface WCMetaData {
  key: string;
  value: string;
}

interface WCLineItem {
  id: number;
  name: string;
  quantity: number;
  total: string;
  meta_data: WCMetaData[];
}

interface WCOrder {
  id: number;
  date_created: string;
  status: string;
  total: string;
  billing: {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    address_1: string;
    address_2: string;
    city: string;
    state: string;
    company: string; // From another field in Woo
    rut: string; // Custom field
  };
  shipping: {
    address_1: string;
    note: string; // customer_note
  };
  line_items: WCLineItem[];
  payment_method_title: string;
  customer_ip_address: string;
}

// Placeholder data reflecting the image provided
const mockOrders: WCOrder[] = [
  {
    id: 907,
    date_created: '2026-04-12T20:00:00', // "hace 10 horas"
    status: 'processing',
    total: '67830',
    billing: {
      first_name: 'Javiera',
      last_name: 'Verdugo Oyarzún',
      email: 'j.verdugo@example.com',
      phone: '+56987654321',
      address_1: 'Av. Ejemplo 456',
      address_2: '',
      city: 'SANTIAGO',
      state: 'Metropolitana',
      company: '',
      rut: '20.123.456-K',
    },
    shipping: {
      address_1: 'Sin dirección de envío configurada.',
      note: 'Dejar en conserjería si no estoy.',
    },
    line_items: [
      {
        id: 4,
        name: 'Servicio de Traslado + Lavado',
        quantity: 1,
        total: '67830',
        meta_data: [
          { key: 'Servicio', value: 'Traslado y Lavado' },
          { key: 'Vehículo', value: 'Mazda 3 | ABCD12' },
        ],
      },
    ],
    payment_method_title: 'Webpay',
    customer_ip_address: '181.1.2.3',
  },
  {
    id: 906,
    date_created: '2026-04-12T17:52:00',
    status: 'processing',
    total: '61880',
    billing: {
      first_name: 'Guillermo',
      last_name: 'Cerda Bugueño',
      email: 'cerdab2000@gmail.com',
      phone: '+56944769525',
      address_1: '1388',
      address_2: 'Apt. 804',
      city: 'QUILPUÉ',
      state: 'Valparaiso',
      company: 'RUT Persona o Empresa: 10.580.218-8', // This seems to be the company RUT from the image
      rut: '10.580.218-8',
    },
    shipping: {
      address_1: 'Sin dirección de envío configurada.',
      note: 'Llamar antes',
    },
    line_items: [
      {
        id: 1,
        name: 'Servicio Yotesalvo',
        quantity: 1,
        total: '61880',
        meta_data: [
          { key: 'Servicio', value: 'Custodia Aeropuerto' },
          { key: 'Ida', value: '2026-04-13 | 16:00' },
          { key: 'Vuelta', value: '2026-04-17 | 16:00' },
          { key: 'Dias', value: '4' },
          { key: 'Vuelo', value: 'Nacional' },
          { key: 'Lavado', value: 'Sí' },
          { key: 'Cliente Info', value: 'Guillermo Antonio Cerda Bugueño | RUT: 10.580.218-8' },
          { key: 'Contacto', value: 'Tel: 944769525 | Correo: cerdab2000@gmail.com' },
          { key: 'Vehículo', value: 'Hiunday Santa Fe (Negro) | JVJR22' },
        ],
      },
    ],
    payment_method_title: 'Flow',
    customer_ip_address: '149.20.193.180',
  },
    {
    id: 905,
    date_created: '2026-04-11T14:30:00',
    status: 'processing',
    total: '17990',
    billing: {
      first_name: 'Joaquin',
      last_name: 'Villegas Egaña',
      email: 'j.villegas@example.com',
      phone: '+56911223344',
      address_1: 'Av. Ejemplo 123',
      address_2: '',
      city: 'SANTIAGO',
      state: 'Metropolitana',
      company: '',
      rut: '18.123.456-7',
    },
    shipping: {
      address_1: 'Sin dirección de envío configurada.',
      note: '',
    },
    line_items: [
      {
        id: 2,
        name: 'Lavado Full',
        quantity: 1,
        total: '17990',
        meta_data: [
            { key: 'Servicio', value: 'LAVADO' },
            { key: 'Vehículo', value: 'Kia Sportage | LMNP78' },
        ],
      },
    ],
    payment_method_title: 'Webpay',
    customer_ip_address: '200.10.20.30',
  },
];

export default function OnlineBookingsPage() {
  const [orders, setOrders] = useState<WCOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState<WCOrder | null>(null);
  const { toast } = useToast();
  const [isCreatingService, setIsCreatingService] = useState(false);
  const [createdExpedientes, setCreatedExpedientes] = useState<Record<number, { expedienteId: string, mainServiceId: string }>>({});


  const fetchOrders = useCallback(async () => {
    setIsLoading(true);
    // TODO: Replace with a server action or API route to fetch from WooCommerce
    await new Promise(resolve => setTimeout(resolve, 1000));
    const processingOrders = mockOrders.filter(order => order.status === 'processing');
    setOrders(processingOrders);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const getStatusVariant = (status: string) => {
    switch (status.toLowerCase()) {
      case 'processing': return 'secondary';
      case 'completed': return 'default';
      case 'on-hold': return 'outline';
      case 'cancelled': case 'failed': case 'refunded': return 'destructive';
      default: return 'outline';
    }
  };

  const getStatusText = (status: string) => {
    const statusMap: { [key: string]: string } = {
        'processing': 'Procesando',
        'completed': 'Completado',
        'on-hold': 'En Espera',
        'cancelled': 'Cancelado',
        'failed': 'Fallido',
        'refunded': 'Reembolsado'
    };
    return statusMap[status.toLowerCase()] || status;
  }
  
  const handleCreateService = async () => {
    if (!selectedOrder) return;

    setIsCreatingService(true);
    try {
        const result = await createServiceFromBooking(selectedOrder);
        setCreatedExpedientes(prev => ({
            ...prev,
            [selectedOrder.id]: { expedienteId: result.expedienteId, mainServiceId: result.mainServiceId }
        }));
        toast({
            title: "Éxito",
            description: `Expediente ${result.expedienteId.substring(0, 7)}... creado.`,
        });
    } catch (error: any) {
        console.error("Error creating service from booking:", error);
        if (error.message && error.message.includes('insufficient permissions')) {
            const permissionError = new FirestorePermissionError({
                path: 'clients/{clientId} & services/{serviceId}',
                operation: 'write',
                requestResourceData: { 
                    description: "Batch write to create client and services from WooCommerce order.",
                    orderId: selectedOrder.id,
                 },
            });
            // This will be caught by the global error handler
            throw permissionError;
        } else {
             toast({
                variant: "destructive",
                title: "Error al crear servicio",
                description: error.message || "No se pudo crear el expediente desde la reserva.",
            });
        }
    } finally {
        setIsCreatingService(false);
    }
  };


  return (
    <>
      <div className="flex flex-col gap-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Reservas Online</h1>
            <p className="text-muted-foreground">
              Pedidos recibidos desde la tienda online de WooCommerce.
            </p>
          </div>
          <Button onClick={fetchOrders} disabled={isLoading}>
            <RefreshCw className={cn("mr-2 h-4 w-4", isLoading && "animate-spin")} />
            Actualizar
          </Button>
        </header>

        <Card>
          <CardHeader>
            <CardTitle>Últimos Pedidos</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pedido</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-center">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell><Skeleton className="h-5 w-16" /></TableCell>
                      <TableCell><Skeleton className="h-5 w-32" /></TableCell>
                      <TableCell><Skeleton className="h-6 w-24 rounded-full" /></TableCell>
                      <TableCell><Skeleton className="h-5 w-40" /></TableCell>
                      <TableCell className="text-right"><Skeleton className="h-5 w-20 ml-auto" /></TableCell>
                      <TableCell className="text-center"><Skeleton className="h-8 w-8 mx-auto" /></TableCell>
                    </TableRow>
                  ))
                ) : orders.length > 0 ? (
                  orders.map((order) => (
                    <TableRow key={order.id} className="cursor-pointer" onClick={() => setSelectedOrder(order)}>
                      <TableCell className="font-medium">#{order.id}</TableCell>
                      <TableCell>{format(new Date(order.date_created), "d 'de' MMMM, yyyy", { locale: es })}</TableCell>
                      <TableCell>
                        <Badge variant={getStatusVariant(order.status)}>
                            {getStatusText(order.status)}
                        </Badge>
                      </TableCell>
                      <TableCell>{order.billing.first_name} {order.billing.last_name}</TableCell>
                      <TableCell className="text-right font-mono">${Number(order.total).toLocaleString('es-CL')}</TableCell>
                      <TableCell className="text-center">
                        <Button variant="ghost" size="icon">
                          <Eye className="h-4 w-4" />
                          <span className="sr-only">Ver Detalle</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                      No se encontraron pedidos.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
      
      <Dialog open={!!selectedOrder} onOpenChange={(open) => !open && setSelectedOrder(null)}>
        <DialogContent className="max-w-4xl">
            {selectedOrder && (
                <>
                <DialogHeader>
                    <DialogTitle>Detalles del Pedido #{selectedOrder.id}</DialogTitle>
                    <DialogDescription>
                        Pagado a través de {selectedOrder.payment_method_title}. Pagado el {format(new Date(selectedOrder.date_created), "dd/MM/yyyy '@' h:mm a", { locale: es })}. IP del cliente: {selectedOrder.customer_ip_address}
                    </DialogDescription>
                </DialogHeader>
                <div className="max-h-[70vh] overflow-y-auto p-4 space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {/* General */}
                        <div className="space-y-4">
                            <h3 className="font-semibold">General</h3>
                            <div className="text-sm space-y-2">
                                <p><strong>Fecha de creación:</strong> {format(new Date(selectedOrder.date_created), "yyyy-MM-dd @ HH:mm", { locale: es })}</p>
                                <p><strong>Estado:</strong> {getStatusText(selectedOrder.status)}</p>
                                <p><strong>Cliente:</strong> {selectedOrder.billing.first_name} {selectedOrder.billing.last_name}</p>
                            </div>
                        </div>
                        {/* Facturación */}
                        <div className="space-y-4">
                            <h3 className="font-semibold">Facturación</h3>
                             <div className="text-sm space-y-1 text-muted-foreground">
                                <p>{selectedOrder.billing.rut}</p>
                                <p>{selectedOrder.billing.first_name} {selectedOrder.billing.last_name}</p>
                                <p>{selectedOrder.billing.address_1}, {selectedOrder.billing.address_2}</p>
                                <p>{selectedOrder.billing.city}, {selectedOrder.billing.state}</p>
                                <p><strong>Correo:</strong> <a href={`mailto:${selectedOrder.billing.email}`} className="text-primary">{selectedOrder.billing.email}</a></p>
                                <p><strong>Teléfono:</strong> <a href={`tel:${selectedOrder.billing.phone}`} className="text-primary">{selectedOrder.billing.phone}</a></p>
                             </div>
                        </div>
                         {/* Envío */}
                        <div className="space-y-4">
                            <h3 className="font-semibold">Envío</h3>
                            <div className="text-sm space-y-1 text-muted-foreground">
                                <p><strong>Dirección:</strong> {selectedOrder.shipping.address_1}</p>
                                <p><strong>Nota:</strong> {selectedOrder.shipping.note}</p>
                            </div>
                        </div>
                    </div>
                    <Separator />
                    {/* Items */}
                    <div>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Artículo</TableHead>
                                    <TableHead className="text-right">Total</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {selectedOrder.line_items.map(item => (
                                    <TableRow key={item.id}>
                                        <TableCell>
                                            <p className="font-medium">{item.name}</p>
                                            <div className="text-xs text-muted-foreground space-y-1 mt-2">
                                                {item.meta_data.map(meta => (
                                                    <p key={meta.key}><strong>{meta.key}:</strong> {meta.value}</p>
                                                ))}
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-right font-mono">${Number(item.total).toLocaleString('es-CL')}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                            <tfoot className="border-t">
                                <TableRow>
                                    <TableCell className="text-right font-medium">Subtotal de artículos:</TableCell>
                                    <TableCell className="text-right font-mono">${Number(selectedOrder.total).toLocaleString('es-CL')}</TableCell>
                                </TableRow>
                                 <TableRow>
                                    <TableCell className="text-right font-medium">Total del pedido:</TableCell>
                                    <TableCell className="text-right font-mono font-bold">${Number(selectedOrder.total).toLocaleString('es-CL')}</TableCell>
                                </TableRow>
                            </tfoot>
                        </Table>
                    </div>
                </div>
                 <DialogFooter className="pt-4 pr-4">
                    {createdExpedientes[selectedOrder.id] ? (
                        <Button asChild>
                            <Link href={`/admin/services/${createdExpedientes[selectedOrder.id].mainServiceId}`}>
                                Ver Expediente Creado
                                <ArrowRight className="ml-2 h-4 w-4" />
                            </Link>
                        </Button>
                    ) : (
                        <Button onClick={handleCreateService} disabled={isCreatingService}>
                            {isCreatingService ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                            {isCreatingService ? 'Creando Servicio...' : 'Crear Expediente con IA'}
                        </Button>
                    )}
                </DialogFooter>
                </>
            )}
        </DialogContent>
      </Dialog>
    </>
  );
}
