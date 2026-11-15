import React, { useRef, useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Banknote,
  CalendarClock,
  Check,
  HandCoins,
  Lock,
  Minus,
  Plus,
  Truck,
} from 'lucide-react';
import type {
  Language,
  DestinationTown,
  PaymentStatus,
  ReceiverMasterItem,
  GoodsMasterItem,
  BookingEntry,
} from '../types';
import { translations } from '../i18n/translations';
import { TOWNS, formatINR, splitName, townLabel } from '../lib/format';
import { toast } from './ui/Toast';
import { matchSpoken, useVoiceInput } from '../lib/useVoiceInput';
import { NumberField } from './ui/NumberField';
import { Segmented } from './ui/Segmented';
import { PickerField, PickerSheet } from './ui/PickerSheet';
import { db } from '../db';
import { shopKey, shopUsage } from '../lib/bookings';
import { businessToday, parseISODate, shiftISODate } from '../lib/date';

interface Props {
  lang: Language;
  receivers: ReceiverMasterItem[];
  goods: GoodsMasterItem[];
  onSave: (
    entry: Omit<BookingEntry, 'id' | 'serialNo' | 'createdAt'>,
  ) => Promise<void>;
  currentDate: string;
  initialBooking?: BookingEntry;
  // The open day's accounts are closed: nothing new is written on it
  dayClosed?: boolean;
}

// Town buttons are sized to their names (செங்கிப்பட்டி is twice as long as வல்லம்),
// and the route line above them puts each stop over the middle of its button.
const TOWN_FR = [1.3, 0.86, 1.08];
const TOWN_FR_TOTAL = TOWN_FR.reduce((sum, fr) => sum + fr, 0);
const TOWN_COLUMNS = TOWN_FR.map((fr) => `${fr}fr`).join(' ');
const TOWN_GAP_REM = 0.5;
// The quantity field takes 5 digits; the + buttons stop at the same limit
const MAX_QTY = 99999;

// Distance from the left edge of the row to the centre of town i's button
function stopOffset(i: number): string {
  const before = TOWN_FR.slice(0, i).reduce((sum, fr) => sum + fr, 0);
  const share = (before + TOWN_FR[i] / 2) / TOWN_FR_TOTAL;
  const gaps = (TOWN_FR.length - 1) * TOWN_GAP_REM;
  return `calc((100% - ${gaps}rem) * ${share.toFixed(4)} + ${i * TOWN_GAP_REM}rem)`;
}

const Step: React.FC<{
  num: number;
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}> = ({ num, title, aside, children }) => (
  <section className="px-4 py-5">
    <div className="mb-3.5 flex items-center gap-2.5">
      <span className="step-num">{num}</span>
      <h2 className="min-w-0 flex-1 text-[17px] font-extrabold leading-snug text-ink">
        {title}
      </h2>
      {aside}
    </div>
    {children}
  </section>
);

// A missed field shakes its head once. Done with the Web Animations API so the field
// itself is never re-mounted (which would drop the keyboard mid-typing).
function shake(el: HTMLElement | null) {
  if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    return;
  el.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-5px)' },
      { transform: 'translateX(4px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 320, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
  );
}

const RadioMark: React.FC<{ checked: boolean }> = ({ checked }) => (
  <span
    aria-hidden="true"
    className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-150 ${
      checked ? 'border-current bg-current' : 'border-paper-400'
    }`}
  >
    {checked && (
      <Check className="h-4 w-4 text-white dark:text-paper" strokeWidth={3.5} />
    )}
  </span>
);

export const BookingForm: React.FC<Props> = ({
  lang,
  receivers,
  goods,
  onSave,
  currentDate,
  initialBooking,
  dayClosed = false,
}) => {
  const t = translations[lang];
  // A new booking goes on the page that is open. When that is not today (looked back at
  // yesterday, or the app stayed open past 5 AM), say so before anything is written.
  const notToday = !initialBooking && currentDate !== businessToday();

  // 1. Destination
  const [destination, setDestination] = useState<DestinationTown>(
    initialBooking?.destination ?? 'THANJAVUR',
  );

  // 2. Receiver & Sender
  const [receiverShop, setReceiverShop] = useState(
    initialBooking?.receiverShop ?? '',
  );
  const [senderShop, setSenderShop] = useState(
    initialBooking?.senderShop ?? '',
  );
  // Shops and goods are picked from a list that opens over the form. A list still
  // works at sixty shops; a wall of buttons does not. A name the list does not have
  // is typed (or spoken) into the line at the top of that same list.
  const [picker, setPicker] = useState<'receiver' | 'goods' | null>(null);
  const [pickerText, setPickerText] = useState('');
  const openPicker = (which: 'receiver' | 'goods') => {
    setPickerText('');
    setPicker(which);
  };

  // 3. Goods
  const [itemType, setItemType] = useState(
    initialBooking?.itemType ?? 'அரிசி மூட்டை (Rice Bag)',
  );

  // 4. Quantity & Rate Calculation
  const [quantity, setQuantity] = useState<number>(
    initialBooking?.quantity ?? 1,
  );
  const [ratePerUnit, setRatePerUnit] = useState<number>(
    initialBooking?.ratePerUnit ?? 30,
  );
  const [isLumpSum, setIsLumpSum] = useState<boolean>(
    initialBooking?.isLumpSum ?? false,
  );
  const [lumpSumAmount, setLumpSumAmount] = useState<number>(
    initialBooking?.amount ?? 150,
  );

  // 5. Payment Mode (ONLY 2: PAID or TO_PAY)
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(
    initialBooking?.paymentStatus ?? 'TO_PAY',
  );

  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);

  // Missing fields are pointed out in place, in the page's own language
  const [errors, setErrors] = useState({ receiver: false, amount: false });
  const receiverBlockRef = useRef<HTMLDivElement>(null);
  const amountBlockRef = useRef<HTMLDivElement>(null);

  const townIndex = TOWNS.findIndex((town) => town.key === destination);

  // The last three months of bookings say which shops are booked most
  const recent = useLiveQuery(
    () =>
      db.bookings
        .where('date')
        .aboveOrEqual(shiftISODate(currentDate, -90))
        .toArray(),
    [currentDate],
  );
  const usage = useMemo(() => shopUsage(recent ?? []), [recent]);
  const timesBooked = (r: ReceiverMasterItem) =>
    usage.get(shopKey(r.town, r.shopName)) ?? 0;

  // Regular shops for the selected town, the most booked first
  const townReceivers = receivers
    .filter((r) => r.town === destination)
    .sort((a, b) => timesBooked(b) - timesBooked(a));
  // Shops booked more than once lately get a one-tap button under the field
  const regularShops = townReceivers
    .filter((r) => timesBooked(r) >= 2)
    .slice(0, 6);

  // A shop's usual goods is stored by its Tamil name alone, so match on that too
  const isGoodsSelected = (g: GoodsMasterItem) =>
    g.name === itemType || splitName(g.name, 'ta').primary === itemType;
  const pickedGoods = goods.find(isGoodsSelected);

  // Compute total freight amount
  const calculatedTotal = isLumpSum
    ? lumpSumAmount || 0
    : quantity * ratePerUnit;

  const handleSelectDestination = (town: DestinationTown) => {
    setDestination(town);
    // A regular shop belongs to one town; changing the town un-picks it
    const picked = receivers.find((r) => r.shopName === receiverShop);
    if (picked && picked.town !== town) setReceiverShop('');
  };

  // When user picks a regular shop, or writes a name that is not one
  const handleSelectReceiver = (shopName: string) => {
    setReceiverShop(shopName);
    setErrors((e) => ({ ...e, receiver: false }));
    // Only the shop: its goods, quantity and rate differ every day, so none is filled in
  };

  const voice = useVoiceInput(lang, (text) => {
    // A regular shop that was heard is picked with its town. Anything else is what the
    // phone thought it heard: it goes in the type line, to be read before it is used.
    const match = matchSpoken(text, receivers, (shop) => shop.shopName);
    if (!match) {
      setPickerText(text);
      return;
    }
    setDestination(match.town);
    handleSelectReceiver(match.shopName);
    setPicker(null);
  });
  // The same for the goods list
  const goodsVoice = useVoiceInput(lang, (text) => {
    const match = matchSpoken(text, goods, (g) => g.name);
    if (!match) {
      setPickerText(text);
      return;
    }
    handleSelectGoods(match.name);
    setPicker(null);
  });
  useEffect(() => {
    voice.stop();
    goodsVoice.stop();
  }, [currentDate, lang]);
  // Each microphone lives in its own list and stops listening when that closes
  useEffect(() => {
    if (picker !== 'receiver') voice.stop();
    if (picker !== 'goods') goodsVoice.stop();
  }, [picker]);

  // When user picks a goods type, or writes one that is not in the list
  const handleSelectGoods = (name: string) => {
    setItemType(name);
    const found = goods.find((g) => g.name === name);
    if (found && found.defaultRate) {
      setRatePerUnit(found.defaultRate);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (dayClosed && !initialBooking) {
      toast(t.dayClosedNoSave);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!itemType.trim()) { toast(t.invalidBooking); return; }

    const nextErrors = {
      receiver: !receiverShop.trim(),
      amount:
        !Number.isFinite(calculatedTotal) ||
        calculatedTotal <= 0 ||
        quantity < 1,
    };

    if (nextErrors.receiver || nextErrors.amount) {
      setErrors(nextErrors);
      const target = nextErrors.receiver
        ? receiverBlockRef.current
        : amountBlockRef.current;
      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (nextErrors.receiver) shake(receiverBlockRef.current);
      if (nextErrors.amount) shake(amountBlockRef.current);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      await onSave({
        date: currentDate,
        destination,
        receiverShop: receiverShop.trim(),
        senderShop: senderShop.trim() || t.counterBooking,
        itemType: itemType.trim(),
        quantity: Number(quantity) || 1,
        ratePerUnit: Number(ratePerUnit) || 0,
        isLumpSum,
        amount: calculatedTotal,
        paymentStatus,
        isCollected: paymentStatus === 'PAID',
      });
    } catch {
      toast(t.saveFailed);
      return;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
    if (initialBooking) return;

    navigator.vibrate?.(15);

    // Reset fields for next entry with clean defaults
    setReceiverShop('');
    setQuantity(1);
    if (isLumpSum) setLumpSumAmount(150);
    setErrors({ receiver: false, amount: false });

    // The next parcel starts from the top again
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      onKeyDown={(e) => {
        // "Done" on the phone keyboard closes it; only the Save button saves
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          e.target.blur();
        }
      }}
      className="divide-y divide-paper-300/70"
      style={{
        paddingBottom: initialBooking
          ? 0
          : 'calc(var(--nav-h) + var(--safe-b) + 96px)',
      }}
    >
      {dayClosed && !initialBooking && (
        <div
          role="status"
          className="mx-4 mt-4 flex items-start gap-2.5 rounded-2xl border-2 border-leaf-600/50 bg-leaf-50 px-4 py-3"
        >
          <Lock className="mt-0.5 h-5 w-5 flex-shrink-0 text-leaf-700" />
          <p className="text-[14.5px] font-bold leading-snug text-ink-700">
            {t.dayClosedNoSave}
          </p>
        </div>
      )}

      {notToday && (
        <div
          role="status"
          className="mx-4 mt-4 rounded-2xl border-2 border-marigold-400 bg-marigold-50 px-4 py-3"
        >
          <p className="flex items-center gap-2 text-[16px] font-extrabold text-marigold-900 dark:text-marigold-800">
            <CalendarClock className="h-5 w-5 flex-shrink-0" />
            {t.notTodayTitle}
          </p>
          <p className="mt-1 text-[14.5px] font-semibold text-ink-700">
            {t.notTodayNote}{' '}
            <b className="font-extrabold text-ink">
              {parseISODate(currentDate).toLocaleDateString(
                lang === 'ta' ? 'ta-IN' : 'en-IN',
                { weekday: 'long', day: 'numeric', month: 'long' },
              )}
            </b>
          </p>
        </div>
      )}

      {/* 1. Destination: the three stops on the daily route */}
      <Step
        num={1}
        title={t.destinationTitle}
        aside={
          <span className="text-[13px] font-semibold text-ink-500">
            {t.fromTrichy}
          </span>
        }
      >
        <div role="radiogroup" aria-label={t.destinationTitle}>
          {/* Route line: the lorry drives to the chosen town */}
          <div
            className="relative mb-2 h-9 [overflow-x:clip]"
            aria-hidden="true"
          >
            {/* The road still ahead */}
            <span
              className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-paper-300"
              style={{ width: stopOffset(TOWNS.length - 1) }}
            />
            {TOWNS.map((town, i) => (
              <span
                key={town.key}
                className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] transition-colors duration-300 ${
                  i < townIndex
                    ? 'border-pen-600 bg-pen-600'
                    : 'border-paper-400 bg-paper'
                }`}
                style={{ left: stopOffset(i) }}
              />
            ))}
            {/* The lorry, pulling the road it has covered behind it */}
            <div
              className="absolute inset-0 transition-transform duration-[420ms] ease-drawer"
              style={{ transform: `translateX(${stopOffset(townIndex)})` }}
            >
              <span className="absolute right-full top-1/2 h-[3px] w-full -translate-y-1/2 bg-pen-600" />
              <span className="absolute left-0 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-pen-600 text-white shadow-action">
                <Truck className="h-5 w-5" />
              </span>
            </div>
            {/* Trichy, where every trip starts */}
            <span className="absolute left-0 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-pen-600" />
          </div>

          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: TOWN_COLUMNS }}
          >
            {TOWNS.map((town) => (
              <button
                key={town.key}
                type="button"
                role="radio"
                aria-checked={destination === town.key}
                onClick={() => handleSelectDestination(town.key)}
                className="tile min-h-[68px] px-1 py-2"
              >
                <span className="text-[16px] font-extrabold leading-tight">
                  {town[lang]}
                </span>
                <span className="mt-0.5 text-[12.5px] font-semibold leading-tight opacity-70 dark:opacity-100">
                  {town[lang === 'ta' ? 'en' : 'ta']}
                </span>
              </button>
            ))}
          </div>
        </div>
      </Step>

      {/* 2. Receiver: one field. Its list has the regular shops and takes a new name. */}
      <Step num={2} title={t.receiverTitle}>
        <div ref={receiverBlockRef}>
          <PickerField
            label={t.receiverTitle}
            value={receiverShop && splitName(receiverShop, lang).primary}
            placeholder={t.receiverPickPlaceholder}
            invalid={errors.receiver}
            onOpen={() => openPicker('receiver')}
          />
          {errors.receiver && (
            <p
              role="alert"
              className="mt-2 text-[14.5px] font-bold text-kumkum-700"
            >
              {t.errReceiver}
            </p>
          )}
          {/* The shops of this town booked most lately, one tap each */}
          {regularShops.length > 0 && (
            <div className="mt-3">
              <p className="mb-1.5 text-[13px] font-semibold text-ink-500">
                {t.regularShops}
              </p>
              <div className="flex flex-wrap gap-2">
                {regularShops.map((rec) => (
                  <button
                    key={rec.id ?? rec.shopName}
                    type="button"
                    aria-pressed={receiverShop === rec.shopName}
                    onClick={() => handleSelectReceiver(rec.shopName)}
                    className="chip max-w-full px-3.5"
                  >
                    <span className="truncate">
                      {splitName(rec.shopName, lang).primary}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Sender Shop (Optional) */}
        <div className="mt-4">
          <label
            htmlFor="booking-sender"
            className="label flex items-baseline justify-between gap-2"
          >
            <span>{t.senderTitle}</span>
            <span className="text-[13px] font-medium text-ink-400">
              {t.optional}
            </span>
          </label>
          <input
            id="booking-sender"
            type="text"
            autoComplete="off"
            enterKeyHint="done"
            value={senderShop}
            onChange={(e) => setSenderShop(e.target.value)}
            placeholder={t.senderPlaceholder}
            className="field min-h-[52px] text-[16px]"
          />
        </div>
      </Step>

      {/* 3. Goods: the same kind of field, with the regular types in its list */}
      <Step num={3} title={t.goodsTitle}>
        <PickerField
          label={t.goodsTitle}
          value={splitName(pickedGoods?.name ?? itemType, lang).primary}
          placeholder={t.goodsPlaceholder}
          onOpen={() => openPicker('goods')}
        />
      </Step>

      <PickerSheet
        open={picker === 'receiver'}
        onClose={() => setPicker(null)}
        title={`${townLabel(destination, lang)} · ${townReceivers.length} ${t.registeredShops}`}
        closeLabel={t.close}
        options={townReceivers.map((rec, i) => ({
          id: rec.id ?? i,
          value: rec.shopName,
          label: splitName(rec.shopName, lang).primary,
        }))}
        selected={receiverShop}
        onSelect={handleSelectReceiver}
        text={pickerText}
        onText={setPickerText}
        typeLabel={t.receiverPlaceholder}
        newLabel={t.otherReceiver}
        onNew={handleSelectReceiver}
        emptyLabel={t.noMatches}
        mic={{
          listening: voice.listening,
          onToggle: voice.toggle,
          label: t.voiceMicBtn,
          listeningLabel: t.voiceListening,
          error: voice.error || undefined,
        }}
      />
      <PickerSheet
        open={picker === 'goods'}
        onClose={() => setPicker(null)}
        title={t.goodsTitle}
        closeLabel={t.close}
        options={goods.map((g, i) => ({
          id: g.id ?? i,
          value: g.name,
          label: splitName(g.name, lang).primary,
          note: g.defaultRate ? formatINR(g.defaultRate) : undefined,
        }))}
        selected={pickedGoods?.name}
        onSelect={handleSelectGoods}
        text={pickerText}
        onText={setPickerText}
        typeLabel={t.customGoodsPlaceholder}
        newLabel={t.customGoods}
        onNew={handleSelectGoods}
        emptyLabel={t.noMatches}
        mic={{
          listening: goodsVoice.listening,
          onToggle: goodsVoice.toggle,
          label: t.voiceMicBtn,
          listeningLabel: t.voiceListeningGoods,
          error: goodsVoice.error || undefined,
        }}
      />

      {/* 4. Quantity & Rate Calculation */}
      <Step num={4} title={t.calcTitle}>
        <Segmented
          ariaLabel={t.calcTitle}
          value={isLumpSum ? 'lump' : 'unit'}
          onChange={(mode) => {
            setIsLumpSum(mode === 'lump');
            setErrors((prev) => ({ ...prev, amount: false }));
          }}
          options={[
            { value: 'unit', label: t.perUnitMode },
            { value: 'lump', label: t.lumpSumToggle },
          ]}
        />

        <div ref={amountBlockRef} className="mt-4">
          {!isLumpSum ? (
            /* Multiplier Mode: Quantity x Rate per item */
            <>
              <div className="grid grid-cols-2 gap-3">
                {/* Quantity: type it, or nudge it with the buttons */}
                <div>
                  <label
                    htmlFor="booking-qty"
                    className="label flex min-h-[42px] items-end leading-snug"
                  >
                    {t.quantity}
                  </label>
                  <div className="flex items-stretch rounded-2xl border border-paper-300 bg-paper-50 transition-shadow duration-150 focus-within:border-pen-500 focus-within:ring-4 focus-within:ring-pen-500/15">
                    <button
                      type="button"
                      aria-label={t.decrease}
                      disabled={quantity <= 1}
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="press flex w-11 flex-shrink-0 items-center justify-center rounded-l-2xl text-ink-600 disabled:opacity-30"
                    >
                      <Minus className="h-5 w-5" strokeWidth={2.6} />
                    </button>
                    <NumberField
                      id="booking-qty"
                      value={quantity}
                      onChange={setQuantity}
                      min={1}
                      maxDigits={5}
                      placeholder={t.quantityPlaceholder}
                      className="h-14 w-full min-w-0 bg-transparent text-center text-[24px] font-extrabold text-ink outline-none placeholder:text-[15px]"
                    />
                    <button
                      type="button"
                      aria-label={t.increase}
                      disabled={quantity >= MAX_QTY}
                      onClick={() => setQuantity((q) => Math.min(MAX_QTY, q + 1))}
                      className="press flex w-11 flex-shrink-0 items-center justify-center rounded-r-2xl text-ink-600 disabled:opacity-30"
                    >
                      <Plus className="h-5 w-5" strokeWidth={2.6} />
                    </button>
                  </div>
                  {/* Quick Add Buttons */}
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {[10, 25, 50].map((add) => (
                      <button
                        key={add}
                        type="button"
                        onClick={() => setQuantity((q) => Math.min(MAX_QTY, q + add))}
                        className="press min-h-[40px] rounded-xl bg-paper-200 text-[14.5px] font-bold text-ink-700"
                      >
                        +{add}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Rate per Item (₹) */}
                <div>
                  <label
                    htmlFor="booking-rate"
                    className="label flex min-h-[42px] items-end leading-snug"
                  >
                    {t.ratePerUnit}
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[20px] font-bold text-ink-400">
                      ₹
                    </span>
                    <NumberField
                      id="booking-rate"
                      value={ratePerUnit}
                      onChange={(value) => {
                        setRatePerUnit(value);
                        setErrors((prev) => ({ ...prev, amount: false }));
                      }}
                      maxDigits={6}
                      invalid={errors.amount}
                      placeholder={t.ratePlaceholder}
                      className="field h-[58px] pl-9 pr-3 text-center text-[24px] font-extrabold placeholder:text-[15px]"
                    />
                  </div>
                  {/* Quick Rates */}
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {[25, 30, 40].map((r) => (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={ratePerUnit === r}
                        onClick={() => {
                          setRatePerUnit(r);
                          setErrors((prev) => ({ ...prev, amount: false }));
                        }}
                        className={`press min-h-[40px] rounded-xl text-[14.5px] font-bold ${
                          ratePerUnit === r
                            ? 'bg-pen-100 text-pen-800'
                            : 'bg-paper-200 text-ink-700'
                        }`}
                      >
                        ₹{r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* The sum, written out the way it goes in the notebook */}
              <div className="mt-4 flex items-baseline justify-between gap-3 rounded-2xl bg-paper-200/70 px-4 py-3">
                <span className="text-[16px] font-semibold text-ink-600">
                  {quantity} × {formatINR(ratePerUnit)}
                </span>
                <span className="text-[26px] font-extrabold leading-none text-ink">
                  = {formatINR(calculatedTotal)}
                </span>
              </div>
            </>
          ) : (
            /* Lump-sum Direct Amount Input (e.g. Iron & Steel load) */
            <div>
              <label htmlFor="booking-lump" className="label">
                {t.lumpSumLabel}
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-[26px] font-bold text-ink-400">
                  ₹
                </span>
                <NumberField
                  id="booking-lump"
                  value={lumpSumAmount}
                  onChange={(value) => {
                    setLumpSumAmount(value);
                    setErrors((prev) => ({ ...prev, amount: false }));
                  }}
                  invalid={errors.amount}
                  className="field h-[68px] pl-12 pr-5 text-right text-[30px] font-extrabold"
                />
              </div>
            </div>
          )}

          {errors.amount && (
            <p
              role="alert"
              className="mt-2 text-[14.5px] font-bold text-kumkum-700"
            >
              {t.errAmount}
            </p>
          )}
        </div>
      </Step>

      {/* 5. Payment Mode (ONLY 2 MODES: PAID & TO_PAY) */}
      <Step num={5} title={t.paymentTitle}>
        <div
          role="radiogroup"
          aria-label={t.paymentTitle}
          className="grid grid-cols-2 gap-3"
        >
          {/* 1. PAID */}
          <button
            type="button"
            role="radio"
            aria-checked={paymentStatus === 'PAID'}
            onClick={() => setPaymentStatus('PAID')}
            className={`press flex min-h-[112px] flex-col items-start rounded-2xl border-2 p-3.5 text-left ${
              paymentStatus === 'PAID'
                ? 'border-leaf-600 bg-leaf-50 text-leaf-700'
                : 'border-paper-300 bg-paper-50 text-ink-500'
            }`}
          >
            <span className="flex w-full items-center justify-between">
              <Banknote className="h-7 w-7" />
              <RadioMark checked={paymentStatus === 'PAID'} />
            </span>
            <span
              className={`mt-2.5 text-[17px] font-extrabold leading-tight ${paymentStatus === 'PAID' ? 'text-leaf-800' : 'text-ink'}`}
            >
              {t.payPaid}
            </span>
            <span
              className={`mt-1 text-[13px] font-semibold leading-snug ${paymentStatus === 'PAID' ? 'text-leaf-700' : 'text-ink-500'}`}
            >
              {t.payPaidHint}
            </span>
          </button>

          {/* 2. TO_PAY */}
          <button
            type="button"
            role="radio"
            aria-checked={paymentStatus === 'TO_PAY'}
            onClick={() => setPaymentStatus('TO_PAY')}
            className={`press flex min-h-[112px] flex-col items-start rounded-2xl border-2 p-3.5 text-left ${
              paymentStatus === 'TO_PAY'
                ? 'border-marigold-500 bg-marigold-50 text-marigold-600'
                : 'border-paper-300 bg-paper-50 text-ink-500'
            }`}
          >
            <span className="flex w-full items-center justify-between">
              <HandCoins className="h-7 w-7" />
              <RadioMark checked={paymentStatus === 'TO_PAY'} />
            </span>
            <span
              className={`mt-2.5 text-[17px] font-extrabold leading-tight ${paymentStatus === 'TO_PAY' ? 'text-marigold-900 dark:text-marigold-800' : 'text-ink'}`}
            >
              {t.payToPay}
            </span>
            <span
              className={`mt-1 text-[13px] font-semibold leading-snug ${paymentStatus === 'TO_PAY' ? 'text-marigold-800' : 'text-ink-500'}`}
            >
              {t.payToPayHint}
            </span>
          </button>
        </div>
      </Step>

      {/* Save bar: always within reach, and it reads back what is about to be written */}
      <div
        className={
          initialBooking
            ? 'sticky bottom-0 border-t border-paper-300 bg-paper-50 px-4 py-3'
            : 'fixed left-1/2 z-30 w-full max-w-[480px] -translate-x-1/2 border-t border-paper-300 bg-paper-50 px-4 pt-3 shadow-bar'
        }
        // Runs to the bottom edge so the dock floats over the bar, not over a gap of page
        style={
          initialBooking
            ? { bottom: 0 }
            : { bottom: 0, paddingBottom: 'calc(var(--nav-h) + var(--safe-b))' }
        }
      >
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-shrink-0">
            <div
              className={`flex items-center gap-1.5 text-[13px] font-bold leading-tight ${
                paymentStatus === 'PAID' ? 'text-leaf-700' : 'text-marigold-700'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${paymentStatus === 'PAID' ? 'bg-leaf-500' : 'bg-marigold-400'}`}
              />
              {paymentStatus === 'PAID' ? t.payPaid : t.payToPay}
            </div>
            <div className="text-[25px] font-extrabold leading-tight text-ink">
              {formatINR(calculatedTotal)}
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="btn btn-primary min-h-[56px] min-w-0 flex-1 px-2.5 text-[16px] leading-tight min-[375px]:text-[17px]"
          >
            <Check className="h-6 w-6 flex-shrink-0" strokeWidth={3} />
            <span className="min-w-0 break-words">
              {initialBooking ? t.saveChanges : t.saveBooking}
            </span>
          </button>
        </div>
      </div>
    </form>
  );
};
