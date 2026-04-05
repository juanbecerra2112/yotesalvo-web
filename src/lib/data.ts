import type { Service, Client, Driver, Vehicle, ServiceType, VehicleModel, VehicleManufacturer } from './types';

export const drivers: Driver[] = [
  { id: '1', name: 'Carlos', lastName1: 'Rojas', email: 'carlos.rojas@example.com', isActive: true, profilePictureUrl: 'https://picsum.photos/seed/101/100/100', phone: '+56987654321', collaboratorType: 'CONDUCTOR' },
  { id: '2', name: 'Luisa', lastName1: 'Martinez', email: 'luisa.martinez@example.com', isActive: true, profilePictureUrl: 'https://picsum.photos/seed/102/100/100', phone: '+56912345678', collaboratorType: 'CONDUCTOR' },
  { id: '3', name: 'Javier', lastName1: 'Núñez', email: 'javier.nunez@example.com', isActive: true, profilePictureUrl: 'https://picsum.photos/seed/103/100/100', phone: '+56955554444', collaboratorType: 'CONDUCTOR' },
  { id: '4', name: 'María', lastName1: 'González', email: 'maria.gonzalez@example.com', isActive: true, profilePictureUrl: 'https://picsum.photos/seed/104/100/100', phone: '+56922223333', collaboratorType: 'LAVADOR' },
];

export const clients: Client[] = [
  { id: '1', name: 'Ana Torres', phone: '+56911112222', email: 'ana.torres@example.com', company: 'TechCorp' },
  { id: '2', name: 'Pedro Morales', phone: '+56933334444', email: 'pedro.morales@example.com', company: 'InnovateInc' },
  { id: '3', name: 'Sofía Castro', phone: '+56966667777', email: 'sofia.castro@example.com', company: 'Global Solutions' },
];

export const vehicleManufacturers: VehicleManufacturer[] = [
    { id: '1', name: 'Toyota', countryOfOrigin: 'Japón' },
    { id: '2', name: 'Hyundai', countryOfOrigin: 'Corea del Sur' },
    { id: '3', name: 'Kia', countryOfOrigin: 'Corea del Sur' },
    { id: '4', name: 'Chevrolet', countryOfOrigin: 'EE.UU.' },
    { id: '5', name: 'Ford', countryOfOrigin: 'EE.UU.' },
    { id: '6', name: 'Nissan', countryOfOrigin: 'Japón' },
    { id: '7', name: 'Volkswagen', countryOfOrigin: 'Alemania' },
    { id: '8', name: 'BMW', countryOfOrigin: 'Alemania' },
    { id: '9', name: 'Abarth', countryOfOrigin: 'Italia' },
    { id: '10', name: 'Alfa Romeo', countryOfOrigin: 'Italia' },
  ];
  
  export const vehicleModels: VehicleModel[] = [
      { id: '1', name: 'Corolla', manufacturer: vehicleManufacturers[0] },
      { id: '2', name: 'Tucson', manufacturer: vehicleManufacturers[1] },
      { id: '3', name: 'Rio 4', manufacturer: vehicleManufacturers[2] },
      { id: '4', name: 'Onix', manufacturer: vehicleManufacturers[3] },
      { id: '5', name: 'F-150', manufacturer: vehicleManufacturers[4] },
      { id: '6', name: 'Versa', manufacturer: vehicleManufacturers[5] },
      { id: '7', name: 'Golf', manufacturer: vehicleManufacturers[6] },
      { id: '8', name: 'Serie 3', manufacturer: vehicleManufacturers[7] },
      // From user's file
      { id: '9', name: 'Punto Evo', manufacturer: vehicleManufacturers[8] },
      { id: '10', name: 'Punto', manufacturer: vehicleManufacturers[8] },
      { id: '11', name: 'Grande Punto', manufacturer: vehicleManufacturers[8] },
      { id: '12', name: '695', manufacturer: vehicleManufacturers[8] },
      { id: '13', name: '500c', manufacturer: vehicleManufacturers[8] },
      { id: '14', name: '500', manufacturer: vehicleManufacturers[8] },
      { id: '15', name: 'Sprint', manufacturer: vehicleManufacturers[9] },
      { id: '16', name: 'Spider', manufacturer: vehicleManufacturers[9] },
      { id: '17', name: 'Mito', manufacturer: vehicleManufacturers[9] },
      { id: '18', name: 'Gtv', manufacturer: vehicleManufacturers[9] },
      { id: '19', name: 'Gt', manufacturer: vehicleManufacturers[9] },
      { id: '20', name: 'Giulietta', manufacturer: vehicleManufacturers[9] },
      { id: '21', name: 'Crosswagon', manufacturer: vehicleManufacturers[9] },
      { id: '22', name: 'Brera', manufacturer: vehicleManufacturers[9] },
      { id: '23', name: '166', manufacturer: vehicleManufacturers[9] },
      { id: '24', name: '164', manufacturer: vehicleManufacturers[9] },
      { id: '25', name: '159', manufacturer: vehicleManufacturers[9] },
      { id: '26', name: '156', manufacturer: vehicleManufacturers[9] },
      { id: '27', name: '155', manufacturer: vehicleManufacturers[9] },
      { id: '28', name: '147', manufacturer: vehicleManufacturers[9] },
      { id: '29', name: '146', manufacturer: vehicleManufacturers[9] },
      { id: '30', name: '145', manufacturer: vehicleManufacturers[9] },
      { id: '31', name: '90', manufacturer: vehicleManufacturers[9] },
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
    { id: '4', name: 'LAVADO', basePrice: 15000, unit: 'UNIDAD', isActive: true },
];


export const services: Service[] = [
  {
    id: 'S001',
    client: clients[0],
    driver: drivers[0],
    vehicle: vehicles[0],
    serviceType: serviceTypes[0],
    startTime: '2024-04-01T19:34:00.000Z',
    endTime: '2024-04-01T20:34:00.000Z',
    status: 'FINALIZADO',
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
    startTime: '2024-04-01T21:34:00.000Z',
    status: 'EN CURSO',
    origin: 'Mall Plaza Vespucio, La Florida',
    destination: 'Aeropuerto SCL, Pudahuel',
  },
  {
    id: 'S003',
    client: clients[2],
    driver: drivers[2],
    vehicle: vehicles[2],
    serviceType: serviceTypes[0],
    startTime: '2024-04-02T01:34:00.000Z',
    status: 'ASIGNADO',
    origin: 'Clínica Alemana, Vitacura',
    destination: 'Av. Libertador Bernardo O\'Higgins 347, Santiago Centro',
  },
  {
    id: 'S004',
    client: clients[0],
    driver: drivers[0],
    vehicle: vehicles[2],
    serviceType: serviceTypes[2],
    startTime: '2024-04-02T03:34:00.000Z',
    status: 'POR ASIGNAR',
    origin: 'Viña del Mar',
    destination: 'Santiago Centro',
  },
   {
    id: 'S005',
    client: clients[1],
    driver: drivers[1],
    vehicle: vehicles[1],
    serviceType: serviceTypes[2],
    startTime: '2024-04-03T10:00:00.000Z',
    status: 'ANULADO',
    origin: 'Costanera Center',
    destination: 'Parque Arauco',
  },
  {
    id: 'S006',
    client: clients[0],
    driver: drivers[3], // Maria Gonzalez (LAVADOR)
    vehicle: vehicles[0],
    serviceType: serviceTypes[3], // LAVADO
    startTime: '2024-04-03T11:00:00.000Z',
    status: 'ASIGNADO',
    origin: 'Estacionamiento YOTESALVO',
    destination: 'Estacionamiento YOTESALVO',
  },
  {
    id: 'S007',
    client: clients[1],
    driver: drivers[3], // Maria Gonzalez (LAVADOR)
    vehicle: vehicles[1],
    serviceType: serviceTypes[3], // LAVADO
    startTime: '2024-04-03T14:00:00.000Z',
    status: 'ASIGNADO',
    origin: 'Estacionamiento YOTESALVO',
    destination: 'Estacionamiento YOTESALVO',
  },
];
