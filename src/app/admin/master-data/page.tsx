import { vehicleManufacturers, vehicleModels } from '@/lib/data';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoreHorizontal, PlusCircle, Upload } from 'lucide-react';
import type { Metadata } from 'next';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
  } from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

export const metadata: Metadata = {
    title: 'Datos Maestros | Ruta Segura',
};

export default function MasterDataPage() {
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Datos Maestros</h1>
        <p className="text-muted-foreground">
            Gestiona los fabricantes y modelos de vehículos.
        </p>
      </header>

      <Card>
        <CardHeader>
            <CardTitle className="flex items-center gap-2">
                <Upload className="h-5 w-5" />
                Importar desde Excel
            </CardTitle>
            <CardDescription>
                Carga un archivo Excel (.xlsx) para añadir masivamente fabricantes y modelos. El archivo debe tener las columnas 'Marca' y 'Modelo'.
            </CardDescription>
        </CardHeader>
        <CardContent>
            <div className="flex items-center gap-4">
                <Input type="file" accept=".xlsx, .xls" className="flex-grow" />
                <Button>Importar</Button>
            </div>
             <p className="text-xs text-muted-foreground mt-2">
                Nota: La funcionalidad de carga de archivos no está implementada. Este es un marcador de posición visual.
            </p>
        </CardContent>
      </Card>

      <Tabs defaultValue="manufacturers">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="manufacturers">Fabricantes</TabsTrigger>
          <TabsTrigger value="models">Modelos</TabsTrigger>
        </TabsList>
        <TabsContent value="manufacturers">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
                <div>
                    <CardTitle>Fabricantes de Vehículos</CardTitle>
                </div>
                <Button>
                    <PlusCircle className="mr-2 h-4 w-4" />
                    Añadir Fabricante
                </Button>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nombre</TableHead>
                    <TableHead>País de Origen</TableHead>
                    <TableHead><span className="sr-only">Acciones</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {vehicleManufacturers.map((manufacturer) => (
                    <TableRow key={manufacturer.id}>
                      <TableCell className="font-medium">{manufacturer.name}</TableCell>
                      <TableCell>{manufacturer.countryOfOrigin}</TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button aria-haspopup="true" size="icon" variant="ghost" className="float-right">
                              <MoreHorizontal className="h-4 w-4" />
                              <span className="sr-only">Toggle menu</span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                            <DropdownMenuItem>Editar</DropdownMenuItem>
                            <DropdownMenuItem>Eliminar</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="models">
            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <CardTitle>Modelos de Vehículos</CardTitle>
                    </div>
                    <Button>
                        <PlusCircle className="mr-2 h-4 w-4" />
                        Añadir Modelo
                    </Button>
                </CardHeader>
                <CardContent>
                <Table>
                    <TableHeader>
                    <TableRow>
                        <TableHead>Modelo</TableHead>
                        <TableHead>Fabricante</TableHead>
                        <TableHead><span className="sr-only">Acciones</span></TableHead>
                    </TableRow>
                    </TableHeader>
                    <TableBody>
                    {vehicleModels.map((model) => (
                        <TableRow key={model.id}>
                        <TableCell className="font-medium">{model.name}</TableCell>
                        <TableCell>{model.manufacturer.name}</TableCell>
                        <TableCell>
                            <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button aria-haspopup="true" size="icon" variant="ghost" className="float-right">
                                <MoreHorizontal className="h-4 w-4" />
                                <span className="sr-only">Toggle menu</span>
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                                <DropdownMenuItem>Editar</DropdownMenuItem>
                                <DropdownMenuItem>Eliminar</DropdownMenuItem>
                            </DropdownMenuContent>
                            </DropdownMenu>
                        </TableCell>
                        </TableRow>
                    ))}
                    </TableBody>
                </Table>
                </CardContent>
            </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
