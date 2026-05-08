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

export const PlacesAutocomplete: React.FC<PlacesAutocompleteProps> = ({
  value,
  onChange,
  placeholder,
  className,
  onBlur,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const autocompleteRef = useRef<google.maps.places.Autocomplete | null>(null);

  useEffect(() => {
    if (typeof window.google === 'undefined' || !inputRef.current) {
      return;
    }

    // Create a local reference for robust cleanup
    const currentInput = inputRef.current;

    if (!autocompleteRef.current) {
      autocompleteRef.current = new window.google.maps.places.Autocomplete(
        currentInput,
        {
          types: ['establishment', 'geocode'],
          componentRestrictions: { country: 'cl' }, // Restrict to Chile
          fields: ['formatted_address'],
        }
      );
    }

    const listener = autocompleteRef.current.addListener('place_changed', () => {
      const place = autocompleteRef.current?.getPlace();
      if (place && place.formatted_address) {
        onChange(place.formatted_address);
      }
    });

    return () => {
      if (listener) {
        window.google?.maps?.event?.removeListener(listener);
      }
      
      // Cleanup the global Google Maps dropdown containers
      // This is a crucial fix for 'removeChild' errors when navigating
      const pacContainers = document.querySelectorAll('.pac-container');
      pacContainers.forEach(container => {
        if (container && container.parentNode) {
            container.parentNode.removeChild(container);
        }
      });
    };
  }, [onChange]);
  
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
    />
  );
};
