'use client';

import React, { useState, useEffect } from 'react';
import { Sun, Cloud, CloudRain, CloudSnow, CloudLightning, Wind, Loader2 } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
// --- IMPORTACIÓN CRÍTICA PARA SOLUCIONAR EL ERROR ---
import { Skeleton } from "@/components/ui/skeleton";

interface WeatherData {
  main: {
    temp: number;
  };
  weather: {
    id: number;
    main: string;
    description: string;
  }[];
  name: string;
}

const getWeatherIcon = (weatherId: number) => {
    if (weatherId >= 200 && weatherId < 300) return CloudLightning; // Tormenta
    if (weatherId >= 300 && weatherId < 400) return CloudRain;      // Llovizna
    if (weatherId >= 500 && weatherId < 600) return CloudRain;      // Lluvia
    if (weatherId >= 600 && weatherId < 700) return CloudSnow;      // Nieve
    if (weatherId >= 700 && weatherId < 800) return Wind;           // Neblina/Viento
    if (weatherId === 800) return Sun;                              // Despejado
    if (weatherId > 800) return Cloud;                              // Nublado
    return Sun;                                                     // Por defecto
};

export function StatusBar() {
  const [time, setTime] = useState('');
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(true);

  // Reloj Oficial Santiago (Chile)
  useEffect(() => {
    const timerId = setInterval(() => {
      const santiagoTime = new Date().toLocaleTimeString('es-CL', {
        timeZone: 'America/Santiago',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });
      setTime(santiagoTime);
    }, 1000);

    return () => clearInterval(timerId);
  }, []);

  // Clima dinámico por ubicación
  useEffect(() => {
    const fetchWeather = async (lat: number, lon: number) => {
      setLoadingWeather(true);
      const apiKey = process.env.NEXT_PUBLIC_OPENWEATHER_API_KEY;
      
      if (!apiKey || apiKey === 'tu_api_key_aqui') {
        console.warn("API Key de OpenWeatherMap no configurada.");
        setLoadingWeather(false);
        return;
      }

      try {
        const response = await fetch(
          `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&appid=${apiKey}&units=metric&lang=es`
        );
        if (!response.ok) throw new Error('Error al obtener clima');
        const data = await response.json();
        setWeather(data);
      } catch (error) {
        console.error("Error fetching weather:", error);
        setWeather(null);
      } finally {
        setLoadingWeather(false);
      }
    };

    const getLocation = () => {
      if (typeof window !== "undefined" && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            fetchWeather(position.coords.latitude, position.coords.longitude);
          },
          (error) => {
            console.warn(`Error de ubicación: ${error.message}. Usando Pudahuel por defecto.`);
            // Santiago (Pudahuel) como respaldo
            fetchWeather(-33.393, -70.7858);
          }
        );
      } else {
        fetchWeather(-33.393, -70.7858);
      }
    };

    getLocation();
  }, []);

  const WeatherIcon = weather ? getWeatherIcon(weather.weather[0].id) : Loader2;

  return (
    <div className="flex items-center gap-4 text-sm text-primary-foreground/90">
      {/* Widget de Clima */}
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="flex items-center gap-2 cursor-help transition-opacity hover:opacity-100 opacity-80">
              {loadingWeather ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <WeatherIcon className="h-5 w-5" />
              )}
              {weather && (
                <span className="font-medium">{Math.round(weather.main.temp)}°C</span>
              )}
            </div>
          </TooltipTrigger>
          <TooltipContent className="bg-popover text-popover-foreground">
            {loadingWeather ? (
              <p>Cargando clima...</p>
            ) : weather ? (
              <p className="capitalize">{weather.name}: {weather.weather[0].description}</p>
            ) : (
              <p>Clima no disponible</p>
            )}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      {/* Reloj Digital */}
      <div className="font-mono tabular-nums tracking-wider hidden md:block min-w-[80px]">
        {time || <Skeleton className="h-5 w-20 bg-white/20" />}
      </div>
    </div>
  );
}