
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser, useStorage } from '@/firebase';
import { collection, doc, query, where, updateDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { format, startOfMonth, endOfMonth, parseISO, isWithinInterval, subMonths } from 'date-fns';
import { es } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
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
import { CreditCard, DollarSign, Calendar, FileText, Loader2, Save, Send, Download } from 'lucide-react';
import type { Service, Driver } from '@/lib/types';

const RETENTION_RATE = 0.1525; // 15.25% para 2026 en Chile

const formatCurrency = (value: number) => {
    return value.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' });
};

export default function CierreProduccionPage() {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user, isUserLoading: isAuthLoading } = useUser();
    const { toast } = useToast();

    // Filtros
    const [selectedMonth, setSelectedMonth] = useState(startOfMonth(new Date()));
    const [selectedDriverId, setSelectedDriverId] = useState('');
    
    // Estados de ajustes manuales
    const [anticipos, setAnticipos] = useState(0);
    const [asignaciones, setAsignaciones] = useState(0);

    // Estados de UI
    const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
    const [isConfirmingPayment, setIsConfirmingPayment] = useState(false);
    const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
    const [paymentFile, setInvoiceFile] = useState<File | null>(null);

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

    // Procesamiento de datos
    const filteredServices = useMemo(() => {
        if (!rawServices) return [];
        const monthStart = selectedMonth;
        const monthEnd = endOfMonth(selectedMonth);

        return rawServices
            .filter(s => {
                if (s.status === 'ANULADO') return false;
                if (!s.scheduledStartTime) return false;
                const serviceDate = parseISO(s.scheduledStartTime);
                return isWithinInterval(serviceDate, { start: monthStart, end: monthEnd });
            })
            .sort((a, b) => parseISO(a.scheduledStartTime).getTime() - parseISO(b.scheduledStartTime).getTime());
    }, [rawServices, selectedMonth]);

    const totals = useMemo(() => {
        const bruto = filteredServices.reduce((acc, s) => acc + (s.valorColaborador || 0), 0);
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

    // Handlers
    const handleUpdateValue = async (serviceId: string, value: number) => {
        if (!firestore) return;
        try {
            const serviceRef = doc(firestore, 'services', serviceId);
            await updateDoc(serviceRef, { valorColaborador: value });
            toast({ title: "Valor actualizado" });
            setEditingServiceId(null);
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error", description: error.message });
        }
    };

    const handleDownloadPDF = async () => {
        if (!selectedDriver || filteredServices.length === 0) return;

        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const periodStr = format(selectedMonth, 'MMMM yyyy', { locale: es }).toUpperCase();
        const fileName = `Liquidacion_${selectedDriver.name.replace(/\s+/g, '_')}_${format(selectedMonth, 'MM_yyyy')}.pdf`;

        // Logo y Encabezado
        doc.setFontSize(22);
        doc.setTextColor(26, 35, 126); // Primary Color
        doc.text("yotesalvo.cl", 14, 20);
        
        doc.setFontSize(10);
        doc.setTextColor(100);
        doc.text("GESTIÓN INTEGRAL DE SERVICIOS VEHICULARES", 14, 26);
        
        doc.setDrawColor(200);
        doc.line(14, 30, pageWidth - 14, 30);

        // Información de Liquidación
        doc.setFontSize(14);
        doc.setTextColor(0);
        doc.text("LIQUIDACIÓN MENSUAL DE PRODUCCIÓN", 14, 40);
        
        doc.setFontSize(10);
        doc.text(`Colaborador: ${selectedDriver.name} ${selectedDriver.lastName1 || ''} ${selectedDriver.lastName2 || ''}`, 14, 48);
        doc.text(`RUT: ${selectedDriver.rut || 'N/A'}`, 14, 53);
        doc.text(`Periodo: ${periodStr}`, 14, 58);
        doc.text(`Fecha de Emisión: ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, pageWidth - 14, 58, { align: 'right' });

        // Tabla de Servicios
        const tableData = filteredServices.map(s => [
            format(parseISO(s.scheduledStartTime), 'dd-MM-yy HH:mm'),
            s.clientInternalId || s.prestacionIdentifier || s.id.substring(0, 7),
            s.serviceTypeName || 'Servicio',
            s.vehiclePlateNumber || 'N/A',
            formatCurrency(s.valorColaborador || 0)
        ]);

        autoTable(doc, {
            startY: 65,
            head: [['Fecha', 'Expediente', 'Prestación', 'Patente', 'Monto']],
            body: tableData,
            theme: 'striped',
            headStyles: { fillStyle: 'fill', fillColor: [26, 35, 126], textColor: 255 },
            styles: { fontSize: 8 },
            columnStyles: { 4: { halign: 'right' } }
        });

        // Resumen Financiero (Pie de Página)
        const finalY = (doc as any).lastAutoTable.cursor.y + 10;
        
        doc.setDrawColor(26, 35, 126);
        doc.setLineWidth(0.5);
        doc.rect(pageWidth - 90, finalY, 76, 50);

        const drawResumenRow = (label: string, value: string, y: number, isTotal = false) => {
            if (isTotal) doc.setFont("helvetica", "bold");
            else doc.setFont("helvetica", "normal");
            doc.text(label, pageWidth - 86, y);
            doc.text(value, pageWidth - 18, y, { align: 'right' });
        };

        drawResumenRow("Total Bruto:", formatCurrency(totals.bruto), finalY + 8);
        drawResumenRow("Retención BH (15.25%):", `-${formatCurrency(totals.retencion)}`, finalY + 16);
        drawResumenRow("Líquido Producción:", formatCurrency(totals.liquido), finalY + 24);
        drawResumenRow("(+) Otras Asignaciones:", `+${formatCurrency(asignaciones)}`, finalY + 32);
        drawResumenRow("(-) Anticipos:", `-${formatCurrency(anticipos)}`, finalY + 40);
        
        doc.line(pageWidth - 86, finalY + 43, pageWidth - 18, finalY + 43);
        drawResumenRow("TOTAL A PAGO:", formatCurrency(totals.final), finalY + 48, true);

        // Nota Legal
        doc.setFontSize(8);
        doc.setFont("helvetica", "italic");
        doc.text("Este documento es un respaldo de la producción mensual generada a través de la plataforma yotesalvo.cl.", 14, pageWidth > 250 ? finalY + 70 : 280);

        doc.save(fileName);
        toast({ title: "PDF Generado", description: "La liquidación se ha descargado correctamente." });
    };

    const handleConfirmPayment = async () => {
        if (!firestore || !storage || !paymentFile || !selectedDriverId) return;
        setIsSubmittingPayment(true);

        try {
            const driver = drivers?.find(d => d.id === selectedDriverId);
            if (!driver) throw new Error("Conductor no encontrado");

            // 1. Subir PDF a Storage
            const yearMonth = format(selectedMonth, 'yyyy_MM');
            const storageRef = ref(storage, `payments/${selectedDriverId}/${yearMonth}.pdf`);
            await uploadBytes(storageRef, paymentFile);
            const downloadUrl = await getDownloadURL(storageRef);

            // 2. Registrar en Bitácora y notificaciones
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

            // 3. Notificar por Email
            const emailHtml = `
                <div style="font-family: Arial, sans-serif; color: #333;">
                    <h2>Liquidación Mensual de Producción - yotesalvo.cl</h2>
                    <p>Hola ${driver.name},</p>
                    <p>Se ha procesado el pago de tu producción correspondiente a <b>${format(selectedMonth, 'MMMM yyyy', { locale: es })}</b>.</p>
                    <div style="background: #f4f4f4; padding: 20px; border-radius: 8px; margin: 20px 0;">
                        <table style="width: 100%;">
                            <tr><td>Total Bruto:</td><td align="right"><b>${formatCurrency(totals.bruto)}</b></td></tr>
                            <tr><td>Retención BH (15.25%):</td><td align="right" style="color: #c00;">-${formatCurrency(totals.retencion)}</td></tr>
                            <tr><td style="border-top: 1px solid #ccc; padding-top: 5px;">Líquido:</td><td align="right" style="border-top: 1px solid #ccc; padding-top: 5px;"><b>${formatCurrency(totals.liquido)}</b></td></tr>
                            <tr><td>Otras Asignaciones:</td><td align="right">+${formatCurrency(asignaciones)}</td></tr>
                            <tr><td>Anticipos:</td><td align="right" style="color: #c00;">-${formatCurrency(anticipos)}</td></tr>
                            <tr style="font-size: 1.2em; color: #1a237e;"><td><b>Total a Pago:</b></td><td align="right"><b>${formatCurrency(totals.final)}</b></td></tr>
                        </table>
                    </div>
                    <p>Adjunto a este correo encontrarás el comprobante de pago.</p>
                    <p>Atentamente,<br>Equipo de Administración yotesalvo.cl</p>
                </div>
            `;

            await sendEmail({
                to: driver.email,
                subject: `Liquidación de Producción ${format(selectedMonth, 'MMMM yyyy', { locale: es })}`,
                html: emailHtml,
                attachments: [{
                    filename: `Liquidacion_${yearMonth}.pdf`,
                    path: downloadUrl
                }]
            });

            await batch.commit();
            toast({ title: "Pago Confirmado", description: "La liquidación ha sido guardada y enviada al colaborador." });
            setIsConfirmingPayment(false);
            setInvoiceFile(null);

        } catch (error: any) {
            console.error("Error en liquidación:", error);
            toast({ variant: 'destructive', title: "Error", description: error.message });
        } finally {
            setIsSubmittingPayment(false);
        }
    };

    return (
        <div className="flex flex-col gap-6">
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
                        <CreditCard className="text-primary" /> Liquidación Mensual
                    </h1>
                    <p className="text-muted-foreground">Procesa los pagos y retenciones de los colaboradores.</p>
                </div>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card>
                    <CardHeader>
                        <CardTitle className="text-sm font-medium flex items-center gap-2">
                            <Calendar className="h-4 w-4" /> Periodo y Colaborador
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="space-y-2">
                            <Label>Mes de Liquidación</Label>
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
                                placeholder="Buscar colaborador..." 
                                searchPlaceholder="Nombre del conductor"
                            />
                        </div>
                    </CardContent>
                </Card>

                <Card className="md:col-span-2">
                    <CardHeader>
                        <CardTitle className="text-sm font-medium flex items-center gap-2">
                            <DollarSign className="h-4 w-4" /> Resumen Financiero
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div className="p-3 rounded-lg border bg-muted/30">
                            <p className="text-[10px] text-muted-foreground uppercase font-bold">Total Bruto</p>
                            <p className="text-lg font-bold">{formatCurrency(totals.bruto)}</p>
                        </div>
                        <div className="p-3 rounded-lg border bg-red-50 dark:bg-red-900/10">
                            <p className="text-[10px] text-red-600 uppercase font-bold">Retención (15.25%)</p>
                            <p className="text-lg font-bold text-red-700">-{formatCurrency(totals.retencion)}</p>
                        </div>
                        <div className="p-3 rounded-lg border bg-blue-50 dark:bg-blue-900/10">
                            <p className="text-[10px] text-blue-600 uppercase font-bold">Líquido</p>
                            <p className="text-lg font-bold text-blue-700">{formatCurrency(totals.liquido)}</p>
                        </div>
                        <div className="p-3 rounded-lg border bg-primary text-primary-foreground shadow-lg">
                            <p className="text-[10px] uppercase font-bold opacity-80">Total a Pago</p>
                            <p className="text-lg font-bold">{formatCurrency(totals.final)}</p>
                        </div>
                    </CardContent>
                    <CardFooter className="flex justify-end gap-2 border-t pt-4">
                        <div className="flex items-center gap-2">
                            <Label className="text-xs">Asignaciones:</Label>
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
                        <CardTitle>Detalle de Servicios</CardTitle>
                        <CardDescription>{filteredServices.length} prestaciones encontradas para este periodo.</CardDescription>
                    </div>
                    <div className="flex gap-2">
                        <Button variant="outline" onClick={handleDownloadPDF} disabled={filteredServices.length === 0 || !selectedDriverId}>
                            <Download className="mr-2 h-4 w-4" /> Descargar Liquidación (PDF)
                        </Button>
                        <Button onClick={() => setIsConfirmingPayment(true)} disabled={filteredServices.length === 0 || !selectedDriverId}>
                            <CreditCard className="mr-2 h-4 w-4" /> Confirmar Pago
                        </Button>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="rounded-md border overflow-hidden">
                        <Table>
                            <TableHeader className="bg-muted/50">
                                <TableRow>
                                    <TableHead>Fecha</TableHead>
                                    <TableHead>Expediente</TableHead>
                                    <TableHead>Prestación</TableHead>
                                    <TableHead>Vehículo</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead className="text-right">Monto Colaborador</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoadingServices ? (
                                    Array.from({ length: 5 }).map((_, i) => (
                                        <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-6 w-full" /></TableCell></TableRow>
                                    ))
                                ) : filteredServices.length > 0 ? (
                                    filteredServices.map((s) => (
                                        <TableRow key={s.id} className="group">
                                            <TableCell className="whitespace-nowrap">{format(parseISO(s.scheduledStartTime), 'dd-MM-yy HH:mm')}</TableCell>
                                            <TableCell className="font-mono text-xs">{s.clientInternalId || s.prestacionIdentifier || s.id.substring(0, 7)}</TableCell>
                                            <TableCell className="text-xs font-semibold">{s.serviceTypeName || 'N/A'}</TableCell>
                                            <TableCell className="text-xs">
                                                <span className="font-bold">{s.vehiclePlateNumber}</span>
                                                <p className="text-muted-foreground">{s.vehicleManufacturerName} {s.vehicleModelName}</p>
                                            </TableCell>
                                            <TableCell><Badge variant="outline" className="text-[10px]">{s.status}</Badge></TableCell>
                                            <TableCell className="text-right">
                                                {editingServiceId === s.id ? (
                                                    <div className="flex items-center justify-end gap-1">
                                                        <Input 
                                                            type="number" 
                                                            className="w-24 h-8 text-right" 
                                                            defaultValue={s.valorColaborador} 
                                                            autoFocus
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter') handleUpdateValue(s.id, Number(e.currentTarget.value));
                                                                if (e.key === 'Escape') setEditingServiceId(null);
                                                            }}
                                                            onBlur={(e) => handleUpdateValue(s.id, Number(e.currentTarget.value))}
                                                        />
                                                    </div>
                                                ) : (
                                                    <button 
                                                        onClick={() => setEditingServiceId(s.id)}
                                                        className="font-mono font-bold hover:text-primary transition-colors flex items-center gap-1 justify-end ml-auto"
                                                    >
                                                        {formatCurrency(s.valorColaborador || 0)}
                                                        <Save className="h-3 w-3 opacity-0 group-hover:opacity-100" />
                                                    </button>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))
                                ) : (
                                    <TableRow>
                                        <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
                                            {selectedDriverId ? "No hay servicios para este colaborador en el periodo seleccionado." : "Selecciona un colaborador para ver su producción."}
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>

            {/* Modal de Pago */}
            <Dialog open={isConfirmingPayment} onOpenChange={setIsConfirmingPayment}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Confirmar Pago de Liquidación</DialogTitle>
                        <DialogDescription>
                            Sube el comprobante de pago (boleta/PDF) para el colaborador <b>{selectedDriver?.name}</b>.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="p-4 bg-slate-50 rounded-lg border border-primary/10">
                            <h4 className="text-sm font-bold text-primary mb-2">Desglose de Liquidación</h4>
                            <div className="space-y-1 text-xs">
                                <div className="flex justify-between"><span>Bruto:</span><span>{formatCurrency(totals.bruto)}</span></div>
                                <div className="flex justify-between"><span>Retención:</span><span>-{formatCurrency(totals.retencion)}</span></div>
                                <div className="flex justify-between text-blue-700"><span>Líquido:</span><span>{formatCurrency(totals.liquido)}</span></div>
                                <div className="flex justify-between font-bold text-lg pt-2 border-t"><span>TOTAL A PAGO:</span><span>{formatCurrency(totals.final)}</span></div>
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="payment-file">Archivo de Comprobante (PDF)</Label>
                            <Input id="payment-file" type="file" accept=".pdf" onChange={(e) => setInvoiceFile(e.target.files ? e.target.files[0] : null)} />
                        </div>
                    </div>
                    <DialogFooter>
                        <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
                        <Button onClick={handleConfirmPayment} disabled={isSubmittingPayment || !paymentFile}>
                            {isSubmittingPayment ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                            Procesar Pago y Notificar
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

