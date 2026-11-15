import React from 'react';
import type {
  BookingEntry,
  GoodsMasterItem,
  Language,
  ReceiverMasterItem,
} from '../types';
import { translations } from '../i18n/translations';
import { BookingForm } from './BookingForm';
import { Sheet } from './ui/Sheet';

interface Props {
  booking: BookingEntry;
  lang: Language;
  receivers: ReceiverMasterItem[];
  goods: GoodsMasterItem[];
  onClose: () => void;
  onSave: (id: number, entry: Partial<BookingEntry>) => Promise<void>;
}
export const EditBookingModal: React.FC<Props> = ({
  booking,
  lang,
  receivers,
  goods,
  onClose,
  onSave,
}) => (
  <Sheet
    open
    onClose={onClose}
    title={translations[lang].editBookingTitle}
    closeLabel={translations[lang].cancel}
  >
    <BookingForm
      key={booking.id}
      lang={lang}
      receivers={receivers}
      goods={goods}
      currentDate={booking.date}
      initialBooking={booking}
      onSave={async (entry) => {
        if (booking.id === undefined) return;
        await onSave(booking.id, {
          ...entry,
          isCollected: entry.paymentStatus === 'PAID',
          notes: booking.notes,
        });
        onClose();
      }}
    />
  </Sheet>
);
