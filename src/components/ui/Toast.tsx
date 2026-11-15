import React, { useEffect, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { usePresence } from './Sheet';

interface ToastMessage {
  id: number;
  title: string;
  detail?: string;
}

// Call toast() from anywhere; <Toaster /> is mounted once in App.
let nextId = 1;
let listener: ((message: ToastMessage) => void) | null = null;

export function toast(title: string, detail?: string) {
  listener?.({ id: nextId++, title, detail });
}

const VISIBLE_MS = 2400;

export const Toaster: React.FC = () => {
  const [message, setMessage] = useState<ToastMessage | null>(null);
  const [open, setOpen] = useState(false);
  const { mounted, visible } = usePresence(open, 160);

  useEffect(() => {
    listener = (next) => {
      setMessage(next);
      setOpen(true);
    };
    return () => {
      listener = null;
    };
  }, []);

  // Restart the timer whenever a newer toast replaces the current one
  useEffect(() => {
    if (!open || !message) return;
    const timer = setTimeout(() => setOpen(false), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [open, message]);

  if (!mounted || !message) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] mx-auto flex w-full max-w-[480px] justify-center px-4"
      style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 76px)' }}
    >
      <div
        role="status"
        aria-live="polite"
        data-open={visible}
        className="toast flex max-w-full items-center gap-3 rounded-2xl bg-ink py-3 pl-3.5 pr-5 text-paper-50 shadow-lift"
      >
        <CircleCheck className="h-7 w-7 flex-shrink-0 text-leaf-200 dark:text-leaf-600" />
        <div className="min-w-0">
          <div className="text-[15px] font-bold leading-snug">{message.title}</div>
          {message.detail && (
            <div className="truncate text-[14px] font-medium leading-snug opacity-70">{message.detail}</div>
          )}
        </div>
      </div>
    </div>
  );
};
