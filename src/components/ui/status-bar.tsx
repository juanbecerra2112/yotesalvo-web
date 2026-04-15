'use client';

import React, { useState, useEffect } from 'react';
import { Sun, Cloud, CloudRain, CloudSnow, CloudLightning, Wind, Loader2 } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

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

const weatherIconMap: { [key: string]: React.ElementType } = {
  'Thunderstorm': CloudLightning,
  'Drizzle': CloudRain,
  'Rain': CloudRain,
  'Snow': CloudSnow,
  'Clear': Sun,
  'Clouds': Cloud,
};

const getWeatherIcon = (weatherId: number) => {
    if (weatherId >= 200 && weatherId < 300) return CloudLightning; // Thunderstorm
    if (weatherId >= 300 && weatherId < 400) return CloudRain; // Drizzle
    if (weatherId >= 500 && weatherId < 600) return CloudRain; // Rain
    if (weatherId >= 600 && weatherId < 700) return CloudSnow; // Snow
    if (weatherId >= 700 && weatherId < 800) return Wind; // Atmosphere (Mist, Smoke, etc.)
    if (weatherId === 800) return Sun; // Clear
    if (weatherId > 800) return Cloud; // Clouds
    return Sun; // Default
};


export function StatusBar() {
  const [time, setTime] = useState('');
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(true);

  // Clock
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

  // Weather
  useEffect(() => {
    const fetchWeather = async (lat: number, lon: number) => {
      setLoadingWeather(true);
      const apiKey = process.env.NEXT_PUBLIC_OPENWEATHER_API_KEY;
      if (!apiKey || apiKey === 'tu_api_key_aqui') {
        console.warn("OpenWeatherMap API key not configured.");
        setLoadingWeather(false);
        return;
      }

      try {
        const response = await fetch(
          `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lon}&appid=${apiKey}&units=metric&lang=es`
        );
        if (!response.ok) throw new Error('Failed to fetch weather');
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
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            fetchWeather(position.coords.latitude, position.coords.longitude);
          },
          (error) => {
            console.warn(`Geolocation error: ${error.message}. Defaulting to Santiago.`);
            // Default to Santiago (Pudahuel) on error/denial
            fetchWeather(-33.393, -70.7858);
          }
        );
      } else {
        console.warn("Geolocation not supported. Defaulting to Santiago.");
        fetchWeather(-33.393, -70.7858);
      }
    };

    getLocation();
  }, []);

  const WeatherIcon = weather ? getWeatherIcon(weather.weather[0].id) : Loader2;

  return (
    <div className="flex items-center gap-4 text-sm text-primary-foreground/90">
      {/* Weather */}
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="flex items-center gap-2 cursor-help">
              {loadingWeather ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <WeatherIcon className="h-5 w-5" />
              )}
              {weather && (
                <span>{Math.round(weather.main.temp)}°C</span>
              )}
            </div>
          </TooltipTrigger>
          <TooltipContent>
            {loadingWeather ? <p>Cargando clima...</p> : weather ? 
                <p>{weather.name}: {weather.weather[0].description}</p> :
                <p>No se pudo cargar el clima.</p>
            }
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      {/* Clock */}
      <div className="font-mono tabular-nums tracking-wider hidden md:block">
        {time || <Skeleton className="h-5 w-20 bg-white/20" />}
      </div>
    </div>
  );
}
