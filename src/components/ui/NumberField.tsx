import React, { useEffect, useState } from 'react';

interface Props {
  value: number;
  onChange: (value: number) => void;
  // Snaps back to this when the field is left empty or below it
  min?: number;
  maxDigits?: number;
  id?: string;
  ariaLabel?: string;
  placeholder?: string;
  invalid?: boolean;
  className?: string;
}

// A whole-number field that opens the phone's big number pad (the same one UPI apps use)
// and selects its contents on focus, so tapping it and typing replaces the old number.
export const NumberField: React.FC<Props> = ({
  value,
  onChange,
  min,
  maxDigits = 7,
  id,
  ariaLabel,
  placeholder,
  invalid = false,
  className = ''
}) => {
  const [text, setText] = useState(value ? String(value) : '');

  // Follow changes made from outside (quick chips, a picked shop's usual rate)
  useEffect(() => {
    setText((current) => (Number(current || 0) === value ? current : value ? String(value) : ''));
  }, [value]);

  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      enterKeyHint="done"
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      placeholder={placeholder}
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, '').slice(0, maxDigits);
        setText(digits);
        onChange(digits ? parseInt(digits, 10) : 0);
      }}
      onBlur={() => {
        if (min !== undefined && value < min) onChange(min);
      }}
      className={className}
    />
  );
};
