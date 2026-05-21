
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser, useStorage } from '@/firebase';
import { collection, doc, query, where, updateDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { format, startOfMonth, endOfMonth, parseISO, isWithinInterval, subMonths } from 'date-fns';
import { es } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { sendEmail } from '@/services/email';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Combobox } from '@/components/ui/combobox';
import { CreditCard, DollarSign, Calendar, FileText, Loader2, Save, Send, Download, ChevronDown, Check } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuCheckboxItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { Service, Driver } from '@/lib/types';
import { cn } from '@/lib/utils';

const RETENTION_RATE = 0.1525; // 15.25% para 2026 en Chile

const AVAILABLE_STATUSES = [
    'POR ASIGNAR', 
    'ASIGNADO', 
    'EN CURSO', 
    'FINALIZADO', 
    'FALLIDO', 
    'ANULADO', 
    'CERRADO', 
    'PENDIENTE REVISION'
];

const formatCurrency = (value: number) => {
    return value.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' });
};

const statusColors: Record<string, string> = {
    'FINALIZADO': 'bg-green-100 text-green-800 border-green-200',
    'CERRADO': 'bg-green-100 text-green-800 border-green-200',
    'EN CURSO': 'bg-blue-100 text-blue-800 border-blue-200',
    'ASIGNADO': 'bg-sky-100 text-sky-800 border-sky-200',
    'POR ASIGNAR': 'bg-yellow-100 text-yellow-800 border-yellow-200',
    'ANULADO': 'bg-red-100 text-red-800 border-red-200',
    'FALLIDO': 'bg-red-100 text-red-800 border-red-200',
    'PENDIENTE REVISION': 'bg-gray-100 text-gray-800 border-gray-200',
};

export default function CierreProduccionPage() {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user } = useUser();
    const { toast } = useToast();

    // Filtros
    const [selectedMonth, setSelectedMonth] = useState(startOfMonth(new Date()));
    const [selectedDriverId, setSelectedDriverId] = useState('');
    const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
    
    // Estados de ajustes manuales
    const [anticipos, setAnticipos] = useState(0);
    const [asignaciones, setAsignaciones] = useState(0);

    // Estados de UI
    const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
    const [isConfirmingPayment, setIsConfirmingPayment] = useState(false);
    const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
    const [paymentFile, setInvoiceFile] = useState<File | null>(null);
    const [isMounted, setIsClient] = useState(false);

    // Lógica de Persistencia para Filtros
    useEffect(() => {
        setIsClient(true);
        const savedStatuses = localStorage.getItem('cierreProd_selectedStatuses');
        if (savedStatuses) {
            try {
                setSelectedStatuses(JSON.parse(savedStatuses));
            } catch (e) {
                console.error("Error al cargar estados persistidos");
            }
        }
    }, []);

    useEffect(() => {
        if (isMounted) {
            localStorage.setItem('cierreProd_selectedStatuses', JSON.stringify(selectedStatuses));
        }
    }, [selectedStatuses, isMounted]);

    // Consultas Firebase
    const driversQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'drivers') : null, [firestore, user]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const servicesQuery = useMemoFirebase(() => {
        if (!firestore || !selectedDriverId) return null;
        return query(
            collection(firestore, 'services'),
            where('driverId', '==', selectedDriverId)
        );
    }, [firestore, selectedDriverId]);
    const { data: rawServices, isLoading: isLoadingServices } = useCollection<Service>(servicesQuery);

    const manualProdQuery = useMemoFirebase(() => {
        if (!firestore || !selectedDriverId) return null;
        return query(
            collection(firestore, 'manual_productions'),
            where('driverId', '==', selectedDriverId)
        );
    }, [firestore, selectedDriverId]);
    const { data: manualProductions, isLoading: isLoadingManual } = useCollection<any>(manualProdQuery);

    // Procesamiento de datos combinado con filtro de estado reactivo
    const filteredServices = useMemo(() => {
        const monthStart = selectedMonth;
        const monthEnd = endOfMonth(selectedMonth);

        const filterByStatus = (s: any) => {
            if (selectedStatuses.length === 0) return true;
            return selectedStatuses.includes(s.status);
        };

        const appServices = (rawServices || [])
            .filter(s => {
                if (!s.scheduledStartTime) return false;
                const serviceDate = parseISO(s.scheduledStartTime);
                return isWithinInterval(serviceDate, { start: monthStart, end: monthEnd });
            })
            .filter(filterByStatus)
            .map(s => ({ ...s, isManual: false }));

        const manualServices = (manualProductions || [])
            .filter(s => {
                if (!s.scheduledStartTime) return false;
                const serviceDate = parseISO(s.scheduledStartTime);
                return isWithinInterval(serviceDate, { start: monthStart, end: monthEnd });
            })
            .filter(filterByStatus)
            .map(s => ({ ...s, isManual: true }));

        return [...appServices, ...manualServices]
            .sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
    }, [rawServices, manualProductions, selectedMonth, selectedStatuses]);

    const totals = useMemo(() => {
        const bruto = filteredServices.reduce((acc, s) => acc + (s.valorColaborador || s.amount || 0), 0);
        const retencion = Math.round(bruto * RETENTION_RATE);
        const liquido = bruto - retencion;
        const final = liquido + asignaciones - anticipos;
        return { bruto, retencion, liquido, final };
    }, [filteredServices, anticipos, asignaciones]);

    const driverOptions = useMemo(() => {
        if (!drivers) return [];
        return [...drivers]
            .filter(d => d.isActive)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(d => ({ value: d.id, label: `${d.name} ${d.lastName1 || ''}`.trim() }));
    }, [drivers]);

    const monthOptions = useMemo(() => {
        const options = [];
        let curr = startOfMonth(new Date());
        for (let i = 0; i < 12; i++) {
            options.push({ value: curr.toISOString(), label: format(curr, 'MMMM yyyy', { locale: es }) });
            curr = subMonths(curr, 1);
        }
        return options;
    }, []);

    const selectedDriver = useMemo(() => drivers?.find(d => d.id === selectedDriverId), [drivers, selectedDriverId]);

    const handleUpdateValue = async (service: any, value: number) => {
        if (!firestore) return;
        try {
            const collectionName = service.isManual ? 'manual_productions' : 'services';
            const fieldName = service.isManual ? 'amount' : 'valorColaborador';
            
            const docRef = doc(firestore, collectionName, service.id);
            await updateDoc(docRef, { [fieldName]: value });
            toast({ title: "Valor actualizado" });
            setEditingServiceId(null);
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error", description: error.message });
        }
    };

    const handleDownloadPDF = async () => {
        if (!selectedDriver || filteredServices.length === 0) return;

        const doc = new jsPDF();

        try {
            const logoUrl = "https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31";
            const img = await new Promise<HTMLImageElement>((resolve, reject) => {
                const i = new Image();
                i.crossOrigin = "anonymous";
                i.onload = () => resolve(i);
                i.onerror = reject;
                i.src = logoUrl;
            });
            doc.addImage(img, 'PNG', 160, 10, 35, 15);
        } catch (e) {
            console.error("No se pudo cargar el logo para el PDF", e);
        }

        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        const periodStr = format(selectedMonth, 'MMMM yyyy', { locale: es }).toUpperCase();
        const fileName = `Liquidacion_${selectedDriver.name.replace(/\s+/g, '_')}_${format(selectedMonth, 'MM_yyyy')}.pdf`;

        doc.setFontSize(22);
        doc.setTextColor(26, 35, 126); 
        doc.text("yotesalvo.cl", 14, 20);
        
        doc.setFontSize(10);
        doc.setTextColor(100);
        doc.text("Gestion integral de servicios", 14, 26);
        doc.line(14, 30, pageWidth - 14, 30);

        doc.setFontSize(14);
        doc.setTextColor(0);
        doc.text("LIQUIDACIÓN MENSUAL DE PRODUCCIÓN", 14, 40);
        
        doc.setFontSize(10);
        doc.text(`Colaborador: ${selectedDriver.name} ${selectedDriver.lastName1 || ''}`, 14, 48);
        doc.text(`RUT: ${selectedDriver.rut || 'N/A'}`, 14, 53);
        doc.text(`Periodo: ${periodStr}`, 14, 58);
        doc.text(`Fecha de Emisión: ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, pageWidth - 14, 58, { align: 'right' });

        const tableData = filteredServices.map(s => {
            const dt = parseISO(s.scheduledStartTime);
            return [
                format(dt, 'dd-MM-yy HH:mm'),
                s.clientInternalId || s.id.substring(0, 7),
                s.serviceTypeName || 'Servicio General',
                s.vehiclePlateNumber || 'N/A',
                formatCurrency(s.valorColaborador || s.amount || 0)
            ];
        });

        autoTable(doc, {
            startY: 65,
            head: [['Fecha/Hora', 'Expediente', 'Prestación', 'Patente', 'Monto']],
            body: tableData,
            theme: 'striped',
            headStyles: { fillColor: [26, 35, 126] },
            styles: { fontSize: 8 },
            columnStyles: { 4: { halign: 'right' } },
            margin: { bottom: 20 }
        });

        let finalY = (doc as any).lastAutoTable?.finalY || 150;
        
        if (pageHeight - finalY < 70) {
            doc.addPage();
            finalY = 20; 
        }

        const summaryYStart = finalY + 10;

        doc.setDrawColor(26, 35, 126);
        doc.setLineWidth(0.5);
        doc.rect(pageWidth - 95, summaryYStart, 81, 52);

        const drawResumenRow = (label: string, value: string, y: number, isTotal = false) => {
            doc.setFont("helvetica", isTotal ? "bold" : "normal");
            doc.setFontSize(isTotal ? 11 : 9);
            doc.text(label, pageWidth - 90, y);
            doc.text(value, pageWidth - 18, y, { align: 'right' });
        };

        drawResumenRow("Total Bruto:", formatCurrency(totals.bruto), summaryYStart + 10);
        drawResumenRow("Retención BH (15.25%):", `-${formatCurrency(totals.retencion)}`, summaryYStart + 18);
        drawResumenRow("Líquido Producción:", formatCurrency(totals.liquido), summaryYStart + 26);
        drawResumenRow("(+) Asignaciones:", `+${formatCurrency(asignaciones)}`, summaryYStart + 34);
        drawResumenRow("(-) Anticipos:", `-${formatCurrency(anticipos)}`, summaryYStart + 42);
        
        doc.line(pageWidth - 90, summaryYStart + 44, pageWidth - 18, summaryYStart + 44);
        drawResumenRow("TOTAL LÍQUIDO A PAGO:", formatCurrency(totals.final), summaryYStart + 49, true);

        doc.setFontSize(8);
        doc.setFont("helvetica", "italic");
        doc.text("Este documento es un comprobante interno de la producción generada en yotesalvo.cl.", 14, pageHeight - 15);

        const pageCount = (doc as any).internal.getNumberOfPages();
        for (let i = 1; i <= pageCount; i++) {
            doc.setPage(i);
            doc.setFontSize(8);
            doc.setTextColor(150);
            doc.text(`Página ${i} de ${pageCount}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
        }

        doc.save(fileName);
        toast({ title: "PDF Generado correctamente" });
    };

    const handleConfirmPayment = async () => {
        if (!firestore || !storage || !paymentFile || !selectedDriverId) return;
        setIsSubmittingPayment(true);

        try {
            const driver = drivers?.find(d => d.id === selectedDriverId);
            if (!driver) throw new Error("Conductor no encontrado");

            const yearMonth = format(selectedMonth, 'yyyy_MM');
            const storageRef = ref(storage, `payments/${selectedDriverId}/${yearMonth}.pdf`);
            await uploadBytes(storageRef, paymentFile);
            const downloadUrl = await getDownloadURL(storageRef);

            const batch = writeBatch(firestore);
            const settlementRef = doc(collection(firestore, 'liquidaciones'));
            
            batch.set(settlementRef, {
                driverId: selectedDriverId,
                period: yearMonth,
                totals,
                adjustments: { anticipos, asignaciones },
                comprobanteUrl: downloadUrl,
                createdAt: serverTimestamp(),
                paidBy: user?.uid
            });

            await sendEmail({
                to: driver.email,
                subject: `Pago Producción ${format(selectedMonth, 'MMMM yyyy', { locale: es })}`,
                html: `<p>Hola ${driver.name}, se ha procesado tu pago por <b>${formatCurrency(totals.final)}</b>.</p>`,
                attachments: [{ filename: `Liquidacion_${yearMonth}.pdf`, path: downloadUrl }]
            });

            await batch.commit();
            toast({ title: "Pago Procesado con éxito" });
            setIsConfirmingPayment(false);
            setInvoiceFile(null);

        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error", description: error.message });
        } finally {
            setIsSubmittingPayment(false);
        }
    };

    const handleStatusChange = (status: string, checked: boolean) => {
        setSelectedStatuses(prev => {
            if (checked) return [...prev, status];
            return prev.filter(s => s !== status);
        });
    };

    return (
        <div className="flex flex-col gap-6 p-4">
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
                        <CreditCard className="text-primary" /> Cierre de Producción
                    </h1>
                    <p className="text-muted-foreground">Gestión de pagos mensuales y retenciones legales.</p>
                </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card>
                    <CardHeader>
                        <CardTitle className="text-sm font-medium flex items-center gap-2">
                            <Calendar className="h-4 w-4" /> Filtros de Periodo
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="space-y-2">
                            <Label>Mes de Producción</Label>
                            <Select value={selectedMonth.toISOString()} onValueChange={(v) => setSelectedMonth(new Date(v))}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>{monthOptions.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label>Colaborador</Label>
                            <Combobox 
                                options={driverOptions} 
                                value={selectedDriverId} 
                                onChange={setSelectedDriverId} 
                                placeholder="Seleccionar conductor..." 
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>Estado Prestación</Label>
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="outline" className="w-full justify-between h-10 font-normal">
                                        <span className="truncate">
                                            {selectedStatuses.length > 0 
                                                ? `${selectedStatuses.length} seleccionado(s)` 
                                                : "Todos los estados"}
                                        </span>
                                        <ChevronDown className="h-4 w-4 opacity-50" />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent className="w-[--radix-popover-trigger-width]">
                                    {AVAILABLE_STATUSES.map(status => (
                                        <DropdownMenuCheckboxItem
                                            key={status}
                                            checked={selectedStatuses.includes(status)}
                                            onCheckedChange={(checked) => handleStatusChange(status, !!checked)}
                                        >
                                            {status}
                                        </DropdownMenuCheckboxItem>
                                    ))}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    </CardContent>
                </Card>

                <Card className="md:col-span-2">
                    <CardHeader>
                        <CardTitle className="text-sm font-medium flex items-center gap-2">
                            <DollarSign className="h-4 w-4" /> Resumen de Liquidación
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div className="p-3 rounded-lg border bg-muted/30">
                            <p className="text-[10px] text-muted-foreground uppercase font-bold">Bruto</p>
                            <p className="text-lg font-bold">{formatCurrency(totals.bruto)}</p>
                        </div>
                        <div className="p-3 rounded-lg border bg-red-50">
                            <p className="text-[10px] text-red-600 uppercase font-bold">Retención (15.25%)</p>
                            <p className="text-lg font-bold text-red-700">-{formatCurrency(totals.retencion)}</p>
                        </div>
                        <div className="p-3 rounded-lg border bg-blue-50">
                            <p className="text-[10px] text-blue-600 uppercase font-bold">Líquido</p>
                            <p className="text-lg font-bold text-blue-700">{formatCurrency(totals.liquido)}</p>
                        </div>
                        <div className="p-3 rounded-lg border bg-primary text-primary-foreground shadow-sm">
                            <p className="text-[10px] uppercase font-bold opacity-80">Final a Pagar</p>
                            <p className="text-lg font-bold">{formatCurrency(totals.final)}</p>
                        </div>
                    </CardContent>
                    <CardFooter className="flex justify-end gap-4 border-t pt-4">
                        <div className="flex items-center gap-2">
                            <Label className="text-xs">Bonos/Asign.:</Label>
                            <Input type="number" className="w-24 h-8" value={asignaciones} onChange={e => setAsignaciones(Number(e.target.value))} />
                        </div>
                        <div className="flex items-center gap-2">
                            <Label className="text-xs">Anticipos:</Label>
                            <Input type="number" className="w-24 h-8" value={anticipos} onChange={e => setAnticipos(Number(e.target.value))} />
                        </div>
                    </CardFooter>
                </Card>
            </div>

            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <CardTitle>Listado de Prestaciones</CardTitle>
                        <CardDescription>Servicios realizados y cargas manuales.</CardDescription>
                    </div>
                    <div className="flex gap-2">
                        <Button variant="outline" onClick={handleDownloadPDF} disabled={filteredServices.length === 0}>
                            <Download className="mr-2 h-4 w-4" /> Exportar PDF
                        </Button>
                        <Button onClick={() => setIsConfirmingPayment(true)} disabled={filteredServices.length === 0}>
                            <CreditCard className="mr-2 h-4 w-4" /> Confirmar Pago
                        </Button>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="rounded-md border overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Fecha/Hora</TableHead>
                                    <TableHead>Expediente</TableHead>
                                    <TableHead>Prestación</TableHead>
                                    <TableHead>Vehículo</TableHead>
                                    <TableHead>Origen</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead className="text-right">Monto ($)</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoadingServices || isLoadingManual ? (
                                    <TableRow><TableCell colSpan={7}><Skeleton className="h-20 w-full" /></TableCell></TableRow>
                                ) : filteredServices.map((s: any) => (
                                    <TableRow key={s.id} className="group">
                                        <TableCell className="text-xs">
                                            {format(parseISO(s.scheduledStartTime), 'dd/MM HH:mm')}
                                            {s.isManual && <Badge variant="outline" className="ml-2 text-[8px] h-4">MANUAL</Badge>}
                                        </TableCell>
                                        <TableCell className="font-mono text-[10px]">{s.clientInternalId || s.id.substring(0, 7)}</TableCell>
                                        <TableCell className="text-xs font-bold">{s.serviceTypeName}</TableCell>
                                        <TableCell className="text-[10px]">
                                            <span className="font-bold">{s.vehiclePlateNumber}</span>
                                            <p className="text-muted-foreground">{s.vehicleManufacturerName} {s.vehicleModelName}</p>
                                        </TableCell>
                                        <TableCell className="text-[10px] max-w-[150px] truncate">{s.origin || 'N/A'}</TableCell>
                                        <TableCell>
                                            <Badge variant="outline" className={cn("text-[10px] font-bold uppercase", statusColors[s.status || 'FINALIZADO'])}>
                                                {s.status || 'FINALIZADO'}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {editingServiceId === s.id ? (
                                                <Input 
                                                    type="number" 
                                                    className="w-24 h-7 text-right ml-auto" 
                                                    defaultValue={s.valorColaborador || s.amount}
                                                    onBlur={(e) => handleUpdateValue(s, Number(e.target.value))}
                                                    autoFocus
                                                />
                                            ) : (
                                                <button onClick={() => setEditingServiceId(s.id)} className="font-bold flex items-center justify-end gap-1 ml-auto hover:text-primary">
                                                    {formatCurrency(s.valorColaborador || s.amount || 0)}
                                                    <Save className="h-3 w-3 opacity-0 group-hover:opacity-100" />
                                                </button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>

            <Dialog open={isConfirmingPayment} onOpenChange={setIsConfirmingPayment}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Finalizar Producción Mensual</DialogTitle>
                        <DialogDescription>
                            Sube la Boleta de Honorarios para confirmar el pago a {selectedDriver?.name}.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="p-3 bg-blue-50 rounded-lg text-sm">
                            <div className="flex justify-between"><span>Bruto Total:</span><b>{formatCurrency(totals.bruto)}</b></div>
                            <div className="flex justify-between text-red-600"><span>Retención (15.25%):</span><b>-{formatCurrency(totals.retencion)}</b></div>
                            <div className="flex justify-between font-bold border-t mt-2 pt-2 text-lg"><span>A PAGAR:</span><span>{formatCurrency(totals.final)}</span></div>
                        </div>
                        <Input type="file" accept=".pdf" onChange={(e) => setInvoiceFile(e.target.files?.[0] || null)} />
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsConfirmingPayment(false)}>Cancelar</Button>
                        <Button onClick={handleConfirmPayment} disabled={isSubmittingPayment || !paymentFile}>
                            {isSubmittingPayment ? <Loader2 className="animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                            Pagar y Notificar
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
