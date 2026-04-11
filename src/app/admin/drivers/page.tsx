'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, doc, updateDoc, writeBatch } from 'firebase/firestore';
import type { Driver } from '@/lib/types';
import { format, isBefore, addDays } from 'date-fns';
import { useToast } from '@/hooks/use-toast';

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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  
export default function DriversPage() {
  const firestore = useFirestore();
  const { user, isUserLoading } = useUser();
  const { toast } = useToast();
  const driversQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'drivers') : null, [firestore, user]);
  const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [driverToDelete, setDriverToDelete] = useState<Driver | null>(null);

  const isLoading = isUserLoading || isLoadingDrivers;

  const activeDrivers = useMemo(() => drivers?.filter(d => d.isActive !== false) ?? [], [drivers]);
  const inactiveDrivers = useMemo(() => drivers?.filter(d => d.isActive === false) ?? [], [drivers]);

  const handleToggleActive = async (driverId: string, currentIsActive: boolean) => {
    if (!firestore) return;
    const driverRef = doc(firestore, 'drivers', driverId);
    try {
        await updateDoc(driverRef, { isActive: !currentIsActive });
        toast({
            title: `Colaborador ${!currentIsActive ? 'Reactivado' : 'Dado de baja'}`,
            description: `El estado del colaborador ha sido actualizado.`,
        });
    } catch (error) {
        console.error("Error updating driver status:", error);
        toast({
            variant: "destructive",
            title: "Error",
            description: "No se pudo actualizar el estado del colaborador.",
        });
    }
  };

  const handleDeleteDriver = async () => {
    if (!firestore || !driverToDelete) return;

    setIsDeleting(true);
    try {
        const batch = writeBatch(firestore);

        // Delete main driver doc
        batch.delete(doc(firestore, 'drivers', driverToDelete.id));
        
        // Delete roles associated
        batch.delete(doc(firestore, 'roles_driver', driverToDelete.id));
        batch.delete(doc(firestore, 'roles_admin', driverToDelete.id));

        await batch.commit();

        toast({
            title: "Colaborador Eliminado",
            description: `El colaborador ${driverToDelete.name} ${driverToDelete.lastName1 || ''} ha sido eliminado.`,
        });
    } catch (error) {
        console.error("Error deleting driver:", error);
        toast({
            variant: "destructive",
            title: "Error al eliminar",
            description: "No se pudo eliminar el colaborador.",
        });
    } finally {
        setIsDeleting(false);
        setIsDeleteDialogOpen(false);
        setDriverToDelete(null);
    }
  };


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

  const renderTable = (driverList: Driver[], isInactiveTab: boolean) => (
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
          driverList.map((driver) => {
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
                        <DropdownMenuItem onClick={() => handleToggleActive(driver.id, driver.isActive ?? true)}>
                          {isInactiveTab ? 'Reactivar' : 'Dar de Baja'}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            className="text-destructive"
                            onSelect={() => {
                                setDriverToDelete(driver);
                                setIsDeleteDialogOpen(true);
                            }}
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </TableCell>
              </TableRow>
            )
          })
        )}
         {!isLoading && driverList.length === 0 && (
            <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground py-10">
                    No se encontraron colaboradores en esta vista.
                </TableCell>
            </TableRow>
        )}
      </TableBody>
    </Table>
  );


  return (
    <>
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
        
        <Tabs defaultValue="activos">
          <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="activos">Activos</TabsTrigger>
              <TabsTrigger value="inactivos">Dados de Baja</TabsTrigger>
          </TabsList>
          <TabsContent value="activos">
              <Card>
                  <CardContent className="pt-6">
                      {renderTable(activeDrivers, false)}
                  </CardContent>
              </Card>
          </TabsContent>
          <TabsContent value="inactivos">
              <Card>
                  <CardContent className="pt-6">
                      {renderTable(inactiveDrivers, true)}
                  </CardContent>
              </Card>
          </TabsContent>
        </Tabs>
      </div>
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <AlertDialogContent>
              <AlertDialogHeader>
                  <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
                  <AlertDialogDescription>
                      Esta acción es permanente y no se puede deshacer. Se eliminará el colaborador <strong className="font-medium">{driverToDelete?.name} {driverToDelete?.lastName1}</strong> y todos sus roles asociados.
                  </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction onClick={handleDeleteDriver} disabled={isDeleting} className="bg-destructive hover:bg-destructive/90">
                      {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Eliminar
                  </AlertDialogAction>
              </AlertDialogFooter>
          </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
