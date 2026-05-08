'use client';

import React, { useRef, useEffect } from 'react';
import { Input } from './input';

interface PlacesAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
}

/**
 * Componente de autocompletado de direcciones usando Google Places API.
 * Diseñado para ser compatible con react-hook-form y limpiar correctamente el DOM.
 */
export const PlacesAutocomplete: React.FC<PlacesAutocompleteProps> = ({
  value,
  onChange,
  placeholder,
  className,
  onBlur,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);
  
  // TRUCO: Guardamos el onChange en un ref para no disparar el useEffect en cada teclazo
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    // Verificamos que Google Maps esté cargado y el input esté disponible
    if (typeof window.google === 'undefined' || !inputRef.current) {
      return;
    }

    const currentInput = inputRef.current;

    // Inicializamos el Autocomplete si no existe
    if (!autocompleteRef.current) {
      autocompleteRef.current = new window.google.maps.places.Autocomplete(
        currentInput,
        {
          // Restringimos a direcciones y establecimientos en Chile
          types: ['geocode', 'establishment'],
          componentRestrictions: { country: 'cl' },
          fields: ['formatted_address'],
        }
      );
    }

    // Listener para cuando se selecciona una dirección de la lista
    const listener = autocompleteRef.current.addListener('place_changed', () => {
      const place = autocompleteRef.current?.getPlace();
      if (place && place.formatted_address) {
        onChangeRef.current(place.formatted_address);
      }
    });

    // Cleanup: Se ejecuta SOLO cuando el componente desaparece de la pantalla
    return () => {
      if (listener) {
        window.google?.maps?.event?.removeListener(listener);
      }
      
      // Reseteamos la referencia para que pueda recrearse si el componente revive
      autocompleteRef.current = null;
      
      // Limpiamos la basura del DOM para evitar el error 'removeChild'
      const pacContainers = document.querySelectorAll('.pac-container');
      pacContainers.forEach(container => {
        if (container && container.parentNode) {
            container.parentNode.removeChild(container);
        }
      });
    };
  }, []); // <-- ARRAY VACÍO: La magia para que no se destruya al escribir

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value);
  };

  return (
    <Input
      ref={inputRef}
      value={value}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
      onBlur={onBlur}
      // Desactivamos el autocompletado nativo del navegador para no tapar el de Google
      autoComplete="off"
    />
  );
};