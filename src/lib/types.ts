import type { Timestamp } from 'firebase/firestore';

export type ServiceStatus =
  | 'POR ASIGNAR'
  | 'ASIGNADO'
  | 'EN CURSO'
  | 'FINALIZADO'
  | 'FALLIDO'
  | 'ANULADO'
  | 'CERRADO'
  | 'SOLICITADO'
  | 'PENDIENTE REVISION'
  | 'SOLICITADU';

export interface Client {
  id: string;
  name: string;
  phone: string;
  email: string;
  company?: string;
  rut?: string;
}

export interface Driver {
  id: string;
  name: string;
  lastName1?: string;
  lastName2?: string;
  rut?: string;
  email: string;
  phone?: string;
  address?: string;
  hireDate?: string; // ISO String
  associatedVehicles?: string;
  isActive: boolean;
  profilePictureUrl?: string;
  idCardFrontUrl?: string;
  idCardBackUrl?: string;
  licenseFrontUrl?: string;
  licenseBackUrl?: string;
  collaboratorType?: 'CONDUCTOR' | 'LAVADOR' | 'ADMINISTRATIVO' | 'ADMINISTRADOR';
  idCardExpirationDate?: string; // ISO String
  licenseExpirationDate?: string; // ISO String
}

export interface VehicleManufacturer {
  id: string;
  name: string;
  countryOfOrigin: string;
}

export interface VehicleModel {
    id: string;
    name: string; // Formerly 'model'
    manufacturer: VehicleManufacturer; // Formerly 'make'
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
  description?: string;
  basePrice: number;
  defaultCollaboratorCost?: number;
  unit: string;
  isActive: boolean;
}

export interface Service {
  id: string;
  expedienteId?: string;
  prestacionIdentifier?: string;
  client: Client;
  driver: Driver;
  vehicle: Vehicle;
  serviceType: ServiceType;
  startTime: string; // ISO date string
  endTime?: string; // ISO date string
  actualStartTime?: string; // ISO date string
  actualEndTime?: string; // ISO date string
  kmsRecorridos?: number;
  status: ServiceStatus;
  origin: string;
  destination: string;
  totalPrice?: number;
  valorColaborador?: number;
  contract?: string;
  driverNotes?: string;
  photos?: string[]; // URLs of uploaded photos
  clientSignature?: string; // URL or data URI of signature
  aiSummary?: string;
  anomaliesDetected?: boolean;
  preInvoiceNumber?: string;
  invoiceNumber?: string;
  invoiceUrl?: string;
  isInvoiceGenerated?: boolean;
}

export interface Company {
  id: string;
  rut?: string;
  name: string;
  razonSocial?: string;
  direccion?: string;
  comuna?: string;
  ciudad?: string;
  giro?: string;
  correoElectronico?: string;
  nombreContacto?: string;
  rutContacto?: string;
  telefonoContacto?: string;
  correoElectronicoContacto?: string;
}

export interface ServiceLog {
  id: string;
  serviceId: string;
  userId: string;
  userName: string;
  userAvatar?: string | null;
  timestamp: Timestamp;
  eventType: string;
  description: string;
  attachments?: { url: string; name: string; type: string }[];
}

export interface ServiceComunaRate {
  id: string;
  serviceTypeId: string;
  comunaName: string;
  clientPrice: number;
  collaboratorCost?: number;
}
    

    