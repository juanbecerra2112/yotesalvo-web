'use client';

import React from 'react';
import Link from 'next/link';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection } from 'firebase/firestore';
import type { ServiceType } from '@/lib/types';

import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { MoreHorizontal, PlusCircle } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

export default function ServiceTypesPage() {
    const firestore = useFirestore();
    const { user, isUserLoading } = useUser();
    const serviceTypesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'serviceTypes') : null, [firestore, user]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const isLoading = isUserLoading || isLoadingServiceTypes;

    const formatCurrency = (value?: number) => {
        if (typeof value !== 'number') return 'N/A';
        return value.toLocaleString('es-CL', { style: 'currency', currency: 'CLP' });
    }

    return (
        <div className="flex flex-col gap-6">
            <header className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Prestaciones</h1>
                    <p className="text-muted-foreground">
                        Gestiona los tipos de servicio, precios y costos.
                    </p>
                </div>
                <Button asChild>
                    <Link href="/admin/service-types/form">
                        <PlusCircle className="mr-2 h-4 w-4" />
                        Añadir Prestación
                    </Link>
                </Button>
            </header>
            
            <Card>
                <CardContent className="pt-6">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Nombre</TableHead>
                                <TableHead>Valor Cliente</TableHead>
                                <TableHead>Valor Colaborador</TableHead>
                                <TableHead>Unidad</TableHead>
                                <TableHead>Estado</TableHead>
                                <TableHead><span className="sr-only">Acciones</span></TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                Array.from({ length: 5 }).map((_, i) => (
                                <TableRow key={i}>
                                    <TableCell><Skeleton className="h-5 w-48" /></TableCell>
                                    <TableCell><Skeleton className="h-5 w-24" /></TableCell>
                                    <TableCell><Skeleton className="h-5 w-24" /></TableCell>
                                    <TableCell><Skeleton className="h-5 w-16" /></TableCell>
                                    <TableCell><Skeleton className="h-6 w-20 rounded-full" /></TableCell>
                                    <TableCell>
                                    <div className="flex justify-end">
                                        <Skeleton className="h-8 w-8" />
                                    </div>
                                    </TableCell>
                                </TableRow>
                                ))
                            ) : (
                                serviceTypes?.map((st) => (
                                <TableRow key={st.id}>
                                    <TableCell className="font-medium">{st.name}</TableCell>
                                    <TableCell>{formatCurrency(st.basePrice)}</TableCell>
                                    <TableCell>{formatCurrency(st.defaultCollaboratorCost)}</TableCell>
                                    <TableCell>{st.unit}</TableCell>
                                    <TableCell>
                                        <Badge variant={st.isActive ? 'default' : 'outline'}>
                                            {st.isActive ? 'Activo' : 'Inactivo'}
                                        </Badge>
                                    </TableCell>
                                    <TableCell>
                                    <div className="flex justify-end">
                                        <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button aria-haspopup="true" size="icon" variant="ghost">
                                            <MoreHorizontal className="h-4 w-4" />
                                            <span className="sr-only">Toggle menu</span>
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                                            <DropdownMenuItem asChild>
                                            <Link href={`/admin/service-types/form/${st.id}`}>Editar</Link>
                                            </DropdownMenuItem>
                                            <DropdownMenuItem disabled>Eliminar</DropdownMenuItem>
                                        </DropdownMenuContent>
                                        </DropdownMenu>
                                    </div>
                                    </TableCell>
                                </TableRow>
                                ))
                            )}
                            {!isLoading && serviceTypes?.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                                        No se encontraron prestaciones.
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    );
}
    
