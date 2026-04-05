'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection } from 'firebase/firestore';
import type { Driver } from '@/lib/types';
import { format, isBefore, addDays } from 'date-fns';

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
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
  
export default function DriversPage() {
  const firestore = useFirestore();
  const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
  const { data: drivers, isLoading } = useCollection<Driver>(driversQuery);

  const getLicenseDateInfo = (dateString?: string) => {
    if (!dateString) {
        return <span className="text-muted-foreground">N/A</span>;
    }
    const expirationDate = new Date(dateString);
    const now = new Date();

    if (isBefore(expirationDate, now)) {
        return <Badge variant="destructive">Vencida</Badge>;
    }
    if (isBefore(expirationDate, addDays(now, 30))) {
        return <Badge variant="secondary" className="bg-yellow-600 text-white">{format(expirationDate, 'dd-MM-yyyy')}</Badge>;
    }
    return format(expirationDate, 'dd-MM-yyyy');
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <div>
            <h1 className="text-3xl font-bold tracking-tight">Colaboradores</h1>
            <p className="text-muted-foreground">
                Gestiona la información de tus conductores.
            </p>
        </div>
        <Button asChild>
          <Link href="/admin/drivers/form">
            <PlusCircle className="mr-2 h-4 w-4" />
            Añadir Colaborador
          </Link>
        </Button>
      </header>
      
      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nombre</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Venc. Licencia</TableHead>
                <TableHead>Teléfono</TableHead>
                <TableHead><span className="sr-only">Acciones</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell><Skeleton className="h-10 w-48" /></TableCell>
                    <TableCell><Skeleton className="h-6 w-28 rounded-full" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-24" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-24" /></TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        <Skeleton className="h-8 w-8" />
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                drivers?.map((driver) => {
                  const fullName = [driver.name, driver.lastName1, driver.lastName2].filter(Boolean).join(' ');
                  return (
                  <TableRow key={driver.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-3">
                          <Avatar>
                              <AvatarImage src={driver.profilePictureUrl} alt={fullName} />
                              <AvatarFallback>{fullName.substring(0,2)}</AvatarFallback>
                          </Avatar>
                          {fullName}
                      </div>
                    </TableCell>
                    <TableCell>
                        <Badge variant="outline">{driver.collaboratorType || 'N/A'}</Badge>
                    </TableCell>
                    <TableCell>{getLicenseDateInfo(driver.licenseExpirationDate)}</TableCell>
                    <TableCell>{driver.phone}</TableCell>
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
                              <Link href={`/admin/drivers/form/${driver.id}`}>Editar</Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem disabled>Eliminar</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                )})
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
