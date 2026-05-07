
'use client';

import React, { useState, useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, doc, writeBatch } from 'firebase/firestore';
import * as XLSX from 'xlsx';
import { format, subMonths, startOfMonth, parseISO, isValid } from 'date-fns';
import { es } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Combobox } from '@/components/ui/combobox';
import { Loader2, Upload, Trash2, CheckCircle2, AlertCircle } from 'lucide-react';
import type { Driver } from '@/lib/types';

interface ImportedRow {
    date: string;
    time: string;
    scheduledStartTime: string;
    serviceTypeName: string;
    clientInternalId: string;
    vehiclePlateNumber: string;
    vehicleManufacturerName: string;
    vehicleModelName: string;
    status: string;
    amount: number;
}

export default function CargaMasivaPage() {
    const { toast } = useToast();
    const firestore = useFirestore();
    const { user } = useUser();

    const [selectedDriverId, setSelectedDriverId] = useState('');
    const [selectedPeriod, setSelectedPeriod] = useState(startOfMonth(new Date()).toISOString());
    const [importedData, setImportedData] = useState<ImportedRow[]>([]);
    const [isImporting, setIsImporting] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    const driversQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'drivers') : null, [firestore, user]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const driverOptions = useMemo(() => {
        if (!drivers) return [];
        return [...drivers].filter(d => d.isActive).sort((a, b) => a.name.localeCompare(b.name)).map(d => ({ value: d.id, label: `${d.name} ${d.lastName1 || ''}`.trim() }));
    }, [drivers]);

    const periodOptions = useMemo(() => {
        const options = [];
        let curr = startOfMonth(new Date());
        for (let i = 0; i < 12; i++) {
            options.push({ value: curr.toISOString(), label: format(curr, 'MMMM yyyy', { locale: es }) });
            curr = subMonths(curr, 1);
        }
        return options;
    }, []);

    const parseExcelDateTime = (dateVal: any, timeVal: any): Date => {
        let date = new Date();
        if (typeof dateVal === 'number') {
            const d = XLSX.SSF.parse_date_code(dateVal);
            date = new Date(Date.UTC(d.y, d.m - 1, d.d));
        } else if (typeof dateVal === 'string') {
            date = parseISO(dateVal);
        }

        if (!isValid(date)) date = new Date();

        let timeParts = { H: 0, M: 0, S: 0 };
        if (typeof timeVal === 'number') {
            timeParts = XLSX.SSF.parse_date_code(timeVal);
        } else if (typeof timeVal === 'string') {
            const [h, m] = timeVal.split(':');
            timeParts.H = parseInt(h) || 0;
            timeParts.M = parseInt(m) || 0;
        }
        
        date.setUTCHours(timeParts.H, timeParts.M, 0, 0);
        return date;
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsImporting(true);
        try {
            const buffer = await file.arrayBuffer();
            const workbook = XLSX.read(buffer);
            const worksheet = workbook.Sheets[workbook.SheetNames[0]];
            const json = XLSX.utils.sheet_to_json<any>(worksheet);

            if (json.length === 0) throw new Error("El archivo está vacío.");

            const normalize = (s: string) => s.toLowerCase().trim();
            const headers = Object.keys(json[0]);
            const findH = (keys: string[]) => headers.find(h => keys.includes(normalize(h)));

            const map = {
                fecha: findH(['fecha', 'date']),
                hora: findH(['hora', 'time', 'hour']),
                prestacion: findH(['prestacion', 'servicio', 'service']),
                expediente: findH(['expediente', 'id', 'internal id']),
                patente: findH(['patente', 'plate', 'matricula']),
                marca: findH(['marca', 'brand']),
                modelo: findH(['modelo', 'model']),
                estado: findH(['estado prestacion', 'status', 'estado']),
                pago: findH(['pago', 'amount', 'valor colaborador']),
            };

            const processed = json.map(row => {
                const dt = parseExcelDateTime(row[map.fecha!], row[map.hora!]);
                return {
                    date: row[map.fecha!] ? format(dt, 'dd-MM-yyyy') : 'N/A',
                    time: row[map.hora!] ? format(dt, 'HH:mm') : 'N/A',
                    scheduledStartTime: dt.toISOString(),
                    serviceTypeName: String(row[map.prestacion!] || 'N/A').toUpperCase(),
                    clientInternalId: String(row[map.expediente!] || 'N/A').toUpperCase(),
                    vehiclePlateNumber: String(row[map.patente!] || 'N/A').toUpperCase(),
                    vehicleManufacturerName: String(row[map.marca!] || 'N/A').toUpperCase(),
                    vehicleModelName: String(row[map.modelo!] || 'N/A').toUpperCase(),
                    status: String(row[map.estado!] || 'FINALIZADO').toUpperCase(),
                    amount: parseFloat(String(row[map.pago!] || '0')),
                };
            });

            setImportedData(processed);
            toast({ title: "Datos Importados", description: `Se han cargado ${processed.length} registros.` });
        } catch (err: any) {
            toast({ variant: 'destructive', title: "Error", description: err.message });
        } finally {
            setIsImporting(false);
            e.target.value = '';
        }
    };

    const handleSaveData = async () => {
        if (!firestore || !selectedDriverId || importedData.length === 0) return;
        setIsSaving(true);
        try {
            const batch = writeBatch(firestore);
            importedData.forEach(row => {
                const docRef = doc(collection(firestore, 'manual_productions'));
                batch.set(docRef, {
                    ...row,
                    driverId: selectedDriverId,
                    period: format(parseISO(selectedPeriod), 'yyyy_MM'),
                    createdAt: new Date().toISOString()
                });
            });
            await batch.commit();
            toast({ title: "Guardado Exitoso", description: "Los registros se han añadido a la producción del colaborador." });
            setImportedData([]);
        } catch (err: any) {
            toast({ variant: 'destructive', title: "Error al Guardar", description: err.message });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="flex flex-col gap-6 p-4">
            <header>
                <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2"><Upload className="text-primary" /> Carga Masiva de Producción</h1>
                <p className="text-muted-foreground">Importa planillas Excel directamente a la liquidación de un colaborador.</p>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card>
                    <CardHeader><CardTitle className="text-sm font-medium">1. Configuración del Lote</CardTitle></CardHeader>
                    <CardContent className="space-y-4">
                        <div className="space-y-2">
                            <Label>Colaborador Destino</Label>
                            <Combobox options={driverOptions} value={selectedDriverId} onChange={setSelectedDriverId} placeholder="Seleccionar..." />
                        </div>
                        <div className="space-y-2">
                            <Label>Periodo de Liquidación</Label>
                            <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>{periodOptions.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                    </CardContent>
                </Card>

                <Card className="md:col-span-2">
                    <CardHeader><CardTitle className="text-sm font-medium">2. Seleccionar Archivo</CardTitle></CardHeader>
                    <CardContent className="flex flex-col items-center justify-center p-8 border-2 border-dashed rounded-lg bg-muted/30">
                        <Upload className="h-10 w-10 text-muted-foreground mb-4" />
                        <Input type="file" accept=".xlsx, .xls" className="max-w-xs" onChange={handleFileUpload} disabled={isImporting || !selectedDriverId} />
                        <p className="text-xs text-muted-foreground mt-4">Formatos soportados: Excel (.xlsx). Selecciona un colaborador primero.</p>
                    </CardContent>
                </Card>
            </div>

            {importedData.length > 0 && (
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <div>
                            <CardTitle>Vista Previa de Carga</CardTitle>
                            <CardDescription>{importedData.length} registros listos para procesar.</CardDescription>
                        </div>
                        <div className="flex gap-2">
                            <Button variant="outline" onClick={() => setImportedData([])}><Trash2 className="mr-2 h-4 w-4" /> Limpiar</Button>
                            <Button onClick={handleSaveData} disabled={isSaving}><CheckCircle2 className="mr-2 h-4 w-4" /> {isSaving ? 'Guardando...' : 'Confirmar y Guardar'}</Button>
                        </div>
                    </CardHeader>
                    <CardContent>
                        <div className="rounded-md border max-h-[500px] overflow-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Hora</TableHead>
                                        <TableHead>Prestación</TableHead>
                                        <TableHead>Expediente</TableHead>
                                        <TableHead>Patente</TableHead>
                                        <TableHead className="text-right">Monto</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {importedData.map((row, i) => (
                                        <TableRow key={i}>
                                            <TableCell>{row.date}</TableCell>
                                            <TableCell className="font-mono">{row.time}</TableCell>
                                            <TableCell className="text-xs font-bold">{row.serviceTypeName}</TableCell>
                                            <TableCell className="text-xs">{row.clientInternalId}</TableCell>
                                            <TableCell className="font-mono text-xs">{row.vehiclePlateNumber}</TableCell>
                                            <TableCell className="text-right font-bold text-primary">${row.amount.toLocaleString('es-CL')}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
