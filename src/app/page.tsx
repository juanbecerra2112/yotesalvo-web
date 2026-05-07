'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useUser, useFirestore, useDoc, useMemoFirebase, useAuth } from '@/firebase';
import { doc } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';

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

  const AUXILIA_UID = 'EYluC8V2l6Og9cKVEIOebC1FTRr2';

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
    
    // Solo actuamos si estamos en la raíz. Si estamos en una subruta, dejamos que su layout maneje la auth.
    if (pathname === '/') {
        if (!user) {
          router.replace('/login');
          return;
        }

        // Caso especial Auxilia
        if (user.uid === AUXILIA_UID) {
          router.replace('/client-portal/auxilia/dashboard');
          return;
        }
    
        // Redirección por rol usando replace para no romper el botón "atrás"
        if (adminRole) {
          router.replace('/admin');
          return;
        }
        
        if (user.email === 'moviles@yotesalvo.cl') {
          router.replace('/taxi');
          return;
        }

        if (user.uid === 'bLcwfbEUDRXYOQF6VCdHkneYr4e2') {
          router.replace(`/washer/${user.uid}`);
          return;
        }

        if (driverRole) {
          router.replace(`/driver/${user.uid}`);
          return;
        }
    }

  }, [user, isLoading, adminRole, driverRole, router, pathname, AUXILIA_UID]);

  // Si estamos en la raíz y cargando, mostramos el loader
  if (pathname === '/') {
    return <FullPageLoader />;
  }
  
  // Si no estamos en la raíz, este componente no debería hacer nada (Next.js renderiza la página correspondiente)
  return null;
}