'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection } from 'firebase/firestore';

import type { VehicleManufacturer } from '@/lib/types';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { MoreHorizontal, PlusCircle } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';

// Local types to match Firestore structure to avoid breaking changes in lib/types.ts
interface RawVehicle {
  id: string;
  plateNumber: string;
  modelId: string;
  color: string;
  vin: string;
  currentMileage: number;
  isActive: boolean;
}

interface RawVehicleModel {
  id: string;
  name: string;
  manufacturerId: string;
  type: string;
  year: number;
}

interface FullVehicle {
    id: string;
    plateNumber: string;
    color: string;
    model: {
        id: string;
        name: string;
        manufacturer: {
            id: string;
            name: string;
        }
    }
}

export default function VehiclesPage() {
    const firestore = useFirestore();
    const { user, isUserLoading: isAuthLoading } = useUser();

    const vehiclesQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicles') : null, [firestore, user]);
    const modelsQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleModels') : null, [firestore, user]);
    const manufacturersQuery = useMemoFirebase(() => (firestore && user) ? collection(firestore, 'vehicleManufacturers') : null, [firestore, user]);
    
    const { data: vehicles, isLoading: isLoadingVehicles } = useCollection<RawVehicle>(vehiclesQuery);
    const { data: models, isLoading: isLoadingModels } = useCollection<RawVehicleModel>(modelsQuery);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);

    const isLoading = isAuthLoading || isLoadingVehicles || isLoadingModels || isLoadingManufacturers;

    const modelMap = useMemo(() => new Map(models?.map(m => [m.id, m])), [models]);
    const manufacturerMap = useMemo(() => new Map(manufacturers?.map(m => [m.id, m])), [manufacturers]);

    const fullVehicles = useMemo(() => {
        if (!vehicles || !modelMap.size || !manufacturerMap.size) return [];

        return vehicles.map(vehicle => {
            const model = modelMap.get(vehicle.modelId);
            const manufacturer = model ? manufacturerMap.get(model.manufacturerId) : undefined;
            if (model && manufacturer) {
                return {
                    id: vehicle.id,
                    plateNumber: vehicle.plateNumber,
                    color: vehicle.color,
                    model: {
                        id: model.id,
                        name: model.name,
                        manufacturer: {
                            id: manufacturer.id,
                            name: manufacturer.name,
                        }
                    }
                } as FullVehicle;
            }
            return null;
        }).filter((v): v is FullVehicle => v !== null);

    }, [vehicles, modelMap, manufacturerMap]);


  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between">
        <div>
            <h1 className="text-3xl font-bold tracking-tight">Vehículos</h1>
            <p className="text-muted-foreground">
                Gestiona la flota de vehículos.
            </p>
        </div>
        <Button asChild>
            <Link href="/admin/vehicles/form">
                <PlusCircle className="mr-2 h-4 w-4" />
                Añadir Vehículo
            </Link>
        </Button>
      </header>
      
      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Patente</TableHead>
                <TableHead>Marca</TableHead>
                <TableHead>Modelo</TableHead>
                <TableHead>Color</TableHead>
                <TableHead><span className="sr-only">Acciones</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                        <TableCell><Skeleton className="h-5 w-24" /></TableCell>
                        <TableCell><Skeleton className="h-5 w-24" /></TableCell>
                        <TableCell><Skeleton className="h-5 w-24" /></TableCell>
                        <TableCell><Skeleton className="h-5 w-24" /></TableCell>
                        <TableCell>
                          <div className='flex justify-end'>
                            <Skeleton className="h-8 w-8" />
                          </div>
                        </TableCell>
                    </TableRow>
                ))
              ) : (
                fullVehicles.map((vehicle) => (
                    <TableRow key={vehicle.id}>
                        <TableCell className="font-medium">{vehicle.plateNumber}</TableCell>
                        <TableCell>{vehicle.model.manufacturer.name}</TableCell>
                        <TableCell>{vehicle.model.name}</TableCell>
                        <TableCell>{vehicle.color}</TableCell>
                        <TableCell>
                            <div className='flex justify-end'>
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
                                        <Link href={`/admin/vehicles/form/${vehicle.id}`}>Editar</Link>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem disabled>Eliminar</DropdownMenuItem>
                                </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                        </TableCell>
                    </TableRow>
                ))
              )}
               {!isLoading && fullVehicles.length === 0 && (
                    <TableRow>
                        <TableCell colSpan={5} className="text-center text-muted-foreground">
                            No se encontraron vehículos.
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
