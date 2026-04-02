'use client';

import { useState, useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, doc, writeBatch, getDocs, query, where } from 'firebase/firestore';
import * as XLSX from 'xlsx';

import { useToast } from '@/hooks/use-toast';
import type { VehicleManufacturer, VehicleModel, ServiceType } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoreHorizontal, PlusCircle, Upload, Loader2 } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
  } from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from '@/components/ui/skeleton';

export default function MasterDataPage() {
    const { toast } = useToast();
    const firestore = useFirestore();

    const [vehicleFile, setVehicleFile] = useState<File | null>(null);
    const [isImportingVehicles, setIsImportingVehicles] = useState(false);
    const [serviceTypeFile, setServiceTypeFile] = useState<File | null>(null);
    const [isImportingServiceTypes, setIsImportingServiceTypes] = useState(false);

    const manufacturersQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleManufacturers') : null, [firestore]);
    const modelsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleModels') : null, [firestore]);
    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<Omit<VehicleManufacturer, 'id'>>(manufacturersQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<Omit<VehicleModel, 'id'|'manufacturer'> & { manufacturerId: string }>(modelsQuery);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<Omit<ServiceType, 'id'>>(serviceTypesQuery);

    const manufacturerMap = useMemo(() => {
        if (!manufacturers) return new Map<string, string>();
        return new Map(manufacturers.map(m => [m.id, m.name]));
    }, [manufacturers]);

    const handleVehicleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        if (event.target.files) {
            setVehicleFile(event.target.files[0]);
        }
    };
    
    const handleServiceTypeFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        if (event.target.files) {
            setServiceTypeFile(event.target.files[0]);
        }
    };

    const handleVehicleImport = async () => {
        if (!vehicleFile) {
            toast({
                variant: 'destructive',
                title: 'Error',
                description: 'Por favor, selecciona un archivo para importar.',
            });
            return;
        }
        if (!firestore) {
            toast({
                variant: 'destructive',
                title: 'Error',
                description: 'No se pudo conectar a la base de datos.',
            });
            return;
        }

        setIsImportingVehicles(true);

        try {
            const data = await vehicleFile.arrayBuffer();
            const workbook = XLSX.read(data);
            const sheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[sheetName];
            const json = XLSX.utils.sheet_to_json<any>(worksheet);

            if (json.length === 0) {
                 throw new Error("El archivo Excel está vacío.");
            }

            const headers = Object.keys(json[0]);
            const marcaHeader = headers.find(h => h.trim().toLowerCase() === 'marca');
            const modeloHeader = headers.find(h => h.trim().toLowerCase() === 'modelo');

            if (!marcaHeader || !modeloHeader) {
                throw new Error("El archivo Excel debe tener las columnas 'Marca' y 'Modelo'.");
            }

            const batch = writeBatch(firestore);
            const manufacturersRef = collection(firestore, 'vehicleManufacturers');
            const modelsRef = collection(firestore, 'vehicleModels');

            const [existingManSnapshot, existingModelsSnapshot] = await Promise.all([
                getDocs(manufacturersRef),
                getDocs(modelsRef),
            ]);
            
            const existingManMap = new Map<string, string>(
                existingManSnapshot.docs.map(d => [d.data().name.toLowerCase(), d.id])
            );

            const existingModelsSet = new Set<string>(
                existingModelsSnapshot.docs.map(d => {
                    const data = d.data();
                    return `${data.manufacturerId}_${data.name.toLowerCase()}`;
                })
            );

            for (const row of json) {
                const brandName = row[marcaHeader] ? String(row[marcaHeader]).trim() : '';
                const modelName = row[modeloHeader] ? String(row[modeloHeader]).trim() : '';
                
                if (!brandName || !modelName) continue;

                let manufacturerId = existingManMap.get(brandName.toLowerCase());

                if (!manufacturerId) {
                    const newManRef = doc(manufacturersRef);
                    manufacturerId = newManRef.id;
                    batch.set(newManRef, {
                        name: brandName,
                        countryOfOrigin: 'Desconocido',
                    });
                    existingManMap.set(brandName.toLowerCase(), manufacturerId); 
                }

                const modelKey = `${manufacturerId}_${modelName.toLowerCase()}`;
                if (!existingModelsSet.has(modelKey)) {
                    const modelDocRef = doc(modelsRef);
                    batch.set(modelDocRef, {
                        name: modelName,
                        manufacturerId: manufacturerId,
                        type: 'Desconocido',
                        year: new Date().getFullYear(),
                    });
                    existingModelsSet.add(modelKey);
                }
            }

            await batch.commit();

            toast({
                title: 'Importación Exitosa',
                description: `Se han procesado ${json.length} registros de vehículos.`,
            });

        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'Error durante la importación',
                description: error.message || 'No se pudo procesar el archivo Excel.',
            });
        } finally {
            setIsImportingVehicles(false);
            setVehicleFile(null);
            const fileInput = document.getElementById('vehicle-excel-file') as HTMLInputElement;
            if (fileInput) fileInput.value = '';
        }
    };
    
    const handleServiceTypeImport = async () => {
        if (!serviceTypeFile) {
            toast({ variant: 'destructive', title: 'Error', description: 'Por favor, selecciona un archivo para importar.' });
            return;
        }
        if (!firestore) {
            toast({ variant: 'destructive', title: 'Error', description: 'No se pudo conectar a la base de datos.' });
            return;
        }
    
        setIsImportingServiceTypes(true);
    
        try {
            const data = await serviceTypeFile.arrayBuffer();
            const workbook = XLSX.read(data);
            const sheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[sheetName];
            const json = XLSX.utils.sheet_to_json<any>(worksheet);
    
            if (json.length === 0) throw new Error("El archivo Excel está vacío.");
    
            const headers = Object.keys(json[0]);
            const nameHeader = headers.find(h => h.trim().toLowerCase() === 'nombre');
            const priceHeader = headers.find(h => h.trim().toLowerCase() === 'precio base');
            const unitHeader = headers.find(h => h.trim().toLowerCase() === 'unidad');
            const descHeader = headers.find(h => h.trim().toLowerCase() === 'descripcion');
    
            if (!nameHeader || !priceHeader || !unitHeader ) {
                throw new Error("El archivo debe tener las columnas 'Nombre', 'Precio Base' y 'Unidad'.");
            }
    
            const batch = writeBatch(firestore);
            const serviceTypesRef = collection(firestore, 'serviceTypes');
    
            const existingSnapshot = await getDocs(serviceTypesRef);
            const existingNames = new Set(existingSnapshot.docs.map(d => d.data().name.toLowerCase()));
    
            for (const row of json) {
                const name = row[nameHeader] ? String(row[nameHeader]).trim() : '';
                if (!name || existingNames.has(name.toLowerCase())) continue;
    
                const basePrice = row[priceHeader] ? parseFloat(String(row[priceHeader])) : 0;
                const unit = row[unitHeader] ? String(row[unitHeader]).trim() : 'N/A';
                const description = row[descHeader] ? String(row[descHeader]).trim() : '';
    
                const newServiceTypeRef = doc(serviceTypesRef);
                batch.set(newServiceTypeRef, {
                    name,
                    basePrice: isNaN(basePrice) ? 0 : basePrice,
                    unit,
                    description,
                    isActive: true,
                });
                existingNames.add(name.toLowerCase()); 
            }
    
            await batch.commit();
    
            toast({
                title: 'Importación Exitosa',
                description: `Se han procesado ${json.length} tipos de servicio.`,
            });
    
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'Error durante la importación',
                description: error.message || 'No se pudo procesar el archivo Excel.',
            });
        } finally {
            setIsImportingServiceTypes(false);
            setServiceTypeFile(null);
            const fileInput = document.getElementById('servicetype-excel-file') as HTMLInputElement;
            if (fileInput) fileInput.value = '';
        }
    };

    return (
        <div className="flex flex-col gap-6">
            <header>
                <h1 className="text-3xl font-bold tracking-tight">Datos Maestros</h1>
                <p className="text-muted-foreground">
                    Gestiona los catálogos de tu sistema.
                </p>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5" />Importar Vehículos</CardTitle>
                        <CardDescription>
                            Carga un archivo Excel (.xlsx) con columnas 'Marca' y 'Modelo'.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="flex items-center gap-4">
                            <Input id="vehicle-excel-file" type="file" accept=".xlsx, .xls" className="flex-grow" onChange={handleVehicleFileChange} disabled={isImportingVehicles} />
                            <Button onClick={handleVehicleImport} disabled={!vehicleFile || isImportingVehicles}>
                                {isImportingVehicles ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                {isImportingVehicles ? 'Importando...' : 'Importar'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5" />Importar Tipos de Servicio</CardTitle>
                        <CardDescription>
                             Carga un archivo Excel (.xlsx) con 'Nombre', 'Precio Base', 'Unidad' y 'Descripcion'.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="flex items-center gap-4">
                            <Input id="servicetype-excel-file" type="file" accept=".xlsx, .xls" className="flex-grow" onChange={handleServiceTypeFileChange} disabled={isImportingServiceTypes} />
                            <Button onClick={handleServiceTypeImport} disabled={!serviceTypeFile || isImportingServiceTypes}>
                                {isImportingServiceTypes ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                {isImportingServiceTypes ? 'Importando...' : 'Importar'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <Tabs defaultValue="manufacturers">
                <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="manufacturers">Fabricantes</TabsTrigger>
                    <TabsTrigger value="models">Modelos</TabsTrigger>
                    <TabsTrigger value="service-types">Tipos de Servicio</TabsTrigger>
                </TabsList>
                <TabsContent value="manufacturers">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between">
                            <div><CardTitle>Fabricantes de Vehículos</CardTitle></div>
                            <Button disabled><PlusCircle className="mr-2 h-4 w-4" />Añadir Fabricante</Button>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Nombre</TableHead>
                                        <TableHead>País de Origen</TableHead>
                                        <TableHead><span className="sr-only">Acciones</span></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {isLoadingManufacturers ? (
                                        Array.from({ length: 5 }).map((_, i) => (
                                            <TableRow key={i}>
                                                <TableCell><Skeleton className="h-5 w-24" /></TableCell>
                                                <TableCell><Skeleton className="h-5 w-20" /></TableCell>
                                                <TableCell><Skeleton className="h-8 w-8 float-right" /></TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        manufacturers?.map((manufacturer) => (
                                            <TableRow key={manufacturer.id}>
                                                <TableCell className="font-medium">{manufacturer.name}</TableCell>
                                                <TableCell>{manufacturer.countryOfOrigin}</TableCell>
                                                <TableCell>
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild>
                                                            <Button aria-haspopup="true" size="icon" variant="ghost" className="float-right"><MoreHorizontal className="h-4 w-4" /><span className="sr-only">Toggle menu</span></Button>
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                                                            <DropdownMenuItem disabled>Editar</DropdownMenuItem>
                                                            <DropdownMenuItem disabled>Eliminar</DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>
                <TabsContent value="models">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between">
                            <div><CardTitle>Modelos de Vehículos</CardTitle></div>
                            <Button disabled><PlusCircle className="mr-2 h-4 w-4" />Añadir Modelo</Button>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Modelo</TableHead>
                                        <TableHead>Fabricante</TableHead>
                                        <TableHead><span className="sr-only">Acciones</span></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {isLoadingModels ? (
                                        Array.from({ length: 5 }).map((_, i) => (
                                            <TableRow key={i}>
                                                <TableCell><Skeleton className="h-5 w-24" /></TableCell>
                                                <TableCell><Skeleton className="h-5 w-20" /></TableCell>
                                                <TableCell><Skeleton className="h-8 w-8 float-right" /></TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        models?.map((model) => (
                                            <TableRow key={model.id}>
                                                <TableCell className="font-medium">{model.name}</TableCell>
                                                <TableCell>{manufacturerMap.get(model.manufacturerId) || 'Desconocido'}</TableCell>
                                                <TableCell>
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild>
                                                            <Button aria-haspopup="true" size="icon" variant="ghost" className="float-right"><MoreHorizontal className="h-4 w-4" /><span className="sr-only">Toggle menu</span></Button>
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                                                            <DropdownMenuItem disabled>Editar</DropdownMenuItem>
                                                            <DropdownMenuItem disabled>Eliminar</DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>
                 <TabsContent value="service-types">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between">
                            <div><CardTitle>Tipos de Servicio</CardTitle></div>
                            <Button disabled><PlusCircle className="mr-2 h-4 w-4" />Añadir Tipo</Button>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Nombre</TableHead>
                                        <TableHead>Precio Base</TableHead>
                                        <TableHead>Unidad</TableHead>
                                        <TableHead>Descripción</TableHead>
                                        <TableHead><span className="sr-only">Acciones</span></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {isLoadingServiceTypes ? (
                                        Array.from({ length: 5 }).map((_, i) => (
                                            <TableRow key={i}>
                                                <TableCell><Skeleton className="h-5 w-24" /></TableCell>
                                                <TableCell><Skeleton className="h-5 w-20" /></TableCell>
                                                <TableCell><Skeleton className="h-5 w-16" /></TableCell>
                                                <TableCell><Skeleton className="h-5 w-32" /></TableCell>
                                                <TableCell><Skeleton className="h-8 w-8 float-right" /></TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        serviceTypes?.map((st) => (
                                            <TableRow key={st.id}>
                                                <TableCell className="font-medium">{st.name}</TableCell>
                                                <TableCell>{st.basePrice?.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' })}</TableCell>
                                                <TableCell>{st.unit}</TableCell>
                                                <TableCell className="text-muted-foreground max-w-xs truncate">{st.description}</TableCell>
                                                <TableCell>
                                                    <DropdownMenu>
                                                        <DropdownMenuTrigger asChild>
                                                            <Button aria-haspopup="true" size="icon" variant="ghost" className="float-right"><MoreHorizontal className="h-4 w-4" /><span className="sr-only">Toggle menu</span></Button>
                                                        </DropdownMenuTrigger>
                                                        <DropdownMenuContent align="end">
                                                            <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                                                            <DropdownMenuItem disabled>Editar</DropdownMenuItem>
                                                            <DropdownMenuItem disabled>Eliminar</DropdownMenuItem>
                                                        </DropdownMenuContent>
                                                    </DropdownMenu>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    );
}
