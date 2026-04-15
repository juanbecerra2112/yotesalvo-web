
'use client';

import * as React from 'react';
import { Input } from './input';
import { cn } from '@/lib/utils';

interface FormattedNumberInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  value?: number;
  onValueChange: (value: number | undefined) => void;
}

const FormattedNumberInput = React.forwardRef<HTMLInputElement, FormattedNumberInputProps>(
  ({ className, value, onValueChange, ...props }, ref) => {

    const format = (num?: number) => {
      if (num === undefined || num === null) return '';
      return num.toLocaleString('es-CL');
    };

    const parse = (str: string): number | undefined => {
      const cleaned = str.replace(/\D/g, ''); // Remove all non-digits
      if (cleaned === '') return undefined;
      const num = parseInt(cleaned, 10);
      return isNaN(num) ? undefined : num;
    };

    const [displayValue, setDisplayValue] = React.useState(format(value));

    React.useEffect(() => {
        // When the value prop changes from outside, update the display value
        // This is important if the form is reset or populated programmatically
        if (parse(displayValue) !== value) {
            setDisplayValue(format(value));
        }
    }, [value]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const rawValue = e.target.value;
      const numericValue = parse(rawValue);
      // Allow user to type freely, but propagate the numeric value up
      setDisplayValue(rawValue);
      onValueChange(numericValue);
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      // On blur, re-format the input to have separators
      const numericValue = parse(e.target.value);
      setDisplayValue(format(numericValue));
      if (props.onBlur) {
        props.onBlur(e);
      }
    };

    return (
      <Input
        ref={ref}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        className={cn('font-mono', className)}
        value={displayValue}
        onChange={handleChange}
        onBlur={handleBlur}
        {...props}
      />
    );
  }
);

FormattedNumberInput.displayName = 'FormattedNumberInput';
export { FormattedNumberInput };
