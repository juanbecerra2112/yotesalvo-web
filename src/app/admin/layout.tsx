
'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { signOut } from 'firebase/auth';
import { useUser, useAuth, useFirestore, useDoc, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';
import { cn } from '@/lib/utils';

import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  SidebarInset,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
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
  CreditCard,
  Upload,
  ChevronRight,
  Brain,
  Search,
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

// Estructura de navegación principal
const principalItems = [
    { href: '/admin', icon: BarChart, label: 'Dashboard' },
    { href: '/admin/monitor', icon: Tv, label: 'Monitor' },
    { href: '/tv-monitor?token=yotesalvo_monitor_2026', icon: Tv, label: 'Monitor TV', target: '_blank' },
    { href: '/admin/notificaciones', icon: Bell, label: 'Notificaciones' },
];

const menuGroups = [
    {
        title: "Centro de Operaciones",
        icon: Tv,
        items: [
            { href: '/admin/taxi-management', icon: CarTaxiFront, label: 'Centro de Control Taxis' },
            { href: '/admin/wash-monitor', icon: Droplet, label: 'Monitor de Lavados' },
            { href: '/admin/map', icon: Map, label: 'Mapa Colaboradores' },
        ]
    },
    {
        title: "Gestión de Servicios",
        icon: Wrench,
        items: [
            { href: '/admin/online-bookings', icon: ShoppingBag, label: 'Reservas Online' },
            { href: '/admin/services', icon: Wrench, label: 'Servicios' },
            { href: '/admin/internal-service', icon: Briefcase, label: 'Servicios Internos' },
            { href: '/admin/service-types', icon: Briefcase, label: 'Prestaciones' },
        ]
    },
    {
        title: "CRM & Comunicaciones",
        icon: MessageSquare,
        items: [
            { href: '/admin/chat', icon: MessageSquare, label: 'WhatsApp CRM' },
            { href: '/client-portal/auxilia/dashboard', icon: Shield, label: 'Portal Auxilia' },
            { href: '/admin/correo-auxilia', icon: Mail, label: 'Correo Auxilia' },
            { href: '/admin/ia-config', icon: Brain, label: 'Ejecutivo Virtual IA' },
        ]
    },
    {
        title: "Finanzas y Liquidaciones",
        icon: DollarSign,
        items: [
            { href: '/admin/pre-invoices', icon: FileText, label: 'PreFacturas' },
            { href: '/admin/cierre-produccion', icon: CreditCard, label: 'Liquidación Mensual' },
            { href: '/admin/expenses', icon: DollarSign, label: 'Rendición de Gastos' },
            { href: '/admin/taxi-production', icon: DollarSign, label: 'Producción Taxis' },
        ]
    },
    {
        title: "Directorio",
        icon: Users,
        items: [
            { href: '/admin/contacts', icon: Search, label: 'Directorio WhatsApp' },
            { href: '/admin/clients', icon: Users, label: 'Clientes' },
            { href: '/admin/vehicles', icon: Car, label: 'Vehículos' },
            { href: '/admin/drivers', icon: UserRound, label: 'Colaboradores' },
            { href: '/admin/companies', icon: Building, label: 'Empresa' },
        ]
    },
    {
        title: "Configuración del Sistema",
        icon: Cog,
        items: [
            { href: '/admin/carga-masiva', icon: Upload, label: 'Carga Masiva' },
            { href: '/admin/master-data', icon: Database, label: 'Datos Maestros' },
        ]
    }
];

function FullPageLoader() {
    return (
        <div className="flex min-h-screen w-full bg-background">
            <div className="w-[16rem] border-r p-4 space-y-4 hidden md:block bg-sidebar">
                <div className="p-2 space-y-1">
                  <Skeleton className="h-10 w-full" />
                </div>
                <div className="space-y-1 p-2">
                    {Array.from({ length: 15 }).map((_, i) => (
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

  // ARREGLO DE COORDINADORAS DE TAXI CON ACCESO PERMITIDO
  const coordinadorasTaxi = ["qTIQeKOi2VRF43A6tLCCOgRwZqW2", "4ZAUPI5obGerNmK0bqPAeq8BTSt1"];

  const adminRoleRef = useMemoFirebase(
    () => (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null,
    [firestore, user?.uid]
  );
  const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);
  
  const isCoordinator = coordinadorasTaxi.includes(user?.uid || '');
  const coordinatorAllowedPaths = [
    '/admin/internal-service',
    '/admin/taxi-production',
  ];

  // EXCEPCIÓN CRÍTICA: Permitir que los conductores accedan a la página del reporte para generarlo
  const isReportPath = pathname.includes('/report');

  const isCoordinatorOnAllowedPage = isCoordinator && coordinatorAllowedPaths.some(path => pathname.startsWith(path));

  const dynamicName = useMemo(() => {
    if (user?.displayName) return user.displayName.toUpperCase();
    if (user?.email) return user.email.split('@')[0].toUpperCase();
    return 'COORDINADOR';
  }, [user]);

  useEffect(() => {
    if (isUserLoading || isLoadingRole) return;

    if (!user) {
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
      return;
    }

    // Si no es admin, ni coordinadora en ruta permitida, NI es la ruta del reporte -> Expulsar
    if (!adminRole && !isCoordinatorOnAllowedPage && !isReportPath) {
      console.warn("Acceso admin denegado para:", user.email);
      router.replace('/');
      return;
    }
  }, [user, adminRole, isCoordinatorOnAllowedPage, isReportPath, isUserLoading, isLoadingRole, router, pathname]);

  if (isUserLoading || isLoadingRole) {
    return <FullPageLoader />;
  }

  // Permitir renderizar el contenido si es la ruta del reporte, incluso sin ser admin
  if (!adminRole && !isCoordinatorOnAllowedPage && !isReportPath) {
    return <FullPageLoader />;
  }

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader className="p-4 border-b">
          <div className="flex flex-col group-data-[state=collapsed]:hidden">
            <span className="text-sm font-semibold uppercase">{dynamicName}</span>
            <span className="text-xs text-muted-foreground lowercase">{user?.email}</span>
          </div>
        </SidebarHeader>
        <SidebarContent>
          {/* GRUPO PRINCIPAL */}
          <SidebarGroup>
            <SidebarGroupLabel>Principal</SidebarGroupLabel>
            <SidebarMenu>
                {principalItems.map((item) => (
                <SidebarMenuItem key={item.label}>
                    <SidebarMenuButton
                        asChild
                        isActive={pathname === item.href}
                        tooltip={item.label}
                    >
                        <Link href={item.href} target={item.target} rel={item.target === '_blank' ? 'noopener noreferrer' : undefined}>
                        <item.icon />
                        <span>{item.label}</span>
                        </Link>
                    </SidebarMenuButton>
                </SidebarMenuItem>
                ))}
            </SidebarMenu>
          </SidebarGroup>

          {/* GRUPOS DESPLEGABLES */}
          <SidebarGroup>
            <SidebarGroupLabel>Módulos Operativos</SidebarGroupLabel>
            <SidebarMenu>
                {menuGroups.map((group) => (
                    <Collapsible
                        key={group.title}
                        asChild
                        defaultOpen={group.items.some(item => pathname === item.href || pathname.startsWith(item.href + '/'))}
                        className="group/collapsible"
                    >
                        <SidebarMenuItem>
                            <CollapsibleTrigger asChild>
                                <SidebarMenuButton tooltip={group.title}>
                                    <group.icon />
                                    <span>{group.title}</span>
                                    <ChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                                </SidebarMenuButton>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                                <SidebarMenuSub>
                                    {group.items.map((item) => (
                                        <SidebarMenuSubItem key={item.label}>
                                            <SidebarMenuSubButton
                                                asChild
                                                isActive={pathname === item.href || pathname.startsWith(item.href + '/')}
                                            >
                                                <Link href={item.href}>
                                                    <item.icon className="opacity-70" />
                                                    <span>{item.label}</span>
                                                </Link>
                                            </SidebarMenuSubButton>
                                        </SidebarMenuSubItem>
                                    ))}
                                </SidebarMenuSub>
                            </CollapsibleContent>
                        </SidebarMenuItem>
                    </Collapsible>
                ))}
            </SidebarMenu>
          </SidebarGroup>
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

  const dynamicName = useMemo(() => {
    if (user?.displayName) return user.displayName.toUpperCase();
    if (user?.email) return user.email.split('@')[0].toUpperCase();
    return 'COORDINADOR';
  }, [user]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.replace('/login');
    } catch (error) {
      console.error("Error during sign out:", error);
      router.replace('/login');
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
            <p className="text-sm font-medium leading-none uppercase">{dynamicName}</p>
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
          < Cog className="mr-2 h-4 w-4" />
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
