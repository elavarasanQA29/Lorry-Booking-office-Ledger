import React from 'react';
import { Delete } from 'lucide-react';

interface Props {
  value: number;
  onChange: (val: number) => void;
}

export const UpiKeypad: React.FC<Props> = ({ value, onChange }) => {
  const handleDigit = (digit: string) => {
    const currentStr = value === 0 ? '' : value.toString();
    if (digit === '00') {
      if (currentStr === '') return;
      const next = parseInt(currentStr + '00', 10);
      if (next <= 100000) onChange(next);
      return;
    }
    const nextStr = currentStr + digit;
    const next = parseInt(nextStr, 10);
    if (!isNaN(next) && next <= 100000) {
      onChange(next);
    }
  };

  const handleBackspace = () => {
    const str = value.toString();
    if (str.length <= 1) {
      onChange(0);
    } else {
      onChange(parseInt(str.slice(0, -1), 10));
    }
  };

  const handleClear = () => {
    onChange(0);
  };

  const handleAddQuick = (amount: number) => {
    onChange(value + amount);
  };

  return (
    <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
      {/* Display Value in Big Text */}
      <div className="bg-white rounded-xl p-3 border border-slate-300 mb-3 shadow-inner flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-500">தொகை / Amount:</span>
        <div className="flex items-baseline space-x-1">
          <span className="text-xl font-bold text-blue-800">₹</span>
          <span className="text-3xl font-extrabold text-blue-900 tracking-tight">
            {value.toLocaleString('en-IN')}
          </span>
        </div>
      </div>

      {/* Quick Add Chips */}
      <div className="grid grid-cols-3 gap-1.5 mb-2.5">
        <button
          type="button"
          onClick={() => handleAddQuick(50)}
          className="bg-blue-100/70 hover:bg-blue-200 active:bg-blue-300 text-blue-800 font-bold py-1.5 rounded-lg text-xs transition-colors"
        >
          + ₹50
        </button>
        <button
          type="button"
          onClick={() => handleAddQuick(100)}
          className="bg-blue-100/70 hover:bg-blue-200 active:bg-blue-300 text-blue-800 font-bold py-1.5 rounded-lg text-xs transition-colors"
        >
          + ₹100
        </button>
        <button
          type="button"
          onClick={() => handleAddQuick(200)}
          className="bg-blue-100/70 hover:bg-blue-200 active:bg-blue-300 text-blue-800 font-bold py-1.5 rounded-lg text-xs transition-colors"
        >
          + ₹200
        </button>
      </div>

      {/* 3x4 Dialpad */}
      <div className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            onClick={() => handleDigit(digit)}
            className="h-12 bg-white hover:bg-slate-100 active:bg-blue-100 active:text-blue-700 text-slate-800 font-bold text-xl rounded-xl border border-slate-300/80 shadow-sm transition-transform active:scale-95 flex items-center justify-center"
          >
            {digit}
          </button>
        ))}
        
        {/* Clear Button */}
        <button
          type="button"
          onClick={handleClear}
          className="h-12 bg-rose-50 hover:bg-rose-100 active:bg-rose-200 text-rose-700 font-bold text-sm rounded-xl border border-rose-200 shadow-sm transition-transform active:scale-95 flex items-center justify-center"
        >
          C
        </button>

        {/* Zero */}
        <button
          type="button"
          onClick={() => handleDigit('0')}
          className="h-12 bg-white hover:bg-slate-100 active:bg-blue-100 active:text-blue-700 text-slate-800 font-bold text-xl rounded-xl border border-slate-300/80 shadow-sm transition-transform active:scale-95 flex items-center justify-center"
        >
          0
        </button>

        {/* Backspace */}
        <button
          type="button"
          onClick={handleBackspace}
          className="h-12 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 font-bold rounded-xl border border-slate-300 shadow-sm transition-transform active:scale-95 flex items-center justify-center"
        >
          <Delete className="w-5 h-5 text-slate-600" />
        </button>
      </div>
    </div>
  );
};
