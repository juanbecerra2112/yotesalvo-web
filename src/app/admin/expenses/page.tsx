'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser, useStorage } from '@/firebase';
import { collection, query, where, doc, writeBatch, serverTimestamp, orderBy } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { format } from 'date-fns';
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
    estadoPago: string;
}

const formatCurrency = (value: number) => {
    return value.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' });
};

export default function AdminExpensesPage() {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user } = useUser();
    const { toast } = useToast();

    // --- ESTADOS ---
    const [selectedDriverId, setSelectedDriverId] = useState<string>('all');
    const [selectedGastoIds, setSelectedGastoIds] = useState<string[]>([]);
    const [isPaymentDialogOpen, setIsPaymentDialogOpen] = useState(false);
    const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
    const [transferReceipt, setTransferReceipt] = useState<File | null>(null);
    const [receiptPreview, setReceiptPreview] = useState<string | null>(null);

    // --- CONSULTAS ---
    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const gastosQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(
            collection(firestore, 'gastos'),
            where('estadoPago', '==', 'pendiente'),
            orderBy('fechaRegistro', 'desc')
        );
    }, [firestore]);
    const { data: gastos, isLoading: isLoadingGastos } = useCollection<Gasto>(gastosQuery);

    // --- FILTRADO Y LÓGICA ---
    const filteredGastos = useMemo(() => {
        if (!gastos) return [];
        if (selectedDriverId === 'all') return gastos;
        return gastos.filter(g => g.conductorUid === selectedDriverId);
    }, [gastos, selectedDriverId]);

    const totalToRefund = useMemo(() => {
        if (!gastos) return 0;
        return gastos
            .filter(g => selectedGastoIds.includes(g.id))
            .reduce((acc, curr) => acc + (curr.monto || 0), 0);
    }, [gastos, selectedGastoIds]);

    const driverMap = useMemo(() => new Map(drivers?.map(d => [d.id, d])), [drivers]);

    const emailPreview = useMemo(() => {
        if (selectedGastoIds.length === 0 || !gastos) return null;
        const selectedGastosData = gastos.filter(g => selectedGastoIds.includes(g.id));
        const firstGasto = selectedGastosData[0];
        const driver = driverMap.get(firstGasto?.conductorUid);
        const list = selectedGastosData.map(g => `- ${g.tipoGasto}: ${formatCurrency(g.monto)}`).join('\n');
        
        return {
            from: "Notificaciones yotesalvo.cl <notificacion@yotesalvo.cl>",
            to: driver?.email || 'N/A',
            subject: "Reembolso de Gastos Procesado - yotesalvo.cl",
            body: `Hola ${driver?.name || 'Colaborador'},\n\nTe informamos que se ha procesado el reembolso de los siguientes gastos:\n\n${list}\n\nTotal Reembolsado: ${formatCurrency(totalToRefund)}\n\n[Logotipo Corporativo Incluido]\n[Link al Comprobante]`
        };
    }, [selectedGastoIds, gastos, totalToRefund, driverMap]);

    // --- MANEJADORES ---
    const handleSelectAll = (checked: boolean) => {
        if (checked) {
            setSelectedGastoIds(filteredGastos.map(g => g.id));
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
            // 1. Subir Comprobante a Storage
            const fileName = `${Date.now()}_comprobante_transferencia.pdf`;
            const fileRef = ref(storage, `gastos_transferencias/${fileName}`);
            await uploadBytes(fileRef, transferReceipt);
            const downloadUrl = await getDownloadURL(fileRef);

            // 2. Preparar el Batch de Firestore (Actualización de estados)
            const batch = writeBatch(firestore);
            const selectedGastosData = gastos?.filter(g => selectedGastoIds.includes(g.id)) || [];
            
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

            // Ejecutar cambios en la base de datos antes de notificar
            await batch.commit();

            // 3. Envío de Notificación Directa vía SMTP (Server Action)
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
                        <p style="font-size: 12px; color: #777; margin-top: 40px; border-top: 1px solid #eee; padding-top: 10px;">
                            Este es un mensaje automático generado por el sistema administrativo de yotesalvo.cl. Si tienes dudas, comunícate con la coordinación.
                        </p>
                    </div>
                `;

                try {
                    await sendEmail({
                        to: driver.email,
                        subject: "Reembolso de Gastos Procesado - yotesalvo.cl",
                        html: htmlContent
                    });
                    console.log(`✅ [EMAIL-DIRECT] Notificación enviada a ${driver.email}`);
                } catch (emailErr) {
                    console.error("❌ [EMAIL-DIRECT-ERROR] Falló el envío directo:", emailErr);
                    toast({ 
                        variant: 'warning', 
                        title: 'Pago Guardado', 
                        description: 'Los gastos se actualizaron pero falló el envío del correo de notificación.' 
                    });
                }
            }

            toast({ title: 'Reembolso Procesado', description: `Se han pagado ${selectedGastoIds.length} gastos correctamente.` });
            setIsPaymentDialogOpen(false);
            setSelectedGastoIds([]);
            setTransferReceipt(null);
            setReceiptPreview(null);

        } catch (err: any) {
            console.error("Error al procesar reembolso:", err);
            toast({ variant: 'destructive', title: 'Error', description: err.message });
        } finally {
            setIsSubmittingPayment(false);
        }
    };

    if (isLoadingDrivers || isLoadingGastos) {
        return (
            <div className="flex flex-col gap-6 p-4">
                <Skeleton className="h-10 w-64" />
                <Skeleton className="h-[400px] w-full" />
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-6 p-4 max-w-7xl mx-auto">
            <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
                        <DollarSign className="text-primary" /> Administración de Rendiciones
                    </h1>
                    <p className="text-muted-foreground">Audita y gestiona los reembolsos de gastos de los colaboradores.</p>
                </div>
                {selectedGastoIds.length > 0 && (
                    <Button 
                        size="lg" 
                        onClick={() => setIsPaymentDialogOpen(true)}
                        className="bg-green-600 hover:bg-green-700 shadow-lg animate-in fade-in zoom-in"
                    >
                        <FileCheck className="mr-2 h-5 w-5" />
                        Reembolsar Seleccionados ({selectedGastoIds.length})
                    </Button>
                )}
            </header>

            <div className="grid grid-cols-1 gap-6">
                <Card>
                    <CardHeader className="pb-3 border-b bg-muted/20">
                        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                            <div className="space-y-1">
                                <CardTitle className="text-lg">Gastos Pendientes</CardTitle>
                                <CardDescription>Listado de boletas enviadas esperando aprobación de pago.</CardDescription>
                            </div>
                            <div className="flex items-center gap-3 w-full sm:w-auto">
                                <Label className="text-xs font-bold uppercase text-muted-foreground whitespace-nowrap">Filtrar por Conductor:</Label>
                                <Select value={selectedDriverId} onValueChange={setSelectedDriverId}>
                                    <SelectTrigger className="w-full sm:w-64 bg-white">
                                        <SelectValue placeholder="Todos los conductores" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">Todos los conductores</SelectItem>
                                        {drivers?.map(d => {
                                            const pendingCount = gastos?.filter(g => g.conductorUid === d.id).length || 0;
                                            return (
                                                <SelectItem key={d.id} value={d.id}>{d.name} {d.lastName1} ({pendingCount} pendientes)</SelectItem>
                                            );
                                        })}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader className="bg-slate-50">
                                    <TableRow>
                                        <TableHead className="w-12 text-center">
                                            <Checkbox 
                                                checked={filteredGastos.length > 0 && selectedGastoIds.length === filteredGastos.length}
                                                onCheckedChange={handleSelectAll}
                                            />
                                        </TableHead>
                                        <TableHead>Fecha Reg.</TableHead>
                                        <TableHead>Conductor</TableHead>
                                        <TableHead>Tipo</TableHead>
                                        <TableHead>Descripción</TableHead>
                                        <TableHead>Monto</TableHead>
                                        <TableHead className="text-center">Boleta</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredGastos.length === 0 ? (
                                        <TableRow>
                                            <TableCell colSpan={7} className="h-32 text-center text-muted-foreground italic">
                                                No hay gastos pendientes para mostrar.
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        filteredGastos.map((gasto) => {
                                            const driver = driverMap.get(gasto.conductorUid);
                                            return (
                                                <TableRow key={gasto.id} className={cn(selectedGastoIds.includes(gasto.id) && "bg-primary/5")}>
                                                    <TableCell className="text-center">
                                                        <Checkbox 
                                                            checked={selectedGastoIds.includes(gasto.id)}
                                                            onCheckedChange={(checked) => handleSelectRow(gasto.id, !!checked)}
                                                        />
                                                    </TableCell>
                                                    <TableCell className="text-xs font-medium">
                                                        {gasto.fechaRegistro ? format(gasto.fechaRegistro.toDate(), 'dd/MM/yyyy HH:mm') : '---'}
                                                    </TableCell>
                                                    <TableCell>
                                                        <div className="flex items-center gap-2">
                                                            <div className="h-6 w-6 rounded-full bg-slate-200 flex items-center justify-center">
                                                                <User className="h-3 w-3 text-slate-500" />
                                                            </div>
                                                            <span className="text-xs font-bold uppercase">{driver?.name} {driver?.lastName1}</span>
                                                        </div>
                                                    </TableCell>
                                                    <TableCell>
                                                        <Badge variant="outline" className="text-[10px] uppercase font-black">{gasto.tipoGasto}</Badge>
                                                    </TableCell>
                                                    <TableCell className="text-xs max-w-[200px] truncate" title={gasto.descripcion}>
                                                        {gasto.descripcion}
                                                    </TableCell>
                                                    <TableCell className="font-mono font-bold text-slate-900">
                                                        {formatCurrency(gasto.monto)}
                                                    </TableCell>
                                                    <TableCell className="text-center">
                                                        <Button variant="ghost" size="icon" asChild className="h-8 w-8 text-blue-600 hover:text-blue-800 hover:bg-blue-50">
                                                            <a href={gasto.fotoUrl} target="_blank" rel="noopener noreferrer">
                                                                <ExternalLink className="h-4 w-4" />
                                                            </a>
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* --- DIÁLOGO DE PAGO --- */}
            <Dialog open={isPaymentDialogOpen} onOpenChange={(open) => { if (!open) setReceiptPreview(null); setIsPaymentDialogOpen(open); }}>
                <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <CheckCircle2 className="h-6 w-6 text-green-600" />
                            Confirmar Reembolso
                        </DialogTitle>
                        <DialogDescription>
                            Estás a punto de pagar {selectedGastoIds.length} rendiciones de gasto.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="py-6 space-y-6" onPaste={handlePaste}>
                        <div className="bg-slate-900 text-white p-6 rounded-xl text-center shadow-inner">
                            <p className="text-[10px] uppercase font-bold text-slate-400 tracking-widest mb-1">Monto Total a Transferir</p>
                            <p className="text-4xl font-black tabular-nums">{formatCurrency(totalToRefund)}</p>
                        </div>

                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="receipt" className="text-sm font-bold flex items-center gap-2">
                                    <Paperclip className="h-4 w-4" />
                                    Comprobante de Transferencia
                                </Label>
                                <div className="border-2 border-dashed rounded-xl p-4 transition-colors hover:bg-muted/50 group relative">
                                    {!receiptPreview ? (
                                        <div className="flex flex-col items-center justify-center py-4 gap-2 text-muted-foreground">
                                            <p className="text-xs font-medium">Sube un archivo o presiona <kbd className="bg-muted px-1 rounded border">Ctrl+V</kbd> para pegar</p>
                                            <Input 
                                                id="receipt" 
                                                type="file" 
                                                accept="image/*,application/pdf"
                                                onChange={handleFileChange}
                                                className="hidden"
                                            />
                                            <Button variant="outline" size="sm" type="button" onClick={() => document.getElementById('receipt')?.click()}>
                                                Seleccionar Archivo
                                            </Button>
                                        </div>
                                    ) : (
                                        <div className="space-y-3">
                                            <div className="relative aspect-video w-full rounded-lg overflow-hidden border bg-black/5">
                                                <Image src={receiptPreview} alt="Comprobante" fill className="object-contain" />
                                                <Button 
                                                    variant="destructive" 
                                                    size="icon" 
                                                    className="absolute top-2 right-2 h-7 w-7"
                                                    onClick={() => { setTransferReceipt(null); setReceiptPreview(null); }}
                                                >
                                                    <X className="h-4 w-4" />
                                                </Button>
                                            </div>
                                            <p className="text-[10px] text-center text-muted-foreground italic truncate">Archivo: {transferReceipt?.name}</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        <Alert className="bg-blue-50 border-blue-200">
                            <AlertCircle className="h-4 w-4 text-blue-600" />
                            <AlertTitle className="text-xs font-bold text-blue-800 uppercase">Notificación Automática</AlertTitle>
                            <AlertDescription className="text-[11px] text-blue-700 leading-relaxed">
                                Al confirmar, los gastos cambiarán a estado "Pagado" y se enviará un correo de confirmación al colaborador.
                            </AlertDescription>
                        </Alert>

                        <div className="space-y-2">
                            <Label className="text-[10px] uppercase font-bold text-muted-foreground ml-1">Vista Previa del Correo</Label>
                            <div className="bg-slate-100 rounded-lg p-4 text-[11px] font-mono text-slate-600 border space-y-3 max-h-48 overflow-y-auto">
                                <div style={{ marginBottom: '10px', textAlign: 'center' }}>
                                    <img src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31" alt="Logo" style={{ maxWidth: '120px' }}></img>
                                </div>
                                <div>
                                    <span className="font-bold text-slate-900">De:</span> {emailPreview?.from}
                                </div>
                                <div>
                                    <span className="font-bold text-slate-900">Para:</span> {emailPreview?.to}
                                </div>
                                <div>
                                    <span className="font-bold text-slate-900">Asunto:</span> {emailPreview?.subject}
                                </div>
                                <Separator />
                                <div className="whitespace-pre-wrap leading-relaxed">
                                    {emailPreview?.body}
                                </div>
                            </div>
                        </div>
                    </div>

                    <DialogFooter className="gap-2 sm:gap-0 pt-4 border-t">
                        <DialogClose asChild>
                            <Button variant="ghost" disabled={isSubmittingPayment}>Cancelar</Button>
                        </DialogClose>
                        <Button 
                            className="bg-green-600 hover:bg-green-700 font-bold px-8 h-12"
                            onClick={handleConfirmPayment}
                            disabled={isSubmittingPayment || !transferReceipt}
                        >
                            {isSubmittingPayment ? (
                                <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Procesando Pago...</>
                            ) : (
                                "Confirmar y Notificar Pago"
                            )}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
