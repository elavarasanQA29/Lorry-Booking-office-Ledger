import React, { useRef } from 'react';
import { Check, ChevronDown, Mic, MicOff, Plus, Search, X } from 'lucide-react';
import { Sheet } from './Sheet';

export interface PickerOption {
  id: string | number;
  value: string;
  label: string;
  // The usual rate, shown at the end of the row
  note?: string;
}

// The closed dropdown: reads like a field, opens the list
export const PickerField: React.FC<{
  label: string;
  value?: string;
  placeholder: string;
  invalid?: boolean;
  onOpen: () => void;
}> = ({ label, value, placeholder, invalid, onOpen }) => (
  <button
    type="button"
    aria-haspopup="dialog"
    aria-label={label}
    aria-invalid={invalid || undefined}
    onClick={onOpen}
    className="field flex items-center gap-3 text-left active:bg-paper-100"
  >
    <span
      className={`min-w-0 flex-1 truncate ${value ? '' : 'font-medium text-ink-400'}`}
    >
      {value || placeholder}
    </span>
    <ChevronDown
      className="h-5 w-5 flex-shrink-0 text-ink-500"
      strokeWidth={2.6}
    />
  </button>
);

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  options: PickerOption[];
  selected?: string;
  onSelect: (value: string) => void;
  // The line at the top is typed into. It narrows the list, and what it holds can be
  // used as it stands when the list does not have it. The form owns the text, so a
  // spoken name can be put there as well.
  text: string;
  onText: (text: string) => void;
  typeLabel: string;
  // Names the row that takes the typed text ("other goods")
  newLabel: string;
  onNew: (text: string) => void;
  emptyLabel: string;
  // Speaking the name instead of typing it
  mic?: {
    listening: boolean;
    onToggle: () => void;
    label: string;
    listeningLabel: string;
    error?: string;
  };
}

const rowClass = (selected: boolean) =>
  `press flex min-h-[56px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${
    selected ? 'bg-pen-50 text-pen-800' : 'text-ink'
  }`;

// The open dropdown: a list that stays usable however long the masters grow
export const PickerSheet: React.FC<Props> = ({
  open,
  onClose,
  title,
  closeLabel,
  options,
  selected,
  onSelect,
  text,
  onText,
  typeLabel,
  newLabel,
  onNew,
  emptyLabel,
  mic,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const typed = text.trim();
  const term = typed.toLowerCase();
  const shown = term
    ? options.filter((option) => option.value.toLowerCase().includes(term))
    : options;
  // A listed name typed out in full is that entry, not a new one
  const listed = options.some(
    (option) =>
      option.value.toLowerCase() === term ||
      option.label.toLowerCase() === term,
  );

  return (
    <Sheet open={open} onClose={onClose} title={title} closeLabel={closeLabel}>
      <div className="sticky top-0 z-10 -mt-2 bg-paper-50 pb-2 pt-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-400" />
          <input
            ref={inputRef}
            type="text"
            autoComplete="off"
            // "Done" only puts the keyboard away, so the list can be seen. A new name
            // is taken by tapping its row, never by accident.
            enterKeyHint="search"
            aria-label={typeLabel}
            value={text}
            onChange={(e) => onText(e.target.value)}
            placeholder={mic?.listening ? mic.listeningLabel : typeLabel}
            className={`field min-h-[52px] pl-12 text-[16px] ${
              mic && text ? 'pr-[92px]' : 'pr-[52px]'
            }`}
          />
          <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center">
            {text && (
              <button
                type="button"
                onClick={() => {
                  onText('');
                  inputRef.current?.focus();
                }}
                aria-label={closeLabel}
                className="icon-btn h-10 w-10"
              >
                <X className="h-5 w-5" />
              </button>
            )}
            {mic && (
              <button
                type="button"
                onClick={mic.onToggle}
                aria-pressed={mic.listening}
                aria-label={mic.label}
                className={`press flex h-10 w-10 items-center justify-center rounded-full ${
                  mic.listening
                    ? 'bg-pen-600 text-white'
                    : 'bg-pen-50 text-pen-700 dark:text-pen-800'
                }`}
              >
                {mic.listening ? (
                  <MicOff className="h-5 w-5" />
                ) : (
                  <Mic className="h-5 w-5" />
                )}
              </button>
            )}
          </div>
        </div>
        {mic?.error && (
          <p
            role="status"
            className="mt-2 text-[14px] font-semibold text-kumkum-700"
          >
            {mic.error}
          </p>
        )}
      </div>

      <ul className="divide-y divide-paper-200">
        {/* The line for a name the list does not have. Empty, it leads to the type
            line; once something is typed, it takes that. */}
        {!listed && (
          <li className="py-0.5">
            <button
              type="button"
              onClick={() => {
                if (!typed) {
                  inputRef.current?.focus();
                  return;
                }
                onNew(typed);
                onClose();
              }}
              className={rowClass(false)}
            >
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-pen-50 text-pen-700 dark:text-pen-800">
                <Plus className="h-5 w-5" strokeWidth={2.8} />
              </span>
              {typed ? (
                <span className="min-w-0 flex-1">
                  <span className="block text-[16.5px] font-bold leading-snug [overflow-wrap:anywhere]">
                    {typed}
                  </span>
                  <span className="block text-[13px] font-semibold leading-snug text-ink-500">
                    {newLabel}
                  </span>
                </span>
              ) : (
                <span className="min-w-0 flex-1 text-[16.5px] font-bold leading-snug">
                  {newLabel}
                </span>
              )}
            </button>
          </li>
        )}

        {shown.map((option) => {
          const isSelected = option.value === selected;
          return (
            <li key={option.id} className="py-0.5">
              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  onSelect(option.value);
                  onClose();
                }}
                className={rowClass(isSelected)}
              >
                <span className="min-w-0 flex-1 text-[16.5px] font-bold leading-snug [overflow-wrap:anywhere]">
                  {option.label}
                </span>
                {option.note && (
                  <span
                    className={`flex-shrink-0 text-[15px] font-bold ${isSelected ? '' : 'text-ink-500'}`}
                  >
                    {option.note}
                  </span>
                )}
                {isSelected && (
                  <Check className="h-5 w-5 flex-shrink-0" strokeWidth={3} />
                )}
              </button>
            </li>
          );
        })}

        {term && shown.length === 0 && (
          <li className="px-3 py-5 text-center text-[15px] font-semibold text-ink-400">
            {emptyLabel}
          </li>
        )}
      </ul>
    </Sheet>
  );
};
