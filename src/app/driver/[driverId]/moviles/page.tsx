
'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, doc, updateDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { TaxiMovil } from '@/lib/types';

import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { MoreHorizontal, PlusCircle, ArrowLeft } from 'lucide-react';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
  
export default function MovilesPage() {
  const params = useParams();
  const coordinatorId = params.driverId as string;
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  
  const movilesQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'taxi_moviles'), where('coordinatorUid', '==', coordinatorId)) : null, [firestore, user, coordinatorId]);
  const { data: moviles, isLoading } = useCollection<TaxiMovil>(movilesQuery);

  const activeMoviles = useMemo(() => moviles?.filter(m => m.activo !== false) || [], [moviles]);
  const inactiveMoviles = useMemo(() => moviles?.filter(m => m.activo === false) || [], [moviles]);

  const handleToggleActive = async (movil: TaxiMovil) => {
    if (!firestore) return;
    const movilRef = doc(firestore, 'taxi_moviles', movil.id);
    const newStatus = !(movil.activo !== false);
    try {
        await updateDoc(movilRef, { activo: newStatus });
        toast({
            title: `Móvil ${newStatus ? 'Reactivado' : 'Dado de baja'}`,
            description: `El estado del móvil ${movil.nombreMovil} ha sido actualizado.`,
        });
    } catch (error) {
        console.error("Error updating movil status:", error);
        toast({
            variant: "destructive",
            title: "Error",
            description: "No se pudo actualizar el estado del móvil.",
        });
    }
  };

  const renderTable = (movilList: TaxiMovil[]) => (
     <Table>
        <TableHeader>
            <TableRow>
                <TableHead>Nombre Móvil</TableHead>
                <TableHead>Patente</TableHead>
                <TableHead>Conductor</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead><span className="sr-only">Acciones</span></TableHead>
            </TableRow>
        </TableHeader>
        <TableBody>
            {isLoading ? (
                Array.from({ length: 3 }).map((_, i) => (
                    <TableRow key={i}>
                        <TableCell colSpan={5}><Skeleton className="h-10 w-full" /></TableCell>
                    </TableRow>
                ))
            ) : movilList.length ? (
                movilList.map((movil) => (
                    <TableRow key={movil.id}>
                        <TableCell className="font-medium">{movil.nombreMovil}</TableCell>
                        <TableCell>{movil.patente}</TableCell>
                        <TableCell>
                            <div className="flex items-center gap-3">
                                <Avatar>
                                    <AvatarImage src={movil.profilePictureUrl} />
                                    <AvatarFallback>{movil.nombreConductor.substring(0,2)}</AvatarFallback>
                                </Avatar>
                                {movil.nombreConductor}
                            </div>
                        </TableCell>
                        <TableCell><Badge variant={movil.activo ? 'default' : 'outline'}>{movil.activo ? 'Activo' : 'Inactivo'}</Badge></TableCell>
                        <TableCell>
                            <div className="flex justify-end">
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button aria-haspopup="true" size="icon" variant="ghost"><MoreHorizontal className="h-4 w-4" /></Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                        <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                                        <DropdownMenuItem asChild><Link href={`/driver/${coordinatorId}/moviles/form/${movil.id}`}>Editar</Link></DropdownMenuItem>
                                        <DropdownMenuItem onClick={() => handleToggleActive(movil)}>
                                          {movil.activo ? 'Dar de Baja' : 'Reactivar'}
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                        </TableCell>
                    </TableRow>
                ))
            ) : (
                <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center">No se encontraron móviles en esta categoría.</TableCell>
                </TableRow>
            )}
        </TableBody>
    </Table>
  );

  return (
    <div className="flex flex-col gap-6 max-w-6xl mx-auto p-4">
      <header className="flex items-center justify-between">
         <div className="flex items-center gap-4">
              <Button asChild variant="outline" size="icon" className="h-9 w-9">
                  <Link href={`/driver/${coordinatorId}`}>
                      <ArrowLeft className="h-4 w-4" />
                      <span className="sr-only">Volver al Dashboard</span>
                  </Link>
              </Button>
              <div>
                  <h1 className="text-3xl font-bold tracking-tight">Gestión de Móviles</h1>
                  <p className="text-muted-foreground">Administra tu flota de taxis.</p>
              </div>
          </div>
        <Button asChild>
          <Link href={`/driver/${coordinatorId}/moviles/form`}>
            <PlusCircle className="mr-2 h-4 w-4" />
            Añadir Móvil
          </Link>
        </Button>
      </header>
      
      <Tabs defaultValue="activos">
          <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="activos">Activos</TabsTrigger>
              <TabsTrigger value="inactivos">Inactivos</TabsTrigger>
          </TabsList>
          <TabsContent value="activos">
              <Card>
                  <CardContent className="pt-6">
                      {renderTable(activeMoviles)}
                  </CardContent>
              </Card>
          </TabsContent>
           <TabsContent value="inactivos">
              <Card>
                  <CardContent className="pt-6">
                      {renderTable(inactiveMoviles)}
                  </CardContent>
              </Card>
          </TabsContent>
      </Tabs>
    </div>
  );
}
