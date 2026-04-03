'use client';

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import Link from 'next/link'
import { ChevronLeft, PlusCircle, Trash2 } from 'lucide-react'
import { useFirestore, useCollection, useMemoFirebase } from "@/firebase";
import { collection, doc, query, where, getDocs } from "firebase/firestore";
import { useEffect, useState, useMemo } from "react";
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { format } from "date-fns";
import { es } from "date-fns/locale";
import type { Company, ServiceType, VehicleManufacturer, ServiceStatus, Driver } from "@/lib/types";
import { DatePicker } from "@/components/ui/date-picker";
import { Combobox } from "@/components/ui/combobox";

const serviceStatuses: ServiceStatus[] = ['POR ASIGNAR', 'ASIGNADO', 'EN CURSO', 'FINALIZADO', 'FALLIDO', 'ANULADO', 'CERRADO'];

const defaultPrestacion = {
    serviceTypeId: '',
    status: 'POR ASIGNAR' as ServiceStatus,
    driverId: '',
    scheduledDate: undefined,
    scheduledTime: '',
    valor: '',
    valorColaborador: '',
    origin: '',
    originRef: '',
    destination: '',
    destinationRef: '',
    notes: '',
};

interface RawVehicleModel {
    id: string;
    name: string;
    manufacturerId: string;
}

export default function NewServicePage() {
    const firestore = useFirestore();
    const [serviceId, setServiceId] = useState('');
    const [billingPeriod, setBillingPeriod] = useState('');
    const [isClient, setIsClient] = useState(false);

    // React Hook Form setup
    const { register, control, handleSubmit, watch, setValue, getValues, formState: { errors } } = useForm({
        defaultValues: {
            status: 'POR ASIGNAR' as ServiceStatus,
            companyId: '',
            contract: '',
            observations: '',
            clientRut: '',
            clientName: '',
            clientLastName1: '',
            clientLastName2: '',
            clientEmail: '',
            clientPhone: '',
            vehiclePlate: '',
            vehicleColor: '',
            vehicleManufacturerId: '',
            vehicleModelId: '',
            prestaciones: [defaultPrestacion]
        }
    });

    const { fields, append, remove } = useFieldArray({
        control,
        name: "prestaciones"
    });
    
    const selectedManufacturerId = watch('vehicleManufacturerId');


    // Firestore data fetching
    const companiesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'companies') : null, [firestore]);
    const { data: companies, isLoading: isLoadingCompanies } = useCollection<Company>(companiesQuery);

    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const manufacturersQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleManufacturers') : null, [firestore]);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
    
    const modelsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleModels') : null, [firestore]);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    
    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const filteredModels = useMemo(() => {
        if (!models || !selectedManufacturerId) return [];
        return models.filter(model => model.manufacturerId === selectedManufacturerId);
    }, [models, selectedManufacturerId]);

    // Options for Comboboxes
    const manufacturerOptions = useMemo(() => {
        if (!manufacturers) return [];
        return manufacturers.map(m => ({ value: m.id, label: m.name }));
    }, [manufacturers]);

    const modelOptions = useMemo(() => {
        if (!filteredModels) return [];
        return filteredModels.map(m => ({ value: m.id, label: m.name }));
    }, [filteredModels]);

    // Effects for initialization
    useEffect(() => {
        setIsClient(true);
        if (firestore) {
            const newServiceRef = doc(collection(firestore, 'services'));
            setServiceId(newServiceRef.id);

            const now = new Date();
            const period = format(now, 'MMMM yyyy', { locale: es });
            setBillingPeriod(period.charAt(0).toUpperCase() + period.slice(1));
        }
    }, [firestore]);

    const handlePlateBlur = async () => {
        const plateNumber = getValues('vehiclePlate');
        if (!firestore || !plateNumber) return;
    
        const vehiclesRef = collection(firestore, 'vehicles');
        const q = query(vehiclesRef, where("plateNumber", "==", plateNumber.toUpperCase()));
        
        try {
            const querySnapshot = await getDocs(q);
            if (!querySnapshot.empty) {
                const vehicleDoc = querySnapshot.docs[0];
                const vehicleData = vehicleDoc.data();
                const model = models?.find(m => m.id === vehicleData.modelId);
                
                if (model) {
                    setValue('vehicleColor', vehicleData.color || '', { shouldValidate: true });
                    setValue('vehicleManufacturerId', model.manufacturerId || '', { shouldValidate: true });
                    setTimeout(() => {
                        setValue('vehicleModelId', vehicleData.modelId || '', { shouldValidate: true });
                    }, 100); // Timeout allows filteredModels to update
                }
            }
        } catch (error) {
            console.error("Error fetching vehicle by plate:", error);
        }
    };

    const onSubmit = (data: any) => {
        console.log(data);
        // Here you would handle form submission to Firestore
    };


    return (
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
             <header className="flex items-center justify-between">
                 <div className="flex items-center gap-4">
                    <Button asChild variant="outline" size="icon" className="h-7 w-7">
                        <Link href="/admin/monitor">
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold md:text-2xl">Agregar Servicio</h1>
                        <p className="text-sm text-muted-foreground">ID: {isClient ? serviceId : '...'}</p>
                    </div>
                </div>
            </header>

            {/* Datos Servicio */}
            <Card>
                <CardHeader>
                    <CardTitle>Datos del Servicio</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="status">Estado General</Label>
                            <Controller
                                name="status"
                                control={control}
                                render={({ field }) => (
                                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                                        <SelectTrigger id="status"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {serviceStatuses.map(status => (
                                                <SelectItem key={status} value={status}>{status}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                        </div>

                        <div className="space-y-2">
                            <Label>Periodo de facturación</Label>
                            <Input value={isClient ? billingPeriod : '...'} readOnly />
                        </div>

                         <div className="space-y-2">
                            <Label htmlFor="companyId">Contrato (Empresa)</Label>
                             <Controller
                                name="companyId"
                                control={control}
                                render={({ field }) => (
                                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                                        <SelectTrigger id="companyId"><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                                        <SelectContent>
                                            {isLoadingCompanies ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                                companies?.map(company => (
                                                    <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>
                                                ))
                                            }
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                        </div>
                        
                        <div className="space-y-2">
                            <Label htmlFor="contract">Contrato</Label>
                            <Input id="contract" {...register('contract')} />
                        </div>

                        <div className="space-y-2 col-span-full">
                            <Label htmlFor="observations">Observaciones Generales</Label>
                            <Textarea id="observations" rows={2} {...register('observations')} />
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Cliente */}
            <Card>
                <CardHeader>
                    <CardTitle>Cliente</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2"><Label>RUT</Label><Input {...register('clientRut')} /></div>
                        <div className="space-y-2"><Label>Nombres</Label><Input {...register('clientName')} /></div>
                        <div className="space-y-2"><Label>Primer Apellido</Label><Input {...register('clientLastName1')} /></div>
                        <div className="space-y-2"><Label>Segundo Apellido</Label><Input {...register('clientLastName2')} /></div>
                        <div className="space-y-2"><Label>Email</Label><Input type="email" {...register('clientEmail')} /></div>
                        <div className="space-y-2"><Label>Teléfono</Label><Input type="tel" {...register('clientPhone')} /></div>
                    </div>
                </CardContent>
            </Card>
            
            {/* Vehículo */}
            <Card>
                <CardHeader>
                    <CardTitle>Vehículo</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2"><Label>Patente</Label><Input {...register('vehiclePlate')} onBlur={handlePlateBlur} /></div>
                        <div className="space-y-2"><Label>Color</Label><Input {...register('vehicleColor')} /></div>
                        <div className="space-y-2">
                            <Label>Marca</Label>
                            <Controller
                                name="vehicleManufacturerId"
                                control={control}
                                render={({ field }) => (
                                     <Combobox
                                        options={manufacturerOptions}
                                        value={field.value}
                                        onChange={(value) => {
                                            field.onChange(value);
                                            setValue('vehicleModelId', ''); // Reset model when manufacturer changes
                                        }}
                                        placeholder="Buscar marca..."
                                        disabled={isLoadingManufacturers}
                                     />
                                )}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>Modelo</Label>
                             <Controller
                                name="vehicleModelId"
                                control={control}
                                render={({ field }) => (
                                    <Combobox
                                        options={modelOptions}
                                        value={field.value}
                                        onChange={field.onChange}
                                        placeholder="Buscar modelo..."
                                        disabled={!selectedManufacturerId || isLoadingModels}
                                        notFoundMessage={selectedManufacturerId ? 'No hay modelos' : 'Seleccione una marca'}
                                    />
                                )}
                            />
                        </div>
                    </div>
                </CardContent>
            </Card>

             {/* Prestaciones */}
            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <CardTitle>Prestaciones</CardTitle>
                    <Button type="button" variant="outline" size="sm" onClick={() => append(defaultPrestacion)}>
                        <PlusCircle className="mr-2 h-4 w-4" />
                        Añadir Prestación
                    </Button>
                </CardHeader>
                <CardContent className="space-y-4">
                    {fields.map((field, index) => (
                         <div key={field.id} className="p-4 border rounded-lg space-y-4 relative">
                             {index > 0 && (
                                <Button type="button" variant="ghost" size="icon" className="absolute top-2 right-2 text-destructive hover:bg-destructive/10" onClick={() => remove(index)}>
                                    <Trash2 className="h-4 w-4" />
                                    <span className="sr-only">Anular Prestación</span>
                                </Button>
                            )}

                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="space-y-2 lg:col-span-2">
                                    <Label>Prestación</Label>
                                     <Controller
                                        name={`prestaciones.${index}.serviceTypeId`}
                                        control={control}
                                        render={({ field }) => (
                                            <Select onValueChange={field.onChange} defaultValue={field.value}>
                                                <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                                                <SelectContent>
                                                    {isLoadingServiceTypes ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                                        serviceTypes?.map(st => ( <SelectItem key={st.id} value={st.id}>{st.name}</SelectItem> ))
                                                    }
                                                </SelectContent>
                                            </Select>
                                        )}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label>Estado Prestación</Label>
                                    <Controller
                                        name={`prestaciones.${index}.status`}
                                        control={control}
                                        render={({ field }) => (
                                            <Select onValueChange={field.onChange} defaultValue={field.value}>
                                                <SelectTrigger><SelectValue/></SelectTrigger>
                                                <SelectContent>
                                                    {serviceStatuses.map(status => ( <SelectItem key={status} value={status}>{status}</SelectItem> ))}
                                                </SelectContent>
                                            </Select>
                                        )}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label>Colaborador</Label>
                                     <Controller
                                        name={`prestaciones.${index}.driverId`}
                                        control={control}
                                        render={({ field }) => (
                                             <Select onValueChange={field.onChange} defaultValue={field.value}>
                                                <SelectTrigger><SelectValue placeholder="-- Asignar --" /></SelectTrigger>
                                                <SelectContent>
                                                    {isLoadingDrivers ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                                        drivers?.map(driver => ( <SelectItem key={driver.id} value={driver.id}>{driver.name} {driver.lastName1}</SelectItem> ))
                                                    }
                                                </SelectContent>
                                            </Select>
                                        )}
                                    />
                                </div>
                            </div>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="space-y-2">
                                    <Label>Fecha Pactada</Label>
                                     <Controller
                                        name={`prestaciones.${index}.scheduledDate`}
                                        control={control}
                                        render={({ field }) => <DatePicker date={field.value} setDate={field.onChange} />}
                                    />
                                </div>
                                <div className="space-y-2"><Label>Hora Pactada</Label><Input type="time" {...register(`prestaciones.${index}.scheduledTime`)} /></div>
                                <div className="space-y-2"><Label>Valor</Label><Input type="number" placeholder="0" {...register(`prestaciones.${index}.valor`)} /></div>
                                <div className="space-y-2"><Label>Valor Colaborador</Label><Input type="number" placeholder="0" {...register(`prestaciones.${index}.valorColaborador`)} /></div>
                            </div>

                            <div className="space-y-2">
                                <Label>Dirección Origen</Label>
                                <div className="grid grid-cols-3 gap-4">
                                    <Input placeholder="Dirección" className="col-span-2" {...register(`prestaciones.${index}.origin`)} />
                                    <Input placeholder="Referencia" {...register(`prestaciones.${index}.originRef`)} />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label>Dirección Destino</Label>
                                <div className="grid grid-cols-3 gap-4">
                                    <Input placeholder="Dirección" className="col-span-2" {...register(`prestaciones.${index}.destination`)} />
                                    <Input placeholder="Referencia" {...register(`prestaciones.${index}.destinationRef`)} />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label>Observaciones de la prestación</Label>
                                <Textarea rows={2} {...register(`prestaciones.${index}.notes`)} />
                            </div>
                        </div>
                    ))}
                </CardContent>
            </Card>

            <div className="flex justify-end gap-2 mt-4">
                <Button type="button" variant="outline" onClick={() => router.back()}>Cancelar</Button>
                <Button type="submit">Guardar Servicio</Button>
            </div>
        </form>
    )
}
