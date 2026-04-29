'use client';

import Image from 'next/image';
import { ReactNode } from 'react';
import { useAuth, useUser } from '@/firebase';
import { signOut } from 'firebase/auth';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { LogOut, Bell } from 'lucide-react';
import { StatusBar } from '@/components/ui/status-bar';
import NotificationButton from '@/components/ui/NotificationButton';


export default function ClientPortalLayout({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const { user } = useUser();
  const router = useRouter();

  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.push('/login');
    } catch (error) {
      console.error("Error signing out: ", error);
    }
  };

  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-slate-900">
      <header className="bg-background shadow-sm border-b">
        <div className="container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex h-20 items-center justify-between">
                <div className="flex items-center gap-4">
                     <Image
                        src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31"
                        alt="YOTESALVO.CL Logo"
                        width={150}
                        height={40}
                        priority
                        className="dark:invert"
                    />
                    <div className="h-8 w-px bg-border" />
                    <Image
                        src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/auxilia.jpg?alt=media&token=4563774f-eecc-483a-a72a-2fd40d17c53f"
                        alt="Auxilia Logo"
                        width={120}
                        height={40}
                        className="object-contain"
                    />
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-foreground">
                    <StatusBar />
                  </div>
                  {user && <NotificationButton userId={user.uid} collectionName="clients" />}
                  <Button variant="outline" size="sm" onClick={handleLogout}>
                    <LogOut className="mr-2 h-4 w-4" />
                    Cerrar Sesión
                  </Button>
                </div>
            </div>
        </div>
      </header>
      <main className="container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>
    </div>
  );
}
