'use client';

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import Link from 'next/link'
import { ChevronLeft, PlusCircle } from 'lucide-react'
import { useFirestore, useCollection, useMemoFirebase } from "@/firebase";
import { collection, doc } from "firebase/firestore";
import { useEffect, useState, useMemo } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import type { Company, ServiceType, VehicleManufacturer, ServiceStatus, Driver } from "@/lib/types";
import { Separator } from "@/components/ui/separator";

const serviceStatuses: ServiceStatus[] = ['POR ASIGNAR', 'ASIGNADO', 'EN CURSO', 'FINALIZADO', 'FALLIDO', 'ANULADO', 'CERRADO'];

export default function NewServicePage() {
    const firestore = useFirestore();
    const [serviceId, setServiceId] = useState('');
    const [billingPeriod, setBillingPeriod] = useState('');
    const [selectedManufacturerId, setSelectedManufacturerId] = useState('');
    const [isClient, setIsClient] = useState(false);


    const companiesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'companies') : null, [firestore]);
    const { data: companies, isLoading: isLoadingCompanies } = useCollection<Company>(companiesQuery);

    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const manufacturersQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleManufacturers') : null, [firestore]);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
    
    const modelsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleModels') : null, [firestore]);
    const { data: models, isLoading: isLoadingModels } = useCollection<any>(modelsQuery);
    
    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const filteredModels = useMemo(() => {
        if (!models || !selectedManufacturerId) return [];
        return models.filter(model => model.manufacturerId === selectedManufacturerId);
    }, [models, selectedManufacturerId]);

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


    return (
        <div className="flex flex-col gap-6">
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
                    <CardTitle>Datos Servicio</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="status">Estado</Label>
                            <Select defaultValue="POR ASIGNAR">
                                <SelectTrigger id="status">
                                    <SelectValue placeholder="Seleccionar..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {serviceStatuses.map(status => (
                                        <SelectItem key={status} value={status}>{status}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="billing-period">Periodo de facturación</Label>
                            <Input id="billing-period" value={isClient ? billingPeriod : '...'} readOnly />
                        </div>

                         <div className="space-y-2">
                            <Label htmlFor="company">Empresa</Label>
                            <Select>
                                <SelectTrigger id="company">
                                    <SelectValue placeholder="Seleccionar..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {isLoadingCompanies ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                        companies?.map(company => (
                                            <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>
                                        ))
                                    }
                                </SelectContent>
                            </Select>
                        </div>
                        
                        <div className="space-y-2">
                            <Label htmlFor="contract">Contrato</Label>
                            <Input id="contract" />
                        </div>

                        <div className="space-y-2 col-span-full">
                            <Label htmlFor="observations">Observaciones</Label>
                            <Textarea id="observations" rows={3} />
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
                        <div className="space-y-2">
                            <Label htmlFor="client-rut">RUT</Label>
                            <Input id="client-rut" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="client-name">Nombre</Label>
                            <Input id="client-name" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="client-lastname1">Primer Apellido</Label>
                            <Input id="client-lastname1" />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="client-lastname2">Segundo Apellido</Label>
                            <Input id="client-lastname2" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="client-email">Email</Label>
                            <Input id="client-email" type="email" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="client-phone">Teléfono</Label>
                            <Input id="client-phone" type="tel" />
                        </div>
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
                        <div className="space-y-2">
                            <Label htmlFor="vehicle-plate">Patente</Label>
                            <Input id="vehicle-plate" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="vehicle-color">Color</Label>
                            <Input id="vehicle-color" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="vehicle-make">Marca</Label>
                            <Select onValueChange={setSelectedManufacturerId}>
                                <SelectTrigger id="vehicle-make">
                                    <SelectValue placeholder="--SELECCIONAR--" />
                                </SelectTrigger>
                                <SelectContent>
                                    {isLoadingManufacturers ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                        manufacturers?.map(man => (
                                            <SelectItem key={man.id} value={man.id}>{man.name}</SelectItem>
                                        ))
                                    }
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="vehicle-model">Modelo</Label>
                             <Select disabled={!selectedManufacturerId || isLoadingModels}>
                                <SelectTrigger id="vehicle-model">
                                    <SelectValue placeholder="--SELECCIONAR--" />
                                </SelectTrigger>
                                <SelectContent>
                                    {filteredModels.length > 0 ?
                                        filteredModels.map(model => (
                                            <SelectItem key={model.id} value={model.id}>{model.name}</SelectItem>
                                        ))
                                        : <SelectItem value="no-models" disabled>
                                            {selectedManufacturerId ? 'No hay modelos para esta marca' : 'Seleccione una marca primero'}
                                          </SelectItem>
                                    }
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                </CardContent>
            </Card>

             {/* Prestaciones */}
            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <CardTitle>Prestaciones</CardTitle>
                    <Button variant="outline" size="sm" disabled>
                        <PlusCircle className="mr-2 h-4 w-4" />
                        Añadir Prestación
                    </Button>
                </CardHeader>
                <CardContent className="space-y-4">
                    {/* Prestacion 1 */}
                    <div className="p-4 border rounded-lg space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="space-y-2 lg:col-span-2">
                                <Label>Prestación</Label>
                                <Select>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Seleccionar..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {isLoadingServiceTypes ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                            serviceTypes?.map(st => (
                                                <SelectItem key={st.id} value={st.id}>{st.name}</SelectItem>
                                            ))
                                        }
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label>Estado</Label>
                                <Select defaultValue="POR ASIGNAR">
                                    <SelectTrigger>
                                        <SelectValue placeholder="Seleccionar..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {serviceStatuses.map(status => (
                                            <SelectItem key={status} value={status}>{status}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label>Colaborador</Label>
                                <Select>
                                    <SelectTrigger>
                                        <SelectValue placeholder="-- Asignar --" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {isLoadingDrivers ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                            drivers?.map(driver => (
                                                <SelectItem key={driver.id} value={driver.id}>{driver.name}</SelectItem>
                                            ))
                                        }
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                         <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="space-y-2">
                                <Label>Fecha Pactada</Label>
                                <Input type="date" />
                            </div>
                             <div className="space-y-2">
                                <Label>Hora Pactada</Label>
                                <Input type="time" />
                            </div>
                             <div className="space-y-2">
                                <Label>Valor</Label>
                                <Input type="number" placeholder="0.0"/>
                            </div>
                             <div className="space-y-2">
                                <Label>Valor Colaborador</Label>
                                <Input type="number" placeholder="0.0"/>
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label>Dirección Origen</Label>
                            <div className="grid grid-cols-2 gap-4">
                                <Input placeholder="Dirección" />
                                <Input placeholder="Referencia" />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label>Dirección Destino</Label>
                            <div className="grid grid-cols-2 gap-4">
                                <Input placeholder="Dirección" />
                                <Input placeholder="Referencia" />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label>Observaciones de la prestación</Label>
                            <Textarea rows={2} />
                        </div>

                    </div>
                </CardContent>
            </Card>

            <div className="flex justify-end gap-2 mt-4">
                <Button variant="outline">Cancelar</Button>
                <Button>Guardar Servicio</Button>
            </div>
        </div>
    )
}
