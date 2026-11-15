import React from 'react';

interface Option<T extends string> {
  value: T;
  label: React.ReactNode;
}

interface Props<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: Option<T>[];
  ariaLabel: string;
}

// Two or three mutually exclusive choices sitting side by side.
export function Segmented<T extends string>({ value, onChange, options, ariaLabel }: Props<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="grid gap-1 rounded-2xl bg-paper-200 p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={`press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-center font-bold leading-tight ${
              options.length > 2 ? 'px-1 text-[13px]' : 'px-2 text-[14.5px]'
            } ${
              selected
                ? 'bg-paper-50 text-pen-800 shadow-card dark:bg-paper-300 dark:ring-1 dark:ring-paper-400/70'
                : 'text-ink-600'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
