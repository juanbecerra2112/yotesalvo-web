
'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, doc, deleteDoc } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { TaxiMovil } from '@/lib/types';

import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { MoreHorizontal, PlusCircle, Trash2, Loader2 } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
  } from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
  
export default function MovilesPage() {
  const params = useParams();
  const coordinatorId = params.driverId as string;
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  
  const movilesQuery = useMemoFirebase(() => (firestore && user) ? query(collection(firestore, 'taxi_moviles'), where('coordinatorUid', '==', coordinatorId)) : null, [firestore, user, coordinatorId]);
  const { data: moviles, isLoading } = useCollection<TaxiMovil>(movilesQuery);

  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [movilToDelete, setMovilToDelete] = useState<TaxiMovil | null>(null);


  const handleDeleteMovil = async () => {
    if (!firestore || !movilToDelete) return;

    setIsDeleting(true);
    try {
        await deleteDoc(doc(firestore, 'taxi_moviles', movilToDelete.id));
        toast({ title: "Móvil Eliminado", description: `El móvil ${movilToDelete.nombreMovil} ha sido eliminado.` });
    } catch (error) {
        console.error("Error deleting movil:", error);
        toast({ variant: "destructive", title: "Error", description: "No se pudo eliminar el móvil." });
    } finally {
        setIsDeleting(false);
        setIsDeleteDialogOpen(false);
        setMovilToDelete(null);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-6 max-w-6xl mx-auto p-4">
        <header className="flex items-center justify-between">
          <div>
              <h1 className="text-3xl font-bold tracking-tight">Gestión de Móviles</h1>
              <p className="text-muted-foreground">Administra tu flota de taxis.</p>
          </div>
          <Button asChild>
            <Link href={`/driver/${coordinatorId}/moviles/form`}>
              <PlusCircle className="mr-2 h-4 w-4" />
              Añadir Móvil
            </Link>
          </Button>
        </header>
        
        <Card>
            <CardContent className="pt-6">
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
                        ) : moviles?.length ? (
                            moviles.map((movil) => (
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
                                                    <DropdownMenuSeparator />
                                                    <DropdownMenuItem className="text-destructive" onSelect={() => { setMovilToDelete(movil); setIsDeleteDialogOpen(true); }}>
                                                        <Trash2 className="mr-2 h-4 w-4" /> Eliminar
                                                    </DropdownMenuItem>
                                                </DropdownMenuContent>
                                            </DropdownMenu>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            ))
                        ) : (
                            <TableRow>
                                <TableCell colSpan={5} className="h-24 text-center">No se encontraron móviles.</TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
      </div>

      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <AlertDialogContent>
              <AlertDialogHeader>
                  <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
                  <AlertDialogDescription>
                      Esta acción es permanente y eliminará el móvil <strong className="font-medium">{movilToDelete?.nombreMovil}</strong>.
                  </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDeleteMovil} disabled={isDeleting} className="bg-destructive hover:bg-destructive/90">
                      {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Eliminar
                  </AlertDialogAction>
              </AlertDialogFooter>
          </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
