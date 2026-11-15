import React, { useRef, useState } from 'react';
import { Check, type LucideIcon } from 'lucide-react';
import type { ExpenseCategory, ExpenseEntry, Language } from '../types';
import { translations } from '../i18n/translations';
import { Sheet } from './ui/Sheet';
import { NumberField } from './ui/NumberField';
import { toast } from './ui/Toast';

interface Props {
  expense: ExpenseEntry;
  lang: Language;
  categories: readonly { key: ExpenseCategory; label: string; Icon: LucideIcon }[];
  onClose: () => void;
  onSave: (
    id: number,
    changes: Pick<ExpenseEntry, 'category' | 'amount' | 'notes'>,
  ) => Promise<void>;
}

// A saved expense, opened to fix its kind, amount or note
export const EditExpenseSheet: React.FC<Props> = ({
  expense,
  lang,
  categories,
  onClose,
  onSave,
}) => {
  const t = translations[lang];
  const [category, setCategory] = useState(expense.category);
  const [amount, setAmount] = useState(expense.amount);
  const [notes, setNotes] = useState(expense.notes ?? '');
  const [amountMissing, setAmountMissing] = useState(false);
  const saving = useRef(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (expense.id === undefined || saving.current) return;
    if (!Number.isFinite(amount) || amount <= 0) {
      setAmountMissing(true);
      return;
    }
    saving.current = true;
    try {
      await onSave(expense.id, { category, amount, notes: notes.trim() });
      onClose();
    } catch {
      toast(t.saveFailed);
    } finally {
      saving.current = false;
    }
  };

  return (
    <Sheet open onClose={onClose} title={t.editExpenseTitle} closeLabel={t.cancel}>
      <form onSubmit={submit} noValidate className="pt-1">
        <div
          role="radiogroup"
          aria-label={t.editExpenseTitle}
          className="grid grid-cols-2 gap-2"
        >
          {categories.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={category === key}
              onClick={() => setCategory(key)}
              className={`tile min-h-[60px] flex-row justify-start gap-2.5 px-3 text-left ${key === 'OFFICE_ASSISTANT' ? 'col-span-2' : ''}`}
            >
              <Icon className="h-6 w-6 flex-shrink-0" />
              <span className="text-[15px] font-bold leading-tight">{label}</span>
            </button>
          ))}
        </div>

        <label htmlFor="edit-expense-amount" className="label mt-4">
          {t.amount}
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[22px] font-bold text-ink-400">
            ₹
          </span>
          <NumberField
            id="edit-expense-amount"
            value={amount}
            onChange={(value) => {
              setAmount(value);
              setAmountMissing(false);
            }}
            invalid={amountMissing}
            className="field h-[60px] pl-11 text-[26px] font-extrabold"
          />
        </div>

        <label
          htmlFor="edit-expense-note"
          className="label mt-3 flex items-baseline justify-between gap-2"
        >
          <span>{t.expenseNote}</span>
          <span className="text-[13px] font-medium text-ink-400">{t.optional}</span>
        </label>
        <input
          id="edit-expense-note"
          type="text"
          autoComplete="off"
          enterKeyHint="done"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="field min-h-[50px] text-[16px]"
        />

        <button type="submit" className="btn btn-primary mt-4 w-full">
          <Check className="h-5 w-5" strokeWidth={3} />
          <span>{t.saveChanges}</span>
        </button>
      </form>
    </Sheet>
  );
};
