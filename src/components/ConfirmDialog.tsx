import React from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import type { Language } from '../types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  lang: Language;
  /** e.g. parcel #, expense name, shop name shown inside the warning box */
  itemName?: string;
  /** Override title/message when a specific context needs it */
  title?: string;
  message?: string;
}

export const ConfirmDialog: React.FC<Props> = ({
  isOpen,
  onClose,
  onConfirm,
  lang,
  itemName,
  title,
  message,
}) => {
  if (!isOpen) return null;

  const defaultTitle = lang === 'ta' ? 'நீக்குவதை உறுதி செய்க?' : 'Confirm Delete?';
  const defaultMessage =
    lang === 'ta'
      ? 'இந்த பதிவை நிரந்தரமாக நீக்க வேண்டுமா? தவறுதலாக அழுத்தியிருந்தால் "வேண்டாம்" அழுத்தவும்.'
      : 'Permanently delete this record? If this was a mis-tap, press "Cancel".';
  const confirmLabel = lang === 'ta' ? 'ஆம், நீக்கு' : 'Yes, Delete';
  const cancelLabel = lang === 'ta' ? 'வேண்டாம்' : 'Cancel';

  const handleConfirm = async () => {
    await onConfirm();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
      role="alertdialog"
      aria-modal="true"
      aria-label={title ?? defaultTitle}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-xs shadow-2xl border-2 border-rose-200 dark:border-rose-900/60 overflow-hidden transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Warning header */}
        <div className="bg-rose-600 text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <span className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <h3 className="text-sm font-black leading-tight">{title ?? defaultTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded-full hover:bg-rose-500 text-white/90 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 leading-relaxed">
            {message ?? defaultMessage}
          </p>

          {itemName && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs font-bold text-rose-800 dark:text-rose-300 truncate">
              🗑️ {itemName}
            </div>
          )}

          {/* Big thumb-friendly buttons — confirm is deliberately red */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              autoFocus
              className="py-2.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 active:scale-95 transition-all border border-slate-200 dark:border-slate-700"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="py-2.5 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white shadow-md active:scale-95 transition-all flex items-center justify-center space-x-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
