'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useUser } from '@/firebase';
import { Skeleton } from '@/components/ui/skeleton';

export default function DriverLayout({
    children,
  }: {
    children: React.ReactNode;
  }) {
  const router = useRouter();
  const { user, isUserLoading } = useUser();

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
    
    return (
      <div className="min-h-screen w-full bg-background font-sans antialiased">
        <div className="container mx-auto max-w-2xl">
            {children}
        </div>
      </div>
    );
  }
  