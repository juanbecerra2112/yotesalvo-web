
'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser, useStorage } from '@/firebase';
import { collection, query, where, doc, writeBatch, serverTimestamp, orderBy } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { format, startOfMonth, endOfMonth, isValid } from 'date-fns';
import { es } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import Image from 'next/image';
import { sendEmail } from '@/services/email';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
    DialogClose
} from '@/components/ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { 
    DollarSign, 
    FileCheck, 
    Loader2, 
    Paperclip, 
    User, 
    ArrowLeft, 
    ExternalLink,
    AlertCircle,
    CheckCircle2,
    Mail,
    X,
    TrendingUp,
    Trophy,
    Calendar
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Driver } from '@/lib/types';

interface Gasto {
    id: string;
    conductorUid: string;
    servicioId: string;
    tipoGasto: string;
    monto: number;
    descripcion: string;
    fotoUrl: string;
    fechaRegistro: any;
    fechaPago?: any;
    estadoPago: string;
    servicioEtiqueta?: string;
    urlTransferencia?: string;
}

const formatCurrency = (value: number) => {
    return value.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' });
};

export default function AdminExpensesPage() {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user } = useUser();
    const { toast } = useToast();

    // --- ESTADOS DE FILTRO Y NAVEGACIÓN ---
    const [activeTab, setActiveTab] = useState('pending');
    const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());
    const [selectedDriverId, setSelectedDriverId] = useState<string>('all');
    
    // --- ESTADOS DE PAGO ---
    const [selectedGastoIds, setSelectedGastoIds] = useState<string[]>([]);
    const [isPaymentDialogOpen, setIsPaymentDialogOpen] = useState(false);
    const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
    const [transferReceipt, setTransferReceipt] = useState<File | null>(null);
    const [receiptPreview, setReceiptPreview] = useState<string | null>(null);

    // --- CONSULTAS ---
    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    // Consulta para Pendientes (Sin filtro de fecha para no perder rendiciones atrasadas)
    const pendingQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(
            collection(firestore, 'gastos'),
            where('estadoPago', '==', 'pendiente'),
            orderBy('fechaRegistro', 'desc')
        );
    }, [firestore]);
    const { data: pendingGastos, isLoading: isLoadingPending } = useCollection<Gasto>(pendingQuery);

    // Consulta para Reembolsados (Filtrada por periodo de pago)
    const reimbursedQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        const start = startOfMonth(new Date(parseInt(selectedYear), selectedMonth));
        const end = endOfMonth(new Date(parseInt(selectedYear), selectedMonth));
        return query(
            collection(firestore, 'gastos'),
            where('estadoPago', '==', 'pagado'),
            where('fechaPago', '>=', start),
            where('fechaPago', '<=', end),
            orderBy('fechaPago', 'desc')
        );
    }, [firestore, selectedMonth, selectedYear]);
    const { data: reimbursedGastos, isLoading: isLoadingReimbursed } = useCollection<Gasto>(reimbursedQuery);

    const driverMap = useMemo(() => new Map(drivers?.map(d => [d.id, d])), [drivers]);

    // --- LÓGICA DE DASHBOARD ---
    const dashboardStats = useMemo(() => {
        if (!reimbursedGastos) return { total: 0, topConductor: null };
        const total = reimbursedGastos.reduce((acc, g) => acc + (g.monto || 0), 0);
        
        const conductorTotals: Record<string, number> = {};
        reimbursedGastos.forEach(g => {
            conductorTotals[g.conductorUid] = (conductorTotals[g.conductorUid] || 0) + (g.monto || 0);
        });
        
        let maxMonto = 0;
        let topUid = null;
        Object.entries(conductorTotals).forEach(([uid, monto]) => {
            if (monto > maxMonto) {
                maxMonto = monto;
                topUid = uid;
            }
        });
        
        const topDriver = topUid ? driverMap.get(topUid) : null;
        
        return { 
            total, 
            topConductor: topDriver ? { name: `${topDriver.name} ${topDriver.lastName1 || ''}`.trim(), monto: maxMonto } : null 
        };
    }, [reimbursedGastos, driverMap]);

    // --- FILTRADO POR CONDUCTOR EN MEMORIA ---
    const filteredPending = useMemo(() => {
        if (!pendingGastos) return [];
        if (selectedDriverId === 'all') return pendingGastos;
        return pendingGastos.filter(g => g.conductorUid === selectedDriverId);
    }, [pendingGastos, selectedDriverId]);

    const filteredReimbursed = useMemo(() => {
        if (!reimbursedGastos) return [];
        if (selectedDriverId === 'all') return reimbursedGastos;
        return reimbursedGastos.filter(g => g.conductorUid === selectedDriverId);
    }, [reimbursedGastos, selectedDriverId]);

    const totalToRefund = useMemo(() => {
        if (!pendingGastos) return 0;
        return pendingGastos
            .filter(g => selectedGastoIds.includes(g.id))
            .reduce((acc, curr) => acc + (curr.monto || 0), 0);
    }, [pendingGastos, selectedGastoIds]);

    const emailPreview = useMemo(() => {
        if (selectedGastoIds.length === 0 || !pendingGastos) return null;
        const selectedGastosData = pendingGastos.filter(g => selectedGastoIds.includes(g.id));
        const firstGasto = selectedGastosData[0];
        const driver = driverMap.get(firstGasto?.conductorUid);
        const list = selectedGastosData.map(g => `- ${g.tipoGasto}: ${formatCurrency(g.monto)}`).join('\n');
        
        return {
            from: "Notificaciones yotesalvo.cl <notificacion@yotesalvo.cl>",
            to: driver?.email || 'N/A',
            subject: "Reembolso de Gastos Procesado - yotesalvo.cl",
            body: `Hola ${driver?.name || 'Colaborador'},\n\nTe informamos que se ha procesado el reembolso de los siguientes gastos:\n\n${list}\n\nTotal Reembolsado: ${formatCurrency(totalToRefund)}\n\n[Logotipo Corporativo Incluido]\n[Link al Comprobante]`
        };
    }, [selectedGastoIds, pendingGastos, totalToRefund, driverMap]);

    // --- MANEJADORES ---
    const handleSelectAll = (checked: boolean) => {
        if (checked) {
            setSelectedGastoIds(filteredPending.map(g => g.id));
        } else {
            setSelectedGastoIds([]);
        }
    };

    const handleSelectRow = (id: string, checked: boolean) => {
        setSelectedGastoIds(prev => 
            checked ? [...prev, id] : prev.filter(gid => gid !== id)
        );
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setTransferReceipt(file);
            if (receiptPreview) URL.revokeObjectURL(receiptPreview);
            setReceiptPreview(URL.createObjectURL(file));
        }
    };

    const handlePaste = (e: React.ClipboardEvent) => {
        const items = e.clipboardData.items;
        for (let i = 0; i < items.length; i++) {
            if (items[i].type.includes('image')) {
                const file = items[i].getAsFile();
                if (file) {
                    setTransferReceipt(file);
                    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
                    setReceiptPreview(URL.createObjectURL(file));
                    toast({ title: "Imagen pegada", description: "Se ha capturado el comprobante desde el portapapeles." });
                    break;
                }
            }
        }
    };

    const handleConfirmPayment = async () => {
        if (!firestore || !storage || !transferReceipt || selectedGastoIds.length === 0) return;

        setIsSubmittingPayment(true);
        try {
            const fileName = `${Date.now()}_comprobante_transferencia.pdf`;
            const fileRef = ref(storage, `gastos_transferencias/${fileName}`);
            await uploadBytes(fileRef, transferReceipt);
            const downloadUrl = await getDownloadURL(fileRef);

            const batch = writeBatch(firestore);
            const selectedGastosData = pendingGastos?.filter(g => selectedGastoIds.includes(g.id)) || [];
            const firstGasto = selectedGastosData[0];
            const driver = driverMap.get(firstGasto.conductorUid);

            selectedGastoIds.forEach(id => {
                const docRef = doc(firestore, 'gastos', id);
                batch.update(docRef, {
                    estadoPago: 'pagado',
                    urlTransferencia: downloadUrl,
                    fechaPago: serverTimestamp()
                });
            });

            await batch.commit();

            if (driver?.email) {
                const servicesList = selectedGastosData.map(g => `- ${g.tipoGasto}: ${formatCurrency(g.monto)}`).join('<br>');
                const htmlContent = `
                    <div style="font-family: sans-serif; color: #333; line-height: 1.6;">
                        <div style="text-align: center; margin-bottom: 25px;">
                            <img src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31" alt="yotesalvo.cl" style="max-width: 200px; height: auto;">
                        </div>
                        <div style="text-align: center; margin-bottom: 30px;">
                            <h2 style="color: #1a237e; border-bottom: 2px solid #1a237e; display: inline-block; padding-bottom: 5px;">Reembolso Procesado</h2>
                        </div>
                        <p>Hola <strong>${driver.name}</strong>,</p>
                        <p>Te informamos que se ha procesado exitosamente el reembolso de los siguientes gastos operativos:</p>
                        <div style="background-color: #f9f9f9; border-left: 4px solid #1a237e; padding: 20px; margin: 20px 0; border-radius: 4px;">
                            <div style="margin-bottom: 15px;">
                                ${servicesList}
                            </div>
                            <hr style="border: 0; border-top: 1px solid #ddd; margin: 15px 0;">
                            <p style="font-size: 18px; font-weight: bold; color: #1a237e; margin: 0;">Total Reembolsado: ${formatCurrency(totalToRefund)}</p>
                        </div>
                        <p>Puedes descargar el comprobante de transferencia bancaria haciendo clic en el siguiente botón:</p>
                        <div style="text-align: center; margin: 30px 0;">
                            <a href="${downloadUrl}" style="background-color: #1a237e; color: #ffffff; padding: 12px 30px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">DESCARGAR COMPROBANTE</a>
                        </div>
                    </div>
                `;

                try {
                    await sendEmail({ to: driver.email, subject: "Reembolso de Gastos Procesado - yotesalvo.cl", html: htmlContent });
                } catch (emailErr) {
                    toast({ variant: 'warning', title: 'Pago Guardado', description: 'Los gastos se actualizaron pero falló el envío de correo.' });
                }
            }

            toast({ title: 'Reembolso Procesado', description: `Se han pagado ${selectedGastoIds.length} gastos.` });
            setIsPaymentDialogOpen(false);
            setSelectedGastoIds([]);
            setTransferReceipt(null);
            setReceiptPreview(null);
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'Error', description: err.message });
        } finally {
            setIsSubmittingPayment(false);
        }
    };

    const months = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
    const years = ["2024", "2025", "2026"];

    if (isLoadingDrivers || isLoadingPending) {
        return <div className="p-8"><Skeleton className="h-[400px] w-full" /></div>;
    }

    return (
        <div className="flex flex-col gap-6 p-4 max-w-7xl mx-auto">
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
                        <DollarSign className="text-primary" /> Administración de Rendiciones
                    </h1>
                    <p className="text-muted-foreground">Gestión financiera de gastos operativos.</p>
                </div>
                {selectedGastoIds.length > 0 && activeTab === 'pending' && (
                    <Button size="lg" onClick={() => setIsPaymentDialogOpen(true)} className="bg-green-600 hover:bg-green-700 shadow-lg">
                        <FileCheck className="mr-2 h-5 w-5" />
                        Reembolsar Seleccionados ({selectedGastoIds.length})
                    </Button>
                )}
            </header>

            {/* --- DASHBOARD --- */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card className="bg-primary/5 border-primary/10">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                            <TrendingUp className="h-4 w-4" /> Total Reembolsado en el Periodo
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <p className="text-3xl font-black text-primary">{formatCurrency(dashboardStats.total)}</p>
                    </CardContent>
                </Card>
                <Card className="bg-amber-50 border-amber-100">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-bold uppercase tracking-wider text-amber-600 flex items-center gap-2">
                            <Trophy className="h-4 w-4" /> Mayor Rendición del Periodo
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        {dashboardStats.topConductor ? (
                            <div className="flex justify-between items-baseline">
                                <p className="text-xl font-bold text-amber-900 uppercase truncate max-w-[200px]">{dashboardStats.topConductor.name}</p>
                                <p className="text-2xl font-black text-amber-700">{formatCurrency(dashboardStats.topConductor.monto)}</p>
                            </div>
                        ) : <p className="text-sm text-muted-foreground italic">No hay datos para este periodo</p>}
                    </CardContent>
                </Card>
            </div>

            {/* --- FILTROS GLOBALES --- */}
            <Card className="bg-muted/30">
                <CardContent className="pt-6 flex flex-wrap gap-4 items-end">
                    <div className="space-y-2">
                        <Label className="text-[10px] uppercase font-bold text-muted-foreground ml-1">Colaborador</Label>
                        <Select value={selectedDriverId} onValueChange={setSelectedDriverId}>
                            <SelectTrigger className="w-full sm:w-64 bg-white"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Todos los colaboradores</SelectItem>
                                {drivers?.map(d => {
                                    const count = pendingGastos?.filter(g => g.conductorUid === d.id).length || 0;
                                    return <SelectItem key={d.id} value={d.id}>{d.name} {d.lastName1} ({count} pendientes)</SelectItem>
                                })}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-2">
                        <Label className="text-[10px] uppercase font-bold text-muted-foreground ml-1">Mes de Consulta</Label>
                        <Select value={selectedMonth.toString()} onValueChange={v => setSelectedMonth(parseInt(v))}>
                            <SelectTrigger className="w-32 bg-white"><SelectValue /></SelectTrigger>
                            <SelectContent>{months.map((m, i) => <SelectItem key={i} value={i.toString()}>{m}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-2">
                        <Label className="text-[10px] uppercase font-bold text-muted-foreground ml-1">Año</Label>
                        <Select value={selectedYear} onValueChange={setSelectedYear}>
                            <SelectTrigger className="w-24 bg-white"><SelectValue /></SelectTrigger>
                            <SelectContent>{years.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                </CardContent>
            </Card>

            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="pending">Pendientes de Pago</TabsTrigger>
                    <TabsTrigger value="reimbursed">Historial Reembolsados</TabsTrigger>
                </TabsList>
                
                <TabsContent value="pending" className="mt-4">
                    <Card>
                        <CardContent className="p-0">
                            <Table>
                                <TableHeader className="bg-slate-50">
                                    <TableRow>
                                        <TableHead className="w-12 text-center"><Checkbox checked={filteredPending.length > 0 && selectedGastoIds.length === filteredPending.length} onCheckedChange={handleSelectAll} /></TableHead>
                                        <TableHead>Fecha Reg.</TableHead>
                                        <TableHead>Conductor</TableHead>
                                        <TableHead>Servicio</TableHead>
                                        <TableHead>Tipo</TableHead>
                                        <TableHead>Monto</TableHead>
                                        <TableHead className="text-center">Boleta</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredPending.length === 0 ? <TableRow><TableCell colSpan={7} className="h-32 text-center text-muted-foreground italic">No hay gastos pendientes.</TableCell></TableRow> : filteredPending.map((gasto) => {
                                        const driver = driverMap.get(gasto.conductorUid);
                                        return (
                                            <TableRow key={gasto.id} className={cn(selectedGastoIds.includes(gasto.id) && "bg-primary/5")}>
                                                <TableCell className="text-center"><Checkbox checked={selectedGastoIds.includes(gasto.id)} onCheckedChange={(c) => handleSelectRow(gasto.id, !!c)} /></TableCell>
                                                <TableCell className="text-xs">{gasto.fechaRegistro ? format(gasto.fechaRegistro.toDate(), 'dd/MM HH:mm') : '---'}</TableCell>
                                                <TableCell className="text-[10px] font-bold uppercase">{driver?.name} {driver?.lastName1}</TableCell>
                                                <TableCell className="text-[10px] max-w-[150px] truncate uppercase">{gasto.servicioEtiqueta || 'Gasto General'}</TableCell>
                                                <TableCell><Badge variant="outline" className="text-[9px] uppercase">{gasto.tipoGasto}</Badge></TableCell>
                                                <TableCell className="font-bold">{formatCurrency(gasto.monto)}</TableCell>
                                                <TableCell className="text-center"><Button variant="ghost" size="icon" className="h-8 w-8 text-blue-600" asChild><a href={gasto.fotoUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /></a></Button></TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="reimbursed" className="mt-4">
                    <Card>
                        <CardContent className="p-0">
                            <Table>
                                <TableHeader className="bg-emerald-50/50">
                                    <TableRow>
                                        <TableHead>Fecha Pago</TableHead>
                                        <TableHead>Conductor</TableHead>
                                        <TableHead>Servicio</TableHead>
                                        <TableHead>Tipo</TableHead>
                                        <TableHead>Monto</TableHead>
                                        <TableHead className="text-center">Comprobante</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {isLoadingReimbursed ? <TableRow><TableCell colSpan={6}><Skeleton className="h-20 w-full" /></TableCell></TableRow> : filteredReimbursed.length === 0 ? <TableRow><TableCell colSpan={6} className="h-32 text-center text-muted-foreground italic">No hay registros para este periodo.</TableCell></TableRow> : filteredReimbursed.map((gasto) => {
                                        const driver = driverMap.get(gasto.conductorUid);
                                        return (
                                            <TableRow key={gasto.id}>
                                                <TableCell className="text-xs font-bold text-emerald-700">{gasto.fechaPago ? format(gasto.fechaPago.toDate(), 'dd/MM/yyyy') : '---'}</TableCell>
                                                <TableCell className="text-[10px] uppercase">{driver?.name} {driver?.lastName1}</TableCell>
                                                <TableCell className="text-[10px] uppercase truncate max-w-[150px]">{gasto.servicioEtiqueta}</TableCell>
                                                <TableCell><Badge variant="secondary" className="text-[9px] uppercase">{gasto.tipoGasto}</Badge></TableCell>
                                                <TableCell className="font-bold">{formatCurrency(gasto.monto)}</TableCell>
                                                <TableCell className="text-center"><Button variant="ghost" size="icon" className="h-8 w-8 text-emerald-600" asChild><a href={gasto.urlTransferencia} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /></a></Button></TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>

            {/* --- DIÁLOGO DE PAGO (TRANSACCIONAL) --- */}
            <Dialog open={isPaymentDialogOpen} onOpenChange={setIsPaymentDialogOpen}>
                <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-6 w-6 text-green-600" />Confirmar Reembolso</DialogTitle>
                    </DialogHeader>
                    <div className="py-6 space-y-6" onPaste={handlePaste}>
                        <div className="bg-slate-900 text-white p-6 rounded-xl text-center shadow-inner">
                            <p className="text-[10px] uppercase font-bold text-slate-400 tracking-widest mb-1">Monto Total</p>
                            <p className="text-4xl font-black tabular-nums">{formatCurrency(totalToRefund)}</p>
                        </div>
                        <div className="space-y-2">
                            <Label className="text-sm font-bold flex items-center gap-2"><Paperclip className="h-4 w-4" />Comprobante de Transferencia</Label>
                            <div className="border-2 border-dashed rounded-xl p-4 transition-colors hover:bg-muted/50 text-center">
                                {!receiptPreview ? <><p className="text-xs text-muted-foreground mb-2">Sube un archivo o presiona Ctrl+V para pegar</p><Input id="receipt" type="file" className="hidden" onChange={handleFileChange}/><Button variant="outline" size="sm" onClick={() => document.getElementById('receipt')?.click()}>Seleccionar Archivo</Button></> : <div className="relative aspect-video w-full rounded-lg border bg-black/5"><Image src={receiptPreview} alt="Comprobante" fill className="object-contain" /><Button variant="destructive" size="icon" className="absolute top-2 right-2 h-7 w-7" onClick={() => setReceiptPreview(null)}><X className="h-4 w-4" /></Button></div>}
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label className="text-[10px] uppercase font-bold text-muted-foreground ml-1">Vista Previa de Notificación</Label>
                            <div className="bg-slate-100 rounded-lg p-4 text-[11px] font-mono text-slate-600 border max-h-48 overflow-y-auto">
                                <div className="text-center mb-2"><img src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31" alt="Logo" style={{ maxWidth: '100px' }}/></div>
                                <p><strong>Para:</strong> {emailPreview?.to}</p>
                                <p><strong>Asunto:</strong> {emailPreview?.subject}</p>
                                <Separator className="my-2"/>
                                <p className="whitespace-pre-wrap">{emailPreview?.body}</p>
                            </div>
                        </div>
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0 pt-4 border-t">
                        <DialogClose asChild><Button variant="ghost" disabled={isSubmittingPayment}>Cancelar</Button></DialogClose>
                        <Button className="bg-green-600 hover:bg-green-700 font-bold px-8 h-12" onClick={handleConfirmPayment} disabled={isSubmittingPayment || !receiptPreview}>
                            {isSubmittingPayment ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Procesando Pago...</> : "Confirmar y Notificar Pago"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
