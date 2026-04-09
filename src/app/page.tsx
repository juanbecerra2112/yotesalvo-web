'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useUser, useFirestore, useDoc, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';
import { Skeleton } from '@/components/ui/skeleton';

function FullPageLoader() {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background">
      <div className="w-full max-w-md space-y-4 p-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    </div>
  );
}

export default function HomePage() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const router = useRouter();

  const adminRoleRef = useMemoFirebase(
    () => (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null,
    [firestore, user]
  );
  const { data: adminRole, isLoading: isLoadingAdminRole } = useDoc(adminRoleRef);

  const driverRoleRef = useMemoFirebase(
    () => (firestore && user?.uid && !isLoadingAdminRole && !adminRole) ? doc(firestore, 'roles_driver', user.uid) : null,
    [firestore, user, isLoadingAdminRole, adminRole]
  );
  const { data: driverRole, isLoading: isLoadingDriverRole } = useDoc(driverRoleRef);

  const driverDataRef = useMemoFirebase(
    () => (firestore && user?.uid) ? doc(firestore, 'drivers', user.uid) : null,
    [firestore, user]
  );
  const { data: driverData, isLoading: isLoadingDriverData } = useDoc(driverDataRef);


  useEffect(() => {
    // Wait for auth and role checks to complete
    if (isUserLoading || isLoadingAdminRole || isLoadingDriverRole || isLoadingDriverData) {
      return;
    }

    // If no user is logged in, redirect to login page
    if (!user) {
      router.push('/login');
      return;
    }

    // Role-based redirection logic
    if (adminRole) {
      router.push('/admin');
    } else if (driverRole) {
        if (driverData?.collaboratorType === 'LAVADOR') {
            router.push(`/washer/${user.uid}`);
        } else {
            router.push(`/driver/${user.uid}`);
        }
    } else {
      // Fallback for users with no specific role, or log them out
      // For now, let's redirect to login with a message
      console.warn(`User ${user.uid} has no defined role. Redirecting to login.`);
      router.push('/login');
    }

  }, [user, isUserLoading, adminRole, driverRole, driverData, isLoadingAdminRole, isLoadingDriverRole, isLoadingDriverData, router]);

  // While loading, show a full-page loader to prevent any flickering
  return <FullPageLoader />;
}
