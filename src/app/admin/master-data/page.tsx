'use client';

import { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, doc, writeBatch, getDocs, query, where, CollectionReference, DocumentData, DocumentReference } from 'firebase/firestore';
import * as XLSX from 'xlsx';

import { useToast } from '@/hooks/use-toast';
import type { VehicleManufacturer, VehicleModel, ServiceType, Service, Client, Driver, ServiceStatus } from '@/lib/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoreHorizontal, PlusCircle, Upload, Loader2, Wrench } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
  } from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { format, endOfDay } from 'date-fns';
import { es } from 'date-fns/locale';
import { DatePicker } from '@/components/ui/date-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export default function MasterDataPage() {
    const { toast } = useToast();
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();

    const [vehicleFile, setVehicleFile] = useState<File | null>(null);
    const [isImportingVehicles, setIsImportingVehicles] = useState(false);
    const [serviceTypeFile, setServiceTypeFile] = useState<File | null>(null);
    const [isImportingServiceTypes, setIsImportingServiceTypes] = useState(false);
    const [serviceFile, setServiceFile] = useState<File | null>(null);
    const [isImportingServices, setIsImportingServices] = useState(false);
    const [isUpdatingStatuses, setIsUpdatingStatuses] = useState(false);
    const [cleanupCutoffDate, setCleanupCutoffDate] = useState<Date | undefined>();
    const [isClient, setIsClient] = useState(false);
    const [massAssignDriverId, setMassAssignDriverId] = useState('');
    const [isMassAssigning, setIsMassAssigning] = useState(false);

    useEffect(() => {
      // Set initial date on client to avoid hydration mismatch
      setIsClient(true);
      if (!cleanupCutoffDate) {
        setCleanupCutoffDate(new Date('2024-04-03'));
      }
    }, [cleanupCutoffDate]);


    const manufacturersQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, user]);
    const modelsQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleModels') : null, [firestore, user]);
    const serviceTypesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'serviceTypes') : null, [firestore, user]);
    const servicesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'services') : null, [firestore, user]);
    const clientsQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'clients') : null, [firestore, user]);
    const driversQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'drivers') : null, [firestore, user]);
    
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<Omit<VehicleManufacturer, 'id'>>(manufacturersQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<Omit<VehicleModel, 'id'|'manufacturer'> & { manufacturerId: string }>(modelsQuery);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<Omit<ServiceType, 'id'>>(serviceTypesQuery);
    const { data: services, isLoading: isLoadingServices } = useCollection<Omit<Service, 'id'|'client'|'driver'|'vehicle'|'serviceType'> & {clientId: string, driverId: string, vehicleId: string, serviceTypeId: string}>(servicesQuery);
    const { data: clients, isLoading: isLoadingClients } = useCollection<Client>(clientsQuery);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const isLoading = isAuthLoading || isLoadingManufacturers || isLoadingModels || isLoadingServiceTypes || isLoadingServices || isLoadingClients || isLoadingDrivers;

    const manufacturerMap = useMemo(() => new Map(manufacturers?.map(m => [m.id, m.name])), [manufacturers]);
    const clientMap = useMemo(() => new Map(clients?.map(c => [c.id, c.name])), [clients]);
    const driverMap = useMemo(() => new Map(drivers?.map(d => [d.id, d.name])), [drivers]);
    const serviceTypeMap = useMemo(() => new Map(serviceTypes?.map(st => [st.id, st.name])), [serviceTypes]);

    const handleFileChange = (setter: React.Dispatch<React.SetStateAction<File | null>>) => (event: React.ChangeEvent<HTMLInputElement>) => {
        if (event.target.files) {
            setter(event.target.files[0]);
        }
    };

    const handleVehicleImport = async () => {
        if (!vehicleFile || !firestore) return;
        setIsImportingVehicles(true);
        try {
            const data = await vehicleFile.arrayBuffer();
            const workbook = XLSX.read(data);
            const sheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[sheetName];
            const json = XLSX.utils.sheet_to_json<any>(worksheet);

            if (json.length === 0) throw new Error("El archivo Excel está vacío.");

            const headers = Object.keys(json[0]);
            const marcaHeader = headers.find(h => h.trim().toLowerCase() === 'marca');
            const modeloHeader = headers.find(h => h.trim().toLowerCase() === 'modelo');
            if (!marcaHeader || !modeloHeader) throw new Error("El archivo debe tener las columnas 'Marca' y 'Modelo'.");

            const batch = writeBatch(firestore);
            const manufacturersRef = collection(firestore, 'vehicleManufacturers');
            const modelsRef = collection(firestore, 'vehicleModels');
            const [existingManSnapshot, existingModelsSnapshot] = await Promise.all([getDocs(manufacturersRef), getDocs(modelsRef)]);
            const existingManMap = new Map<string, string>(existingManSnapshot.docs.map(d => [d.data().name.toLowerCase(), d.id]));
            const existingModelsSet = new Set<string>(existingModelsSnapshot.docs.map(d => `${d.data().manufacturerId}_${d.data().name.toLowerCase()}`));

            for (const row of json) {
                const brandName = String(row[marcaHeader] || '').trim();
                const modelName = String(row[modeloHeader] || '').trim();
                if (!brandName || !modelName) continue;

                let manufacturerId = existingManMap.get(brandName.toLowerCase());
                if (!manufacturerId) {
                    const newManRef = doc(manufacturersRef);
                    manufacturerId = newManRef.id;
                    batch.set(newManRef, { name: brandName.toUpperCase(), countryOfOrigin: 'DESCONOCIDO' });
                    existingManMap.set(brandName.toLowerCase(), manufacturerId);
                }

                const modelKey = `${manufacturerId}_${modelName.toLowerCase()}`;
                if (!existingModelsSet.has(modelKey)) {
                    const modelDocRef = doc(modelsRef);
                    batch.set(modelDocRef, { name: modelName.toUpperCase(), manufacturerId: manufacturerId, type: 'DESCONOCIDO', year: new Date().getFullYear() });
                    existingModelsSet.add(modelKey);
                }
            }
            await batch.commit();
            toast({ title: 'Importación Exitosa', description: `Se han procesado ${json.length} registros de vehículos.` });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error de Importación', description: error.message || 'No se pudo procesar el archivo.' });
        } finally {
            setIsImportingVehicles(false);
            setVehicleFile(null);
            const fileInput = document.getElementById('vehicle-excel-file') as HTMLInputElement;
            if (fileInput) fileInput.value = '';
        }
    };
    
    const handleServiceTypeImport = async () => {
        if (!serviceTypeFile || !firestore) return;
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
            if (!nameHeader || !priceHeader || !unitHeader) throw new Error("Faltan las columnas 'Nombre', 'Precio Base' y 'Unidad'.");

            const batch = writeBatch(firestore);
            const serviceTypesRef = collection(firestore, 'serviceTypes');
            const existingSnapshot = await getDocs(serviceTypesRef);
            const existingNames = new Set(existingSnapshot.docs.map(d => d.data().name.toLowerCase()));

            for (const row of json) {
                const name = String(row[nameHeader] || '').trim();
                if (!name || existingNames.has(name.toLowerCase())) continue;

                const basePrice = parseFloat(String(row[priceHeader] || '0'));
                const unit = String(row[unitHeader] || 'N/A').trim();
                const description = String(row[descHeader] || '').trim();

                const newServiceTypeRef = doc(serviceTypesRef);
                batch.set(newServiceTypeRef, { name: name.toUpperCase(), basePrice: isNaN(basePrice) ? 0 : basePrice, unit: unit.toUpperCase(), description: description.toUpperCase(), isActive: true });
                existingNames.add(name.toLowerCase());
            }
            await batch.commit();
            toast({ title: 'Importación Exitosa', description: `Se han procesado ${json.length} tipos de servicio.` });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error de Importación', description: error.message || 'No se pudo procesar el archivo.' });
        } finally {
            setIsImportingServiceTypes(false);
            setServiceTypeFile(null);
            const fileInput = document.getElementById('servicetype-excel-file') as HTMLInputElement;
            if (fileInput) fileInput.value = '';
        }
    };
    
    const handleServiceImport = async () => {
        if (!serviceFile || !firestore) return;
        setIsImportingServices(true);
    
        try {
            const data = await serviceFile.arrayBuffer();
            const workbook = XLSX.read(data);
            const sheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[sheetName];
            const json = XLSX.utils.sheet_to_json<any>(worksheet);
    
            if (json.length === 0) throw new Error("El archivo de servicios está vacío.");
    
            const batch = writeBatch(firestore);
            
            const normalize = (str: string) => str.toLowerCase().trim();

            // Flexible header mapping
            const headers = Object.keys(json[0]);
            const getHeader = (keys: string[]) => headers.find(h => keys.includes(normalize(h)));

            const headerMap = {
                serviceId: getHeader(['servicio id']),
                status: getHeader(['estado servicio']),
                clientName: getHeader(['cliente']),
                clientPhone: getHeader(['telefono']),
                company: getHeader(['empresa']),
                contract: getHeader(['contrato']),
                driverName: getHeader(['colaborador']),
                vehiclePlate: getHeader(['patente']),
                vehicleBrand: getHeader(['marca']),
                vehicleModel: getHeader(['modelo']),
                serviceTypeName: getHeader(['prestacion']),
                date: getHeader(['fecha']),
                time: getHeader(['hora']),
                origin: getHeader(['direccion origen']),
                destination: getHeader(['direccion destino']),
                price: getHeader(['valor']),
                valorColaborador: getHeader(['valor colaborador']),
                notes: getHeader(['observaciones']),
            };
            
            if (!headerMap.serviceId || !headerMap.clientName || !headerMap.driverName || !headerMap.vehiclePlate) {
                throw new Error("Columnas requeridas faltantes. Asegúrate de tener 'Servicio ID', 'Cliente', 'Colaborador' y 'Patente'.");
            }
    
            // Pre-fetch all necessary data
            const [clientsSnap, driversSnap, vehiclesSnap, serviceTypesSnap, manuSnap, modelsSnap, servicesSnap] = await Promise.all([
                getDocs(collection(firestore, 'clients')),
                getDocs(collection(firestore, 'drivers')),
                getDocs(collection(firestore, 'vehicles')),
                getDocs(collection(firestore, 'serviceTypes')),
                getDocs(collection(firestore, 'vehicleManufacturers')),
                getDocs(collection(firestore, 'vehicleModels')),
                getDocs(collection(firestore, 'services')),
            ]);
    
            const clientMap = new Map(clientsSnap.docs.map(d => [normalize(d.data().name), d.id]));
            const driverMap = new Map(driversSnap.docs.map(d => [normalize(d.data().name), d.id]));
            const vehicleMap = new Map(vehiclesSnap.docs.map(d => [normalize(d.data().plateNumber), d.id]));
            const serviceTypeMap = new Map(serviceTypesSnap.docs.map(d => [normalize(d.data().name), d.id]));
            const manuMap = new Map(manuSnap.docs.map(d => [normalize(d.data().name), d.id]));
            const modelMap = new Map(modelsSnap.docs.map(d => [`${normalize(d.data().name)}_${d.data().manufacturerId}`, d.id]));
            const serviceIdSet = new Set(servicesSnap.docs.map(d => d.id));

            const getOrCreateId = async (
                name: string, 
                map: Map<string, string>, 
                ref: CollectionReference<DocumentData>, 
                data: object
            ): Promise<string> => {
                const normalizedName = normalize(name);
                if (map.has(normalizedName)) return map.get(normalizedName)!;
                const newDocRef = doc(ref);
                batch.set(newDocRef, data);
                map.set(normalizedName, newDocRef.id);
                return newDocRef.id;
            };
    
            for (const row of json) {
                const serviceId = String(row[headerMap.serviceId!]);
                if (!serviceId || serviceIdSet.has(serviceId)) continue;

                // Client
                const clientName = String(row[headerMap.clientName!] || 'N/A');
                const companyName = headerMap.company ? String(row[headerMap.company] || '') : '';
                const clientId = await getOrCreateId(clientName, clientMap, collection(firestore, 'clients'), {
                    name: clientName.toUpperCase(),
                    phone: String(row[headerMap.clientPhone!] || ''),
                    company: companyName.toUpperCase(),
                    email: '', rut: '', address: '', notes: ''
                });

                // Driver
                const driverName = String(row[headerMap.driverName!] || 'N/A');
                const driverId = await getOrCreateId(driverName, driverMap, collection(firestore, 'drivers'), {
                    name: driverName.toUpperCase(),
                    phone: '', email: '', rut: '', licenseNumber: '', isActive: true
                });

                // Service Type
                const serviceTypeName = String(row[headerMap.serviceTypeName!] || 'N/A');
                const serviceTypeId = await getOrCreateId(serviceTypeName, serviceTypeMap, collection(firestore, 'serviceTypes'), {
                    name: serviceTypeName.toUpperCase(),
                    basePrice: parseFloat(String(row[headerMap.price!] || '0')),
                    unit: 'N/A', isActive: true
                });

                // Vehicle
                const plate = String(row[headerMap.vehiclePlate!] || 'N/A');
                let vehicleId = vehicleMap.get(normalize(plate));
                if (!vehicleId) {
                    const brandName = String(row[headerMap.vehicleBrand!] || 'Desconocido');
                    const modelName = String(row[headerMap.vehicleModel!] || 'Desconocido');

                    const manufacturerId = await getOrCreateId(brandName, manuMap, collection(firestore, 'vehicleManufacturers'), {
                        name: brandName.toUpperCase(), countryOfOrigin: 'DESCONOCIDO'
                    });

                    const modelKey = `${normalize(modelName)}_${manufacturerId}`;
                    let modelId = modelMap.get(modelKey);
                    if (!modelId) {
                        const newModelRef = doc(collection(firestore, 'vehicleModels'));
                        modelId = newModelRef.id;
                        batch.set(newModelRef, { name: modelName.toUpperCase(), manufacturerId: manufacturerId, type: 'DESCONOCIDO', year: new Date().getFullYear() });
                        modelMap.set(modelKey, modelId);
                    }

                    const newVehicleRef = doc(collection(firestore, 'vehicles'));
                    vehicleId = newVehicleRef.id;
                    batch.set(newVehicleRef, {
                        plateNumber: plate.toUpperCase(), modelId: modelId, color: 'DESCONOCIDO', vin: '', currentMileage: 0, isActive: true
                    });
                    vehicleMap.set(normalize(plate), vehicleId);
                }

                // Service Date
                const excelDate = headerMap.date ? row[headerMap.date] : undefined;
                const excelTime = headerMap.time ? row[headerMap.time] : undefined;
                let scheduledStartTime = new Date().toISOString();

                if (excelDate) {
                    const dateParts = XLSX.SSF.parse_date_code(excelDate);
                    
                    let timeParts = { H: 0, M: 0, S: 0 };
                    if (excelTime) {
                        const parsedTime = XLSX.SSF.parse_date_code(excelTime);
                        if (parsedTime) { // Check if parsing was successful
                            timeParts = parsedTime;
                        }
                    }

                    if (dateParts) { // Check if date was parsed correctly
                        const constructedDate = new Date(Date.UTC(dateParts.y, dateParts.m - 1, dateParts.d, timeParts.H, timeParts.M, timeParts.S));
                        // Check if the constructed date is valid
                        if (!isNaN(constructedDate.getTime())) {
                            scheduledStartTime = constructedDate.toISOString();
                        }
                    }
                }

                const serviceRef = doc(firestore, 'services', serviceId);
                batch.set(serviceRef, {
                    id: serviceId,
                    status: String(row[headerMap.status!] || 'Pendiente').toUpperCase(),
                    clientId,
                    driverId,
                    vehicleId,
                    serviceTypeId,
                    scheduledStartTime,
                    origin: String(row[headerMap.origin!] || '').toUpperCase(),
                    destination: String(row[headerMap.destination!] || '').toUpperCase(),
                    totalPrice: parseFloat(String(row[headerMap.price!] || '0')),
                    valorColaborador: parseFloat(String(row[headerMap.valorColaborador!] || '0')),
                    contract: headerMap.contract ? String(row[headerMap.contract] || '').toUpperCase() : '',
                    notes: String(row[headerMap.notes!] || '').toUpperCase(),
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                });
                serviceIdSet.add(serviceId);
            }
    
            await batch.commit();
            toast({ title: 'Importación Exitosa', description: `Se han procesado ${json.length} servicios.` });
    
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error de Importación', description: error.message || 'No se pudo procesar el archivo de servicios.' });
        } finally {
            setIsImportingServices(false);
            setServiceFile(null);
            const fileInput = document.getElementById('service-excel-file') as HTMLInputElement;
            if (fileInput) fileInput.value = '';
        }
    };

    const handleFinalizeOldServices = async () => {
        if (!firestore) {
            toast({ variant: 'destructive', title: 'Error', description: 'Firestore no está disponible.' });
            return;
        }
        if (!cleanupCutoffDate) {
            toast({ variant: 'destructive', title: 'Fecha requerida', description: 'Por favor, selecciona una fecha límite.' });
            return;
        }
        setIsUpdatingStatuses(true);
        try {
            const servicesRef = collection(firestore, 'services');
            const cutoffDateISO = endOfDay(cleanupCutoffDate).toISOString();
            
            const q = query(
                servicesRef, 
                where('scheduledStartTime', '<', cutoffDateISO)
            );
    
            const querySnapshot = await getDocs(q);
            
            const servicesToUpdate: DocumentReference[] = [];
            
            const nonFinalizedStatuses: string[] = ['POR ASIGNAR', 'ASIGNADO', 'EN CURSO', 'SOLICITADO', 'SOLICITADU', 'PENDIENTE REVISION'];
            querySnapshot.forEach(doc => {
                const currentStatus = doc.data().status;
                if (nonFinalizedStatuses.includes(currentStatus)) {
                    servicesToUpdate.push(doc.ref);
                }
            });
            
            if (servicesToUpdate.length === 0) {
                toast({ title: 'Sin cambios', description: 'No se encontraron servicios para actualizar que coincidan con el criterio.' });
                setIsUpdatingStatuses(false);
                return;
            }
            
            const batch = writeBatch(firestore);
            servicesToUpdate.forEach(docRef => {
                batch.update(docRef, { status: 'FINALIZADO' });
            });
    
            await batch.commit();
    
            toast({ title: 'Éxito', description: `Se han finalizado ${servicesToUpdate.length} servicios antiguos.` });
    
        } catch (error: any) {
            console.error("Error finalizing old services:", error);
            toast({ variant: 'destructive', title: 'Error de Actualización', description: error.message || 'No se pudo actualizar el estado de los servicios.' });
        } finally {
            setIsUpdatingStatuses(false);
        }
    };
    
    const handleMassAssignDriver = async () => {
        if (!firestore) {
            toast({ variant: 'destructive', title: 'Error', description: 'Firestore no está disponible.' });
            return;
        }
        if (!massAssignDriverId) {
            toast({ variant: 'destructive', title: 'Error', description: 'Debes seleccionar un colaborador para asignar.' });
            return;
        }
        setIsMassAssigning(true);
        try {
            const driverToAssign = drivers?.find(d => d.id === massAssignDriverId);
            if (!driverToAssign) {
                 toast({ variant: 'destructive', title: 'Error', description: 'El colaborador seleccionado no fue encontrado.' });
                 setIsMassAssigning(false);
                 return;
            }

            const servicesRef = collection(firestore, 'services');
            const q = query(servicesRef, where('status', '==', 'POR ASIGNAR'));
    
            const querySnapshot = await getDocs(q);
            
            if (querySnapshot.empty) {
                toast({ title: 'Sin cambios', description: 'No se encontraron servicios "POR ASIGNAR" para reasignar.' });
                setIsMassAssigning(false);
                return;
            }
            
            const batch = writeBatch(firestore);
            const driverFullName = `${driverToAssign.name || ''} ${driverToAssign.lastName1 || ''}`.trim();

            querySnapshot.forEach(doc => {
                batch.update(doc.ref, { 
                    status: 'FINALIZADO',
                    driverId: massAssignDriverId,
                    driverName: driverFullName,
                });
            });
    
            await batch.commit();
    
            toast({ title: 'Éxito', description: `Se han asignado y finalizado ${querySnapshot.size} servicios a ${driverFullName}.` });
    
        } catch (error: any) {
            console.error("Error mass assigning driver:", error);
            toast({ variant: 'destructive', title: 'Error de Actualización', description: error.message || 'No se pudo reasignar los servicios.' });
        } finally {
            setIsMassAssigning(false);
        }
    };


    return (
        <div className="flex flex-col gap-6">
            <header>
                <h1 className="text-3xl font-bold tracking-tight">Datos Maestros</h1>
                <p className="text-muted-foreground">
                    Gestiona los catálogos e importa datos a tu sistema.
                </p>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5" />Importar Vehículos</CardTitle>
                        <CardDescription>
                            Carga un Excel (.xlsx) con columnas 'Marca' y 'Modelo'.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="flex items-center gap-4">
                            <Input id="vehicle-excel-file" type="file" accept=".xlsx, .xls" className="flex-grow" onChange={handleFileChange(setVehicleFile)} disabled={isImportingVehicles} />
                            <Button onClick={handleVehicleImport} disabled={!vehicleFile || isImportingVehicles}>
                                {isImportingVehicles ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Importar'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5" />Importar Tipos de Servicio</CardTitle>
                        <CardDescription>
                             Carga un Excel (.xlsx) con 'Nombre', 'Precio Base', etc.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="flex items-center gap-4">
                            <Input id="servicetype-excel-file" type="file" accept=".xlsx, .xls" className="flex-grow" onChange={handleFileChange(setServiceTypeFile)} disabled={isImportingServiceTypes} />
                            <Button onClick={handleServiceTypeImport} disabled={!serviceTypeFile || isImportingServiceTypes}>
                                {isImportingServiceTypes ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Importar'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2"><Wrench className="h-5 w-5" />Importar Servicios</CardTitle>
                        <CardDescription>
                             Carga un Excel (.xlsx) con el detalle de los servicios.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="flex items-center gap-4">
                            <Input id="service-excel-file" type="file" accept=".xlsx, .xls" className="flex-grow" onChange={handleFileChange(setServiceFile)} disabled={isImportingServices} />
                            <Button onClick={handleServiceImport} disabled={!serviceFile || isImportingServices}>
                                {isImportingServices ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Importar'}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <Wrench className="h-5 w-5 text-destructive" />
                        Acciones de Mantenimiento
                    </CardTitle>
                    <CardDescription>
                        Ejecuta tareas de actualización masiva sobre la base de datos. Usar con precaución.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                     <div className="flex flex-col md:flex-row items-center justify-between gap-4 p-4 border rounded-lg bg-card-foreground/5">
                        <div className="flex-1">
                           <p className="font-medium">Finalizar Servicios Antiguos</p>
                           <p className="text-sm text-muted-foreground">Cambia el estado a "FINALIZADO" de todos los servicios con estado "POR ASIGNAR", "ASIGNADO", "EN CURSO", "SOLICITADO" o "PENDIENTE REVISION" anteriores a la fecha seleccionada.</p>
                        </div>
                        <div className="flex items-center gap-4">
                           {isClient && <DatePicker date={cleanupCutoffDate} setDate={setCleanupCutoffDate} />}
                            <Button onClick={handleFinalizeOldServices} disabled={isUpdatingStatuses || !isClient} variant="destructive">
                                {isUpdatingStatuses ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Ejecutar Limpieza'}
                            </Button>
                        </div>
                    </div>
                    <div className="flex flex-col md:flex-row items-center justify-between gap-4 p-4 border rounded-lg bg-card-foreground/5 mt-4">
                        <div className="flex-1">
                           <p className="font-medium">Asignar Colaborador y Finalizar Servicios</p>
                           <p className="text-sm text-muted-foreground">Asigna un colaborador y cambia el estado a "FINALIZADO" a todos los servicios que se encuentran actualmente "POR ASIGNAR".</p>
                        </div>
                        <div className="flex items-center gap-4">
                            <Select value={massAssignDriverId} onValueChange={setMassAssignDriverId}>
                                <SelectTrigger className="w-[240px]">
                                    <SelectValue placeholder="Seleccionar colaborador..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {isLoadingDrivers ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                        drivers?.map(driver => (
                                            <SelectItem key={driver.id} value={driver.id}>{driver.name} {driver.lastName1}</SelectItem>
                                        ))
                                    }
                                </SelectContent>
                            </Select>
                            <Button onClick={handleMassAssignDriver} disabled={isMassAssigning || !massAssignDriverId} variant="destructive">
                                {isMassAssigning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Asignar y Finalizar'}
                            </Button>
                        </div>
                    </div>
                </CardContent>
            </Card>

            <Tabs defaultValue="services">
                <TabsList className="grid w-full grid-cols-4">
                    <TabsTrigger value="services">Servicios</TabsTrigger>
                    <TabsTrigger value="manufacturers">Fabricantes</TabsTrigger>
                    <TabsTrigger value="models">Modelos</TabsTrigger>
                    <TabsTrigger value="service-types">Tipos de Servicio</TabsTrigger>
                </TabsList>
                 <TabsContent value="services">
                    <Card>
                        <CardHeader>
                            <CardTitle>Servicios</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>ID Servicio</TableHead>
                                        <TableHead>Cliente</TableHead>
                                        <TableHead>Conductor</TableHead>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Estado</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {isLoading ? (
                                        Array.from({ length: 5 }).map((_, i) => (
                                            <TableRow key={i}><TableCell colSpan={5}><Skeleton className="h-5 w-full" /></TableCell></TableRow>
                                        ))
                                    ) : (
                                        services?.map((service) => (
                                            <TableRow key={service.id}>
                                                <TableCell className="font-mono text-xs">{service.id}</TableCell>
                                                <TableCell>{clientMap.get(service.clientId) || 'Desconocido'}</TableCell>
                                                <TableCell>{driverMap.get(service.driverId) || 'Desconocido'}</TableCell>
                                                <TableCell>{service.scheduledStartTime ? format(new Date(service.scheduledStartTime), 'd MMM yyyy, HH:mm', { locale: es }) : 'N/A'}</TableCell>
                                                <TableCell><Badge>{service.status}</Badge></TableCell>
                                            </TableRow>
                                        ))
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>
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
                                    {isLoading ? (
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
                                    {isLoading ? (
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
                                    {isLoading ? (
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
