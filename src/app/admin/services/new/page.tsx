'use client';

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Checkbox } from "@/components/ui/checkbox"
import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { useFirestore, useCollection, useMemoFirebase } from "@/firebase";
import { collection, doc } from "firebase/firestore";
import { useEffect, useState, useMemo } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import type { Company, ServiceType, VehicleManufacturer, VehicleModel } from "@/lib/types";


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
    
    const filteredModels = useMemo(() => {
        if (!models || !selectedManufacturerId) return [];
        return models.filter(model => model.manufacturerId === selectedManufacturerId);
    }, [models, selectedManufacturerId]);

    useEffect(() => {
        setIsClient(true);
        if (firestore) {
            // Generate a new service ID
            const newServiceRef = doc(collection(firestore, 'services'));
            setServiceId(newServiceRef.id);

            // Set billing period automatically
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
                        <Link href="/admin/services">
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
                            <Label htmlFor="billing-period">Periodo de facturación</Label>
                            <Input id="billing-period" value={isClient ? billingPeriod : '...'} readOnly />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="status">Estado</Label>
                            <Select>
                                <SelectTrigger id="status">
                                    <SelectValue placeholder="Seleccionar..." />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="solicitud">SOLICITUD</SelectItem>
                                    <SelectItem value="en-progreso">EN PROGRESO</SelectItem>
                                    <SelectItem value="pendiente">PENDIENTE</SelectItem>
                                    <SelectItem value="completado">COMPLETADO</SelectItem>
                                    <SelectItem value="cancelado">CANCELADO</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="client-service">Nº servicio cliente</Label>
                            <Input id="client-service" />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="date">Fecha</Label>
                            <Input id="date" type="date" />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="hour">Hora</Label>
                            <Input id="hour" type="time" />
                        </div>
                         <div className="space-y-2">
                            <Label htmlFor="contract">Contrato</Label>
                            <Input id="contract" />
                        </div>
                        <div className="space-y-2 col-span-full">
                            <Label htmlFor="service-cause">Prestación</Label>
                            <Select>
                                <SelectTrigger id="service-cause">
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
                         <div className="space-y-2 col-span-full">
                            <Label htmlFor="start-location">Direccion Origen</Label>
                            <Input id="start-location" />
                        </div>
                        <div className="space-y-2 col-span-full">
                            <Label htmlFor="end-location">Direccion Destino</Label>
                            <Input id="end-location" />
                        </div>
                         <div className="space-y-2 col-span-full">
                            <Label htmlFor="observations">Observaciones</Label>
                            <Textarea id="observations" rows={4} />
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
                <CardHeader>
                    <CardTitle>Prestaciones</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="mb-4 flex gap-2">
                        <Button variant="outline">Añadir Prestación</Button>
                        <Button variant="destructive">Eliminar Examen/s</Button>
                    </div>
                    <div className="overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead><Checkbox /></TableHead>
                                    <TableHead>Prestación</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead>Colaborador</TableHead>
                                    <TableHead>Precio</TableHead>
                                    <TableHead>Costo Prestador</TableHead>
                                    <TableHead>Identificador</TableHead>
                                    <TableHead>Dirección Origen</TableHead>
                                    <TableHead>Referencia Origen</TableHead>
                                    <TableHead>Dirección Destino</TableHead>
                                    <TableHead>Referencia Destino</TableHead>
                                    <TableHead>Fecha Pactada</TableHead>
                                    <TableHead>Hora Pactada</TableHead>
                                    <TableHead>Observaciones</TableHead>
                                    <TableHead>Informe Final</TableHead>
                                    <TableHead>Estado</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {/* Dynamic rows would go here */}
                                <TableRow>
                                    <TableCell colSpan={16} className="text-center text-muted-foreground">No hay prestaciones añadidas.</TableCell>
                                </TableRow>
                            </TableBody>
                        </Table>
                    </div>
                     <div className="flex justify-end gap-8 mt-4">
                        <div className="text-right">
                            <p className="text-sm text-muted-foreground">Total Cliente</p>
                            <p className="font-bold">0.0</p>
                        </div>
                         <div className="text-right">
                            <p className="text-sm text-muted-foreground">Total Prestadores</p>
                            <p className="font-bold">0.0</p>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Costos */}
            <Card>
                <CardHeader>
                    <CardTitle>Costos</CardTitle>
                </CardHeader>
                <CardContent>
                     <div className="mb-4 flex gap-2">
                        <Button variant="outline">Añadir Costo</Button>
                        <Button variant="destructive">Eliminar Seleccionado</Button>
                    </div>
                     <div className="overflow-x-auto">
                        <Table>
                             <TableHeader>
                                <TableRow>
                                    <TableHead><Checkbox /></TableHead>
                                    <TableHead>Costo</TableHead>
                                    <TableHead>Proveedor</TableHead>
                                    <TableHead>Identificador</TableHead>
                                    <TableHead>Precio</TableHead>
                                    <TableHead>Costo</TableHead>
                                </TableRow>
                            </TableHeader>
                             <TableBody>
                                <TableRow>
                                    <TableCell colSpan={6} className="text-center text-muted-foreground">No hay costos añadidos.</TableCell>
                                </TableRow>
                            </TableBody>
                        </Table>
                    </div>
                    <div className="flex justify-end gap-8 mt-4">
                        <div className="text-right">
                            <p className="text-sm text-muted-foreground">Total Cliente</p>
                            <p className="font-bold">0.0</p>
                        </div>
                         <div className="text-right">
                            <p className="text-sm text-muted-foreground">Total Costos</p>
                            <p className="font-bold">0.0</p>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Resumen */}
            <Card>
                <CardHeader>
                    <CardTitle>Resumen</CardTitle>
                </CardHeader>
                <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="space-y-2">
                            <Label>Total Cliente</Label>
                            <Input readOnly defaultValue="0.0" />
                        </div>
                        <div className="space-y-2">
                            <Label>Total Costos</Label>
                            <Input readOnly defaultValue="0.0" />
                        </div>
                        <div className="space-y-2">
                            <Label>Utilidad</Label>
                            <Input readOnly defaultValue="0.0" />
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
