export type ServiceStatus = 'Pendiente' | 'En Progreso' | 'Completado' | 'Cancelado';

export interface Client {
  id: string;
  name: string;
  phone: string;
  email: string;
  company?: string;
}

export interface Driver {
  id: string;
  name: string;
  avatarUrl: string;
  phone: string;
}

export interface VehicleModel {
    id: string;
    make: string;
    model: string;
}

export interface Vehicle {
    id: string;
    model: VehicleModel;
    year: number;
    licensePlate: string;
    vin: string;
    color: string;
}

export interface ServiceType {
  id: string;
  name: string;
  price: number;
}

export interface Service {
  id: string;
  client: Client;
  driver: Driver;
  vehicle: Vehicle;
  serviceType: ServiceType;
  startTime: string; // ISO date string
  endTime?: string; // ISO date string
  status: ServiceStatus;
  origin: string;
  destination: string;
  driverNotes?: string;
  photos?: string[]; // URLs of uploaded photos
  clientSignature?: string; // URL or data URI of signature
  aiSummary?: string;
  anomaliesDetected?: boolean;
}
