'use client';

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import Link from 'next/link'
import { ChevronLeft, PlusCircle, Trash2, Loader2, Sparkles, Plane, AlertTriangle } from 'lucide-react'
import { useFirestore, useCollection, useMemoFirebase, useUser, useStorage } from "@/firebase";
import { collection, doc, query, where, getDocs, writeBatch, addDoc, serverTimestamp } from "firebase/firestore";
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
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
import { extractServiceFromImage, type ExtractServiceOutput } from "@/ai/flows/extract-service-from-image-flow";
import { Checkbox } from "@/components/ui/checkbox"
import { resizeImage } from "@/lib/image-utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { handoffState } from "@/lib/handoff";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { generateExpedienteId } from "@/lib/firestore-utils";
import { useJsApiLoader } from '@react-google-maps/api';
import { Skeleton } from "@/components/ui/skeleton";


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

async function getCoordinates(address: string): Promise<{ lat: number; lng: number } | null> {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
        console.error("Google Maps API key is not configured.");
        return null;
    }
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

function haversineDistance(coords1: { lat: number; lng: number }, coords2: { lat: number; lng: number }): number {
    const R = 6371; // Radius of the Earth in km
    const dLat = (coords2.lat - coords1.lat) * (Math.PI / 180);
    const dLon = (coords2.lng - coords1.lng) * (Math.PI / 180);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(coords1.lat * (Math.PI / 180)) * Math.cos(coords2.lat * (Math.PI / 180)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c; // Distance in km
}

const serviceStatuses: ServiceStatus[] = ['POR ASIGNAR', 'ASIGNADO', 'EN CURSO', 'FINALIZADO', 'FALLIDO', 'ANULADO', 'CERRADO', 'PENDIENTE REVISION'];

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
    terminal: '',
};

const MAP_LIBRARIES: ("places" | "drawing" | "geometry" | "localContext" | "visualization")[] = ['places'];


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
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo crear el modelo.' });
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

    // Dialog State
    const [isCreateManufacturerOpen, setIsCreateManufacturerOpen] = useState(false);
    const [isCreateModelOpen, setIsCreateModelOpen] = useState(false);

    // Additional Services State
    const [addWash, setAddWash] = useState(false);
    const [addRTcost, setAddRTcost] = useState(false);
    
    // Suggestion State
    const [suggestions, setSuggestions] = useState<Record<number, { name: string; address: string; distance: number } | null>>({});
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
    const { data: companies, isLoading: isLoadingCompanies } = useCollection<Company>(companiesQuery);

    const serviceTypesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'serviceTypes') : null, [firestore]);
    const { data: serviceTypes, isLoading: isLoadingServiceTypes } = useCollection<ServiceType>(serviceTypesQuery);

    const manufacturersQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleManufacturers') : null, [firestore]);
    const { data: manufacturers, isLoading: isLoadingManufacturers } = useCollection<VehicleManufacturer>(manufacturersQuery);
    
    const modelsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'vehicleModels') : null, [firestore]);
    const { data: models, isLoading: isLoadingModels } = useCollection<VehicleModel>(modelsQuery);
    
    const driversQuery = useMemoFirebase(() => firestore ? collection(firestore, 'drivers') : null, [firestore]);
    const { data: drivers, isLoading: isLoadingDrivers } = useCollection<Driver>(driversQuery);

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
    
    const handleAirportAutofill = (index: number) => {
        const serviceTypeId = getValues(`prestaciones.${index}.serviceTypeId`);
        const serviceType = serviceTypes?.find(st => st.id === serviceTypeId);
        const serviceName = (serviceType?.name || '').toUpperCase();
        
        if (serviceName.includes('AEROPUERTO')) {
            if (serviceName.includes('IDA')) {
                setValue(`prestaciones.${index}.destination`, 'Aeropuerto SCL, Pudahuel');
            } else if (serviceName.includes('VUELTA')) {
                setValue(`prestaciones.${index}.origin`, 'Aeropuerto SCL, Pudahuel');
            } else {
                toast({
                    variant: "default",
                    title: "No se pudo determinar Origen/Destino",
                    description: "Por favor, complete manualmente la dirección del aeropuerto."
                });
            }
        } else {
            toast({
                variant: "default",
                title: "Seleccione un servicio de Aeropuerto",
                description: "Esta función es para servicios de tipo 'IDA' o 'VUELTA' al aeropuerto."
            })
        }
    };
    
    const handleSuggestPrt = useCallback(async (index: number) => {
        const prestacion = getValues(`prestaciones.${index}`);
        const serviceTypeId = prestacion.serviceTypeId;
        const isRTService = serviceTypes?.find(st => st.id === serviceTypeId)?.name?.toUpperCase().includes('REVISION TECNICA');

        if (!isRTService) return;

        setIsSuggesting(prev => ({ ...prev, [index]: true }));
        setSuggestions(prev => ({ ...prev, [index]: null }));

        const originAddress = prestacion.origin;

        if (!originAddress) {
            setIsSuggesting(prev => ({ ...prev, [index]: false }));
            return;
        }

        const originCoords = await getCoordinates(originAddress);
        if (!originCoords) {
            toast({ variant: 'destructive', title: 'Error de Geocodificación', description: 'No se pudo encontrar la dirección de origen.' });
            setIsSuggesting(prev => ({ ...prev, [index]: false }));
            return;
        }
        
        let closestPlant: { name: string; address: string; distance: number } | null = null;
        for (const plant of CONVENIO_PLANTS) {
            const distance = haversineDistance(originCoords, plant.coords);
            if (!closestPlant || distance < closestPlant.distance) {
                closestPlant = { ...plant, distance };
            }
        }
        
        setSuggestions(prev => ({ ...prev, [index]: closestPlant }));
        setIsSuggesting(prev => ({ ...prev, [index]: false }));
    }, [getValues, serviceTypes, toast]);

    // Effects for initialization
    useEffect(() => {
        setIsClient(true);
        if (firestore) {
            const now = new Date();
            const period = format(now, 'MMMM yyyy', { locale: es });
            setBillingPeriod(period.charAt(0).toUpperCase() + period.slice(1));
        }

        try {
            const dataUrl = handoffState.screenshotDataUrl;
            handoffState.screenshotDataUrl = null; // Clear immediately after reading
            const gmailId = localStorage.getItem('aiExpedienteGmailId');
            if(gmailId) localStorage.removeItem('aiExpedienteGmailId');

            if (dataUrl) {
                const dataUriToFile = (dataUrlString: string, filename: string): File => {
                    const arr = dataUrlString.split(',');
                    const mimeMatch = arr[0].match(/:(.*?);/);
                    if (!mimeMatch) throw new Error('Invalid data URI string');
                    const mime = mimeMatch[1];
                    const bstr = atob(arr[1]);
                    let n = bstr.length;
                    const u8arr = new Uint8Array(n);
                    while (n--) {
                        u8arr[n] = bstr.charCodeAt(n);
                    }
                    return new File([u8arr], filename, { type: mime });
                };

                const imageFile = dataUriToFile(dataUrl, `captura-correo-${gmailId || 'actual'}.png`);
                
                setAiImageFile(imageFile);
                setAiImagePreview(dataUrl);
                setMode('ai');

                toast({
                    title: "Captura de Correo Cargada",
                    description: "La imagen está lista para ser analizada por la IA.",
                });
            }
        } catch (error: any) {
            console.error("Error al procesar la captura desde el estado de handoff:", error);
            toast({
                variant: "destructive",
                title: "Error de Carga",
                description: "No se pudo cargar la imagen del correo para el análisis.",
            });
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [firestore, toast]);
    
    useEffect(() => {
        if (!serviceTypes) return;

        const washServiceType = serviceTypes.find(st => (st.name || '').toUpperCase() === 'LAVADO');
        const rtCostServiceType = serviceTypes.find(st => (st.name || '').toUpperCase() === 'COSTO REVISION TECNICA');

        const hasWash = fields.some(field => field.serviceTypeId === washServiceType?.id);
        const hasRTCost = fields.some(field => field.serviceTypeId === rtCostServiceType?.id);
        
        if (addWash && washServiceType && !hasWash) {
            append({
                ...defaultPrestacion,
                serviceTypeId: washServiceType.id,
                valor: String(washServiceType.basePrice || ''),
                valorColaborador: String(washServiceType.defaultCollaboratorCost || ''),
            });
        } else if (!addWash && hasWash) {
            const indexToRemove = fields.findIndex(field => field.serviceTypeId === washServiceType?.id);
            if (indexToRemove > -1) remove(indexToRemove);
        }

        if (addRTcost && rtCostServiceType && !hasRTCost) {
            append({
                ...defaultPrestacion,
                serviceTypeId: rtCostServiceType.id,
                valor: '0',
                valorColaborador: String(rtCostServiceType.basePrice || '0'),
            });
        } else if (!addRTcost && hasRTCost) {
             const indexToRemove = fields.findIndex(field => field.serviceTypeId === rtCostServiceType?.id);
            if (indexToRemove > -1) remove(indexToRemove);
        }

    }, [addWash, addRTcost, serviceTypes, fields, append, remove]);
    
    useEffect(() => {
        if (!serviceTypes || !addWash || watchedPrestaciones.length < 1) return;
    
        const washServiceType = serviceTypes.find(st => (st.name || '').toUpperCase() === 'LAVADO');
        const vueltaServiceType = serviceTypes.find(st => (st.name || '').toUpperCase() === 'CONDUCTOR AEROPUERTO (VUELTA)');
    
        if (!washServiceType || !vueltaServiceType) return;
    
        const washIndex = watchedPrestaciones.findIndex(p => p.serviceTypeId === washServiceType.id);
        const vueltaIndex = watchedPrestaciones.findIndex(p => p.serviceTypeId === vueltaServiceType.id);
    
        if (washIndex > -1 && vueltaIndex > -1) {
            const vueltaPrestacion = watchedPrestaciones[vueltaIndex];
            const washPrestacion = watchedPrestaciones[washIndex];
    
            if (
                vueltaPrestacion.scheduledDate &&
                (vueltaPrestacion.scheduledDate !== washPrestacion.scheduledDate ||
                 vueltaPrestacion.scheduledTime !== washPrestacion.scheduledTime)
            ) {
                setValue(`prestaciones.${washIndex}.scheduledDate`, vueltaPrestacion.scheduledDate);
                setValue(`prestaciones.${washIndex}.scheduledTime`, vueltaPrestacion.scheduledTime);
            }
        }
    }, [watchedPrestaciones, addWash, serviceTypes, setValue]);

    const handlePlateBlur = async () => {
        const plateNumber = getValues('vehiclePlate');
        if (!firestore || !plateNumber) return;
    
        const vehiclesRef = collection(firestore, 'vehicles');
        const q = query(vehiclesRef, where("plateNumber", "==", (plateNumber || '').toUpperCase()));
        
        try {
            const querySnapshot = await getDocs(q);
            if (!querySnapshot.empty) {
                const vehicleDoc = querySnapshot.docs[0];
                const vehicleData = vehicleDoc.data();
                const model = models?.find(m => m.id === vehicleData.modelId);
                
                if (model) {
                    setValue('vehicleColor', (vehicleData.color || '').toUpperCase(), { shouldValidate: true });
                    setValue('vehicleManufacturerId', model.manufacturerId || '', { shouldValidate: true });
                    setTimeout(() => {
                        setValue('vehicleModelId', vehicleData.modelId || '', { shouldValidate: true });
                    }, 100); // Timeout allows filteredModels to update
                }
            }
        } catch (error) {
            console.error("Error fetching vehicle by plate:", error);
        }
    };
    
    const fileToDataUri = (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = error => reject(error);
            reader.readAsDataURL(file);
        });
    }

    const handleAnalyzeWithAI = async () => {
        if (!aiImageFile) {
            toast({ variant: 'destructive', title: "Error", description: "Por favor, selecciona una imagen para analizar." });
            return;
        }
        
        setIsAnalyzing(true);
        try {
            const resizedFile = await resizeImage(aiImageFile);
            const photoDataUri = await fileToDataUri(resizedFile);
            
            const aiInput = {
                photoDataUri,
                serviceTypes: serviceTypes?.map(st => ({ id: st.id, name: st.name || '' })) || [],
                companies: companies?.map(c => ({ id: c.id, name: c.name || '' })) || [],
            };

            const result = await extractServiceFromImage(aiInput);
            
            populateFormWithAI(result);

            toast({ title: "Análisis Completo", description: "Formulario rellenado con IA. Por favor, revisa los datos." });
            setMode('manual');

        } catch (error) {
            console.error("Error analyzing with AI:", error);
            toast({ variant: "destructive", title: "Error de IA", description: "No se pudo analizar la imagen. Inténtalo de nuevo." });
        } finally {
            setIsAnalyzing(false);
        }
    };

    const populateFormWithAI = useCallback((data: ExtractServiceOutput) => {
        reset(); 
        if (data.clientName) {
            const nameParts = data.clientName.split(' ');
            setValue('clientName', nameParts.shift() || '');
            const lastNameParts = nameParts.join(' ').split(' ');
            setValue('clientLastName1', lastNameParts.shift() || '');
            setValue('clientLastName2', lastNameParts.join(' '));
        }
        if (data.clientEmail) setValue('clientEmail', (data.clientEmail || '').toLowerCase());
        if (data.clientPhone) setValue('clientPhoneNumber', data.clientPhone);
        if (data.vehiclePlate) {
            setValue('vehiclePlate', (data.vehiclePlate || '').toUpperCase(), { shouldDirty: true, shouldValidate: true });
            handlePlateBlur(); // Trigger vehicle data lookup
        }
        if (data.generalNotes) setValue('observations', (data.generalNotes || '').toUpperCase());

        if (data.companyName && companies) {
            const foundCompany = companies.find(c => (c.name || '').toLowerCase() === (data.companyName || '').toLowerCase());
            if (foundCompany) setValue('companyId', foundCompany.id);
        }
        
        if (data.prestaciones && data.prestaciones.length > 0) {
            const newPrestaciones = data.prestaciones.map(p => {
                const foundServiceType = serviceTypes?.find(st => (st.name || '').toLowerCase() === (p.serviceTypeName || '').toLowerCase());
                let scheduledDate: Date | undefined = undefined;
                try {
                    if (p.scheduledDate) {
                        scheduledDate = parseISO(p.scheduledDate);
                    }
                } catch (e) {
                    console.error("Invalid date from AI", p.scheduledDate);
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

            newPrestaciones.forEach((p, index) => {
                const isRT = serviceTypes?.find(st => st.id === p.serviceTypeId)?.name?.toUpperCase().includes('REVISION TECNICA');
                if (isRT && p.origin) {
                    setTimeout(() => handleSuggestPrt(index), 500); 
                }
            });
        } else {
            replace([defaultPrestacion]);
        }
    }, [reset, setValue, companies, serviceTypes, replace, handleSuggestPrt]);


    const onSubmit = async (data: any) => {
        if (!firestore || !user || !storage) {
            toast({ variant: "destructive", title: "Error de Conexión", description: "No se ha podido conectar con la base de datos. Refresca la página." });
            return;
        }

        const companyId = data.companyId;
        if (!companyId) {
            toast({ variant: "destructive", title: "Campo Requerido", description: "Debes seleccionar una empresa para continuar." });
            return;
        }
        const companyName = companies?.find(c => c.id === companyId)?.name || '';
        if (!companyName) {
             toast({ variant: "destructive", title: "Datos Inválidos", description: "La empresa seleccionada no es válida." });
            return;
        }
    
        try {
            // --- AUDIT: EXPLICIT DATA CLEANING ---
            const sanitize = (obj: any) => {
                const clean: any = {};
                Object.keys(obj).forEach(key => {
                    if (obj[key] !== undefined && obj[key] !== null) {
                        clean[key] = obj[key];
                    }
                });
                return clean;
            };

            const newExpedienteId = await generateExpedienteId(firestore, companyId, companyName);

            // --- UPLOAD GENESIS IMAGE ---
            let genesisImageAttachment: { url: string; name: string; type: string; } | null = null;
            if (aiImageFile) {
                const resizedImage = await resizeImage(aiImageFile);
                const imageRef = ref(storage, `expediente_genesis/${newExpedienteId}/respaldo_original.jpg`);
                await uploadBytes(imageRef, resizedImage);
                const genesisImageUrl = await getDownloadURL(imageRef);
                genesisImageAttachment = {
                    url: genesisImageUrl,
                    name: 'respaldo_original.jpg',
                    type: resizedImage.type || 'image/jpeg',
                };
            }
            
            let clientId = '';
            const clientFullName = `${data.clientName} ${data.clientLastName1} ${data.clientLastName2}`.trim().toUpperCase();
            const fullPhoneNumber = `${data.clientPhoneCode || ''} ${data.clientPhoneNumber || ''}`.trim();
            
            // Client logic (Audit: Server Confirmation Check)
            if (data.clientRut) {
                const clientsRef = collection(firestore, 'clients');
                const clientQuery = query(clientsRef, where("rut", "==", (data.clientRut || '').toUpperCase()));
                const clientSnapshot = await getDocs(clientQuery);
    
                if (!clientSnapshot.empty) {
                    clientId = clientSnapshot.docs[0].id;
                }
            }
            
            const batch = writeBatch(firestore);

            if (clientId) {
                batch.update(doc(firestore, 'clients', clientId), sanitize({
                    name: clientFullName,
                    email: (data.clientEmail || '').toLowerCase(),
                    phone: fullPhoneNumber,
                    company: companyName
                }));
            } else {
                const newClientRef = doc(collection(firestore, 'clients'));
                clientId = newClientRef.id;
                batch.set(newClientRef, sanitize({
                    id: clientId,
                    name: clientFullName,
                    rut: (data.clientRut || '').toUpperCase(),
                    email: (data.clientEmail || '').toLowerCase(),
                    phone: fullPhoneNumber,
                    company: companyName
                }));
            }
    
            let vehicleId = '';
            const plateNumber = (data.vehiclePlate || '').toUpperCase();
            if (plateNumber) {
                const vehiclesRef = collection(firestore, 'vehicles');
                const vehicleQuery = query(vehiclesRef, where("plateNumber", "==", plateNumber));
                const vehicleSnapshot = await getDocs(vehicleQuery);
    
                if (!vehicleSnapshot.empty) {
                    const vehicleDoc = vehicleSnapshot.docs[0];
                    vehicleId = vehicleDoc.id;
                    batch.update(doc(firestore, 'vehicles', vehicleId), sanitize({
                        color: (data.vehicleColor || '').toUpperCase() || undefined,
                        modelId: data.vehicleModelId || undefined,
                    }));
                } else {
                    const newVehicleRef = doc(vehiclesRef);
                    vehicleId = newVehicleRef.id;
                    batch.set(newVehicleRef, sanitize({
                        plateNumber: plateNumber,
                        color: (data.vehicleColor || '').toUpperCase() || '',
                        modelId: data.vehicleModelId || '',
                        vin: '',
                        currentMileage: 0,
                        isActive: true,
                    }));
                }
            }
    
            // Process Prestaciones
            for (const prestacion of data.prestaciones) {
                if (!prestacion.serviceTypeId) continue; 
    
                const newServiceRef = doc(collection(firestore, 'services'));
    
                let scheduledStartTimeISO = new Date().toISOString();
                if (prestacion.scheduledDate) {
                    const finalDate = new Date(prestacion.scheduledDate);
                    if (prestacion.scheduledTime) {
                        const [hours, minutes] = prestacion.scheduledTime.split(':');
                        finalDate.setHours(parseInt(hours, 10));
                        finalDate.setMinutes(parseInt(minutes, 10));
                    }
                    scheduledStartTimeISO = finalDate.toISOString();
                }
    
                const serviceType = serviceTypes?.find(st => st.id === prestacion.serviceTypeId);
                const manufacturer = manufacturers?.find(m => m.id === data.vehicleManufacturerId);
                const model = models?.find(m => m.id === data.vehicleModelId);

                const origin = `${prestacion.origin || ''} ${prestacion.originRef || ''}`.trim().toUpperCase();
                const destination = `${prestacion.destination || ''} ${prestacion.destinationRef || ''}`.trim().toUpperCase();

                const serviceData = sanitize({
                    id: newServiceRef.id,
                    expedienteId: newExpedienteId,
                    clientInternalId: (data.clientInternalId || '').toUpperCase() || '',
                    prestacionIdentifier: (prestacion.prestacionIdentifier || '').toUpperCase() || '',
                    clientId: clientId,
                    driverId: user.uid, 
                    vehicleId: vehicleId,
                    serviceTypeId: prestacion.serviceTypeId,
                    status: 'POR ASIGNAR',
                    scheduledStartTime: scheduledStartTimeISO,
                    origin: origin,
                    destination: destination,
                    totalPrice: parseFloat(prestacion.valor || '0'),
                    valorColaborador: parseFloat(prestacion.valorColaborador || '0'),
                    flightNumber: prestacion.flightNumber || null,
                    contract: (data.contract || '').toUpperCase(),
                    notes: [data.observations, prestacion.notes].filter(Boolean).join(' | ').toUpperCase(),
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                    clientName: clientFullName,
                    clientPhone: fullPhoneNumber,
                    clientEmail: (data.clientEmail || '').toLowerCase(),
                    companyName: companyName,
                    driverName: user.displayName || user.email,
                    serviceTypeName: serviceType?.name || '',
                    vehiclePlateNumber: plateNumber,
                    vehicleManufacturerName: manufacturer?.name || '',
                    vehicleModelName: model?.name || '',
                });
    
                batch.set(newServiceRef, serviceData);
                
                const logRef = doc(collection(firestore, 'services', newServiceRef.id, 'logs'));
                batch.set(logRef, sanitize({
                    serviceId: newServiceRef.id,
                    userId: user.uid,
                    userName: user.displayName || user.email || 'Sistema',
                    userAvatar: user.photoURL,
                    timestamp: serverTimestamp(),
                    eventType: genesisImageAttachment ? 'CREACION_CON_RESPALDO' : 'CREACION',
                    description: "Expediente creado en el sistema.",
                    attachments: genesisImageAttachment ? [genesisImageAttachment] : [],
                }));
            }
    
            // --- AUDIT: SERVER CONFIRMATION ---
            await batch.commit();

            // Offline warning check
            if (!navigator.onLine) {
                toast({
                    variant: "default",
                    title: "Guardado localmente",
                    description: "No tienes conexión. El expediente se sincronizará automáticamente cuando recuperes la señal.",
                });
            } else {
                toast({ title: "Servicio Creado", description: `El expediente ${newExpedienteId} ha sido confirmado por el servidor.` });
            }

            router.push('/admin/monitor');
            router.refresh();
    
        } catch (error: any) {
            console.error("Critical Error during service creation:", error);
            // SURFACING DETAILED ERROR TO USER
            const errorMsg = error.message || 'Error de red o permisos insuficiente. Verifica tu conexión.';
            toast({ 
                variant: "destructive", 
                title: "Fallo en la creación", 
                description: `El servidor rechazó la solicitud: ${errorMsg}` 
            });
        }
    };
    
    if (!isLoaded) {
        return (
            <div className="flex flex-col gap-6">
                 <header className="flex items-center gap-4">
                    <Skeleton className="h-9 w-9" />
                    <Skeleton className="h-6 w-48" />
                </header>
                <div className="space-y-6">
                    <Card><CardHeader><Skeleton className="h-6 w-32" /></CardHeader><CardContent><Skeleton className="h-24" /></CardContent></Card>
                    <Card><CardHeader><Skeleton className="h-6 w-32" /></CardHeader><CardContent><Skeleton className="h-24" /></CardContent></Card>
                    <Card><CardHeader><Skeleton className="h-6 w-32" /></CardHeader><CardContent><Skeleton className="h-24" /></CardContent></Card>
                </div>
            </div>
        );
    }

    return (
      <>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
             <header className="flex items-center justify-between">
                 <div className="flex items-center gap-4">
                    <Button asChild variant="outline" size="icon" className="h-7 w-7">
                        <Link href="/admin/monitor">
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">Volver</span>
                        </Link>
                    </Button>
                    <div>
                        <h1 className="text-xl font-semibold md:text-2xl">Agregar Servicio</h1>
                    </div>
                </div>
                 {/* Audit: Ensure button shows explicit loading state */}
                 <Button type="submit" disabled={isSubmitting}>
                    {isSubmitting ? (
                        <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Guardando...</>
                    ) : (
                        'Guardar Expediente'
                    )}
                </Button>
            </header>

            <Tabs value={mode} onValueChange={(v) => setMode(v as 'ai' | 'manual')} className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="ai">Crear con IA</TabsTrigger>
                    <TabsTrigger value="manual">Crear Manualmente</TabsTrigger>
                </TabsList>
                <TabsContent value="ai" className="py-6">
                    <Card>
                        <CardHeader>
                            <CardTitle>Análisis con Inteligencia Artificial</CardTitle>
                             <CardContent className="pt-6 space-y-4">
                                <p className="text-sm text-muted-foreground">
                                    Sube una captura de pantalla del correo con el requerimiento. La IA analizará la imagen y rellenará el formulario en la pestaña "Crear Manualmente" por ti.
                                </p>
                                <ImageUpload 
                                    onFileChange={setAiImageFile}
                                    preview={aiImagePreview}
                                    setPreview={setAiImagePreview}
                                    setFile={setAiImageFile}
                                />
                                <Button type="button" className="w-full" onClick={handleAnalyzeWithAI} disabled={!aiImageFile || isAnalyzing}>
                                    {isAnalyzing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                                    {isAnalyzing ? 'Analizando...' : 'Analizar con IA'}
                                </Button>
                            </CardContent>
                        </CardHeader>
                    </Card>
                </TabsContent>
                <TabsContent value="manual" className="space-y-6 py-6">
                    {/* Datos Servicio */}
                    <Card>
                        <CardHeader>
                            <CardTitle>Datos del Servicio</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="space-y-2">
                                    <Label htmlFor="status">Estado General</Label>
                                    <Controller
                                        name="status"
                                        control={control}
                                        render={({ field }) => (
                                            <Select onValueChange={field.onChange} defaultValue={field.value}>
                                                <SelectTrigger id="status"><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    {[...serviceStatuses].sort((a,b) => (a || '').localeCompare(b || '', 'es', { sensitivity: 'base' })).map(status => (
                                                        <SelectItem key={status} value={status}>{status}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        )}
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label>Periodo de facturación</Label>
                                    <Input value={isClient ? billingPeriod : '...'} readOnly />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="companyId">Contrato (Empresa)</Label>
                                    <Controller
                                        name="companyId"
                                        control={control}
                                        render={({ field }) => (
                                            <Select onValueChange={field.onChange} value={field.value}>
                                                <SelectTrigger id="companyId"><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                                                <SelectContent>
                                                    {isLoadingCompanies ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                                        [...(companies || [])].sort((a,b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' })).map(company => (
                                                            <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>
                                                        ))
                                                    }
                                                </SelectContent>
                                            </Select>
                                        )}
                                    />
                                </div>
                                
                                <div className="space-y-2">
                                    <Label htmlFor="contract">Contrato</Label>
                                    <Input id="contract" {...register('contract')} />
                                </div>
                                
                                <div className="space-y-2">
                                    <Label htmlFor="clientInternalId">ID Interno Cliente</Label>
                                    <Input id="clientInternalId" {...register('clientInternalId')} />
                                </div>

                                <div className="space-y-2 col-span-full">
                                    <Label htmlFor="observations">Observaciones Generales</Label>
                                    <Textarea id="observations" rows={2} {...register('observations')} />
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Cliente */}
                    <Card>
                        <CardHeader>
                            <CardTitle>Cliente</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="space-y-2"><Label>RUT</Label><Input {...register('clientRut')} /></div>
                                <div className="space-y-2"><Label>Nombres</Label><Input {...register('clientName')} /></div>
                                <div className="space-y-2"><Label>Primer Apellido</Label><Input {...register('clientLastName1')} /></div>
                                <div className="space-y-2"><Label>Segundo Apellido</Label><Input {...register('clientLastName2')} /></div>
                                <div className="space-y-2"><Label>Email</Label><Input type="email" {...register('clientEmail')} /></div>
                                <div className="space-y-2 lg:col-span-2">
                                    <Label>Teléfono</Label>
                                    <div className="flex gap-2">
                                        <Input {...register('clientPhoneCode')} className="w-20" />
                                        <Input type="tel" {...register('clientPhoneNumber')} className="flex-1" />
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                    
                    {/* Vehículo */}
                    <Card>
                        <CardHeader>
                            <CardTitle>Vehículo</CardTitle>
                        </CardHeader>
                        <CardContent>
                           <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="space-y-2"><Label>Patente</Label><Input {...register('vehiclePlate')} onBlur={handlePlateBlur} /></div>
                                <div className="space-y-2"><Label>Color</Label><Input {...register('vehicleColor')} /></div>
                                <div className="space-y-2">
                                    <Label>Marca</Label>
                                    <div className="flex items-center gap-2">
                                        <div className="flex-grow">
                                            <Controller
                                                name="vehicleManufacturerId"
                                                control={control}
                                                render={({ field }) => (
                                                    <Combobox
                                                        options={manufacturerOptions ?? []}
                                                        value={field.value}
                                                        onChange={(value) => {
                                                            field.onChange(value);
                                                            setValue('vehicleModelId', '');
                                                        }}
                                                        placeholder="Buscar marca..."
                                                        disabled={isLoadingManufacturers}
                                                    />
                                                )}
                                            />
                                        </div>
                                        <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={() => setIsCreateManufacturerOpen(true)}>
                                            <PlusCircle />
                                        </Button>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <Label>Modelo</Label>
                                    <div className="flex items-center gap-2">
                                        <div className="flex-grow">
                                            <Controller
                                                name="vehicleModelId"
                                                control={control}
                                                render={({ field }) => (
                                                    <Combobox
                                                        options={modelOptions ?? []}
                                                        value={field.value}
                                                        onChange={field.onChange}
                                                        placeholder="Buscar modelo..."
                                                        disabled={!selectedManufacturerId || isLoadingModels}
                                                        notFoundMessage={selectedManufacturerId ? 'No hay modelos' : 'Seleccione una marca'}
                                                    />
                                                )}
                                            />
                                        </div>
                                        <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={() => setIsCreateModelOpen(true)} disabled={!selectedManufacturerId}>
                                            <PlusCircle />
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Servicios Adicionales */}
                    <Card>
                         <CardHeader>
                            <CardTitle>Servicios Adicionales</CardTitle>
                            <CardContent className="pt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
                                <div className="flex items-center space-x-2">
                                    <Checkbox id="addWash" checked={addWash} onCheckedChange={(checked) => setAddWash(!!checked)} />
                                    <Label htmlFor="addWash" className="text-sm font-medium leading-none">Añadir Lavado</Label>
                                </div>
                                 <div className="flex items-center space-x-2">
                                    <Checkbox id="addRTcost" checked={addRTcost} onCheckedChange={(checked) => setAddRTcost(!!checked)} />
                                    <Label htmlFor="addRTcost" className="text-sm font-medium leading-none">Añadir Costo de Revisión Técnica</Label>
                                </div>
                            </CardContent>
                        </CardHeader>
                    </Card>

                    {/* Prestaciones */}
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between">
                            <CardTitle>Prestaciones</CardTitle>
                            <Button type="button" variant="outline" size="sm" onClick={() => append(defaultPrestacion)}>
                                <PlusCircle className="mr-2 h-4 w-4" />
                                Añadir Prestación
                            </Button>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {fields.map((field, index) => {
                                const serviceTypeId = watch(`prestaciones.${index}.serviceTypeId`);
                                const isRTService = serviceTypes?.find(st => st.id === serviceTypeId)?.name?.toUpperCase().includes('REVISION TECNICA');
                                const originValue = watch(`prestaciones.${index}.origin`);
                                const destValue = watch(`prestaciones.${index}.destination`);
                                const isAirport = (originValue || '').toUpperCase().includes('AEROPUERTO') || (destValue || '').toUpperCase().includes('AEROPUERTO');
                                
                                return (
                                <div key={field.id} className="p-4 border rounded-lg space-y-4 relative">
                                    {index > 0 && (
                                        <Button type="button" variant="ghost" size="icon" className="absolute top-2 right-2 text-destructive hover:bg-destructive/10" onClick={() => remove(index)}>
                                            <Trash2 className="h-4 w-4" />
                                            <span className="sr-only">Anular Prestación</span>
                                        </Button>
                                    )}

                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                        <div className="space-y-2">
                                            <Label>ID Prestación</Label>
                                            <Input {...register(`prestaciones.${index}.prestacionIdentifier`)} placeholder="ID personalizado" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>Prestación</Label>
                                            <Controller
                                                name={`prestaciones.${index}.serviceTypeId`}
                                                control={control}
                                                render={({ field }) => (
                                                    <Select
                                                        onValueChange={(value) => {
                                                            field.onChange(value);
                                                            const selectedServiceType = serviceTypes?.find(st => st.id === value);
                                                            if (selectedServiceType) {
                                                                setValue(`prestaciones.${index}.valor`, String(selectedServiceType.basePrice ?? ''));
                                                                setValue(`prestaciones.${index}.valorColaborador`, String(selectedServiceType.defaultCollaboratorCost ?? ''));
                                                            }
                                                        }}
                                                        value={field.value}
                                                    >
                                                        <SelectTrigger><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                                                        <SelectContent>
                                                            {isLoadingServiceTypes ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                                                [...(serviceTypes || [])].sort((a,b) => (a.name || '').localeCompare(b.name || '', 'es', { sensitivity: 'base' })).map(st => ( <SelectItem key={st.id} value={st.id}>{st.name}</SelectItem> ))
                                                            }
                                                        </SelectContent>
                                                    </Select>
                                                )}
                                            />
                                        </div>
                                        {serviceTypes?.find(st => st.id === serviceTypeId)?.name?.toUpperCase().includes('AEROPUERTO') && (
                                            <div className="space-y-2">
                                                <Label>Número de Vuelo</Label>
                                                <Input {...register(`prestaciones.${index}.flightNumber`)} placeholder="Ej: LA530" />
                                            </div>
                                        )}
                                        <div className="space-y-2">
                                            <Label>Estado Prestación</Label>
                                            <Controller
                                                name={`prestaciones.${index}.status`}
                                                control={control}
                                                render={({ field }) => (
                                                    <Select onValueChange={field.onChange} value={field.value}>
                                                        <SelectTrigger><SelectValue/></SelectTrigger>
                                                        <SelectContent>
                                                            {[...serviceStatuses].sort((a,b) => (a || '').localeCompare(b || '', 'es', { sensitivity: 'base' })).map(status => ( <SelectItem key={status} value={status}>{status}</SelectItem> ))}
                                                        </SelectContent>
                                                    </Select>
                                                )}
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>Colaborador</Label>
                                            <Controller
                                                name={`prestaciones.${index}.driverId`}
                                                control={control}
                                                render={({ field }) => (
                                                    <Select onValueChange={field.onChange} value={field.value}>
                                                        <SelectTrigger><SelectValue placeholder="-- Asignar --" /></SelectTrigger>
                                                        <SelectContent>
                                                            {isLoadingDrivers ? <SelectItem value="loading" disabled>Cargando...</SelectItem> :
                                                                [...(drivers || [])].filter(d => d.isActive !== false).sort((a,b) => (`${a.name || ''} ${a.lastName1 || ''}`.trim()).localeCompare(`${b.name || ''} ${b.lastName1 || ''}`.trim(), 'es', { sensitivity: 'base' })).map(driver => ( <SelectItem key={driver.id} value={driver.id}>{driver.name} {driver.lastName1}</SelectItem> ))
                                                            }
                                                        </SelectContent>
                                                    </Select>
                                                )}
                                            />
                                        </div>
                                    </div>
                                    
                                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                                        <div className="space-y-2">
                                            <Label>Fecha Pactada</Label>
                                            <Controller
                                                name={`prestaciones.${index}.scheduledDate`}
                                                control={control}
                                                render={({ field }) => {
                                                    const dateValue = field.value ? format(new Date(field.value), 'yyyy-MM-dd') : '';
                                                    return (
                                                        <Input
                                                            type="date"
                                                            value={dateValue}
                                                            onChange={(e) => {
                                                                const date = e.target.value ? new Date(e.target.value + 'T00:00:00') : undefined;
                                                                field.onChange(date);
                                                            }}
                                                        />
                                                    );
                                                }}
                                            />
                                        </div>
                                        <div className="space-y-2"><Label>Hora Pactada</Label><Input type="time" {...register(`prestaciones.${index}.scheduledTime`)} /></div>
                                        <div className="space-y-2"><Label>Valor</Label><Input type="number" placeholder="0" {...register(`prestaciones.${index}.valor`)} /></div>
                                        <div className="space-y-2"><Label>Valor Colaborador</Label><Input type="number" placeholder="0" {...register(`prestaciones.${index}.valorColaborador`)} /></div>
                                    </div>

                                    <div className="space-y-2">
                                         <div className="flex justify-between items-center">
                                            <Label>Dirección Origen</Label>
                                             <Button type="button" size="sm" variant="secondary" onClick={() => handleAirportAutofill(index)}><Plane className="mr-2 h-3 w-3"/>Aeropuerto</Button>
                                        </div>
                                        <div className="grid grid-cols-3 gap-4">
                                            <Controller
                                                name={`prestaciones.${index}.origin`}
                                                control={control}
                                                render={({ field }) => (
                                                    <PlacesAutocomplete
                                                        value={field.value || ''}
                                                        onChange={field.onChange}
                                                        placeholder="Dirección"
                                                        className="col-span-2"
                                                        onBlur={() => handleSuggestPrt(index)}
                                                    />
                                                )}
                                            />
                                            <Input placeholder="Referencia" {...register(`prestaciones.${index}.originRef`)} />
                                        </div>
                                    </div>
                                    
                                     {isAirport && (
                                        <div className="space-y-2 animate-in fade-in-50">
                                            <Label className="font-semibold">Terminal Aeropuerto</Label>
                                            <Controller
                                                name={`prestaciones.${index}.terminal`}
                                                control={control}
                                                render={({ field }) => (
                                                    <RadioGroup 
                                                        onValueChange={(value) => {
                                                            field.onChange(value);
                                                            const originField = getValues(`prestaciones.${index}.origin`);
                                                            const destField = getValues(`prestaciones.${index}.destination`);
                                                            const terminalText = `Terminal ${value}`;
                                                            const airportAddress = 'AEROPUERTO SCL, PUDAHUEL';

                                                            if ((originField || '').toUpperCase().includes(airportAddress)) {
                                                                setValue(`prestaciones.${index}.originRef`, terminalText);
                                                            }
                                                            if ((destField || '').toUpperCase().includes(airportAddress)) {
                                                                setValue(`prestaciones.${index}.destinationRef`, terminalText);
                                                            }
                                                        }} 
                                                        value={field.value} 
                                                        className="flex gap-4 pt-1"
                                                    >
                                                        <div className="flex items-center space-x-2"><RadioGroupItem value="NACIONAL" id={`nac-${index}`} /><Label htmlFor={`nac-${index}`} className="font-normal">Nacional</Label></div>
                                                        <div className="flex items-center space-x-2"><RadioGroupItem value="INTERNACIONAL" id={`int-${index}`} /><Label htmlFor={`int-${index}`} className="font-normal">Internacional</Label></div>
                                                    </RadioGroup>
                                                )}
                                            />
                                        </div>
                                    )}

                                    {isRTService && (
                                         <div className="space-y-4 rounded-lg border p-4 mt-4 bg-muted/20">
                                            <Button type="button" onClick={() => handleSuggestPrt(index)} disabled={isSuggesting[index]}>
                                                {isSuggesting[index] ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                                                Sugerir PRT más cercana
                                            </Button>
                                            {suggestions[index] && (
                                                <Alert>
                                                    <Sparkles className="h-4 w-4" />
                                                    <AlertTitle>Sugerencia</AlertTitle>
                                                    <AlertDescription>
                                                        La planta más cercana es <strong>{suggestions[index]!.name}</strong> a {suggestions[index]!.distance.toFixed(1)} km.
                                                        <p className="text-xs text-muted-foreground">{suggestions[index]!.address}</p>
                                                        <Button size="sm" variant="link" type="button" className="p-0 h-auto" onClick={() => {
                                                            setValue(`prestaciones.${index}.destination`, suggestions[index]!.address, { shouldDirty: true });
                                                            setValue(`prestaciones.${index}.destinationRef`, suggestions[index]!.name, { shouldDirty: true });
                                                        }}>
                                                            Usar esta dirección como destino
                                                        </Button>
                                                    </AlertDescription>
                                                </Alert>
                                            )}
                                        </div>
                                    )}

                                    <div className="space-y-2">
                                        <Label>Dirección Destino</Label>
                                        <div className="grid grid-cols-3 gap-4">
                                            <Controller
                                                name={`prestaciones.${index}.destination`}
                                                control={control}
                                                render={({ field }) => (
                                                    <PlacesAutocomplete
                                                        value={field.value || ''}
                                                        onChange={field.onChange}
                                                        placeholder="Dirección"
                                                        className="col-span-2"
                                                    />
                                                )}
                                            />
                                            <Input placeholder="Referencia" {...register(`prestaciones.${index}.destinationRef`)} />
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Observaciones de la prestación</Label>
                                        <Textarea rows={2} {...register(`prestaciones.${index}.notes`)} />
                                    </div>
                                </div>
                            )})}
                        </CardContent>
                    </Card>

                    <div className="flex justify-end gap-2 mt-4">
                        <Button type="button" variant="outline" asChild>
                            <Link href="/admin/monitor">Cancelar</Link>
                        </Button>
                        <Button type="submit" disabled={isSubmitting}>
                            {isSubmitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Guardando...</> : 'Guardar Expediente'}
                        </Button>
                    </div>
                </TabsContent>
            </Tabs>
        </form>
        <CreateManufacturerDialog
            isOpen={isCreateManufacturerOpen}
            setIsOpen={setIsCreateManufacturerOpen}
            onSuccess={(newId) => {
                setValue('vehicleManufacturerId', newId);
                setValue('vehicleModelId', ''); // Reset model
            }}
        />
        <CreateModelDialog
            isOpen={isCreateModelOpen}
            setIsOpen={setIsCreateModelOpen}
            manufacturerId={selectedManufacturerId}
            manufacturerName={selectedManufacturer?.name || ''}
            onSuccess={(newId) => {
                setValue('vehicleModelId', newId);
            }}
        />
      </>
    )
}