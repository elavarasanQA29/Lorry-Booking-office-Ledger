import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { pushBackLayer } from '../../lib/backStack';

// Sheets can stack (a picker over the edit sheet); the keyboard belongs to the top one
const openPanels: HTMLElement[] = [];

// Keeps a closing element mounted long enough to animate out.
export function usePresence(open: boolean, exitMs: number) {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      // The closed state has to be painted once before it can transition. A timer rather
      // than requestAnimationFrame, which never fires while the page is not being drawn.
      const timer = setTimeout(() => setVisible(true), 20);
      return () => clearTimeout(timer);
    }
    setVisible(false);
    const timer = setTimeout(() => setMounted(false), exitMs);
    return () => clearTimeout(timer);
  }, [open, exitMs]);

  return { mounted, visible };
}

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  children: React.ReactNode;
  // Hides the title bar when the content brings its own heading
  bare?: boolean;
  // A confirm sheet has its own Cancel button and needs no second way out in the corner
  showClose?: boolean;
}

// Bottom sheet: slides up from where the thumb already is.
export const Sheet: React.FC<Props> = ({
  open,
  onClose,
  title,
  closeLabel,
  children,
  bare = false,
  showClose = true,
}) => {
  const { mounted, visible } = usePresence(open, 220);
  const panelRef = useRef<HTMLDivElement>(null);

  // Keep showing the last content while the sheet slides away
  const lastChildren = useRef(children);
  if (open) lastChildren.current = children;

  // Parents pass a fresh onClose on every render; reading it through a ref keeps the
  // effect below from re-running (and pulling focus out of a field) while someone types.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // The phone's back gesture closes the sheet instead of leaving the app
  useEffect(() => {
    if (!open) return;
    return pushBackLayer(() => onCloseRef.current());
  }, [open]);

  useEffect(() => {
    // Wait for the panel to exist before moving focus into it
    if (!open || !mounted) return;
    const panel = panelRef.current;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel?.focus({ preventScroll: true });
    if (panel) openPanels.push(panel);

    const onKeyDown = (e: KeyboardEvent) => {
      if (openPanels[openPanels.length - 1] !== panel) return;
      if (e.key === 'Escape') onCloseRef.current();
      if (e.key === 'Tab') {
        const focusable = panelRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
        );
        if (!focusable?.length) {
          e.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === panelRef.current)
        ) {
          e.preventDefault();
          last.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last ||
            document.activeElement === panelRef.current)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (panel) openPanels.splice(openPanels.indexOf(panel), 1);
      document.body.style.overflow = previousOverflow;
      // Hand focus back, unless closing already put it somewhere on purpose (picking
      // "other goods" opens the field to type in, and the keyboard with it)
      const active = document.activeElement;
      if (!active || active === document.body || panel?.contains(active))
        previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open, mounted]);

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center">
      <div className="sheet-backdrop" data-open={visible} onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-open={visible}
        className="sheet-panel relative flex max-h-[92dvh] w-full max-w-[480px] flex-col rounded-t-[28px] bg-paper-50 shadow-lift outline-none"
      >
        <div
          className="mx-auto mt-2.5 h-1.5 w-11 flex-shrink-0 rounded-full bg-paper-300"
          aria-hidden="true"
        />

        {bare ? (
          showClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="icon-btn absolute right-3 top-3 z-10 bg-paper-200"
            >
              <X className="h-5 w-5" />
            </button>
          )
        ) : (
          <div className="flex flex-shrink-0 items-center justify-between gap-3 pb-1 pl-5 pr-3 pt-2">
            <h2 className="text-[19px] font-extrabold leading-snug text-ink">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="icon-btn bg-paper-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        )}

        <div
          className="overflow-y-auto overscroll-contain px-5 pt-2"
          style={{ paddingBottom: 'calc(20px + var(--safe-b))' }}
        >
          {lastChildren.current}
        </div>
      </div>
    </div>,
    document.body,
  );
};
