
'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { signOut } from 'firebase/auth';
import { useUser, useAuth, useFirestore, useDoc, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';
import { cn } from '@/lib/utils';

import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarInset,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import {
  Users,
  Car,
  Wrench,
  Cog,
  User,
  UserRound,
  Tv,
  Map,
  Briefcase,
  FileText,
  DollarSign,
  Building,
  Database,
  LogOut,
  ShoppingBag,
  Droplet,
  CarTaxiFront,
  Shield,
  BarChart,
  Mail,
  Bell,
  MessageSquare,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBar } from '@/components/ui/status-bar';
import NotificationButton from '@/components/ui/NotificationButton';

const navItems = [
    { href: '/admin', icon: BarChart, label: 'Dashboard' },
    { href: '/client-portal/auxilia/dashboard', icon: Shield, label: 'Portal Auxilia' },
    { href: '/admin/monitor', icon: Tv, label: 'Monitor' },
    { href: '/admin/wash-monitor', icon: Droplet, label: 'Monitor de Lavados' },
    { href: '/admin/taxi-management', icon: CarTaxiFront, label: 'Centro de Control Taxis' },
    { href: '/admin/online-bookings', icon: ShoppingBag, label: 'Reservas Online' },
    { href: '/admin/correo-auxilia', icon: Mail, label: 'Correo Auxilia' },
    { href: '/admin/internal-service', icon: Briefcase, label: 'Servicios Internos' },
    { href: '/admin/map', icon: Map, label: 'Mapa Colaboradores' },
    { href: '/admin/services', icon: Wrench, label: 'Servicios' },
    { href: '/admin/service-types', icon: Briefcase, label: 'Prestaciones' },
    { href: '/admin/pre-invoices', icon: FileText, label: 'PreFacturas' },
    { href: '/admin/expenses', icon: DollarSign, label: 'Rendición de Gastos' },
    { href: '/admin/taxi-production', icon: DollarSign, label: 'Producción Taxis' },
    { href: '/admin/clients', icon: Users, label: 'Clientes' },
    { href: '/admin/vehicles', icon: Car, label: 'Vehículos' },
    { href: '/admin/drivers', icon: UserRound, label: 'Colaboradores' },
    { href: '/admin/companies', icon: Building, label: 'Empresa' },
    { href: '/admin/master-data', icon: Database, label: 'Datos Maestros' },
    // AQUI ESTÁ EL CAMBIO 👇
    { href: '/admin/chat', icon: MessageSquare, label: 'WhatsApp CRM' },
    { href: '/admin/notificaciones', icon: Bell, label: 'Notificaciones' },
];

function FullPageLoader() {
    return (
        <div className="flex min-h-screen w-full bg-background">
            <div className="w-[16rem] border-r p-4 space-y-4 hidden md:block bg-sidebar">
                <div className="p-2 space-y-1">
                  <Skeleton className="h-10 w-full" />
                </div>
                <div className="space-y-1 p-2">
                    {Array.from({ length: navItems.length }).map((_, i) => (
                      <Skeleton key={i} className="h-8 w-full" />
                    ))}
                </div>
            </div>
            <div className="flex-1 flex flex-col">
              <header className="flex h-14 items-center gap-4 border-b bg-primary px-6">
                <Skeleton className="h-7 w-7 rounded-md" />
                <Skeleton className="h-6 w-32 hidden lg:block" />
                <div className="flex-1" />
                <Skeleton className="h-9 w-9 rounded-full" />
              </header>
              <main className="flex-1 p-4 sm:p-6">
                  <Skeleton className="h-full w-full" />
              </main>
            </div>
        </div>
    );
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();

  const COORDINATOR_UID = 'qTIQeKOi2VRF43A6tLCCOgRwZqW2';

  // Special case for report URLs which shouldn't have the admin layout or guards.
  // Any authenticated user should be able to see the report generation page.
  if (pathname.includes('/report')) {
    return <main className="flex-1 bg-white">{children}</main>;
  }

  // If not a report page, proceed with role verification.
  const adminRoleRef = useMemoFirebase(
    () => (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null,
    [firestore, user]
  );
  const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
  
  const isCoordinator = user?.uid === COORDINATOR_UID;
  const coordinatorAllowedPaths = [
    '/admin/internal-service',
    '/admin/taxi-production',
  ];
  const isCoordinatorOnAllowedPage = isCoordinator && coordinatorAllowedPaths.some(path => pathname.startsWith(path));

  // This effect handles redirection after all loading is complete.
  useEffect(() => {
    if (isUserLoading || isLoadingRole) {
      return;
    }

    if (!user) {
      router.push('/login');
      return;
    }

    // Allow access if user is an admin OR if they are the coordinator visiting an allowed page.
    if (!adminRole && !isCoordinatorOnAllowedPage) {
      router.push('/');
      return;
    }
  }, [user, adminRole, isCoordinatorOnAllowedPage, isUserLoading, isLoadingRole, router]);


  // This is the render guard.
  if (isUserLoading || isLoadingRole || (!adminRole && !isCoordinatorOnAllowedPage)) {
    return <FullPageLoader />;
  }

  // If it's the coordinator on an allowed page (and not an admin), render a simpler layout.
  if (isCoordinatorOnAllowedPage && !adminRole) {
    return (
        <div className="min-h-screen w-full bg-background font-sans antialiased">
            <div className="container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
                {children}
            </div>
        </div>
    );
  }

  // If user is an admin, render the full admin layout.
  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader className="p-4 border-b">
          <div className="flex flex-col group-data-[state=collapsed]:hidden">
            <span className="text-sm font-semibold uppercase">{user?.displayName || user?.email}</span>
            <span className="text-xs text-muted-foreground lowercase">{user?.email}</span>
          </div>
        </SidebarHeader>
        <SidebarContent>
          <SidebarMenu>
            {navItems.map((item) => (
              <SidebarMenuItem key={item.label}>
                  <SidebarMenuButton
                    asChild
                    isActive={pathname.startsWith(item.href) && (item.href === '/admin' ? pathname === '/admin' : true)}
                    tooltip={item.label}
                  >
                    <Link href={item.href}>
                      <item.icon />
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <header className="flex h-14 items-center gap-4 border-b bg-primary text-primary-foreground px-6">
          <SidebarTrigger />
           <Link href="/admin" className="hidden lg:block">
            <Image
                src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/LOGO%20YOTESALVO%20bLANCO.png?alt=media&token=e0779ece-4338-4159-802b-94e-e4a7334d"
                alt="YOTESALVO.CL Logo"
                width={150}
                height={40}
                priority
            />
          </Link>
          <div className="flex-1" />
          <StatusBar />
          {user && <NotificationButton userId={user.uid} collectionName="roles_admin" />}
          <UserMenu />
        </header>
        <main className="flex-1 p-4 sm:p-6 overflow-y-auto">
            {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}

function UserMenu() {
  const auth = useAuth();
  const router = useRouter();
  const { user } = useUser();

  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.push('/login');
    } catch (error) {
      console.error("Error during sign out:", error);
      // Even if there's an error, try to push to login as a fallback.
      router.push('/login');
    }
  };
  
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full h-9 w-9 hover:bg-white/20"
        >
          <User className="h-5 w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" align="end" forceMount>
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1">
            <p className="text-sm font-medium leading-none uppercase">{user?.displayName || user?.email}</p>
            <p className="text-xs leading-none text-muted-foreground lowercase">
              {user?.email}
            </p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={user ? `/driver/${user.uid}` : '/login'}>
            <Car className="mr-2 h-4 w-4" />
            <span>Portal Conductor</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem>
          <Cog className="mr-2 h-4 w-4" />
          <span>Configuración</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={handleLogout}>
          <LogOut className="mr-2 h-4 w-4" />
          <span>Salir</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}