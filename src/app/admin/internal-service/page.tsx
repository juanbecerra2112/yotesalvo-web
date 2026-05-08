'use client';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import Link from 'next/link';
import { ChevronLeft, PlusCircle, Trash2, Loader2, Briefcase } from 'lucide-react';
import { useFirestore, useCollection, useMemoFirebase, useUser } from "@/firebase";
import { collection, doc, query, where, getDocs, writeBatch } from "firebase/firestore";
import { useState, useMemo, useEffect } from "react";
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from 'zod';
import type { Driver } from "@/lib/types";
import { Combobox } from "@/components/ui/combobox";
import { useToast } from "@/hooks/use-toast";
import { useRouter } from "next/navigation";
import { PlacesAutocomplete } from "@/components/ui/places-autocomplete";
import { format } from 'date-fns';

const paradaSchema = z.object({
    address: z.string().min(1, "La dirección de la parada es requerida."),
});

const internalServiceSchema = z.object({
    quienUtiliza: z.string().min(1, "Debes seleccionar quién utilizará el servicio."),
    nombreParticular: z.string().optional(),
    telefonoParticular: z.string().optional(),
    scheduledDate: z.date({ required_error: "La fecha es requerida." }),
    scheduledTime: z.string().min(1, "La hora es requerida."),
    origen: z.string().min(1, "La dirección de origen es requerida."),
    destino: z.string().min(1, "La dirección de destino es requerida."),
    paradas: z.array(paradaSchema),
    observaciones: z.string().optional(),
}).superRefine((data, ctx) => {
    if (data.quienUtiliza === 'PARTICULAR') {
        if (!data.nombreParticular) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "El nombre es requerido para un particular.",
                path: ["nombreParticular"],
            });
        }
        if (!data.telefonoParticular) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "El teléfono es requerido para un particular.",
                path: ["telefonoParticular"],
            });
        }
    }
});

type InternalServiceFormData = z.infer<typeof internalServiceSchema>;

export default function InternalServicePage() {
    const firestore = useFirestore();
    const { user, isUserLoading } = useUser();
    const { toast } = useToast();
    const router = useRouter();

    const { register, control, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<InternalServiceFormData>({
        resolver: zodResolver(internalServiceSchema),
        defaultValues: {
            paradas: [],
            scheduledDate: new Date(),
        },
    });

    const { fields, append, remove } = useFieldArray({
        control,
        name: "paradas"
    });

    const quienUtiliza = watch('quienUtiliza');
    const quienUtilizaId = watch('quienUtiliza');

    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);
    
    const [selectedCollaborator, setSelectedCollaborator] = useState<Driver | null>(null);

    useEffect(() => {
        if (quienUtilizaId && quienUtilizaId !== 'PARTICULAR' && drivers) {
            const collaborator = drivers.find(d => d.id === quienUtilizaId);
            setSelectedCollaborator(collaborator || null);
        } else {
            setSelectedCollaborator(null);
        }
    }, [quienUtilizaId, drivers]);

    const driverOptions = useMemo(() => {
        if (!drivers) return [];
        const excludedNames = ["ANA KARELIS TOSTA", "MOVILES MACROGEST"];
        return [...drivers]
            .filter(d => {
                const fullName = `${d.name || ''} ${d.lastName1 || ''}`.trim().toUpperCase();
                return !excludedNames.includes(fullName);
            }).sort((a, b) => (`${a.name || ''} ${a.lastName1 || ''}`.trim()).localeCompare((`${b.name || ''} ${b.lastName1 || ''}`.trim()), 'es', { sensitivity: 'base' }))
            .map(d => ({ value: d.id, label: `${d.name || ''} ${d.lastName1 || ''}`.trim() }));
    }, [drivers]);

    const onSubmit = async (data: InternalServiceFormData) => {
        if (!firestore || !user) {
            toast({ variant: "destructive", title: "Error", description: "No se ha podido conectar con la base de datos." });
            return;
        }

        try {
            const batch = writeBatch(firestore);

            // --- 1. Get or Create Service Type "SERVICIO YOTESALVO" ---
            const serviceTypesRef = collection(firestore, 'serviceTypes');
            const stQuery = query(serviceTypesRef, where('name', '==', 'SERVICIO YOTESALVO'));
            const stSnapshot = await getDocs(stQuery);
            let serviceTypeId: string;

            if (stSnapshot.empty) {
                const newServiceTypeRef = doc(serviceTypesRef);
                serviceTypeId = newServiceTypeRef.id;
                batch.set(newServiceTypeRef, { name: 'SERVICIO YOTESALVO', basePrice: 0, unit: 'INTERNO', isActive: true });
            } else {
                serviceTypeId = stSnapshot.docs[0].id;
            }

            // --- 2. Get or Create placeholder Vehicle "YTS-001" ---
            const vehiclesRef = collection(firestore, 'vehicles');
            const vQuery = query(vehiclesRef, where('plateNumber', '==', 'YTS-001'));
            const vSnapshot = await getDocs(vQuery);
            let vehicleId: string;

            if (vSnapshot.empty) {
                // Create manufacturer and model if they don't exist
                const manuRef = collection(firestore, 'vehicleManufacturers');
                const manuQuery = query(manuRef, where('name', '==', 'YOTESALVO'));
                const manuSnap = await getDocs(manuQuery);
                let manufacturerId: string;
                if (manuSnap.empty) {
                    const newManuRef = doc(manuRef);
                    manufacturerId = newManuRef.id;
                    batch.set(newManuRef, { name: 'YOTESALVO', countryOfOrigin: 'CHILE' });
                } else {
                    manufacturerId = manuSnap.docs[0].id;
                }

                const modelRef = collection(firestore, 'vehicleModels');
                const modelQuery = query(modelRef, where('name', '==', 'INTERNO'));
                const modelSnap = await getDocs(modelQuery);
                let modelId: string;
                if (modelSnap.empty) {
                    const newModelRef = doc(modelRef);
                    modelId = newModelRef.id;
                    batch.set(newModelRef, { name: 'INTERNO', manufacturerId: manufacturerId });
                } else {
                    modelId = modelSnap.docs[0].id;
                }
                
                const newVehicleRef = doc(vehiclesRef);
                vehicleId = newVehicleRef.id;
                batch.set(newVehicleRef, { plateNumber: 'YTS-001', modelId: modelId, color: 'BLANCO', isActive: true });
            } else {
                vehicleId = vSnapshot.docs[0].id;
            }

            // --- 3. Get or Create Client "YOTESALVO INTERNO" ---
            const clientsRef = collection(firestore, 'clients');
            const cQuery = query(clientsRef, where('name', '==', 'YOTESALVO INTERNO'));
            const cSnapshot = await getDocs(cQuery);
            let internalClientId: string;

            if (cSnapshot.empty) {
                const newClientRef = doc(clientsRef);
                internalClientId = newClientRef.id;
                batch.set(newClientRef, { id: internalClientId, name: 'YOTESALVO INTERNO', email: 'interno@yotesalvo.cl', phone: '' });
            } else {
                internalClientId = cSnapshot.docs[0].id;
            }

            // --- 4. Prepare Service Data ---
            let serviceClientName = '';
            let serviceClientPhone = '';
            if (data.quienUtiliza === 'PARTICULAR') {
                serviceClientName = data.nombreParticular!;
                serviceClientPhone = data.telefonoParticular!;
            } else {
                const collaborator = drivers?.find(d => d.id === data.quienUtiliza);
                serviceClientName = `${collaborator?.name || ''} ${collaborator?.lastName1 || ''}`.trim();
                serviceClientPhone = collaborator?.phone || '';
            }

            const paradasFormatted = data.paradas.map((p, i) => `Parada ${i+1}: ${p.address}`).join(' \n');
            const finalNotes = [data.observaciones, paradasFormatted].filter(Boolean).join('\n\n');

            const { scheduledDate, scheduledTime } = data;
            const finalDate = new Date(scheduledDate);
            if (scheduledTime) {
                const [hours, minutes] = scheduledTime.split(':');
                finalDate.setHours(parseInt(hours, 10));
                finalDate.setMinutes(parseInt(minutes, 10));
            }
            const scheduledStartTimeISO = finalDate.toISOString();

            // --- 5. Create Service Document ---
            const newServiceRef = doc(collection(firestore, 'services'));
            batch.set(newServiceRef, {
                id: newServiceRef.id,
                expedienteId: newServiceRef.id, // Self-reference as expediente
                clientId: internalClientId,
                driverId: user.uid, // Assign to coordinator
                vehicleId: vehicleId,
                serviceTypeId: serviceTypeId,
                status: 'POR ASIGNAR',
                scheduledStartTime: scheduledStartTimeISO,
                origin: data.origen,
                destination: data.destino,
                notes: finalNotes,
                clientName: (serviceClientName || '').toUpperCase(),
                clientPhone: serviceClientPhone,
                companyName: 'YOTESALVO.CL',
                driverName: user.displayName || user.email,
                serviceTypeName: 'SERVICIO YOTESALVO',
                vehiclePlateNumber: 'YTS-001',
                totalPrice: 0,
                valorColaborador: 0,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
            });

            // --- 6. Commit Batch ---
            await batch.commit();

            toast({ title: "Servicio Interno Creado", description: "El requerimiento ha sido enviado al monitor de taxis." });
            router.push('/admin/taxi-monitor');

        } catch (error) {
            console.error("Error creating internal service:", error);
            toast({ variant: "destructive", title: "Error", description: "No se pudo crear el servicio interno." });
        }
    };

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
            <header className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <Button asChild variant="outline" size="icon" className="h-7 w-7">
                        <Link href="/admin">
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold md:text-2xl flex items-center gap-2"><Briefcase /> Crear Servicio Interno</h1>
                        <p className="text-sm text-muted-foreground">Genera un requerimiento de "Servicio Yotesalvo".</p>
                    </div>
                </div>
                 <Button type="submit" disabled={isSubmitting || isUserLoading}>
                    {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Guardar Requerimiento
                </Button>
            </header>

            <Card>
                <CardHeader>
                    <CardTitle>Detalles del Requerimiento</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                            <Label htmlFor="quienUtiliza">¿Quién utilizará el servicio?</Label>
                             <Controller
                                name="quienUtiliza"
                                control={control}
                                render={({ field }) => (
                                    <Select onValueChange={field.onChange} value={field.value}>
                                        <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                                        <SelectContent>
                                            {isLoadingDrivers ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                                driverOptions.map(driver => (
                                                    <SelectItem key={driver.value} value={driver.value}>
                                                        {driver.label}
                                                    </SelectItem>
                                                ))
                                            }
                                            <SelectItem value="PARTICULAR">PARTICULAR (Otro)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                            {errors.quienUtiliza && <p className="text-sm font-medium text-destructive">{errors.quienUtiliza.message}</p>}
                        </div>

                        {selectedCollaborator && (
                            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 border rounded-md bg-muted/50 animate-in fade-in-50">
                                <div className="space-y-1">
                                    <p className="text-xs font-medium text-muted-foreground">Teléfono</p>
                                    <p className="text-sm">{selectedCollaborator.phone || 'No registrado'}</p>
                                </div>
                                <div className="space-y-1">
                                    <p className="text-xs font-medium text-muted-foreground">Correo Electrónico</p>
                                    <p className="text-sm lowercase">{selectedCollaborator.email || 'No registrado'}</p>
                                </div>
                            </div>
                        )}

                        {quienUtiliza === 'PARTICULAR' && (
                            <>
                                <div className="space-y-2 animate-in fade-in-50">
                                    <Label htmlFor="nombreParticular">Nombre Completo del Particular</Label>
                                    <Input id="nombreParticular" {...register('nombreParticular')} />
                                    {errors.nombreParticular && <p className="text-sm font-medium text-destructive">{errors.nombreParticular.message}</p>}
                                </div>
                                <div className="space-y-2 animate-in fade-in-50">
                                    <Label htmlFor="telefonoParticular">Teléfono del Particular</Label>
                                    <Input id="telefonoParticular" {...register('telefonoParticular')} type="tel" />
                                    {errors.telefonoParticular && <p className="text-sm font-medium text-destructive">{errors.telefonoParticular.message}</p>}
                                </div>
                            </>
                        )}
                    </div>
                     <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-2">
                            <Label>Fecha</Label>
                            <Controller
                                name="scheduledDate"
                                control={control}
                                render={({ field }) => {
                                    const dateValue = field.value ? format(new Date(field.value), 'yyyy-MM-dd') : '';
                                    return (
                                        <Input
                                            type="date"
                                            value={dateValue}
                                            onChange={(e) => {
                                                const date = e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined;
                                                field.onChange(date);
                                            }}
                                        />
                                    );
                                }}
                            />
                            {errors.scheduledDate && <p className="text-sm font-medium text-destructive">{errors.scheduledDate.message}</p>}
                        </div>
                        <div className="space-y-2">
                            <Label>Hora</Label>
                            <Input type="time" {...register('scheduledTime')} />
                            {errors.scheduledTime && <p className="text-sm font-medium text-destructive">{errors.scheduledTime.message}</p>}
                        </div>
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="origen">Dirección de Origen</Label>
                        <Controller
                            name="origen"
                            control={control}
                            render={({ field }) => (
                                <PlacesAutocomplete
                                    value={field.value || ''}
                                    onChange={field.onChange}
                                    placeholder="Ingresar dirección de origen..."
                                />
                            )}
                        />
                         {errors.origen && <p className="text-sm font-medium text-destructive">{errors.origen.message}</p>}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="destino">Dirección de Destino</Label>
                        <Controller
                            name="destino"
                            control={control}
                            render={({ field }) => (
                                <PlacesAutocomplete
                                    value={field.value || ''}
                                    onChange={field.onChange}
                                    placeholder="Ingresar dirección de destino..."
                                />
                            )}
                        />
                         {errors.destino && <p className="text-sm font-medium text-destructive">{errors.destino.message}</p>}
                    </div>
                     <div className="space-y-4">
                        <Label>Paradas Intermedias (Opcional)</Label>
                        {fields.map((field, index) => (
                            <div key={field.id} className="flex items-center gap-2">
                                <Controller
                                    name={`paradas.${index}.address`}
                                    control={control}
                                    render={({ field }) => (
                                        <PlacesAutocomplete
                                            value={field.value || ''}
                                            onChange={field.onChange}
                                            placeholder={`Parada ${index + 1}`}
                                            className="flex-grow"
                                        />
                                    )}
                                />
                                <Button type="button" variant="ghost" size="icon" onClick={() => remove(index)}>
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                            </div>
                        ))}
                        <Button type="button" variant="outline" size="sm" onClick={() => append({ address: '' })}>
                           <PlusCircle className="mr-2 h-4 w-4" /> Añadir Parada
                        </Button>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="observaciones">Observaciones</Label>
                        <Textarea id="observaciones" {...register('observaciones')} />
                    </div>
                </CardContent>
            </Card>
        </form>
    );
}