'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';
import { useUser, useAuth } from '@/firebase';

import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Users, ShieldCheck, ArrowRight, Droplets, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export default function Home() {
  const { user, isUserLoading } = useUser();
  const auth = useAuth();
  const router = useRouter();

  const handleLogout = async () => {
    if (auth) {
      await signOut(auth);
      router.push('/login');
    }
  };

  return (
    <main className="flex flex-col items-center justify-center min-h-screen p-4 bg-background relative">

      <div className="absolute top-4 right-4">
        {isUserLoading ? (
          <Skeleton className="h-10 w-36" />
        ) : (
          user && (
            <Button onClick={handleLogout} variant="outline">
                <LogOut className="mr-2 h-4 w-4" />
                Cerrar Sesión
            </Button>
          )
        )}
      </div>

      <div className="text-center mb-12">
        <div className="flex justify-center items-center mb-4">
          <Image
                src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/logotipo-header.png?alt=media&token=5716a311-6d48-4d6a-95ad-5ad978337a31"
                alt="YOTESALVO.CL Logo"
                width={300}
                height={80}
                priority
            />
        </div>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
          Plataforma integral para la gestión de servicios de conductor y custodia vehicular de YOTESALVO.CL
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 w-full max-w-6xl">
        <PortalCard
          href="/admin"
          icon={<Users className="h-8 w-8 text-primary" />}
          title="Portal de Administración"
          description="Monitoreo en tiempo real, gestión de maestros y control total de operaciones."
        />
        <PortalCard
          href="/driver/1" // Example driver ID
          icon={<ShieldCheck className="h-8 w-8 text-primary" />}
          title="Portal del Conductor"
          description="Acceso móvil para gestionar servicios asignados, capturar datos y reportar en ruta."
        />
         <PortalCard
          href="/washer/4" // Example washer ID
          icon={<Droplets className="h-8 w-8 text-primary" />}
          title="Portal de Lavador"
          description="Registra los lavados de vehículos, sube fotos del trabajo y añade observaciones."
        />
      </div>
    </main>
  );
}

interface PortalCardProps {
  href: string;
  icon: React.ReactNode;
  title: string;
  description: string;
}

function PortalCard({ href, icon, title, description }: PortalCardProps) {
  return (
    <Link href={href} className="group">
      <Card className="h-full transition-all duration-300 ease-in-out hover:border-primary hover:shadow-lg hover:shadow-primary/10 hover:-translate-y-2">
        <CardHeader className="p-6">
          <div className="flex items-start justify-between">
            <div>
              <div className="mb-4">{icon}</div>
              <CardTitle className="text-xl font-semibold mb-2">{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </div>
            <ArrowRight className="h-6 w-6 text-muted-foreground transition-transform duration-300 group-hover:translate-x-1 group-hover:text-primary" />
          </div>
        </CardHeader>
      </Card>
    </Link>
  );
}
