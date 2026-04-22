'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useUser } from '@/firebase';
import { Skeleton } from '@/components/ui/skeleton';

export default function WasherLayout({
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
      <div className="min-h-screen w-full flex items-center justify-center bg-background">
        <div className="container mx-auto max-w-2xl p-4">
            <Skeleton className="h-screen w-full" />
        </div>
      </div>
    );
  }

    return (
      <div className="min-h-screen w-full bg-slate-50 dark:bg-slate-900">
        {children}
      </div>
    );
  }
