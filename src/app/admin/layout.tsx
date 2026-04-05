'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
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

const navItems = [
    { href: '/admin', icon: LayoutDashboard, label: 'Panel de Control' },
    { href: '/admin/monitor', icon: Tv, label: 'Monitor' },
    { href: '#', icon: Map, label: 'Mapa Colaboradores' },
    { href: '/admin/services', icon: Wrench, label: 'Servicios' },
    { href: '#', icon: Bookmark, label: 'Servicios Reservados' },
    { href: '/admin/service-types', icon: Briefcase, label: 'Prestaciones' },
    { href: '/admin/pre-invoices', icon: FileText, label: 'PreFacturas' },
    { href: '#', icon: Send, label: 'Servicios Publicados' },
    { href: '#', icon: Calendar, label: 'Agendamiento' },
    { href: '#', icon: DollarSign, label: 'Costos' },
    { href: '/admin/clients', icon: Users, label: 'Clientes' },
    { href: '/admin/vehicles', icon: Car, label: 'Vehículos' },
    { href: '#', icon: UserCircle, label: 'Usuarios' },
    { href: '/admin/drivers', icon: UserRound, label: 'Colaboradores' },
    { href: '/admin/companies', icon: Building, label: 'Empresa' },
    { href: '#', icon: Truck, label: 'Proveedores' },
    { href: '/admin/master-data', icon: Database, label: 'Datos Maestros' },
];

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader className="p-4 border-b">
          <div className="flex flex-col group-data-[state=collapsed]:hidden">
            <span className="text-sm font-semibold">JUAN BECERRA DIAZ</span>
            <span className="text-xs text-muted-foreground">j.becerra@yotesalvo.cl</span>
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
           <Link href="/admin" className="hidden lg:block text-primary-foreground">
            <span className="text-xl font-bold tracking-tight">YOTESALVO.CL</span>
          </Link>
          <div className="flex-1">
            {/* Can add breadcrumbs or page title here */}
          </div>
          <UserMenu />
        </header>
        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}

function UserMenu() {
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
            <p className="text-sm font-medium leading-none">Juan Becerra Diaz</p>
            <p className="text-xs leading-none text-muted-foreground">
              j.becerra@yotesalvo.cl
            </p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem>
          <Cog className="mr-2 h-4 w-4" />
          <span>Configuración</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/">
            <span>Salir</span>
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
