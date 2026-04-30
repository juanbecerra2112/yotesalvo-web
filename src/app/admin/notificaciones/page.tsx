'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, doc, query, where, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { useForm, Controller, useFieldArray } from 'react-hook-form';
import type { Driver, NotificationSettings } from '@/lib/types';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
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
import { PlusCircle, Trash2, Bell, Loader2, Calendar } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';


const notificationEvents = [
  { id: 'asignacion', label: 'Asignación de Servicio' },
  { id: 'desasignacion', label: 'Desasignación de Servicio' },
  { id: 'finalizacion', label: 'Finalización de Servicio' },
  { id: 'reporteProduccion', label: 'Reporte de Producción' },
  { id: 'serviciosPendientes', label: 'Alerta Servicios Pendientes' },
  { id: 'agendaDiaria', label: 'Agenda del Día Siguiente' },
];

const templateVariables = [
    '{{conductor_nombre}}',
    '{{prestacion}}',
    '{{fecha}}',
    '{{hora}}',
    '{{origen}}',
    '{{destino}}',
    '{{vehiculo_marca}}',
    '{{vehiculo_modelo}}',
    '{{vehiculo_patente}}',
    '{{cliente_nombre}}',
    '{{cliente_telefono}}',
    '{{cliente_email}}',
    '{{cliente_id}}',
    '{{tabla_agenda}}',
];


export default function NotificationManagerPage() {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();
  const { toast } = useToast();
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  
  const defaultPreferences = useMemo(() => notificationEvents.reduce((acc, event) => {
    (acc as any)[event.id] = { whatsapp: false, email: false };
    return acc;
  }, {} as Record<string, { whatsapp: boolean, email: boolean }>), []);

  const { control, watch, setValue, handleSubmit, reset } = useForm({
    defaultValues: {
      whatsappPrincipal: '',
      emailOperativo: '',
      contactosCopia: [] as { type: string; value: string }[],
      preferencias: defaultPreferences
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'contactosCopia'
  });

  const driversQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'drivers') : null, [firestore, user]);
  const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);
  
  // State for Template Editor
  const [selectedTemplateEvent, setSelectedTemplateEvent] = useState('asignacion');
  const [templateSubject, setTemplateSubject] = useState('');
  const [templateBody, setTemplateBody] = useState('');
  const [isLoadingTemplate, setIsLoadingTemplate] = useState(false);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);

  const defaultTemplates: Record<string, { subject: string, body: string }> = useMemo(() => ({
    asignacion: {
        subject: "NUEVA ASIGNACIÓN: {{prestacion}} - Patente: {{vehiculo_patente}}",
        body: `Hola {{conductor_nombre}},\n\nSe te ha asignado un nuevo servicio logístico. Por favor, revisa los detalles a continuación y dirígete al punto de origen en la fecha y hora indicadas.\n\nDETALLES DEL SERVICIO:\n- Expediente: {{cliente_id}}\n- Tipo de Prestación: {{prestacion}}\n- Fecha Programada: {{fecha}}\n- Hora Presentación: {{hora}}\n\nDATOS DEL VEHÍCULO:\n- Patente: {{vehiculo_patente}}\n- Marca y Modelo: {{vehiculo_marca}} {{vehiculo_modelo}}\n\nRUTA:\n- Origen: {{origen}}\n- Destino: {{destino}}\n\nDATOS DEL CLIENTE:\n- Nombre: {{cliente_nombre}}\n- Teléfono: {{cliente_telefono}}\n\nRecuerda ingresar a tu Portal de Colaborador en YoTeSalvo.cl para iniciar la bitácora.\n\nAtentamente,\nEquipo de Operaciones YoTeSalvo.cl`
    },
    desasignacion: {
        subject: "ALERTA: Servicio Desasignado - Expediente: {{cliente_id}}",
        body: `Hola {{conductor_nombre}},\n\nTe informamos que el servicio de {{prestacion}} con patente {{vehiculo_patente}} ha sido desasignado de tu agenda.\n\nIMPORTANTE: Por favor, NO considerar este servicio. Si ya estabas en ruta, comunícate inmediatamente con la coordinación vía WhatsApp al +56995997808.\n\nAtentamente,\nEquipo de Operaciones YoTeSalvo.cl`
    },
    finalizacion: {
        subject: "SERVICIO FINALIZADO: {{prestacion}} - Expediente: {{cliente_id}}",
        body: `Hola {{conductor_nombre}},\n\nEl servicio de {{prestacion}} para el cliente {{cliente_nombre}} (Patente: {{vehiculo_patente}}) ha sido marcado como FINALIZADO exitosamente.\n\nLos valores de este servicio ya están disponibles para revisión en tu panel de producción.\n\nPuedes revisar tus ganancias aquí: https://yotesalvoapp.cl/driver/{{driver_id}}/production\n\nAtentamente,\nEquipo de Operaciones YoTeSalvo.cl`
    },
    agendaDiaria: {
        subject: "📅 Tu Agenda de servicios YOTESALVO.CL: Servicios para los próximos días",
        body: `Hola {{conductor_nombre}},\n\nAdjuntamos el resumen de tus servicios confirmados para los próximos días:\n\n{{tabla_agenda}}\n\nRecuerda estar atento a tus notificaciones por cualquier cambio de último minuto.\n\nAtentamente,\nEquipo de Operaciones YoTeSalvo.cl`
    }
  }), []);

  // Effect to load template from Firestore or use default
  useEffect(() => {
    const fetchTemplate = async () => {
        if (!firestore || !selectedTemplateEvent) return;
        
        setIsLoadingTemplate(true);
        const templateId = selectedTemplateEvent.replace(/\s+/g, '_');
        const docRef = doc(firestore, 'plantillas_notificaciones', templateId);

        try {
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                const data = docSnap.data();
                setTemplateSubject(data.asunto || '');
                setTemplateBody(data.cuerpo || '');
            } else {
                const defaultTemplate = defaultTemplates[selectedTemplateEvent];
                if (defaultTemplate) {
                    setTemplateSubject(defaultTemplate.subject);
                    setTemplateBody(defaultTemplate.body);
                } else {
                    setTemplateSubject('');
                    setTemplateBody('');
                }
            }
        } catch (error: any) {
            const permissionError = new FirestorePermissionError({
                path: docRef.path,
                operation: 'get',
            });
            errorEmitter.emit('permission-error', permissionError);
        } finally {
            setIsLoadingTemplate(false);
        }
    };
    fetchTemplate();
  }, [firestore, selectedTemplateEvent, defaultTemplates]);


  const handleSaveTemplate = async () => {
      if (!firestore || !selectedTemplateEvent) {
           toast({ variant: 'destructive', title: 'Error', description: 'No se puede guardar sin una plantilla seleccionada.' });
           return;
      }

      setIsSavingTemplate(true);
      const templateId = selectedTemplateEvent.replace(/\s+/g, '_');
      const docRef = doc(firestore, 'plantillas_notificaciones', templateId);
      
      const data = {
          asunto: templateSubject,
          cuerpo: templateBody,
          actualizadoEn: new Date(),
      };

      setDoc(docRef, data, { merge: true })
        .then(() => {
          toast({ title: '¡Éxito!', description: 'La plantilla ha sido guardada correctamente.' });
          setIsSavingTemplate(false);
        })
        .catch(async (error) => {
          const permissionError = new FirestorePermissionError({
              path: docRef.path,
              operation: 'update',
              requestResourceData: data,
          });
          errorEmitter.emit('permission-error', permissionError);
          setIsSavingTemplate(false);
        });
  };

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
        const settings = selectedDriver.notificationSettings as NotificationSettings | undefined;
        reset({
            whatsappPrincipal: settings?.whatsappPrincipal || selectedDriver.phone || '',
            emailOperativo: settings?.emailOperativo || selectedDriver.email || '',
            contactosCopia: settings?.contactosCopia || [],
            preferencias: settings?.preferencias ? { ...defaultPreferences, ...settings.preferencias } : defaultPreferences,
        });
    } else {
        reset({
            whatsappPrincipal: '',
            emailOperativo: '',
            contactosCopia: [],
            preferencias: defaultPreferences,
        });
    }
  }, [selectedDriver, reset, defaultPreferences]);


  const onSubmit = async (data: any) => {
      if (!firestore || !selectedDriverId) {
          toast({ variant: 'destructive', title: 'Error', description: 'Por favor, selecciona un colaborador.' });
          return;
      }

      setIsSaving(true);
      const driverRef = doc(firestore, 'drivers', selectedDriverId);
      
      const notificationSettings = {
          whatsappPrincipal: data.whatsappPrincipal,
          emailOperativo: data.emailOperativo,
          contactosCopia: data.contactosCopia,
          preferencias: data.preferencias,
      };
      
      updateDoc(driverRef, { notificationSettings })
        .then(() => {
          toast({ title: 'Preferencias Guardadas', description: 'La configuración de notificación ha sido guardada.' });
          setIsSaving(false);
        })
        .catch(async (error) => {
          const permissionError = new FirestorePermissionError({
              path: driverRef.path,
              operation: 'update',
              requestResourceData: { notificationSettings },
          });
          errorEmitter.emit('permission-error', permissionError);
          setIsSaving(false);
        });
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Configuración de Alertas Operativas</h1>
        <p className="text-muted-foreground">
          Gestiona los canales y destinatarios de las notificaciones automáticas.
        </p>
      </header>

       <Tabs defaultValue="preferences">
        <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="preferences">Preferencias de Colaboradores</TabsTrigger>
            <TabsTrigger value="templates">Editor de Plantillas</TabsTrigger>
        </TabsList>
        <TabsContent value="preferences" className="pt-6 space-y-6">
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
                                            {notificationEvents.map((event) => (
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
                            <Button type="submit" disabled={isSaving}>
                                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Guardar Cambios
                            </Button>
                        </div>
                    </div>
                </form>
            )}
        </TabsContent>
        <TabsContent value="templates" className="pt-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="lg:col-span-2">
                    <CardHeader>
                        <CardTitle>Editor de Plantillas de Correo</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-6">
                         <div className="space-y-2">
                            <Label htmlFor="template-event">Evento de Notificación</Label>
                             <Select value={selectedTemplateEvent} onValueChange={setSelectedTemplateEvent}>
                                <SelectTrigger id="template-event">
                                    <SelectValue placeholder="Seleccionar evento..." />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="asignacion">Asignación de Servicio</SelectItem>
                                    <SelectItem value="desasignacion">Desasignación de Servicio</SelectItem>
                                    <SelectItem value="finalizacion">Finalización de Servicio</SelectItem>
                                    <SelectItem value="reporteProduccion">Reporte de Producción</SelectItem>
                                    <SelectItem value="serviciosPendientes">Alerta Servicios Pendientes</SelectItem>
                                    <SelectItem value="agendaDiaria">Agenda del Día Siguiente</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {isLoadingTemplate ? (
                            <div className="space-y-4">
                                <Skeleton className="h-10 w-full" />
                                <Skeleton className="h-48 w-full" />
                            </div>
                        ) : (
                            <>
                                <div className="space-y-2">
                                    <Label htmlFor="template-subject">Asunto del Correo</Label>
                                    <Input id="template-subject" value={templateSubject} onChange={(e) => setTemplateSubject(e.target.value)} />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="template-body">Cuerpo del Correo</Label>
                                    <Textarea id="template-body" value={templateBody} onChange={(e) => setTemplateBody(e.target.value)} className="min-h-[300px] font-mono text-xs leading-5" />
                                </div>
                            </>
                        )}

                         <div className="flex justify-end">
                            <Button onClick={handleSaveTemplate} disabled={isSavingTemplate}>
                                {isSavingTemplate && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Guardar Plantilla
                            </Button>
                        </div>
                    </CardContent>
                </Card>
                <Card className="lg:col-span-1 h-fit">
                    <CardHeader>
                        <CardTitle>Variables Disponibles</CardTitle>
                        <CardDescription>Usa estas variables en tus plantillas. Serán reemplazadas con los datos reales.</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-wrap gap-2">
                        {templateVariables.map(variable => {
                            // Highlight tabla_agenda specifically if it's the agendaDiaria event
                            const isAgendaVar = variable === '{{tabla_agenda}}';
                            const isAgendaEvent = selectedTemplateEvent === 'agendaDiaria';
                            
                            return (
                                <Badge 
                                    key={variable} 
                                    variant={isAgendaVar && isAgendaEvent ? "default" : "secondary"} 
                                    className={cn("font-mono", isAgendaVar && !isAgendaEvent && "opacity-40")}
                                >
                                    {variable}
                                </Badge>
                            );
                        })}
                        <Badge variant="secondary" className="font-mono">{'{{driver_id}}'}</Badge>
                    </CardContent>
                    <CardFooter className="flex-col items-start gap-2">
                         <div className="flex items-start gap-2 text-xs text-muted-foreground">
                            <Calendar className="h-3 w-3 mt-0.5 shrink-0" />
                            <p>Variable <strong>{"{{tabla_agenda}}"}</strong> genera automáticamente una tabla con los servicios para los próximos 3 días.</p>
                         </div>
                    </CardFooter>
                </Card>
            </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
