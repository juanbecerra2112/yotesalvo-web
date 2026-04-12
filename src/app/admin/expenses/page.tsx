'use client';

import React, { useState, useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser, useDoc } from '@/firebase';
import { collection, doc, updateDoc } from 'firebase/firestore';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import type { Expense, Driver } from '@/lib/types';
import Image from 'next/image';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Check, Paperclip } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

const formatCurrency = (value?: number) => {
    if (typeof value !== 'number') return '$0';
    return value.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' });
};

export default function ExpensesPage() {
    const firestore = useFirestore();
    const { user, isUserLoading } = useUser();
    const { toast } = useToast();

    const adminRoleRef = useMemoFirebase(() => (firestore && user) ? doc(firestore, 'roles_admin', user.uid) : null, [firestore, user]);
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = !!adminRole;

    const expensesQuery = useMemoFirebase(() => {
        if (!firestore || isUserLoading || isLoadingRole || !isAdmin) return null;
        return collection(firestore, 'expenses');
    }, [firestore, isAdmin, isUserLoading, isLoadingRole]);
    const { data: expenses, isLoading: isLoadingExpenses } = useCollection<Expense>(expensesQuery);
    
    const driversQuery = useMemoFirebase(() => {
        if (!firestore || isUserLoading || isLoadingRole || !isAdmin) return null;
        return collection(firestore, 'drivers');
    }, [firestore, isAdmin, isUserLoading, isLoadingRole]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

    const isLoading = isUserLoading || isLoadingRole || isLoadingExpenses || isLoadingDrivers;

    const driverMap = useMemo(() => new Map(drivers?.map(d => [d.id, d])), [drivers]);
    
    const pendingExpenses = useMemo(() => expenses?.filter(e => e.status === 'PENDIENTE').sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) ?? [], [expenses]);
    const paidExpenses = useMemo(() => expenses?.filter(e => e.status === 'PAGADO').sort((a,b) => new Date(b.paidAt || 0).getTime() - new Date(a.paidAt || 0).getTime()) ?? [], [expenses]);

    const handleMarkAsPaid = async (expenseId: string) => {
        if (!firestore) return;
        const expenseRef = doc(firestore, 'expenses', expenseId);
        try {
            await updateDoc(expenseRef, { 
                status: 'PAGADO',
                paidAt: new Date().toISOString()
            });
            toast({ title: 'Gasto Actualizado', description: 'El gasto ha sido marcado como pagado.' });
        } catch (error) {
            console.error("Error marking expense as paid:", error);
            toast({ variant: "destructive", title: "Error", description: "No se pudo actualizar el estado del gasto." });
        }
    };
    
    const renderTable = (expenseList: Expense[], isPaidTab: boolean) => (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Conductor</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Monto</TableHead>
                    <TableHead>Descripción</TableHead>
                    <TableHead>Adjuntos</TableHead>
                    <TableHead>Servicio</TableHead>
                    <TableHead><span className="sr-only">Acciones</span></TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {isLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                        <TableRow key={i}>
                            <TableCell colSpan={8}><Skeleton className="h-6 w-full" /></TableCell>
                        </TableRow>
                    ))
                ) : (
                    expenseList.map((expense) => {
                        const driver = driverMap.get(expense.driverId);
                        return (
                            <TableRow key={expense.id}>
                                <TableCell>{format(new Date(expense.createdAt), 'dd-MM-yyyy')}</TableCell>
                                <TableCell>{driver?.name || expense.driverName || 'Desconocido'}</TableCell>
                                <TableCell><Badge variant="secondary">{expense.expenseType}</Badge></TableCell>
                                <TableCell className="font-mono">{formatCurrency(expense.amount)}</TableCell>
                                <TableCell className="max-w-xs truncate">{expense.description}</TableCell>
                                <TableCell>
                                    {expense.receiptUrls && expense.receiptUrls.length > 0 && (
                                        <Dialog>
                                            <DialogTrigger asChild>
                                                <Button variant="ghost" size="sm">
                                                    <Paperclip className="mr-2 h-4 w-4" />
                                                    {expense.receiptUrls.length}
                                                </Button>
                                            </DialogTrigger>
                                            <DialogContent>
                                                <DialogHeader>
                                                    <DialogTitle>Recibos Adjuntos</DialogTitle>
                                                </DialogHeader>
                                                <div className="grid grid-cols-2 gap-4 py-4 max-h-[60vh] overflow-y-auto">
                                                    {expense.receiptUrls.map((url, i) => (
                                                        <a key={i} href={url} target="_blank" rel="noopener noreferrer">
                                                            <Image src={url} alt={`Recibo ${i+1}`} width={300} height={300} className="rounded-md object-contain w-full" />
                                                        </a>
                                                    ))}
                                                </div>
                                            </DialogContent>
                                        </Dialog>
                                    )}
                                </TableCell>
                                <TableCell className="font-mono text-xs">{expense.serviceIdentifier || expense.serviceId.substring(0, 7)}</TableCell>
                                <TableCell>
                                    {!isPaidTab && (
                                        <Button size="sm" onClick={() => handleMarkAsPaid(expense.id)}>
                                            <Check className="mr-2 h-4 w-4" />
                                            Marcar como Pagado
                                        </Button>
                                    )}
                                </TableCell>
                            </TableRow>
                        )
                    })
                )}
                {!isLoading && expenseList.length === 0 && (
                    <TableRow>
                        <TableCell colSpan={8} className="text-center text-muted-foreground h-24">
                            No se encontraron gastos en esta vista.
                        </TableCell>
                    </TableRow>
                )}
            </TableBody>
        </Table>
    );

    return (
        <div className="flex flex-col gap-6">
            <header>
                <h1 className="text-3xl font-bold tracking-tight">Rendición de Gastos</h1>
                <p className="text-muted-foreground">
                    Revisa y aprueba los gastos rendidos por los colaboradores.
                </p>
            </header>
            
            <Tabs defaultValue="pendientes">
                <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="pendientes">Pendientes</TabsTrigger>
                    <TabsTrigger value="pagados">Pagados</TabsTrigger>
                </TabsList>
                <TabsContent value="pendientes">
                    <Card>
                        <CardContent className="pt-6">
                            {renderTable(pendingExpenses, false)}
                        </CardContent>
                    </Card>
                </TabsContent>
                <TabsContent value="pagados">
                    <Card>
                        <CardContent className="pt-6">
                            {renderTable(paidExpenses, true)}
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    );
}
