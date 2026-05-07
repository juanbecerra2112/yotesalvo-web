'use client';

import React, { useMemo } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, orderBy, limit, doc, updateDoc } from 'firebase/firestore';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Bell, MessageSquare, Clock, ArrowRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { useRouter } from 'next/navigation';
import type { DriverNotification } from '@/lib/types';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';

export default function DriverNotificationCenter() {
  const { user } = useUser();
  const firestore = useFirestore();
  const router = useRouter();

  const notificationsQuery = useMemoFirebase(() => {
    if (!firestore || !user?.uid) return null;
    return query(
      collection(firestore, 'driver_notifications'),
      where('driverId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
  }, [firestore, user?.uid]);

  const { data: notifications, isLoading } = useCollection<DriverNotification>(notificationsQuery);

  const unreadCount = useMemo(() => 
    notifications?.filter(n => !n.isRead).length || 0
  , [notifications]);

  const handleNotificationClick = async (notif: DriverNotification) => {
    if (!firestore) return;

    // Marcar como leída
    if (!notif.isRead) {
      const notifRef = doc(firestore, 'driver_notifications', notif.id);
      updateDoc(notifRef, { isRead: true }).catch(err => console.error("Error marking as read:", err));
    }

    // Navegar si hay un serviceId
    if (notif.serviceId) {
      router.push(`/driver/${user?.uid}/service/${notif.serviceId}`);
    }
  };

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-10 w-10 text-primary-foreground hover:bg-white/20">
          <Bell className="h-6 w-6" />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground ring-2 ring-primary animate-in zoom-in">
              {unreadCount}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full sm:max-w-md p-0 flex flex-col">
        <SheetHeader className="p-6 border-b">
          <SheetTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-primary" />
            Centro de Notificaciones
          </SheetTitle>
        </SheetHeader>
        
        <ScrollArea className="flex-1">
          <div className="flex flex-col divide-y">
            {isLoading ? (
              <div className="p-6 space-y-4">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            ) : notifications && notifications.length > 0 ? (
              notifications.map((notif) => (
                <div
                  key={notif.id}
                  onClick={() => handleNotificationClick(notif)}
                  className={cn(
                    "p-6 cursor-pointer transition-colors hover:bg-muted/50 relative group",
                    !notif.isRead && "bg-primary/5 dark:bg-primary/10"
                  )}
                >
                  {!notif.isRead && (
                    <div className="absolute left-2 top-1/2 -translate-y-1/2 w-1 h-8 bg-primary rounded-full" />
                  )}
                  
                  <div className="flex justify-between items-start mb-1">
                    <h4 className={cn("text-sm font-bold", !notif.isRead ? "text-primary" : "text-foreground")}>
                      {notif.title}
                    </h4>
                    <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {notif.createdAt ? format(notif.createdAt.toDate(), 'HH:mm', { locale: es }) : ''}
                    </span>
                  </div>
                  
                  <p className="text-xs text-muted-foreground line-clamp-2 mb-3">
                    {notif.body}
                  </p>
                  
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] text-muted-foreground">
                       {notif.createdAt ? format(notif.createdAt.toDate(), "d 'de' MMM", { locale: es }) : ''}
                    </span>
                    {notif.serviceId && (
                      <span className="text-[10px] font-semibold text-primary flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        Ver servicio <ArrowRight className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground h-full">
                <MessageSquare className="h-12 w-12 mb-4 opacity-20" />
                <p className="text-sm font-medium">No tienes notificaciones nuevas</p>
                <p className="text-xs">Te avisaremos cuando haya actualizaciones en tus servicios.</p>
              </div>
            )}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
