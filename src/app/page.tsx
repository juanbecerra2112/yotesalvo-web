'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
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
  const pathname = usePathname();

  // --- START: AUXILIA-SPECIFIC UID ---
  const AUXILIA_UID = 'EYluC8V2l6Og9cKVEIOebC1FTRr2';
  // --- END: AUXILIA-SPECIFIC UID ---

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

  const isLoading = isUserLoading || isLoadingAdminRole || isLoadingDriverRole;

  useEffect(() => {
    if (isLoading) {
      return;
    }
    
    // This component's logic should only run if the user is on the root path.
    // Other layouts (e.g., /admin/layout.tsx) handle their own auth checks.
    if (pathname === '/') {
        if (!user) {
          router.push('/login');
          return;
        }

        // --- START: ROUTE GUARD LOGIC ---
        // Special case for Auxilia user - this check MUST come before the admin check.
        if (user.uid === AUXILIA_UID) {
          router.push('/client-portal/auxilia/dashboard');
          return;
        }
        // --- END: ROUTE GUARD LOGIC ---
    
        // Redirect if a role is found
        if (adminRole) {
          router.push('/admin');
          return;
        }
        
        // Special case for the generic taxi user, should be redirected to the taxi portal
        if (user.email === 'moviles@yotesalvo.cl') {
          router.push('/taxi');
          return;
        }

        // Special redirect for the washer user
        if (user.uid === 'bLcwfbEUDRXYOQF6VCdHkneYr4e2') {
          router.push(`/washer/${user.uid}`);
          return;
        }

        if (driverRole) {
          router.push(`/driver/${user.uid}`);
          return;
        }
    }

  }, [user, isLoading, adminRole, driverRole, router, pathname, AUXILIA_UID]);

  const handleLogout = async () => {
    try {
      await auth.signOut();
      router.push('/login');
    } catch (error) {
      console.error("Error during sign out:", error);
    }
  };

  if (isLoading || pathname !== '/') {
    return <FullPageLoader />;
  }
  
  // This part only renders if the user is on the root path '/' AND has no role.
  if (user && !adminRole && !driverRole && user.uid !== AUXILIA_UID) {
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
                <Button onClick={handleLogout}>
                    <LogOut className="mr-2 h-4 w-4" />
                    Cerrar Sesión
                </Button>
            </CardContent>
        </Card>
      </main>
    );
  }
  
  return <FullPageLoader />;
}
