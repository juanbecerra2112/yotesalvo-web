'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useUser, useFirestore, useDoc, useMemoFirebase } from '@/firebase';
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
  const router = useRouter();
  const pathname = usePathname();

  const AUXILIA_UID = 'EYluC8V2l6Og9cKVEIOebC1FTRr2';
  
  // ARREGLO DE COORDINADORAS DE TAXI
  const coordinadorasTaxi = ["qTIQeKOi2VRF43A6tLCCOgRwZqW2", "4ZAUPI5obGerNmK0bqPAeq8BTSt1"];
  
  // UIDS MAESTROS DE FLOTAS (TABLETS)
  const masterFlotasTaxi = ["MkjVXgR7ohcTjT6GH38olOgzyhO2", "zbf0PtJmKohdewK75qqn31FghSx1"];

  // Memoizar referencias de roles
  const adminRoleRef = useMemoFirebase(
    () => (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null,
    [firestore, user?.uid]
  );
  const { data: adminRole, isLoading: isLoadingAdminRole } = useDoc(adminRoleRef);

  const driverRoleRef = useMemoFirebase(
    () => (firestore && user?.uid) ? doc(firestore, 'roles_driver', user.uid) : null,
    [firestore, user?.uid]
  );
  const { data: driverRole, isLoading: isLoadingDriverRole } = useDoc(driverRoleRef);

  const isLoading = isUserLoading || isLoadingAdminRole || isLoadingDriverRole;

  useEffect(() => {
    if (isLoading) return;
    
    if (pathname === '/') {
        if (!user) {
          router.replace('/login');
          return;
        }

        // 1. REGLA PRIORITARIA: UIDs Maestros de Flotas (Tablets)
        // Redirige inmediatamente a la selección de móvil ignorando otros roles.
        if (masterFlotasTaxi.includes(user.uid)) {
          router.replace('/taxi');
          return;
        }

        // 2. REGLA DE ORO: Coordinadoras de Taxi (Prioridad Absoluta)
        if (coordinadorasTaxi.includes(user.uid)) {
          router.replace(`/driver/${user.uid}`);
          return;
        }

        // 3. Prioridad: Administradores (Check en roles_admin)
        if (adminRole) {
          router.replace('/admin');
          return;
        }

        // 4. Casos especiales por UID (Más seguros que email en Dev)
        if (user.uid === AUXILIA_UID) {
          router.replace('/client-portal/auxilia/dashboard');
          return;
        }

        // 5. Caso especial: Lavadores
        if (user.uid === 'bLcwfbEUDRXYOQF6VCdHkneYr4e2') {
          router.replace(`/washer/${user.uid}`);
          return;
        }

        // 6. Conductores generales
        if (driverRole) {
          router.replace(`/driver/${user.uid}`);
          return;
        }

        // Si no tiene rol pero está logueado, evitar bucle y mostrar error controlado
        console.warn("Usuario autenticado sin rol asignado:", user.email);
    }

  }, [user, isLoading, adminRole, driverRole, router, pathname, AUXILIA_UID]);

  if (pathname === '/' || isLoading) {
    return <FullPageLoader />;
  }
  
  return null;
}
