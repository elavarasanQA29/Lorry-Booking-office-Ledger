import React from 'react';
import { Trash2, type LucideIcon } from 'lucide-react';
import { Sheet } from './Sheet';

interface Props {
  open: boolean;
  question: string;
  // What is about to be removed, so the wrong row is caught before it is gone
  detail?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  // Deleting is red with a bin; anything else (paying again) is the plain main button
  tone?: 'danger' | 'primary';
  icon?: LucideIcon;
}

export const ConfirmSheet: React.FC<Props> = ({
  open,
  question,
  detail,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  tone = 'danger',
  icon: Icon = Trash2
}) => {
  const danger = tone === 'danger';
  return (
    <Sheet open={open} onClose={onCancel} title={question} closeLabel={cancelLabel} bare showClose={false}>
      <div className="flex flex-col items-center pb-1 pt-3 text-center">
        <div
          className={`flex h-14 w-14 items-center justify-center rounded-full ${
            danger ? 'bg-kumkum-50 text-kumkum-600 dark:text-kumkum-700' : 'bg-pen-50 text-pen-600 dark:text-pen-800'
          }`}
        >
          <Icon className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-[19px] font-extrabold leading-snug text-ink">{question}</h2>
        {detail && <p className="mt-1.5 text-[16px] font-semibold text-ink-600">{detail}</p>}

        <div className="mt-6 grid w-full grid-cols-2 gap-3">
          <button type="button" onClick={onCancel} className="btn btn-quiet">
            {cancelLabel}
          </button>
          <button type="button" onClick={onConfirm} className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}>
            <Icon className="h-5 w-5" />
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </Sheet>
  );
};
