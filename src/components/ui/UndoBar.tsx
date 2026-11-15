import React, { useEffect, useRef } from 'react';
import { RotateCcw } from 'lucide-react';

interface Props {
  message: string;
  undoLabel: string;
  onUndo: () => void;
  // Called when the chance to undo has passed
  onDone: () => void;
}

const UNDO_MS = 6000;

// A removed row can be put back for a few seconds. Shown at the top, away from the
// thumb that just tapped Delete, so it is read rather than hit by accident.
export const UndoBar: React.FC<Props> = ({ message, undoLabel, onUndo, onDone }) => {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  // A new message restarts the time
  useEffect(() => {
    const timer = setTimeout(() => onDoneRef.current(), UNDO_MS);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-4 z-[55] mx-auto flex max-w-[448px] items-center gap-3 rounded-2xl bg-ink p-3 text-paper-50 shadow-lift"
    >
      <span className="min-w-0 flex-1 text-[15px] font-semibold">{message}</span>
      <button type="button" onClick={onUndo} className="btn bg-paper-50 px-3 text-pen-800">
        <RotateCcw className="h-5 w-5" />
        {undoLabel}
      </button>
    </div>
  );
};
