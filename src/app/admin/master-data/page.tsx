'use client';

import { useState, useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, doc, writeBatch, getDocs, query, where } from 'firebase/firestore';
import * as XLSX from 'xlsx';

import { useToast } from '@/hooks/use-toast';
import type { VehicleManufacturer, VehicleModel } from '@/lib/types';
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

    const [file, setFile] = useState<File | null>(null);
    const [isImporting, setIsImporting] = useState(false);

    const manufacturersQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleManufacturers') : null, [firestore]);
    const modelsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleModels') : null, [firestore]);
    
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<Omit<VehicleManufacturer, 'id'>>(manufacturersQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<Omit<VehicleModel, 'id'|'manufacturer'> & { manufacturerId: string }>(modelsQuery);

    const manufacturerMap = useMemo(() => {
        if (!manufacturers) return new Map<string, string>();
        return new Map(manufacturers.map(m => [m.id, m.name]));
    }, [manufacturers]);

    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        if (event.target.files) {
            setFile(event.target.files[0]);
        }
    };

    const handleImport = async () => {
        if (!file) {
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

        setIsImporting(true);

        try {
            const data = await file.arrayBuffer();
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

            // 1. Fetch existing data to avoid duplicates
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

            // 2. Process rows
            for (const row of json) {
                const brandName = row[marcaHeader] ? String(row[marcaHeader]).trim() : '';
                const modelName = row[modeloHeader] ? String(row[modeloHeader]).trim() : '';
                
                if (!brandName || !modelName) continue;

                let manufacturerId = existingManMap.get(brandName.toLowerCase());

                // 3. If manufacturer doesn't exist, create it and add to map
                if (!manufacturerId) {
                    const newManRef = doc(manufacturersRef);
                    manufacturerId = newManRef.id;
                    batch.set(newManRef, {
                        name: brandName,
                        countryOfOrigin: 'Desconocido', // Default value
                    });
                    existingManMap.set(brandName.toLowerCase(), manufacturerId); 
                }

                // 4. If model doesn't exist, create it
                const modelKey = `${manufacturerId}_${modelName.toLowerCase()}`;
                if (!existingModelsSet.has(modelKey)) {
                    const modelDocRef = doc(modelsRef);
                    batch.set(modelDocRef, {
                        name: modelName,
                        manufacturerId: manufacturerId,
                        type: 'Desconocido', // Default value
                        year: new Date().getFullYear(), // Default value
                    });
                    // Add to set to handle duplicates within the same file
                    existingModelsSet.add(modelKey);
                }
            }

            // 5. Commit all writes at once
            await batch.commit();

            toast({
                title: 'Importación Exitosa',
                description: `Se han procesado ${json.length} registros.`,
            });

        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'Error durante la importación',
                description: error.message || 'No se pudo procesar el archivo Excel.',
            });
        } finally {
            setIsImporting(false);
            setFile(null);
            const fileInput = document.getElementById('excel-file') as HTMLInputElement;
            if (fileInput) fileInput.value = '';
        }
    };

    return (
        <div className="flex flex-col gap-6">
            <header>
                <h1 className="text-3xl font-bold tracking-tight">Datos Maestros</h1>
                <p className="text-muted-foreground">
                    Gestiona los fabricantes y modelos de vehículos.
                </p>
            </header>

            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <Upload className="h-5 w-5" />
                        Importar desde Excel
                    </CardTitle>
                    <CardDescription>
                        Carga un archivo Excel (.xlsx) para añadir masivamente fabricantes y modelos. El archivo debe tener las columnas 'Marca' y 'Modelo'.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="flex items-center gap-4">
                        <Input id="excel-file" type="file" accept=".xlsx, .xls" className="flex-grow" onChange={handleFileChange} disabled={isImporting} />
                        <Button onClick={handleImport} disabled={!file || isImporting}>
                            {isImporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            {isImporting ? 'Importando...' : 'Importar'}
                        </Button>
                    </div>
                </CardContent>
            </Card>

            <Tabs defaultValue="manufacturers">
                <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="manufacturers">Fabricantes</TabsTrigger>
                    <TabsTrigger value="models">Modelos</TabsTrigger>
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
            </Tabs>
        </div>
    );
}
