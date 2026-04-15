'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { DamageLogEntry } from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './card';
import { AlertTriangle } from 'lucide-react';
import Image from 'next/image';

interface VehicleDamageMapProps {
  damagedParts: string[];
  onPartClick: (part: { id: string, name: string }) => void;
  damageLog?: DamageLogEntry[];
}

// Simplified paths for a top-down view of a car
const carParts = [
  { id: 'front-bumper', name: 'Parachoque Delantero', d: 'M15,5 L85,5 L80,15 L20,15 Z' },
  { id: 'hood', name: 'Capó', d: 'M20,15 L80,15 L75,30 L25,30 Z' },
  { id: 'windshield', name: 'Parabrisas', d: 'M25,30 L75,30 L70,40 L30,40 Z' },
  { id: 'roof', name: 'Techo', d: 'M30,40 L70,40 L70,70 L30,70 Z' },
  { id: 'rear-windshield', name: 'Luneta Trasera', d: 'M30,70 L70,70 L75,80 L25,80 Z' },
  { id: 'trunk', name: 'Maletero', d: 'M25,80 L75,80 L80,90 L20,90 Z' },
  { id: 'rear-bumper', name: 'Parachoque Trasero', d: 'M20,90 L80,90 L85,100 L15,100 Z' },
  { id: 'door-front-left', name: 'Puerta Delantera Izquierda', d: 'M15,30 L25,30 L30,40 L30,55 L15,55 Z' },
  { id: 'door-rear-left', name: 'Puerta Trasera Izquierda', d: 'M15,55 L30,55 L30,70 L25,80 L15,80 Z' },
  { id: 'door-front-right', name: 'Puerta Delantera Derecha', d: 'M85,30 L75,30 L70,40 L70,55 L85,55 Z' },
  { id: 'door-rear-right', name: 'Puerta Trasera Derecha', d: 'M85,55 L70,55 L70,70 L75,80 L85,80 Z' },
  { id: 'fender-front-left', name: 'Tapabarro Delantero Izquierdo', d: 'M15,15 L20,15 L25,30 L15,30 Z' },
  { id: 'fender-rear-left', name: 'Tapabarro Trasero Izquierdo', d: 'M15,80 L25,80 L20,90 L15,90 Z' },
  { id: 'fender-front-right', name: 'Tapabarro Delantero Derecho', d: 'M85,15 L80,15 L75,30 L85,30 Z' },
  { id: 'fender-rear-right', name: 'Tapabarro Trasero Derecho', d: 'M85,80 L75,80 L80,90 L85,90 Z' },
];

export default function VehicleDamageMap({ damagedParts, onPartClick, damageLog }: VehicleDamageMapProps) {
  return (
    <div className="space-y-4">
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-primary" />Peritaje de Daños</CardTitle>
                <CardDescription>Toca sobre una parte del vehículo para registrar un nuevo daño.</CardDescription>
            </CardHeader>
            <CardContent>
                 <svg viewBox="0 0 100 110" className="w-full max-w-xs mx-auto">
                    {carParts.map((part) => {
                        const isDamaged = damagedParts.includes(part.id);
                        return (
                            <path
                                key={part.id}
                                d={part.d}
                                className={cn(
                                    'stroke-muted-foreground fill-muted/30 stroke-1 transition-all cursor-pointer hover:fill-primary/20 hover:stroke-primary',
                                    isDamaged && 'fill-destructive/40 stroke-destructive'
                                )}
                                onClick={() => onPartClick(part)}
                            />
                        );
                    })}
                </svg>
            </CardContent>
        </Card>

        {damageLog && damageLog.length > 0 && (
            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Daños Registrados</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    {damageLog.map((log, index) => {
                        const partName = carParts.find(p => p.id === log.part)?.name || log.part;
                        return (
                            <div key={index} className="flex gap-4 border-b pb-4 last:border-b-0 last:pb-0">
                                <Image src={log.photoUrl} alt={`Daño en ${partName}`} width={100} height={100} className="rounded-md object-cover aspect-square border" />
                                <div className="space-y-1">
                                    <p className="font-semibold">{partName}</p>
                                    <p className="text-sm text-destructive">{log.type}</p>
                                    <p className="text-xs text-muted-foreground">{new Date(log.timestamp).toLocaleString('es-CL')}</p>
                                </div>
                            </div>
                        )
                    })}
                </CardContent>
            </Card>
        )}
    </div>
  );
}
