'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { signOut } from 'firebase/auth';
import { useUser, useAuth, useFirestore, useDoc, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';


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
  LayoutDashboard,
  Users,
  Car,
  Wrench,
  Cog,
  UserRound,
  Tv,
  Map,
  Bookmark,
  Briefcase,
  FileText,
  Send,
  Calendar,
  DollarSign,
  UserCircle,
  Building,
  Truck,
  Database,
  User,
  LogOut,
  Terminal,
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
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';


const navItems = [
    { href: '/admin', icon: LayoutDashboard, label: 'Panel de Control' },
    { href: '/admin/monitor', icon: Tv, label: 'Monitor' },
    { href: '/admin/map', icon: Map, label: 'Mapa Colaboradores' },
    { href: '/admin/services', icon: Wrench, label: 'Servicios' },
    { href: '#', icon: Bookmark, label: 'Servicios Reservados' },
    { href: '/admin/service-types', icon: Briefcase, label: 'Prestaciones' },
    { href: '/admin/pre-invoices', icon: FileText, label: 'PreFacturas' },
    { href: '#', icon: Send, label: 'Servicios Publicados' },
    { href: '#', icon: Calendar, label: 'Agendamiento' },
    { href: '/admin/expenses', icon: DollarSign, label: 'Rendición de Gastos' },
    { href: '/admin/clients', icon: Users, label: 'Clientes' },
    { href: '/admin/vehicles', icon: Car, label: 'Vehículos' },
    { href: '#', icon: UserCircle, label: 'Usuarios' },
    { href: '/admin/drivers', icon: UserRound, label: 'Colaboradores' },
    { href: '/admin/companies', icon: Building, label: 'Empresa' },
    { href: '#', icon: Truck, label: 'Proveedores' },
    { href: '/admin/master-data', icon: Database, label: 'Datos Maestros' },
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

function AdminDebugBanner() {
    const { user, isUserLoading } = useUser();
    const firestore = useFirestore();

    const adminRoleRef = useMemoFirebase(
        () => (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null,
        [firestore, user]
    );
    const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
    const isAdmin = !!adminRole;
    
    if (isUserLoading || isLoadingRole) {
        return (
            <Alert className="mb-4">
                <Terminal className="h-4 w-4" />
                <AlertTitle>Verificando permisos de administrador...</AlertTitle>
                <AlertDescription>
                    <Skeleton className="h-4 w-full" />
                </AlertDescription>
            </Alert>
        )
    }

    if (!isAdmin) {
        return (
            <Alert variant="destructive" className="mb-4">
                <Terminal className="h-4 w-4" />
                <AlertTitle>¡Permisos de Administrador no detectados!</AlertTitle>
                <AlertDescription>
                    <p>Tu cuenta no tiene los permisos necesarios para acceder a todas las funciones de administrador.</p>
                    <p className="mt-2 font-mono text-xs"><b>UID Actual:</b> {user?.uid || 'No autenticado'}</p>
                     <p className="mt-1 font-mono text-xs"><b>Email:</b> {user?.email || 'No autenticado'}</p>
                    <p className="mt-2 text-xs">
                        Contacta al soporte si crees que esto es un error.
                    </p>
                </AlertDescription>
            </Alert>
        )
    }

    return null; // Don't show anything if everything is fine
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

  const adminRoleRef = useMemoFirebase(
    () => (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null,
    [firestore, user]
  );
  const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
  const isAdmin = !!adminRole;

  useEffect(() => {
    if (isUserLoading || isLoadingRole) {
      return; // Wait for auth and role checks to complete
    }

    if (!user || user.isAnonymous) {
      router.push('/login');
      return;
    }

    // If auth/role checks are done and user is not an admin, redirect.
    if (!isAdmin) {
      router.push('/');
      return;
    }
  }, [user, isUserLoading, isAdmin, isLoadingRole, router]);

  // If the path is for a report, render a clean layout.
  if (pathname.includes('/report')) {
    return <main className="flex-1 bg-white">{children}</main>;
  }

  // Show loader while we verify access, or if the user is not an admin (before redirect)
  if (isUserLoading || isLoadingRole || !isAdmin) {
    return <FullPageLoader />;
  }

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader className="p-4 border-b">
          <div className="flex flex-col group-data-[state=collapsed]:hidden">
            <span className="text-sm font-semibold uppercase">{user.displayName || user.email}</span>
            <span className="text-xs text-muted-foreground lowercase">{user.email}</span>
          </div>
        </SidebarHeader>
        <SidebarContent>
          <SidebarMenu>
            {navItems.map((item) => (
              <SidebarMenuItem key={item.label}>
                  <SidebarMenuButton
                    asChild
                    isActive={pathname.startsWith(item.href) && item.href !== '/admin' || pathname === '/admin' && item.href === '/admin'}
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
                src="https://firebasestorage.googleapis.com/v0/b/studio-4369444708-bebcc.firebasestorage.app/o/LOGO%20YOTESALVO%20bLANCO.png?alt=media&token=e0779ece-4338-4159-802b-94e9e4a7334d"
                alt="YOTESALVO.CL Logo"
                width={150}
                height={40}
                priority
            />
          </Link>
          <div className="flex-1">
            {/* Can add breadcrumbs or page title here */}
          </div>
          <UserMenu />
        </header>
        <main className="flex-1 p-4 sm:p-6">
            <AdminDebugBanner />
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
    await signOut(auth);
    router.push('/login');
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
        <DropdownMenuItem asChild>
          <Link href={user ? `/washer/${user.uid}` : '/login'}>
            <UserRound className="mr-2 h-4 w-4" />
            <span>Portal Lavador</span>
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
