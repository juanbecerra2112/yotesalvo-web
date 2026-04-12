'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useUser, useFirestore, useDoc, useMemoFirebase, useAuth } from '@/firebase';
import { doc } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';

function FullPageLoader() {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background">
      <div className="w-full max-w-md space-y-4 p-4">
        <Skeleton className="h-screen w-full" />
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
    if (isLoading) {
      return;
    }

    if (!user) {
      router.push('/login');
      return;
    }

    if (adminRole) {
      router.push('/admin');
      return;
    }

    if (driverRole) {
      if (driverData?.collaboratorType === 'LAVADOR') {
        router.push(`/washer/${user.uid}`);
      } else {
        router.push(`/driver/${user.uid}`);
      }
      return;
    }

    // If user is authenticated but has no roles, the component will render the "Access Denied" message.
    
  }, [user, isLoading, adminRole, driverRole, driverData, router]);

  if (isLoading || (user && (adminRole || driverRole))) {
    // Show loader while loading or while the redirect is imminent
    return <FullPageLoader />;
  }

  if (user && !adminRole && !driverRole) {
    // If loading is finished, and user is logged in, but has no role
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
  
  // This loader is shown while waiting for the initial user check to redirect to /login
  return <FullPageLoader />;
}
