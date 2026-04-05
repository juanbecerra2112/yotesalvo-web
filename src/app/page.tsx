import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Users, ShieldCheck, ArrowRight, Droplets } from 'lucide-react';
import Logo from '@/components/logo';

export default function Home() {
  return (
    <main className="flex flex-col items-center justify-center min-h-screen p-4 bg-background">
      <div className="text-center mb-12">
        <div className="flex justify-center items-center gap-4 mb-4">
          <Logo className="h-12 w-12 text-primary" />
          <h1 className="text-5xl font-bold tracking-tight text-foreground">
            Ruta Segura
          </h1>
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
