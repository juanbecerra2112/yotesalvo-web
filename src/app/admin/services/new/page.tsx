'use client';

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import Link from 'next/link'
import { ChevronLeft, PlusCircle, Trash2, Loader2, Sparkles, Plane, AlertTriangle, Mail, Car, Droplet, Save, AlertOctagon, MapPin, Clock } from 'lucide-react'
import { useFirestore, useCollection, useMemoFirebase, useUser, useStorage } from "@/firebase";
import { collection, doc, query, where, getDocs, getDoc, writeBatch, addDoc, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { useEffect, useState, useMemo, useCallback } from "react";
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import type { Company, ServiceType, VehicleManufacturer, ServiceStatus, Driver, VehicleModel } from "@/lib/types";
import { Combobox } from "@/components/ui/combobox";
import { useToast } from "@/hooks/use-toast";
import { useRouter } from "next/navigation";
import { PlacesAutocomplete } from "@/components/ui/places-autocomplete";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ImageUpload } from "@/components/ui/image-upload";
import { extractServiceFromImage } from "@/ai/flows/extract-service-from-image-flow";
import { extractServiceFromText } from "@/ai/flows/extract-service-from-text-flow";
import { Checkbox } from "@/components/ui/checkbox"
import { resizeImage } from "@/lib/image-utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { handoffState } from "@/lib/handoff";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { generateExpedienteId } from "@/lib/firestore-utils";
import { useJsApiLoader } from '@react-google-maps/api';
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";

const CONVENIO_PLANTS = [
    { name: 'TÜV RHEINLAND - QUILICURA', address: 'Av. Cañaveral 500, Quilicura', coords: { lat: -33.3533, lng: -70.7225 } },
    { name: 'TÜV RHEINLAND - LA PINTANA', address: 'Av. Gabriela 03470, La Pintana', coords: { lat: -33.5855, lng: -70.6108 } },
    { name: 'TÜV RHEINLAND - SAN JOAQUIN', address: 'Av. Salesianos 143, San Joaquín', coords: { lat: -33.4862, lng: -70.6305 } },
    { name: 'TÜV RHEINLAND - HUECHURABA', address: 'Av. Sta. Clara 523, Huechuraba', coords: { lat: -33.3768, lng: -70.6659 } },
    { name: 'TÜV RHEINLAND - LA FLORIDA', address: 'Av. Vicuña Mackenna 7955, La Florida', coords: { lat: -33.5358, lng: -70.5898 } },
    { name: 'TÜV RHEINLAND - RECOLETA', address: 'Av. Einstein 1010, Recoleta', coords: { lat: -33.3986, lng: -70.6385 } },
    { name: 'TÜV RHEINLAND - PUDAHUEL', address: 'Av. Américo Vespucio 1393, Pudahuel', coords: { lat: -33.4475, lng: -70.7412 } },
    { name: 'SAN DÁMASO - MAIPU', address: 'Cmo. a Melipilla 17600, Maipú', coords: { lat: -33.5245, lng: -70.7937 } },
    { name: 'UVT - LA REINA', address: 'Av. Alcalde Fernando Castillo Velasco 8712, La Reina', coords: { lat: -33.4478, lng: -70.5408 } },
    { name: 'UVT - LA FLORIDA', address: 'Av. La Florida 11573, La Florida', coords: { lat: -33.5658, lng: -70.5794 } },
    { name: 'UVT - MAIPU', address: 'Caletera, Av. Américo Vespucio 2562, Maipú', coords: { lat: -33.5042, lng: -70.7601 } }
];

const serviceStatuses: ServiceStatus[] = ['POR ASIGNAR', 'ASIGNADO', 'EN CURSO', 'FINALIZADO', 'FALLIDO', 'ANULADO', 'CERRADO', 'PENDIENTE REVISION', 'PENDIENTE REVISION TAXI'];

const defaultPrestacion = {
    prestacionIdentifier: '',
    serviceTypeId: '',
    status: 'POR ASIGNAR' as ServiceStatus,
    driverId: '',
    flightNumber: '',
    scheduledDate: undefined as Date | undefined,
    scheduledTime: '',
    valor: '',
    valorColaborador: '',
    origin: '',
    originRef: '',
    destination: '',
    destinationRef: '',
    notes: '',
    terminal: 'Nacional',
    addWash: false,
    isWashLinked: false,
    internalLinkId: '',
};

const MAP_LIBRARIES: ("places" | "drawing" | "geometry" | "localContext" | "visualization")[] = ['places', 'geometry'];

// Helper to get coordinates for fallback logic
async function getCoordinates(address: string): Promise<{ lat: number; lng: number } | null> {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey) return null;
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}, Chile&key=${apiKey}`;
    try {
        const response = await fetch(url);
        const data = await response.json();
        if (data.status === 'OK' && data.results[0]) {
            return data.results[0].geometry.location;
        }
        return null;
    } catch (error) {
        console.error("Geocoding error:", error);
        return null;
    }
}

function CreateManufacturerDialog({ isOpen, setIsOpen, onSuccess }: { isOpen: boolean, setIsOpen: (open: boolean) => void, onSuccess: (newId: string) => void }) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const handleCreate = async () => {
    if (!name.trim() || !firestore) return;
    setIsCreating(true);
    try {
      const upperCaseName = name.trim().toUpperCase();
      const q = query(collection(firestore, 'vehicleManufacturers'), where("name", "==", upperCaseName));
      const querySnapshot = await getDocs(q);
      if (!querySnapshot.empty) {
        toast({ variant: 'destructive', title: 'Error', description: 'Ya existe una marca con este nombre.' });
        setIsCreating(false);
        return;
      }
      
      const newDocRef = await addDoc(collection(firestore, 'vehicleManufacturers'), {
        name: upperCaseName,
        countryOfOrigin: 'DESCONOCIDO'
      });
      toast({ title: 'Marca Creada', description: `La marca "${upperCaseName}" ha sido creada.` });
      onSuccess(newDocRef.id);
      setIsOpen(false);
      setName('');
    } catch (error) {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo crear la marca.' });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Crear Nueva Marca</DialogTitle>
        </DialogHeader>
        <div className="py-4 space-y-2">
          <Label htmlFor="new-manufacturer-name">Nombre de la Marca</Label>
          <Input id="new-manufacturer-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
          <Button onClick={handleCreate} disabled={isCreating || !name.trim()}>
            {isCreating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Crear'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateModelDialog({ isOpen, setIsOpen, onSuccess, manufacturerId, manufacturerName }: { isOpen: boolean, setIsOpen: (open: boolean) => void, onSuccess: (newId: string) => void, manufacturerId: string, manufacturerName: string }) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const handleCreate = async () => {
    if (!name.trim() || !firestore || !manufacturerId) return;
    setIsCreating(true);
    try {
      const upperCaseName = name.trim().toUpperCase();
      const q = query(collection(firestore, 'vehicleModels'), where("name", "==", upperCaseName), where("manufacturerId", "==", manufacturerId));
      const querySnapshot = await getDocs(q);
      if (!querySnapshot.empty) {
        toast({ variant: 'destructive', title: 'Error', description: 'Ya existe un modelo con este nombre para esta marca.' });
        setIsCreating(false);
        return;
      }

      const newDocRef = await addDoc(collection(firestore, 'vehicleModels'), {
        name: upperCaseName,
        manufacturerId: manufacturerId,
        type: 'DESCONOCIDO',
        year: new Date().getFullYear(),
      });
      toast({ title: 'Modelo Creado', description: `El modelo "${upperCaseName}" ha sido creado para ${manufacturerName}.` });
      onSuccess(newDocRef.id);
      setIsOpen(false);
      setName('');
    } catch (error) {
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo crear the modelo.' });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Crear Nuevo Modelo</DialogTitle>
          <DialogDescription>Para la marca: {manufacturerName}</DialogDescription>
        </DialogHeader>
        <div className="py-4 space-y-2">
          <Label htmlFor="new-model-name">Nombre del Modelo</Label>
          <Input id="new-model-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
          <Button onClick={handleCreate} disabled={isCreating || !name.trim()}>
            {isCreating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Crear'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface PrtSuggestion {
    name: string;
    address: string;
    distance: string;
    duration: string;
    isApproximate?: boolean;
}

export default function NewServicePage() {
    const firestore = useFirestore();
    const storage = useStorage();
    const { user } = useUser();
    const { toast } = useToast();
    const router = useRouter();

    const [mode, setMode] = useState<'ai' | 'manual'>('ai');
    const [billingPeriod, setBillingPeriod] = useState('');
    const [isClient, setIsClient] = useState(false);
    
    // AI Mode State
    const [aiImageFile, setAiImageFile] = useState<File | null>(null);
    const [aiImagePreview, setAiImagePreview] = useState<string | null>(null);
    const [isAnalyzing, setIsAnalyzing] = useState(false);
    const [pendingEmailText, setPendingEmailText] = useState<string | null>(null);

    // Dialog State
    const [isCreateManufacturerOpen, setIsCreateManufacturerOpen] = useState(false);
    const [isCreateModelOpen, setIsCreateModelOpen] = useState(false);
    
    // Suggestion State (Array of Top 2)
    const [prtSuggestions, setPrtSuggestions] = useState<Record<number, PrtSuggestion[]>>({});
    const [isSuggesting, setIsSuggesting] = useState<Record<number, boolean>>({});
    
    const { isLoaded } = useJsApiLoader({
        id: 'google-maps-script',
        googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
        libraries: MAP_LIBRARIES,
    });

    // React Hook Form setup
    const { register, control, handleSubmit, watch, setValue, getValues, formState: { errors, isSubmitting }, reset } = useForm({
        defaultValues: {
            status: 'POR ASIGNAR' as ServiceStatus,
            companyId: '',
            contract: '',
            clientInternalId: '',
            observations: '',
            clientRut: '',
            clientName: '',
            clientLastName1: '',
            clientLastName2: '',
            clientEmail: '',
            clientPhoneCode: '+56',
            clientPhoneNumber: '',
            vehiclePlate: '',
            vehicleColor: '',
            vehicleManufacturerId: '',
            vehicleModelId: '',
            prestaciones: [defaultPrestacion]
        }
    });

    const { fields, append, remove, replace } = useFieldArray({
        control,
        name: "prestaciones"
    });
    
    const selectedManufacturerId = watch('vehicleManufacturerId');
    const watchedPrestaciones = watch('prestaciones');

    // Firestore data fetching
    const companiesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'companies') : null, [firestore]);
    const { data: companies } = useCollection<Company>(companiesQuery);

    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const manufacturersQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleManufacturers') : null, [firestore]);
    const { data: manufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
    
    const modelsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleModels') : null, [firestore]);
    const { data: models } = useCollection<VehicleModel>(modelsQuery);
    
    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const { data: drivers } = useCollection<Driver>(driversQuery);

    const manufacturerOptions = useMemo(() => {
        if (!manufacturers) return [];
        return [...manufacturers].sort((a,b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base'})).map(m => ({ value: m.id, label: m.name }));
    }, [manufacturers]);

    const filteredModels = useMemo(() => {
        if (!models || !selectedManufacturerId) return [];
        return [...models].filter(model => model.manufacturerId === selectedManufacturerId).sort((a,b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' }));
    }, [models, selectedManufacturerId]);

    const modelOptions = useMemo(() => {
        if (!filteredModels) return [];
        return filteredModels.map(m => ({ value: m.id, label: m.name }));
    }, [filteredModels]);

    const selectedManufacturer = useMemo(() => {
        if (!manufacturers || !selectedManufacturerId) return null;
        return manufacturers.find(m => m.id === selectedManufacturerId);
    }, [manufacturers, selectedManufacturerId]);

    const driverOptions = useMemo(() => {
        if (!drivers) return [];
        return [...drivers].filter(d => d.isActive).sort((a,b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' })).map(d => ({ value: d.id, label: `${d.name} ${d.lastName1 || ''}`.trim() }));
    }, [drivers]);
    
    const handleAirportAutofill = (index: number) => {
        const serviceTypeId = getValues(`prestaciones.${index}.serviceTypeId`);
        const serviceType = serviceTypes?.find(st => st.id === serviceTypeId);
        const serviceName = (serviceType?.name || '').toUpperCase();
        const terminal = getValues(`prestaciones.${index}.terminal`);
        const terminalText = terminal === 'Internacional' ? 'Terminal Internacional (T2)' : 'Terminal Nacional (T1)';
        
        if (serviceName.includes('AEROPUERTO')) {
            if (serviceName.includes('IDA')) {
                setValue(`prestaciones.${index}.destination`, `Aeropuerto SCL, Pudahuel - ${terminalText}`);
            } else if (serviceName.includes('VUELTA')) {
                setValue(`prestaciones.${index}.origin`, `Aeropuerto SCL, Pudahuel - ${terminalText}`);
            }
        }
    };

    /**
     * Sincronización de fecha y hora para lavados vinculados
     */
    const syncLinkedWash = (index: number, key: 'scheduledDate' | 'scheduledTime', value: any) => {
        const master = getValues(`prestaciones.${index}`);
        if (!master.addWash || !master.internalLinkId) return;

        const allPrestaciones = getValues('prestaciones');
        const washIndex = allPrestaciones.findIndex(p => p.isWashLinked && p.internalLinkId === master.internalLinkId);
        
        if (washIndex !== -1) {
            setValue(`prestaciones.${washIndex}.${key}`, value);
        }
    };
    
    /**
     * Misión 1: Sugerencia de PRT con Fallback Matemático
     */
    const handleSuggestPrtByRoute = useCallback(async (index: number) => {
        if (!window.google || !isLoaded) return;

        const prestacion = getValues(`prestaciones.${index}`);
        const serviceTypeId = prestacion.serviceTypeId;
        const isRTService = serviceTypes?.find(st => st.id === serviceTypeId)?.name?.toUpperCase().includes('REVISION TECNICA');

        if (!isRTService || !prestacion.origin) return;

        setIsSuggesting(prev => ({ ...prev, [index]: true }));
        setPrtSuggestions(prev => ({ ...prev, [index]: [] }));

        const performFallbackSuggestion = async () => {
            const originCoords = await getCoordinates(prestacion.origin);
            if (!originCoords) {
                setIsSuggesting(prev => ({ ...prev, [index]: false }));
                return;
            }

            const originPoint = new google.maps.LatLng(originCoords.lat, originCoords.lng);
            
            const results = CONVENIO_PLANTS.map(plant => {
                const plantPoint = new google.maps.LatLng(plant.coords.lat, plant.coords.lng);
                const distanceInMeters = google.maps.geometry.spherical.computeDistanceBetween(originPoint, plantPoint);
                return {
                    ...plant,
                    distanceVal: distanceInMeters,
                    distance: `${(distanceInMeters / 1000).toFixed(1)} km`,
                    duration: 'Estimando...',
                    isApproximate: true
                };
            });

            const top2 = results.sort((a, b) => a.distanceVal - b.distanceVal).slice(0, 2);
            setPrtSuggestions(prev => ({ ...prev, [index]: top2 }));
            setIsSuggesting(prev => ({ ...prev, [index]: false }));
        };

        try {
            const service = new google.maps.DistanceMatrixService();
            service.getDistanceMatrix({
                origins: [prestacion.origin],
                destinations: CONVENIO_PLANTS.map(p => p.address),
                travelMode: google.maps.TravelMode.DRIVING,
                unitSystem: google.maps.UnitSystem.METRIC,
            }, (response, status) => {
                if (status === 'OK' && response && response.rows[0]?.elements[0].status !== 'ZERO_RESULTS') {
                    const results = response.rows[0].elements;
                    const mappedResults = results.map((element, idx) => ({
                        ...CONVENIO_PLANTS[idx],
                        distanceVal: element.distance?.value || Infinity,
                        distance: element.distance?.text || 'N/A',
                        duration: element.duration?.text || 'N/A'
                    }));

                    const top2 = mappedResults
                        .sort((a, b) => a.distanceVal - b.distanceVal)
                        .slice(0, 2);

                    setPrtSuggestions(prev => ({ ...prev, [index]: top2 }));
                    setIsSuggesting(prev => ({ ...prev, [index]: false }));
                } else {
                    performFallbackSuggestion();
                }
            });
        } catch (error) {
            performFallbackSuggestion();
        }
    }, [getValues, serviceTypes, isLoaded]);

    useEffect(() => {
        setIsClient(true);
        if (firestore) {
            const now = new Date();
            const period = format(now, "MMMM 'yotesalvo' yyyy", { locale: es });
            setBillingPeriod(period.charAt(0).toUpperCase() + period.slice(1));
        }

        if (handoffState.emailText) {
            setPendingEmailText(handoffState.emailText);
            handoffState.emailText = null;
            setMode('manual');
            toast({ title: "Contenido de Correo Detectado", description: "Inicia el análisis de IA para extraer los datos automáticamente." });
        }
    }, [firestore, toast]);

    const populateFormWithAI = useCallback((data: any) => {
        reset(); 
        if (data.clientName) {
            const nameParts = data.clientName.split(' ');
            setValue('clientName', nameParts.shift() || '');
            const lastNameParts = nameParts.join(' ').split(' ');
            setValue('clientLastName1', lastNameParts.shift() || '');
            setValue('clientLastName2', lastNameParts.join(' '));
        }
        if (data.clientEmail) setValue('clientEmail', (data.clientEmail || '').toLowerCase());
        if (data.clientPhoneNumber) setValue('clientPhoneNumber', data.clientPhoneNumber);
        if (data.vehiclePlate) {
            setValue('vehiclePlate', (data.vehiclePlate || '').toUpperCase());
            handlePlateBlur();
        }
        if (data.generalNotes) setValue('observations', (data.generalNotes || '').toUpperCase());

        if (data.companyId) {
             setValue('companyId', data.companyId);
        } else if (data.companyName && companies) {
            const foundCompany = companies.find(c => (c.name || '').toLowerCase() === (data.companyName || '').toLowerCase());
            if (foundCompany) setValue('companyId', foundCompany.id);
        }
        
        if (data.prestaciones && data.prestaciones.length > 0) {
            const newPrestaciones = data.prestaciones.map((p: any) => {
                const foundServiceType = serviceTypes?.find(st => (st.name || '').toLowerCase() === (p.serviceTypeName || '').toLowerCase());
                let scheduledDate: Date | undefined = undefined;
                if (p.scheduledDate) {
                    try { scheduledDate = parseISO(p.scheduledDate); } catch {}
                }

                return {
                    ...defaultPrestacion,
                    serviceTypeId: foundServiceType?.id || '',
                    scheduledDate: scheduledDate,
                    scheduledTime: p.scheduledTime || '',
                    origin: (p.origin || '').toUpperCase(),
                    destination: (p.destination || '').toUpperCase(),
                    notes: (p.notes || '').toUpperCase(),
                    valor: foundServiceType?.basePrice?.toString() || '0', 
                    valorColaborador: foundServiceType?.defaultCollaboratorCost?.toString() || '0',
                };
            });
            replace(newPrestaciones);
        } else {
            replace([defaultPrestacion]);
        }
    }, [reset, setValue, companies, serviceTypes, replace]);

    const handleAnalyzeWithAI = async () => {
        if (!aiImageFile && !pendingEmailText) {
            toast({ variant: 'destructive', title: "Error", description: "Por favor, selecciona una imagen o carga un correo para analizar." });
            return;
        }
        
        setIsAnalyzing(true);
        try {
            const aiInput = {
                serviceTypes: serviceTypes?.map(st => ({ id: st.id, name: st.name || '' })) || [],
                companies: companies?.map(c => ({ id: c.id, name: c.name || '' })) || [],
            };

            let result;
            if (pendingEmailText) {
                result = await extractServiceFromText({ ...aiInput, emailText: pendingEmailText });
                setPendingEmailText(null);
            } else if (aiImageFile) {
                const resizedFile = await resizeImage(aiImageFile);
                const reader = new FileReader();
                const photoDataUri = await new Promise<string>((res) => {
                    reader.onload = () => res(reader.result as string);
                    reader.readAsDataURL(resizedFile);
                });
                result = await extractServiceFromImage({ ...aiInput, photoDataUri });
            }

            if (result) {
                populateFormWithAI(result);
                toast({ title: "Análisis Completo", description: "Formulario rellenado exitosamente." });
            }
        } catch (error: any) {
            toast({ variant: "destructive", title: "Error de IA", description: error.message });
        } finally {
            setIsAnalyzing(false);
        }
    };

    /**
     * Misión: Autocompletado Mágico de Vehículos
     */
    const handlePlateBlur = async () => {
        const plateRaw = getValues('vehiclePlate');
        if (!firestore || !plateRaw) return;
        
        const formattedPlate = plateRaw.trim().toUpperCase();
        const vehicleDocRef = doc(firestore, 'vehicles', formattedPlate);
        
        try {
            const vehicleSnap = await getDoc(vehicleDocRef);
            if (vehicleSnap.exists()) {
                const vehicleData = vehicleSnap.data();
                
                // Autocompletar Color
                if (vehicleData.color) {
                    setValue('vehicleColor', vehicleData.color.toUpperCase());
                }
                
                // Autocompletar Marca y Modelo
                const modelId = vehicleData.modelId;
                if (modelId && models) {
                    const model = models.find(m => m.id === modelId);
                    if (model) {
                        setValue('vehicleManufacturerId', model.manufacturerId || '');
                        // Pequeño delay para permitir que el select de marca actualice la lista de modelos
                        setTimeout(() => setValue('vehicleModelId', modelId), 100);
                    }
                }
                
                toast({ title: "Vehículo Encontrado", description: "Datos autocompletados desde el catálogo maestro." });
            }
        } catch (error) {
            console.error("Error autocompletando vehículo:", error);
        }
    };

    const onSubmit = async (data: any) => {
        if (!firestore || !user || !storage) return;
        const companyId = data.companyId;
        const companyName = companies?.find(c => c.id === companyId)?.name || '';
        if (!companyId || !companyName) {
            toast({ variant: "destructive", title: "Empresa Requerida", description: "Debes seleccionar una empresa." });
            return;
        }

        try {
            const newExpedienteId = await generateExpedienteId(firestore, companyId, companyName);
            const clientFullName = `${data.clientName} ${data.clientLastName1} ${data.clientLastName2}`.trim().toUpperCase();
            const fullPhoneNumber = `${data.clientPhoneCode || ''} ${data.clientPhoneNumber || ''}`.trim();
            
            let clientId = '';
            if (data.clientRut) {
                const q = query(collection(firestore, 'clients'), where("rut", "==", data.clientRut.toUpperCase()));
                const snap = await getDocs(q);
                if (!snap.empty) clientId = snap.docs[0].id;
            }
            
            const batch = writeBatch(firestore);
            if (clientId) {
                batch.update(doc(firestore, 'clients', clientId), { name: clientFullName, email: data.clientEmail.toLowerCase(), phone: fullPhoneNumber, company: companyName });
            } else {
                const newClientRef = doc(collection(firestore, 'clients'));
                clientId = newClientRef.id;
                batch.set(newClientRef, { id: clientId, name: clientFullName, rut: data.clientRut.toUpperCase(), email: data.clientEmail.toLowerCase(), phone: fullPhoneNumber, company: companyName });
            }
    
            // Lógica de Vehículo usando Patente como ID
            let vehicleId = (data.vehiclePlate || '').trim().toUpperCase();
            if (vehicleId) {
                const vRef = doc(firestore, 'vehicles', vehicleId);
                const vSnap = await getDoc(vRef);
                if (vSnap.exists()) {
                    batch.update(vRef, { color: data.vehicleColor.toUpperCase(), modelId: data.vehicleModelId });
                } else {
                    batch.set(vRef, { plateNumber: vehicleId, color: data.vehicleColor.toUpperCase(), modelId: data.vehicleModelId, vin: '', currentMileage: 0, isActive: true });
                }
            }
    
            for (const prestacion of data.prestaciones) {
                if (!prestacion.serviceTypeId) continue;
                const newServiceRef = doc(collection(firestore, 'services'));
                let startISO = new Date().toISOString();
                if (prestacion.scheduledDate) {
                    const fd = new Date(prestacion.scheduledDate);
                    const [h, m] = (prestacion.scheduledTime || '00:00').split(':');
                    fd.setHours(parseInt(h), parseInt(m));
                    startISO = fd.toISOString();
                }
                const sType = serviceTypes?.find(st => st.id === prestacion.serviceTypeId);
                const manu = manufacturers?.find(m => m.id === data.vehicleManufacturerId);
                const model = models?.find(m => m.id === data.vehicleModelId);
                const driver = drivers?.find(d => d.id === prestacion.driverId);

                batch.set(newServiceRef, {
                    expedienteId: newExpedienteId, clientInternalId: data.clientInternalId.toUpperCase(),
                    clientId, driverId: prestacion.driverId || user.uid, vehicleId,
                    scheduledStartTime: startISO,
                    flightNumber: prestacion.flightNumber || null, contract: data.contract.toUpperCase(),
                    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
                    clientName: clientFullName, clientPhone: fullPhoneNumber, clientEmail: data.clientEmail.toLowerCase(),
                    companyName, driverName: driver ? `${driver.name} ${driver.lastName1 || ''}`.trim() : user.displayName || user.email,
                    vehiclePlateNumber: vehicleId, vehicleManufacturerName: manu?.name || '', vehicleModelName: model?.name || '',
                    id: newServiceRef.id, 
                    prestacionIdentifier: prestacion.prestacionIdentifier.toUpperCase(),
                    serviceTypeId: prestacion.serviceTypeId, 
                    status: prestacion.status || 'POR ASIGNAR', 
                    origin: `${prestacion.origin} ${prestacion.originRef || ''}`.trim().toUpperCase(),
                    destination: `${prestacion.destination} ${prestacion.destinationRef || ''}`.trim().toUpperCase(),
                    totalPrice: parseFloat(prestacion.valor || '0'), valorColaborador: parseFloat(prestacion.valorColaborador || '0'),
                    notes: [data.observations, prestacion.notes].filter(Boolean).join(' | ').toUpperCase(),
                    serviceTypeName: sType?.name || '',
                });
                
                batch.set(doc(collection(firestore, 'services', newServiceRef.id, 'logs')), {
                    serviceId: newServiceRef.id, userId: user.uid, userName: user.displayName || user.email,
                    timestamp: serverTimestamp(), eventType: 'CREACION', description: "Prestación creada."
                });
            }
            await batch.commit();
            toast({ title: "Expediente Creado", description: `ID: ${newExpedienteId}` });
            router.push('/admin/monitor');
        } catch (error: any) {
            toast({ variant: "destructive", title: "Error", description: error.message });
        }
    };
    
    if (!isLoaded) return <div className="p-8"><Skeleton className="h-64 w-full" /></div>;

    return (
        <>
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
            <header className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    <Button asChild variant="outline" size="icon"><Link href="/admin/monitor"><ChevronLeft /></Link></Button>
                    <h1 className="text-xl font-semibold md:text-2xl">Agregar Servicio</h1>
                </div>
                <Button type="submit" disabled={isSubmitting}>{isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" /> }Guardar Expediente</Button>
            </header>

            <Tabs value={mode} onValueChange={(v) => setMode(v as 'ai' | 'manual')} className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="ai">Crear con IA</TabsTrigger>
                    <TabsTrigger value="manual">Crear Manualmente</TabsTrigger>
                </TabsList>
                <TabsContent value="ai" className="py-6">
                    <Card>
                        <CardHeader><CardTitle>Análisis con IA</CardTitle></CardHeader>
                        <CardContent className="space-y-4">
                            {pendingEmailText ? (
                                <Alert className="bg-blue-50 border-blue-200">
                                    <Mail className="h-4 w-4 text-blue-600" />
                                    <AlertTitle>Correo Pendiente</AlertTitle>
                                    <AlertDescription>Hay un texto de correo listo para analizar. Esto es más preciso que usar una imagen.</AlertDescription>
                                </Alert>
                            ) : (
                                <ImageUpload onFileChange={setAiImageFile} preview={aiImagePreview} setPreview={setAiImagePreview} setFile={setAiImageFile} />
                            )}
                            <Button type="button" className="w-full" onClick={handleAnalyzeWithAI} disabled={isAnalyzing || (!aiImageFile && !pendingEmailText)}>
                                {isAnalyzing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                                {isAnalyzing ? 'Analizando...' : 'Iniciar Análisis de IA'}
                            </Button>
                        </CardContent>
                    </Card>
                </TabsContent>
                <TabsContent value="manual" className="space-y-6 py-6">
                    {pendingEmailText && (
                        <Alert variant="destructive" className="bg-orange-50 border-orange-200">
                            <AlertTriangle className="h-4 w-4 text-orange-600" />
                            <AlertTitle>Correo sin analizar</AlertTitle>
                            <AlertDescription>Tienes un correo pendiente en la pestaña "Crear con IA". Úsalo para ahorrar tiempo.</AlertDescription>
                        </Alert>
                    )}
                    <Card>
                        <CardHeader><CardTitle>Datos del Servicio</CardTitle></CardHeader>
                        <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="space-y-2"><Label>Estado General</Label><Controller name="status" control={control} render={({ field }) => <Select onValueChange={field.onChange} defaultValue={field.value}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{serviceStatuses.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select>} /></div>
                            <div className="space-y-2"><Label>Periodo de facturación</Label><Input value={isClient ? billingPeriod : '...'} readOnly /></div>
                            <div className="space-y-2"><Label>Empresa</Label><Controller name="companyId" control={control} render={({ field }) => <Select onValueChange={field.onChange} value={field.value}><SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger><SelectContent>{companies?.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>} /></div>
                            <div className="space-y-2"><Label>Contrato</Label><Input {...register('contract')} /></div>
                            <div className="space-y-2"><Label>ID Interno Cliente</Label><Input {...register('clientInternalId')} /></div>
                            <div className="space-y-2 col-span-full"><Label>Observaciones Generales</Label><Textarea {...register('observations')} /></div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader><CardTitle>Cliente</CardTitle></CardHeader>
                        <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="space-y-2"><Label>RUT</Label><Input {...register('clientRut')} /></div>
                            <div className="space-y-2"><Label>Nombres</Label><Input {...register('clientName')} /></div>
                            <div className="space-y-2"><Label>Primer Apellido</Label><Input {...register('clientLastName1')} /></div>
                            <div className="space-y-2"><Label>Segundo Apellido</Label><Input {...register('clientLastName2')} /></div>
                            <div className="space-y-2"><Label>Email</Label><Input type="email" {...register('clientEmail')} className="normal-case"/></div>
                            <div className="space-y-2 lg:col-span-2"><Label>Teléfono</Label><div className="flex gap-2"><Input {...register('clientPhoneCode')} className="w-20" /><Input type="tel" {...register('clientPhoneNumber')} className="flex-1" /></div></div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader><CardTitle>Vehículo</CardTitle></CardHeader>
                        <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="space-y-2"><Label>Patente</Label><Input {...register('vehiclePlate')} onBlur={handlePlateBlur} /></div>
                            <div className="space-y-2"><Label>Color</Label><Input {...register('vehicleColor')} /></div>
                            <div className="space-y-2"><Label>Marca</Label><div className="flex gap-2"><Controller name="vehicleManufacturerId" control={control} render={({ field }) => <Combobox options={manufacturerOptions} value={field.value} onChange={val => { field.onChange(val); setValue('vehicleModelId', ''); }} placeholder="Marca..." />} /><Button type="button" variant="outline" size="icon" onClick={() => setIsCreateManufacturerOpen(true)}><PlusCircle className="h-4 w-4" /></Button></div></div>
                            <div className="space-y-2"><Label>Modelo</Label><div className="flex gap-2"><Controller name="vehicleModelId" control={control} render={({ field }) => <Combobox options={modelOptions} value={field.value} onChange={field.onChange} placeholder="Modelo..." disabled={!selectedManufacturerId} />} /><Button type="button" variant="outline" size="icon" onClick={() => setIsCreateModelOpen(true)} disabled={!selectedManufacturerId}><PlusCircle className="h-4 w-4" /></Button></div></div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between"><CardTitle>Prestaciones</CardTitle><Button type="button" variant="outline" size="sm" onClick={() => append(defaultPrestacion)}><PlusCircle className="mr-2 h-4 w-4" />Añadir</Button></CardHeader>
                        <CardContent className="space-y-4">
                            {fields.map((field, i) => (
                                <div key={field.id} className="p-4 border rounded-lg space-y-4 relative bg-muted/20">
                                    {(i > 0 && !(field as any).isWashLinked) && <Button type="button" variant="ghost" size="icon" className="absolute top-2 right-2 text-destructive" onClick={() => remove(i)}><Trash2 className="h-4 w-4" /></Button>}
                                    
                                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                                        <div className="space-y-2"><Label>ID Prestación</Label><Input {...register(`prestaciones.${i}.prestacionIdentifier`)} disabled={(field as any).isWashLinked} /></div>
                                        <div className="space-y-2"><Label>Prestación</Label><Controller name={`prestaciones.${i}.serviceTypeId`} control={control} render={({ field: selectField }) => <Select onValueChange={v => { selectField.onChange(v); const st = serviceTypes?.find(x => x.id === v); if(st){ setValue(`prestaciones.${i}.valor`, String(st.basePrice)); setValue(`prestaciones.${i}.valorColaborador`, String(st.defaultCollaboratorCost)); handleAirportAutofill(i); } }} value={selectField.value} disabled={(field as any).isWashLinked}><SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger><SelectContent>{serviceTypes?.map(st => <SelectItem key={st.id} value={st.id}>{st.name}</SelectItem>)}</SelectContent></Select>} /></div>
                                        <div className="space-y-2"><Label>Fecha Pactada</Label><Controller name={`prestaciones.${i}.scheduledDate`} control={control} render={({ field: dateField }) => <Input type="date" value={dateField.value ? format(dateField.value, 'yyyy-MM-dd') : ''} onChange={e => { const date = e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined; dateField.onChange(date); syncLinkedWash(i, 'scheduledDate', date); }} disabled={(field as any).isWashLinked} />} /></div>
                                        <div className="space-y-2"><Label>Hora Pactada</Label><Input type="time" {...register(`prestaciones.${i}.scheduledTime`)} onChange={e => { const val = e.target.value; setValue(`prestaciones.${i}.scheduledTime`, val); syncLinkedWash(i, 'scheduledTime', val); }} disabled={(field as any).isWashLinked} /></div>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="space-y-2"><Label>Estado Individual</Label><Controller name={`prestaciones.${i}.status`} control={control} render={({ field: statusField }) => <Select onValueChange={statusField.onChange} value={statusField.value}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{serviceStatuses.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select>} /></div>
                                        <div className="space-y-2"><Label>Asignar Conductor</Label><Controller name={`prestaciones.${i}.driverId`} control={control} render={({ field: driverField }) => <Combobox options={driverOptions} value={driverField.value} onChange={driverField.onChange} placeholder="-- Por Asignar --" />} /></div>
                                    </div>

                                    {serviceTypes?.find(st => st.id === watchedPrestaciones[i]?.serviceTypeId)?.name?.toUpperCase().includes('AEROPUERTO') && (
                                        <div className="p-4 border rounded-md bg-sky-50 dark:bg-sky-950/20 space-y-4">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-2 text-sky-700 dark:text-sky-300">
                                                    <Plane className="h-4 w-4" />
                                                    <span className="font-semibold text-sm">Opciones de Aeropuerto</span>
                                                </div>
                                                {serviceTypes?.find(st => st.id === watchedPrestaciones[i]?.serviceTypeId)?.name?.toUpperCase().includes('VUELTA') && (
                                                    <div className="flex items-center gap-2 bg-blue-100 dark:bg-blue-900/40 px-3 py-1.5 rounded-full border border-blue-200 shadow-sm">
                                                        <Checkbox 
                                                            id={`add-wash-${i}`} 
                                                            checked={watchedPrestaciones[i]?.addWash} 
                                                            onCheckedChange={(checked) => {
                                                                const isChecked = !!checked;
                                                                setValue(`prestaciones.${i}.addWash`, isChecked);
                                                                
                                                                const washServiceType = serviceTypes?.find(st => st.name?.toUpperCase() === 'LAVADO');
                                                                
                                                                if (isChecked && washServiceType) {
                                                                    const master = getValues(`prestaciones.${i}`);
                                                                    const linkId = Math.random().toString(36).substring(7);
                                                                    setValue(`prestaciones.${i}.internalLinkId`, linkId);
                                                                    
                                                                    append({
                                                                        ...defaultPrestacion,
                                                                        prestacionIdentifier: master.prestacionIdentifier ? `${master.prestacionIdentifier}-LAV` : 'LAVADO',
                                                                        serviceTypeId: washServiceType.id,
                                                                        scheduledDate: master.scheduledDate,
                                                                        scheduledTime: master.scheduledTime,
                                                                        origin: 'ESTACIONAMIENTO YOTESALVO',
                                                                        destination: 'ESTACIONAMIENTO YOTESALVO',
                                                                        valor: String(washServiceType.basePrice || '0'),
                                                                        valorColaborador: String(washServiceType.defaultCollaboratorCost || '0'),
                                                                        notes: `[VINCULADO A ${master.prestacionIdentifier || 'TRASLADO'}]`,
                                                                        isWashLinked: true,
                                                                        internalLinkId: linkId
                                                                    });
                                                                } else if (!isChecked) {
                                                                    const master = getValues(`prestaciones.${i}`);
                                                                    const currentPrestaciones = getValues('prestaciones');
                                                                    const washIdx = currentPrestaciones.findIndex(p => p.isWashLinked && p.internalLinkId === master.internalLinkId);
                                                                    if (washIdx !== -1) {
                                                                        remove(washIdx);
                                                                    }
                                                                }
                                                            }} 
                                                        />
                                                        <Label htmlFor={`add-wash-${i}`} className="text-xs font-bold text-blue-700 dark:text-blue-300 cursor-pointer flex items-center gap-1"><Droplet className="h-3 w-3" /> ¿Asociar requerimiento de Lavado?</Label>
                                                    </div>
                                                )}
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <div className="space-y-2"><Label>Vuelo</Label><Input {...register(`prestaciones.${i}.flightNumber`)} placeholder="Ej: JA5838" /></div>
                                                <div className="space-y-2"><Label>Terminal</Label><Controller name={`prestaciones.${i}.terminal`} control={control} render={({ field: radioField }) => <RadioGroup value={radioField.value} onValueChange={(v) => { radioField.onChange(v); handleAirportAutofill(i); }} className="flex gap-4 pt-2"><div className="flex items-center space-x-2"><RadioGroupItem value="Nacional" id={`t1-${i}`} /><Label htmlFor={`t1-${i}`}>Nacional (T1)</Label></div><div className="flex items-center space-x-2"><RadioGroupItem value="Internacional" id={`t2-${i}`} /><Label htmlFor={`t2-${i}`}>Internacional (T2)</Label></div></RadioGroup>} /></div>
                                            </div>
                                        </div>
                                    )}

                                    <div className="space-y-2" translate="no">
                                        <div className="flex justify-between items-center"><Label>Origen</Label><Button type="button" size="sm" variant="ghost" onClick={() => handleAirportAutofill(i)} className="h-7 text-xs text-primary"><Plane className="mr-1 h-3 w-3"/>Autocompletar Aeropuerto</Button></div>
                                        <div className="grid grid-cols-3 gap-2">
                                            <div className="col-span-2">
                                                <Controller name={`prestaciones.${i}.origin`} control={control} render={({ field: originField }) => (
                                                    <PlacesAutocomplete value={originField.value || ''} onChange={originField.onChange} onBlur={() => handleSuggestPrtByRoute(i)} />
                                                )} />
                                            </div>
                                            <Input placeholder="Ref / Depto / Casa" {...register(`prestaciones.${i}.originRef`)} />
                                        </div>
                                    </div>
                                    
                                    <div className="space-y-2" translate="no">
                                        <Label>Destino</Label>
                                        <div className="grid grid-cols-3 gap-2">
                                            <div className="col-span-2">
                                                <Controller name={`prestaciones.${i}.destination`} control={control} render={({ field: destField }) => (
                                                    <PlacesAutocomplete value={destField.value || ''} onChange={destField.onChange} />
                                                )} />
                                            </div>
                                            <Input placeholder="Ref / Depto / Casa" {...register(`prestaciones.${i}.destinationRef`)} />
                                        </div>
                                        
                                        {prtSuggestions[i] && prtSuggestions[i].length > 0 && (
                                            <div className="pt-2 animate-in fade-in slide-in-from-top-1 duration-300">
                                                <p className="text-[10px] font-bold text-muted-foreground uppercase mb-2 flex items-center gap-1">
                                                    <Sparkles className="h-3 w-3 text-yellow-500" /> Plantas PRT sugeridas:
                                                </p>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                    {prtSuggestions[i].map((prt, idx) => (
                                                        <Button 
                                                            key={idx}
                                                            type="button"
                                                            variant="outline"
                                                            className="h-auto py-2 px-3 flex flex-col items-start text-left border-primary/20 hover:border-primary hover:bg-primary/5"
                                                            onClick={() => setValue(`prestaciones.${i}.destination`, `${prt.address} - ${prt.name}`)}
                                                        >
                                                            <span className="text-xs font-bold uppercase line-clamp-1">{prt.name}</span>
                                                            <div className="flex items-center gap-3 mt-1 opacity-80">
                                                                <span className="text-[10px] flex items-center gap-1 font-mono"><MapPin className="h-2.5 w-2.5" /> {prt.distance}</span>
                                                                <span className="text-[10px] flex items-center gap-1 font-mono"><Clock className="h-2.5 w-2.5" /> {prt.duration}</span>
                                                                {prt.isApproximate && <Badge variant="secondary" className="text-[8px] h-3 px-1">Aprox.</Badge>}
                                                            </div>
                                                        </Button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {isSuggesting[i] && (
                                            <div className="flex items-center gap-2 text-[10px] text-muted-foreground py-2 italic">
                                                <Loader2 className="h-3 w-3 animate-spin" /> Buscando plantas PRT cercanas...
                                            </div>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="space-y-2"><Label>Valor Cliente (Neto)</Label><Input type="number" {...register(`prestaciones.${i}.valor`)} /></div>
                                        <div className="space-y-2"><Label>Valor Colaborador</Label><Input type="number" {...register(`prestaciones.${i}.valorColaborador`)} /></div>
                                    </div>
                                    
                                    <div className="space-y-2"><Label>Obs. Prestación</Label><Textarea rows={2} {...register(`prestaciones.${i}.notes`)} /></div>
                                    
                                    {(field as any).isWashLinked && (
                                        <div className="absolute bottom-2 left-4 flex items-center gap-2">
                                            <Badge variant="secondary" className="bg-blue-100 text-blue-700 hover:bg-blue-100 font-bold border-blue-200">
                                                <Droplet className="mr-1 h-3 w-3" /> VINCULADO
                                            </Badge>
                                            <p className="text-[10px] text-muted-foreground italic">Este servicio se actualiza con la fecha/hora del traslado.</p>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </form>
        <CreateManufacturerDialog isOpen={isCreateManufacturerOpen} setIsOpen={setIsCreateManufacturerOpen} onSuccess={id => setValue('vehicleManufacturerId', id)} />
        <CreateModelDialog isOpen={isCreateModelOpen} setIsOpen={setIsCreateModelOpen} manufacturerId={selectedManufacturerId} manufacturerName={selectedManufacturer?.name || ''} onSuccess={id => setValue('vehicleModelId', id)} />
      </>
    )
}
