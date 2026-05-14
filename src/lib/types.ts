import type { Timestamp, GeoPoint } from 'firebase/firestore';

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
  | 'PENDIENTE REVISION TAXI'
  | 'SOLICITADU';

export type MovilStatus = 'PENDIENTE' | 'ACEPTADO' | 'RECHAZADO';

export interface Client {
  id: string;
  name: string;
  phone: string;
  email: string;
  company?: string;
  rut?: string;
}

export interface NotificationPreferences {
    whatsapp: boolean;
    email: boolean;
}

export interface NotificationSettings {
    whatsappPrincipal: string;
    emailOperativo: string;
    contactosCopia: { type: 'email' | 'whatsapp'; value: string }[];
    preferencias: Record<string, NotificationPreferences>;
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
  notificationSettings?: NotificationSettings;
}

export interface VehicleManufacturer {
  id: string;
  name: string;
  countryOfOrigin: string;
}

export interface VehicleModel {
    id: string;
    name: string;
    manufacturerId: string;
}

export interface Vehicle {
    id: string;
    modelId: string;
    year: number;
    plateNumber: string;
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

export interface DamageLogEntry {
    part: string;
    type: string;
    photoUrl?: string;
    timestamp: string; // ISO string
}

export interface ServiceFormEntry {
    id: string;
    driverNotes?: string;
    photos?: string[];
    odometerStart?: number;
    odometerStartPhotoUrl?: string;
    fuelLevel?: string;
    odometerEnd?: number;
    odometerEndPhotoUrl?: string;
    clientNameAtService?: string;
    clientRutAtService?: string;
    clientEmailAtService?: string;
    signatureUri?: string;
    submissionDateTime?: any;
    conformityAccepted?: boolean | null;
    nonConformityReason?: string;
    nonConformityPhotos?: string[];
    damageLog?: DamageLogEntry[];
    startLocation?: GeoPoint;
    endLocation?: GeoPoint;
    conformityStatus?: 'conforme' | 'observaciones';
    conformityNotes?: string;
}


export interface Service {
  id: string;
  expedienteId?: string;
  clientInternalId?: string;
  prestacionIdentifier?: string;
  
  // IDs
  clientId: string;
  driverId: string;
  vehicleId: string;
  serviceTypeId: string;
  coordinatorUid?: string; // UID of the coordinator who assigned the taxi
  assignedMovilId?: string; // ID of the taxi_movil assigned

  // Denormalized fields
  clientName?: string;
  clientPhone?: string;
  clientEmail?: string;
  companyName?: string;
  driverName?: string;
  vehiclePlateNumber?: string;
  vehicleManufacturerName?: string;
  vehicleModelName?: string;
  serviceTypeName?: string;
  
  // Relational objects - for admin panel or where deep data is needed
  // These are optional because client-facing components should rely on denormalized fields
  client?: Client;
  driver?: Driver;
  vehicle?: Vehicle & { model: VehicleModel & { manufacturer: VehicleManufacturer }};
  serviceType?: ServiceType;
  formEntry?: ServiceFormEntry;
  
  // Other fields
  scheduledStartTime: string; // ISO date string
  endTime?: string; // ISO date string
  actualStartTime?: string; // ISO date string
  actualEndTime?: string; // ISO date string
  kmsRecorridos?: number;
  status: ServiceStatus;
  movilStatus?: MovilStatus;
  origin: string;
  destination: string;
  totalPrice?: number;
  valorColaborador?: number;
  contract?: string;
  notes?: string;
  flightNumber?: string;
  photos?: string[]; // URLs of uploaded photos
  clientSignature?: string; // URL or data URI of signature
  aiSummary?: string;
  anomaliesDetected?: boolean;
  preInvoiceNumber?: string;
  invoiceNumber?: string;
  invoiceUrl?: string;
  isInvoiceGenerated?: boolean;
  reportUrl?: string;
  createdAt?: string;
  updatedAt?: string;
  serviceFormEntryId?: string;
  taxiInvoiceNumber?: string;
  taxiInvoiceUrl?: string;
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
  lastCounterDate?: string;
  dailyCount?: number;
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
  location?: string;
}

export interface ServiceComunaRate {
  id: string;
  serviceTypeId: string;
  comunaName: string;
  clientPrice: number;
  collaboratorCost?: number;
}

export interface DriverLocation {
  id: string;
  location: GeoPoint;
  timestamp: Timestamp;
  isActive: boolean;
}

export interface Expense {
  id: string;
  serviceId: string;
  driverId: string;
  driverName?: string; 
  serviceIdentifier?: string;
  amount: number;
  expenseType: 'ESTACIONAMIENTO' | 'TAXI' | 'COMBUSTIBLE' | 'PEAJE' | 'OTRO';
  description?: string;
  receiptUrls: string[];
  status: 'PENDIENTE' | 'PAGADO';
  createdAt: string; // ISO String
  paidAt?: string; // ISO String
}

export interface Notification {
  id: string;
  serviceId: string;
  clientId: string;
  type: 'ServiceReport' | 'DriverAssigned' | 'ServiceReminder' | 'DriverAssignedWhatsApp' | 'ServiceStartedWhatsApp';
  message: string;
  sentDateTime: Timestamp;
  isSent: boolean;
  recipientEmail?: string;
  recipientPhone?: string;
  serviceFormUrl?: string;
}

export interface DriverNotification {
  id: string;
  driverId: string;
  title: string;
  body: string;
  createdAt: Timestamp;
  isRead: boolean;
  serviceId?: string;
}

export interface TaxiMovil {
    id: string;
    nombreMovil: string;
    pinAcceso: string;
    coordinatorUid: string;
    activo: boolean;
    marca: string;
    modelo: string;
    patente: string;
    nombreConductor: string;
    rutConductor: string;
    profilePictureUrl?: string;
    idCardFrontUrl?: string;
    idCardBackUrl?: string;
    licenseFrontUrl?: string;
    licenseBackUrl?: string;
}
