import React from 'react';
import { Phone } from 'lucide-react';

// A phone number that rings it when tapped (opens the phone's dialer)
export const CallLink: React.FC<{
  phone: string;
  label: string;
  className?: string;
}> = ({ phone, label, className = '' }) => (
  <a
    href={`tel:${phone.replace(/[^\d+]/g, '')}`}
    aria-label={`${label} ${phone}`}
    className={`press inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-leaf-50 px-3 text-[14.5px] font-bold text-leaf-700 ${className}`}
  >
    <Phone className="h-4 w-4 flex-shrink-0" strokeWidth={2.6} />
    <span className="whitespace-nowrap">{phone}</span>
  </a>
);
