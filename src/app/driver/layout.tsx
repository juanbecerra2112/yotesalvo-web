'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useUser } from '@/firebase';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export default function DriverLayout({
    children,
  }: {
    children: React.ReactNode;
  }) {
  const router = useRouter();
  const { user, isUserLoading } = useUser();
  const COORDINATOR_UID = 'qTIQeKOi2VRF43A6tLCCOgRwZqW2';

  useEffect(() => {
    if (!isUserLoading && (!user || user.isAnonymous)) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  if (isUserLoading || !user || user.isAnonymous) {
    return (
      <div className="min-h-screen w-full bg-background font-sans antialiased">
        <div className="container mx-auto max-w-2xl p-4">
          <Skeleton className="h-screen w-full" />
        </div>
      </div>
    );
  }
    
    const isCoordinator = user?.uid === COORDINATOR_UID;

    return (
      <div className="min-h-screen w-full bg-background font-sans antialiased">
        <div className={cn(
          "container mx-auto",
          isCoordinator ? "max-w-7xl px-4 sm:px-6 lg:px-8 py-6" : "max-w-2xl"
        )}>
            {children}
        </div>
      </div>
    );
  }
