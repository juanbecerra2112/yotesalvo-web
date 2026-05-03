'use client';

import React from 'react';
import { useUser, useFirestore, useDoc, useMemoFirebase } from '@/firebase';
import { doc } from 'firebase/firestore';
import WhatsAppBubble from './ui/WhatsAppBubble';

/**
 * Componente guardián que renderiza la burbuja de WhatsApp solo para administradores.
 */
export default function AdminWhatsAppIntegration() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();

  // Obtenemos la referencia al rol del usuario
  const adminRoleRef = useMemoFirebase(
    () => (firestore && user?.uid) ? doc(firestore, 'roles_admin', user.uid) : null,
    [firestore, user?.uid]
  );
  
  // Consultamos si el documento existe en la colección roles_admin
  const { data: adminRole, isLoading: isLoadingRole } = useDoc(adminRoleRef);

  // Mientras se carga la sesión o se verifica el rol, no renderizamos nada
  if (isUserLoading || isLoadingRole) {
    return null;
  }

  // Si no hay usuario autenticado o no es administrador, no se muestra el componente
  if (!user || !adminRole) {
    return null;
  }

  // Renderizado final de la burbuja para administradores autenticados
  return <WhatsAppBubble />;
}