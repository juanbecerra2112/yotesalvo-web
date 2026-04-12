'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useUser, useFirestore, useDoc, useMemoFirebase, useAuth } from '@/firebase';
import { doc } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Shield, User, Car, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';

function FullPageLoader() {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background">
      <div className="w-full max-w-md space-y-4 p-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    </div>
  );
}

export default function HomePage() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const auth = useAuth();
  const router = useRouter();

  // Fetch all potential roles in parallel to avoid sequential dependencies
  const adminRoleRef = useMemoFirebase(
    () => (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null,
    [firestore, user]
  );
  const { data: adminRole, isLoading: isLoadingAdminRole } = useDoc(adminRoleRef);

  const driverRoleRef = useMemoFirebase(
    () => (firestore && user?.uid) ? doc(firestore, 'roles_driver', user.uid) : null,
    [firestore, user]
  );
  const { data: driverRole, isLoading: isLoadingDriverRole } = useDoc(driverRoleRef);
  
  const driverDataRef = useMemoFirebase(
    () => (firestore && user?.uid) ? doc(firestore, 'drivers', user.uid) : null,
    [firestore, user]
  );
  const { data: driverData, isLoading: isLoadingDriverData } = useDoc(driverDataRef);

  const isLoading = isUserLoading || isLoadingAdminRole || isLoadingDriverRole || isLoadingDriverData;

  useEffect(() => {
    // Wait until all authentication and role checks are complete
    if (isLoading) {
      return;
    }

    // If no user is logged in, redirect to login
    if (!user) {
      router.push('/login');
      return;
    }

    // Role-based redirection logic
    if (adminRole) {
      // User is an admin, stay on this page to show portal selection.
      return;
    }

    if (driverRole) {
      // User has a driver role, check if they are a washer or regular driver
      if (driverData?.collaboratorType === 'LAVADOR') {
        router.push(`/washer/${user.uid}`);
      } else {
        router.push(`/driver/${user.uid}`);
      }
      return;
    }

    // If we reach here, user is authenticated but has no roles.
    // We don't redirect to prevent loops; the component will render an "Access Denied" message.
    console.warn(`User ${user.uid} is authenticated but has no role.`);
    
  }, [user, isLoading, adminRole, driverRole, driverData, router]);

  // Render logic
  if (isLoading) {
    return <FullPageLoader />;
  }

  // Case 1: User is an admin
  if (adminRole) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center p-4 sm:p-6 md:p-8">
        <div className="w-full max-w-4xl space-y-8">
          <header className="text-center">
            <h1 className="text-4xl font-bold tracking-tight">Bienvenido, Administrador</h1>
            <p className="mt-2 text-lg text-muted-foreground">Selecciona el portal al que deseas acceder.</p>
          </header>
          <div className="grid gap-6 md:grid-cols-3">
            <Link href="/admin">
              <Card className="h-full transform transition-transform duration-300 hover:-translate-y-1 hover:shadow-xl">
                <CardHeader>
                  <CardTitle className="flex items-center gap-3 text-2xl">
                    <Shield className="h-8 w-8 text-primary" />
                    <span>Portal Admin</span>
                  </CardTitle>
                  <CardDescription>
                    Gestión completa de servicios, clientes, conductores y reportes.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
            <Link href={user ? `/driver/${user.uid}` : '/login'}>
              <Card className="h-full transform transition-transform duration-300 hover:-translate-y-1 hover:shadow-xl">
                <CardHeader>
                  <CardTitle className="flex items-center gap-3 text-2xl">
                    <Car className="h-8 w-8 text-primary" />
                    <span>Portal Conductor</span>
                  </CardTitle>
                  <CardDescription>
                    Visualiza y gestiona los servicios asignados como si fueras un conductor.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
            <Link href={user ? `/washer/${user.uid}` : '/login'}>
              <Card className="h-full transform transition-transform duration-300 hover:-translate-y-1 hover:shadow-xl">
                <CardHeader>
                  <CardTitle className="flex items-center gap-3 text-2xl">
                    <User className="h-8 w-8 text-primary" />
                    <span>Portal Lavador</span>
                  </CardTitle>
                  <CardDescription>
                    Accede a la interfaz para registrar y completar los servicios de lavado.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  // Case 2: User is logged in but has no role.
  if (user) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center p-4">
        <Card className="w-full max-w-md text-center">
            <CardHeader>
                <CardTitle className="text-2xl text-destructive">Acceso Denegado</CardTitle>
                <CardDescription>Tu cuenta no tiene un rol asignado.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <p>Tu usuario <span className="font-mono bg-muted p-1 rounded-sm">{user.email}</span> está autenticado correctamente, pero no tiene permisos para acceder a ningún portal.</p>
                <p className="text-sm text-muted-foreground">Por favor, contacta a un administrador para que te asigne un rol (Administrador, Conductor o Lavador).</p>
                <Button onClick={() => auth.signOut()}>
                    <LogOut className="mr-2 h-4 w-4" />
                    Cerrar Sesión
                </Button>
            </CardContent>
        </Card>
      </main>
    );
  }

  // Case 3: User is not an admin, or is being redirected. Show loader.
  return <FullPageLoader />;
}
