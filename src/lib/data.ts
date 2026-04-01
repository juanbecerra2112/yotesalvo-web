import type { Service, Client, Driver, Vehicle, ServiceType, VehicleModel } from './types';

export const drivers: Driver[] = [
  { id: '1', name: 'Carlos Rojas', avatarUrl: 'https://picsum.photos/seed/101/100/100', phone: '+56987654321' },
  { id: '2', name: 'Luisa Martinez', avatarUrl: 'https://picsum.photos/seed/102/100/100', phone: '+56912345678' },
  { id: '3', name: 'Javier Núñez', avatarUrl: 'https://picsum.photos/seed/103/100/100', phone: '+56955554444' },
];

export const clients: Client[] = [
  { id: '1', name: 'Ana Torres', phone: '+56911112222', email: 'ana.torres@example.com', company: 'TechCorp' },
  { id: '2', name: 'Pedro Morales', phone: '+56933334444', email: 'pedro.morales@example.com', company: 'InnovateInc' },
  { id: '3', name: 'Sofía Castro', phone: '+56966667777', email: 'sofia.castro@example.com', company: 'Global Solutions' },
];

export const vehicleModels: VehicleModel[] = [
    { id: '1', make: 'Toyota', model: 'Corolla' },
    { id: '2', make: 'Hyundai', model: 'Tucson' },
    { id: '3', make: 'Kia', model: 'Rio 4' },
    { id: '4', make: 'Chevrolet', model: 'Onix' },
];

export const vehicles: Vehicle[] = [
  { id: '1', model: vehicleModels[0], year: 2022, licensePlate: 'ABCD12', vin: 'VIN1234567890', color: 'Gris' },
  { id: '2', model: vehicleModels[1], year: 2023, licensePlate: 'EFGH34', vin: 'VIN0987654321', color: 'Azul' },
  { id: '3', model: vehicleModels[2], year: 2021, licensePlate: 'IJKL56', vin: 'VIN1122334455', color: 'Rojo' },
];

export const serviceTypes: ServiceType[] = [
    { id: '1', name: 'Conductor de Reemplazo', price: 25000 },
    { id: '2', name: 'Custodia Vehicular (Urbano)', price: 40000 },
    { id: '3', name: 'Custodia Vehicular (Interurbano)', price: 75000 },
];


export const services: Service[] = [
  {
    id: 'S001',
    client: clients[0],
    driver: drivers[0],
    vehicle: vehicles[0],
    serviceType: serviceTypes[0],
    startTime: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    endTime: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(),
    status: 'Completado',
    origin: 'Av. Providencia 123, Santiago',
    destination: 'Calle Falsa 456, Las Condes',
    driverNotes: 'Cliente muy amable, el vehículo se entregó en perfectas condiciones. Tráfico normal para la hora.',
    aiSummary: 'Servicio completado exitosamente. Cliente conforme y vehículo entregado sin incidentes.',
    anomaliesDetected: false,
    photos: ['https://picsum.photos/seed/301/800/600'],
  },
  {
    id: 'S002',
    client: clients[1],
    driver: drivers[1],
    vehicle: vehicles[1],
    serviceType: serviceTypes[1],
    startTime: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(),
    status: 'En Progreso',
    origin: 'Mall Plaza Vespucio, La Florida',
    destination: 'Aeropuerto SCL, Pudahuel',
  },
  {
    id: 'S003',
    client: clients[2],
    driver: drivers[2],
    vehicle: vehicles[2],
    serviceType: serviceTypes[0],
    startTime: new Date(Date.now() + 1 * 60 * 60 * 1000).toISOString(),
    status: 'Pendiente',
    origin: 'Clínica Alemana, Vitacura',
    destination: 'Av. Libertador Bernardo O\'Higgins 347, Santiago Centro',
  },
  {
    id: 'S004',
    client: clients[0],
    driver: drivers[0],
    vehicle: vehicles[2],
    serviceType: serviceTypes[2],
    startTime: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
    status: 'Pendiente',
    origin: 'Viña del Mar',
    destination: 'Santiago Centro',
  },
];
