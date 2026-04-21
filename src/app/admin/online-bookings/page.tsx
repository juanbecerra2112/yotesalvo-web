'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, doc, writeBatch, updateDoc } from 'firebase/firestore';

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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Eye, Loader2, Sparkles, ArrowRight, RefreshCw, Save } from 'lucide-react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { createServiceFromBooking, type WCOrderInput } from '@/ai/flows/create-service-from-booking-flow';
import { fetchWooCommerceOrders, updateWooCommerceOrderStatus } from '@/services/woocommerce';
import { cn } from '@/lib/utils';


// Interfaces to match WooCommerce API response
interface WCMetaData {
  key: string;
  value: string;
}

interface WCLineItem {
  name: string;
  meta_data: WCMetaData[];
  total?: string;
}

interface WCOrder extends WCOrderInput {
  date_created: string;
  status: string;
  payment_method_title: string;
  customer_ip_address: string;
  shipping: {
    address_1: string;
    note: string;
  };
  line_items: WCLineItem[];
  id: number; // Ensure id is number
}

export default function OnlineBookingsPage() {
  const [selectedOrder, setSelectedOrder] = useState<WCOrder | null>(null);
  const { toast } = useToast();
  const firestore = useFirestore();

  const [isSyncing, setIsSyncing] = useState(false);
  
  // State for AI service creation
  const [isCreatingService, setIsCreatingService] = useState(false);
  const [createdExpedientes, setCreatedExpedientes] = useState<Record<number, { expedienteId: string, mainServiceId: string }>>({});
  
  // State for status updates
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState('');

  // Use Firestore as the source of truth for orders
  const reservasRef = useMemoFirebase(() => firestore ? collection(firestore, 'reservas_online') : null, [firestore]);
  const reservasQuery = useMemoFirebase(() => reservasRef ? query(reservasRef, orderBy('date_created', 'desc')) : null, [reservasRef]);
  const { data: orders, isLoading: isLoadingOrders } = useCollection<WCOrder>(reservasQuery);

  const syncOrders = useCallback(async () => {
    if (!firestore) return;
    setIsSyncing(true);
    try {
        const fetchedOrders = await fetchWooCommerceOrders();
        
        if (fetchedOrders.length === 0) {
            toast({ title: "Sin Pedidos Nuevos", description: "No se encontraron pedidos nuevos en WooCommerce." });
            return;
        }

        const batch = writeBatch(firestore);
        fetchedOrders.forEach(order => {
            const docRef = doc(firestore, 'reservas_online', String(order.id));
            batch.set(docRef, order, { merge: true });
        });

        await batch.commit();

        toast({
            title: "Sincronización Completa",
            description: `${fetchedOrders.length} pedidos han sido sincronizados con la base de datos en tiempo real.`,
        });

    } catch(e: any) {
        toast({
            variant: "destructive",
            title: "Error de Sincronización",
            description: `No se pudieron cargar los pedidos: ${e.message}`,
        });
    } finally {
        setIsSyncing(false);
    }
  }, [firestore, toast]);
  
  // Effect to perform an initial sync on component mount
  useEffect(() => {
    if (firestore) {
        syncOrders();
    }
  }, [firestore, syncOrders]);

  
  // Update the status in the dialog when an order is selected
  useEffect(() => {
    if (selectedOrder) {
        setSelectedStatus(selectedOrder.status);
    }
  }, [selectedOrder]);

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
        'refunded': 'Reembolsado',
        'pending': 'Pendiente de Pago',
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
        toast({
            variant: "destructive",
            title: "Error al crear servicio",
            description: error.message || "No se pudo crear el expediente desde la reserva.",
        });
    } finally {
        setIsCreatingService(false);
    }
  };
  
  const handleUpdateStatus = async () => {
    if (!selectedOrder || !selectedStatus || selectedStatus === selectedOrder.status || !firestore) return;

    setIsUpdatingStatus(true);
    
    // First, update WooCommerce
    const result = await updateWooCommerceOrderStatus(selectedOrder.id, selectedStatus);

    if (result.success) {
        try {
            // Then, update Firestore to keep it in sync
            const orderRef = doc(firestore, 'reservas_online', String(selectedOrder.id));
            await updateDoc(orderRef, { status: selectedStatus });

            toast({
                title: "Estado Actualizado",
                description: `El pedido #${selectedOrder.id} ahora está "${getStatusText(selectedStatus)}".`,
            });
            // No need to update local state, useCollection will do it automatically
        } catch (dbError: any) {
             toast({
                variant: "destructive",
                title: "Error de Sincronización",
                description: `El estado se actualizó en WooCommerce pero falló al guardar en la base de datos local: ${dbError.message}`,
            });
        }
    } else {
        toast({
            variant: "destructive",
            title: "Error al Actualizar",
            description: result.message || "No se pudo actualizar el estado del pedido en WooCommerce.",
        });
    }
    
    setIsUpdatingStatus(false);
  };

  const wcOrderStatuses = [
    { value: 'pending', label: 'Pendiente de pago' },
    { value: 'processing', label: 'Procesando' },
    { value: 'on-hold', label: 'En espera' },
    { value: 'completed', label: 'Completado' },
    { value: 'cancelled', label: 'Cancelado' },
    { value: 'refunded', label: 'Reembolsado' },
    { value: 'failed', label: 'Fallido' },
  ];


  return (
    <>
      <div className="flex flex-col gap-6">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Reservas Online</h1>
            <p className="text-muted-foreground">
              Pedidos recibidos desde la tienda online y sincronizados en tiempo real.
            </p>
          </div>
          <Button onClick={syncOrders} disabled={isSyncing}>
            <RefreshCw className={cn("mr-2 h-4 w-4", isSyncing && "animate-spin")} />
            Sincronizar con WooCommerce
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
                {isLoadingOrders ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell><Skeleton className="h-5 w-16" /></TableCell>
                      <TableCell><Skeleton className="h-5 w-32" /></TableCell>
                      <TableCell><Skeleton className="h-6 w-24 rounded-full" /></TableCell>
                      <TableCell><Skeleton className="h-5 w-40" /></TableCell>
                      <TableCell className="text-right"><Skeleton className="h-5 w-20 ml-auto" /></TableCell>
                      <TableCell className="text-center"><Skeleton className="h-8 w-8 mx-auto" /></TableCell>
                    </TableRow>
                  ))
                ) : orders && orders.length > 0 ? (
                  orders.map((order) => (
                    <TableRow key={order.id} className="cursor-pointer hover:bg-muted/50" onClick={() => setSelectedOrder(order)}>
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
                      No se encontraron pedidos. Sincroniza con WooCommerce para ver los últimos datos.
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
                <div className="max-h-[60vh] overflow-y-auto p-4 space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        <div className="space-y-4">
                            <h3 className="font-semibold">General</h3>
                            <div className="text-sm space-y-2">
                                <p><strong>Fecha:</strong> {format(new Date(selectedOrder.date_created), "yyyy-MM-dd @ HH:mm", { locale: es })}</p>
                                <p><strong>Estado:</strong> {getStatusText(selectedOrder.status)}</p>
                            </div>
                        </div>
                        <div className="space-y-4">
                            <h3 className="font-semibold">Facturación</h3>
                             <div className="text-sm space-y-1 text-muted-foreground">
                                <p>{selectedOrder.billing.first_name} {selectedOrder.billing.last_name}</p>
                                <p>{selectedOrder.billing.rut}</p>
                                <p><strong>Correo:</strong> <a href={`mailto:${selectedOrder.billing.email}`} className="text-primary">{selectedOrder.billing.email}</a></p>
                                <p><strong>Teléfono:</strong> <a href={`tel:${selectedOrder.billing.phone}`} className="text-primary">{selectedOrder.billing.phone}</a></p>
                             </div>
                        </div>
                        <div className="space-y-4">
                            <h3 className="font-semibold">Envío</h3>
                            <div className="text-sm space-y-1 text-muted-foreground">
                                <p><strong>Dirección:</strong> {selectedOrder.shipping.address_1 || 'No especificada'}</p>
                                <p><strong>Nota:</strong> {selectedOrder.shipping.note || 'Sin notas'}</p>
                            </div>
                        </div>
                    </div>
                    <Separator />
                    <div>
                        <Table>
                            <TableHeader><TableRow><TableHead>Artículo</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
                            <TableBody>
                                {selectedOrder.line_items.map((item, index) => (
                                    <TableRow key={index}>
                                        <TableCell>
                                            <p className="font-medium">{item.name}</p>
                                            <div className="text-xs text-muted-foreground space-y-1 mt-2">
                                                {item.meta_data.map(meta => (<p key={meta.key}><strong>{meta.key}:</strong> {meta.value}</p>))}
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-right font-mono">${Number(item.total).toLocaleString('es-CL')}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                            <tfoot className="border-t"><TableRow><TableCell className="text-right font-medium">Total:</TableCell><TableCell className="text-right font-mono font-bold">${Number(selectedOrder.total).toLocaleString('es-CL')}</TableCell></TableRow></tfoot>
                        </Table>
                    </div>
                     <Separator />
                    <div className="p-1 space-y-4">
                        <h3 className="font-semibold">Actualizar Estado del Pedido</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                            <div className="space-y-2">
                                <Label htmlFor="status-select">Nuevo estado</Label>
                                <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                                    <SelectTrigger id="status-select"><SelectValue /></SelectTrigger>
                                    <SelectContent>{wcOrderStatuses.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
                                </Select>
                            </div>
                            <Button onClick={handleUpdateStatus} disabled={isUpdatingStatus || selectedStatus === selectedOrder.status}>
                                {isUpdatingStatus ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                Guardar Estado
                            </Button>
                        </div>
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
