
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import { useForm, Controller, useFieldArray } from 'react-hook-form';
import type { Driver } from '@/lib/types';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Combobox } from '@/components/ui/combobox';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PlusCircle, Trash2, Bell, Loader2 } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const notificationEvents = [
  { id: 'asignacion', label: 'Asignación de Servicio' },
  { id: 'desasignacion', label: 'Desasignación de Servicio' },
  { id: 'finalizacion', label: 'Finalización de Servicio' },
  { id: 'reporteProduccion', label: 'Reporte de Producción' },
  { id: 'serviciosPendientes', label: 'Alerta Servicios Pendientes' },
  { id: 'agendaDiaria', label: 'Agenda del Día Siguiente' },
];

export default function NotificationManagerPage() {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();
  const [selectedDriverId, setSelectedDriverId] = useState('');
  
  const { control, watch, setValue, getValues, handleSubmit } = useForm({
    defaultValues: {
      whatsappPrincipal: '',
      emailOperativo: '',
      contactosCopia: [] as { type: string; value: string }[],
      preferencias: notificationEvents.reduce((acc, event) => {
        (acc as any)[event.id] = { whatsapp: false, email: false };
        return acc;
      }, {} as Record<string, { whatsapp: boolean, email: boolean }>)
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'contactosCopia'
  });

  const driversQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'drivers') : null, [firestore, user]);
  const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

  const driverOptions = useMemo(() => {
    if (!drivers) return [];
    return [...drivers].filter(d => d.isActive).sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(d => ({
      value: d.id,
      label: `${d.name} ${d.lastName1 || ''}`.trim(),
    }));
  }, [drivers]);

  const selectedDriver = useMemo(() => {
      return drivers?.find(d => d.id === selectedDriverId)
  }, [drivers, selectedDriverId]);

  useEffect(() => {
      if (selectedDriver) {
          setValue('whatsappPrincipal', selectedDriver.phone || '');
          setValue('emailOperativo', selectedDriver.email || '');
          // Here you would fetch and set saved notification preferences
      }
  }, [selectedDriver, setValue]);

  const onSubmit = (data: any) => {
      console.log('Guardando preferencias para:', selectedDriverId, data);
      // Here you would implement the logic to save the data to Firestore
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Configuración de Alertas Operativas</h1>
        <p className="text-muted-foreground">
          Gestiona los canales y destinatarios de las notificaciones automáticas.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Selección de Colaborador</CardTitle>
          <CardDescription>
            Busca y selecciona al colaborador para configurar sus preferencias de notificación.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoadingDrivers ? (
            <Skeleton className="h-10 w-full" />
          ) : (
            <Combobox
              options={driverOptions}
              value={selectedDriverId}
              onChange={setSelectedDriverId}
              placeholder="Buscar colaborador..."
              searchPlaceholder="Escribe para buscar..."
              notFoundMessage="No se encontraron colaboradores."
            />
          )}
        </CardContent>
      </Card>
      
      {selectedDriver && (
        <form onSubmit={handleSubmit(onSubmit)}>
            <div className="space-y-6">
                <Card>
                    <CardHeader>
                        <CardTitle>Canales de Destino</CardTitle>
                        <CardDescription>Define los contactos principales y secundarios para las alertas.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-2">
                                <Label htmlFor="whatsappPrincipal">WhatsApp Principal</Label>
                                <Input id="whatsappPrincipal" {...control.register('whatsappPrincipal')} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="emailOperativo">Email Operativo</Label>
                                <Input id="emailOperativo" type="email" {...control.register('emailOperativo')} />
                            </div>
                        </div>
                        <Separator />
                        <div>
                            <h3 className="text-sm font-medium mb-2">Contactos en Copia (CC)</h3>
                            <div className="space-y-3">
                                {fields.map((field, index) => (
                                    <div key={field.id} className="flex items-center gap-2">
                                        <Controller
                                            name={`contactosCopia.${index}.type`}
                                            control={control}
                                            render={({ field }) => (
                                                <Select onValueChange={field.onChange} defaultValue={field.value}>
                                                    <SelectTrigger className="w-[120px]"><SelectValue /></SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="email">Email</SelectItem>
                                                        <SelectItem value="whatsapp">WhatsApp</SelectItem>
                                                    </SelectContent>
                                                </Select>
                                            )}
                                        />
                                        <Input {...control.register(`contactosCopia.${index}.value`)} placeholder="Correo o número de teléfono" className="flex-1" />
                                        <Button type="button" variant="ghost" size="icon" onClick={() => remove(index)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                    </div>
                                ))}
                                <Button type="button" variant="outline" size="sm" onClick={() => append({ type: 'email', value: '' })}><PlusCircle className="mr-2 h-4 w-4" /> Agregar Copia</Button>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Matriz de Eventos</CardTitle>
                        <CardDescription>Activa o desactiva las notificaciones para cada evento y canal.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[250px] font-semibold">Evento</TableHead>
                                        <TableHead className="text-center font-semibold">WhatsApp</TableHead>
                                        <TableHead className="text-center font-semibold">Email</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {notificationEvents.map((event, index) => (
                                        <TableRow key={event.id} className="even:bg-slate-50">
                                            <TableCell className="font-medium">{event.label}</TableCell>
                                            <TableCell className="text-center">
                                                <Controller name={`preferencias.${event.id}.whatsapp`} control={control} render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />} />
                                            </TableCell>
                                            <TableCell className="text-center">
                                                <Controller name={`preferencias.${event.id}.email`} control={control} render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />} />
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>

                 <div className="flex justify-end">
                    <Button type="submit">
                        Guardar Cambios
                    </Button>
                </div>
            </div>
        </form>
      )}
    </div>
  );
}

