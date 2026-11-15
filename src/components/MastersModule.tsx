import React, { useRef, useState } from 'react';
import { Package, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type {
  Language,
  DestinationTown,
  ReceiverMasterItem,
  GoodsMasterItem,
  StaffMasterItem,
} from '../types';
import { translations } from '../i18n/translations';
import { TOWNS, formatINR, initialOf, splitName } from '../lib/format';
import { isDuplicateMaster } from '../db';
import { ConfirmSheet } from './ui/ConfirmSheet';
import { NumberField } from './ui/NumberField';
import { Segmented } from './ui/Segmented';
import { StaffDirectory } from './StaffDirectory';
import { toast } from './ui/Toast';
import { Sheet } from './ui/Sheet';
import { CallLink } from './ui/CallLink';

interface Props {
  lang: Language;
  receivers: ReceiverMasterItem[];
  goods: GoodsMasterItem[];
  staff: StaffMasterItem[];
  onAddStaff: (item: Omit<StaffMasterItem, 'id'>) => Promise<void>;
  onUpdateStaff: (
    id: number,
    item: Omit<StaffMasterItem, 'id' | 'uuid'>,
  ) => Promise<void>;
  onDeleteStaff: (id: number) => Promise<void>;
  onAddReceiver: (item: Omit<ReceiverMasterItem, 'id'>) => Promise<void>;
  onUpdateReceiver: (
    id: number,
    item: Pick<ReceiverMasterItem, 'shopName' | 'town' | 'phone'>,
  ) => Promise<void>;
  onDeleteReceiver: (id: number) => Promise<void>;
  onAddGoods: (item: Omit<GoodsMasterItem, 'id'>) => Promise<void>;
  onUpdateGoods: (
    id: number,
    item: Pick<GoodsMasterItem, 'name' | 'defaultRate'>,
  ) => Promise<void>;
  onDeleteGoods: (id: number) => Promise<void>;
}

type PendingDelete = { kind: 'receiver' | 'goods'; id: number; label: string };

const OptionalTag: React.FC<{ text: string }> = ({ text }) => (
  <span className="text-[13px] font-medium text-ink-400">{text}</span>
);

export const MastersModule: React.FC<Props> = ({
  lang,
  receivers,
  goods,
  staff,
  onAddStaff,
  onUpdateStaff,
  onDeleteStaff,
  onAddReceiver,
  onUpdateReceiver,
  onDeleteReceiver,
  onAddGoods,
  onUpdateGoods,
  onDeleteGoods,
}) => {
  const t = translations[lang];
  const saving = useRef(false);
  const [subTab, setSubTab] = useState<'receivers' | 'goods' | 'staff'>(
    'receivers',
  );

  // New Receiver Form State
  const [showAddReceiver, setShowAddReceiver] = useState(false);
  const [newReceiverName, setNewReceiverName] = useState('');
  const [newReceiverTown, setNewReceiverTown] =
    useState<DestinationTown>('THANJAVUR');
  const [newReceiverPhone, setNewReceiverPhone] = useState('');

  // New Goods Form State
  const [showAddGoods, setShowAddGoods] = useState(false);
  const [newGoodsName, setNewGoodsName] = useState('');
  const [newGoodsRate, setNewGoodsRate] = useState<number | undefined>(
    undefined,
  );

  // The add forms double as the edit forms: these hold the row being changed
  const [editingReceiver, setEditingReceiver] =
    useState<ReceiverMasterItem | null>(null);
  const [editingGoods, setEditingGoods] = useState<GoodsMasterItem | null>(
    null,
  );

  const [nameMissing, setNameMissing] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(
    null,
  );

  // Search Filter
  const [searchQuery, setSearchQuery] = useState('');

  const handleCreateReceiver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReceiverName.trim()) {
      setNameMissing(true);
      return;
    }

    const item = {
      shopName: newReceiverName.trim(),
      town: newReceiverTown,
      phone: newReceiverPhone.trim() || undefined,
    };
    const editing = editingReceiver;
    if (
      isDuplicateMaster(
        receivers.filter((r) => r.id !== editing?.id),
        editing ? { ...editing, ...item } : item,
      )
    ) {
      toast(t.shopDuplicate, splitName(item.shopName, lang).primary);
      return;
    }

    if (saving.current) return;
    saving.current = true;
    try {
      if (editing?.id !== undefined) await onUpdateReceiver(editing.id, item);
      else await onAddReceiver(item);

      setNewReceiverName('');
      setNewReceiverPhone('');
      setEditingReceiver(null);
      setShowAddReceiver(false);
    } catch {
      toast(t.saveFailed);
    } finally {
      saving.current = false;
    }
  };

  const handleCreateGoods = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoodsName.trim()) {
      setNameMissing(true);
      return;
    }

    const item = {
      name: newGoodsName.trim(),
      defaultRate: newGoodsRate ? Number(newGoodsRate) : undefined,
    };
    const editing = editingGoods;
    if (
      isDuplicateMaster(
        goods.filter((g) => g.id !== editing?.id),
        editing ? { ...editing, ...item } : item,
      )
    ) {
      toast(t.goodsDuplicate, splitName(item.name, lang).primary);
      return;
    }

    if (saving.current) return;
    saving.current = true;
    try {
      if (editing?.id !== undefined) await onUpdateGoods(editing.id, item);
      else await onAddGoods(item);

      setNewGoodsName('');
      setNewGoodsRate(undefined);
      setEditingGoods(null);
      setShowAddGoods(false);
    } catch {
      toast(t.saveFailed);
    } finally {
      saving.current = false;
    }
  };

  const filteredReceivers = receivers.filter(
    (r) =>
      r.shopName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.town.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const filteredGoods = goods.filter((g) =>
    g.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  // Shops listed town by town, in the order the lorry reaches them
  const receiversByTown = TOWNS.map((town) => ({
    town,
    shops: filteredReceivers.filter((r) => r.town === town.key),
  })).filter((group) => group.shops.length > 0);

  const deleteButtonClass =
    'press -mr-2 flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-ink-400 hover:bg-kumkum-50 hover:text-kumkum-600';
  const editButtonClass =
    'press flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-ink-500 hover:bg-paper-200';

  const openEditReceiver = (rec: ReceiverMasterItem) => {
    setNameMissing(false);
    setEditingReceiver(rec);
    setNewReceiverName(rec.shopName);
    setNewReceiverTown(rec.town);
    setNewReceiverPhone(rec.phone ?? '');
    setShowAddReceiver(true);
  };
  const openEditGoods = (g: GoodsMasterItem) => {
    setNameMissing(false);
    setEditingGoods(g);
    setNewGoodsName(g.name);
    setNewGoodsRate(g.defaultRate);
    setShowAddGoods(true);
  };

  return (
    <div
      className="px-4 pt-4"
      style={{ paddingBottom: 'calc(var(--nav-h) + var(--safe-b) + 28px)' }}
    >
      <h1 className="text-[21px] font-extrabold leading-tight text-ink">
        {t.mastersTitle}
      </h1>
      <p className="mt-0.5 text-[14px] font-medium text-ink-500">
        {t.mastersSubtitle}
      </p>

      {/* Sub Tabs: Receivers vs Goods */}
      <div className="mt-4">
        <Segmented
          ariaLabel={t.mastersTitle}
          value={subTab}
          onChange={(next) => {
            setSubTab(next);
            setSearchQuery('');
          }}
          options={[
            { value: 'receivers', label: t.receiversMasterTab },
            { value: 'goods', label: t.goodsMasterTab },
            { value: 'staff', label: t.staffMasterShort },
          ]}
        />
      </div>

      {/* Search Input */}
      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-400" />
        <input
          type="text"
          autoComplete="off"
          enterKeyHint="search"
          aria-label={t.searchMasters}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t.searchMasters}
          className="field min-h-[50px] pl-12 pr-12 text-[16px]"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label={t.close}
            className="icon-btn absolute right-1 top-1/2 -translate-y-1/2"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {subTab === 'staff' && (
        <StaffDirectory
          lang={lang}
          staff={staff}
          search={searchQuery}
          onAdd={onAddStaff}
          onUpdate={onUpdateStaff}
          onDelete={onDeleteStaff}
        />
      )}
      {/* Add button for the open list */}
      {subTab !== 'staff' && (
        <button
          type="button"
          onClick={() => {
            setNameMissing(false);
            // A form last used to edit a row starts empty for a new one
            if (subTab === 'receivers') {
              if (editingReceiver) {
                setEditingReceiver(null);
                setNewReceiverName('');
                setNewReceiverPhone('');
              }
              setShowAddReceiver(true);
            } else {
              if (editingGoods) {
                setEditingGoods(null);
                setNewGoodsName('');
                setNewGoodsRate(undefined);
              }
              setShowAddGoods(true);
            }
          }}
          className="btn mt-3 w-full border-2 border-dashed border-pen-300 bg-pen-50 text-pen-800 hover:bg-pen-100"
        >
          <Plus className="h-5 w-5" strokeWidth={2.8} />
          <span>
            {subTab === 'receivers' ? t.addReceiverBtn : t.addGoodsBtn}
          </span>
        </button>
      )}
      {/* TAB 1: RECEIVERS MASTER */}
      {subTab === 'receivers' && (
        <div className="mt-5 space-y-5">
          {receiversByTown.length === 0 ? (
            <p className="py-8 text-center text-[15px] font-semibold text-ink-400">
              {t.emptyReceivers}
            </p>
          ) : (
            receiversByTown.map(({ town, shops }) => (
              <section key={town.key}>
                <h2 className="mb-2 flex items-baseline gap-2 px-1 text-[15px] font-extrabold text-ink-700">
                  <span>{town[lang]}</span>
                  <span className="text-[13px] font-bold text-ink-400">
                    {shops.length}
                  </span>
                </h2>
                <ul className="divide-y divide-paper-200 rounded-2xl border border-paper-300 bg-paper-50 px-3.5 shadow-card">
                  {shops.map((rec) => {
                    const name = splitName(rec.shopName, lang);
                    return (
                      <li
                        key={rec.id}
                        className="flex items-center gap-3 py-2.5"
                      >
                        <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-paper-200 text-[18px] font-extrabold text-ink-700">
                          {initialOf(name.primary)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[16px] font-bold leading-snug text-ink">
                            {name.primary}
                          </div>
                          {rec.phone ? (
                            <CallLink
                              phone={rec.phone}
                              label={t.callBtn}
                              className="-ml-1 mt-1"
                            />
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => openEditReceiver(rec)}
                          aria-label={`${t.editBooking} ${name.primary}`}
                          className={editButtonClass}
                        >
                          <Pencil className="h-[18px] w-[18px]" />
                        </button>
                        {rec.id !== undefined && (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: 'receiver',
                                id: rec.id!,
                                label: name.primary,
                              })
                            }
                            aria-label={t.delete}
                            className={deleteButtonClass}
                          >
                            <Trash2 className="h-[18px] w-[18px]" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
      )}

      {/* TAB 2: GOODS MASTER */}
      {subTab === 'goods' && (
        <div className="mt-5">
          {filteredGoods.length === 0 ? (
            <p className="py-8 text-center text-[15px] font-semibold text-ink-400">
              {t.emptyGoods}
            </p>
          ) : (
            <ul className="divide-y divide-paper-200 rounded-2xl border border-paper-300 bg-paper-50 px-3.5 shadow-card">
              {filteredGoods.map((g) => {
                const name = splitName(g.name, lang);
                return (
                  <li key={g.id} className="flex items-center gap-3 py-2.5">
                    <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-paper-200 text-ink-600">
                      <Package className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[16px] font-bold leading-snug text-ink">
                        {name.primary}
                      </div>
                      {g.defaultRate ? (
                        <div className="text-[13.5px] font-medium leading-snug text-ink-500">
                          {t.defaultRateLabel}{' '}
                          <b className="font-bold text-ink-700">
                            {formatINR(g.defaultRate)}
                          </b>
                        </div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditGoods(g)}
                      aria-label={`${t.editBooking} ${name.primary}`}
                      className={editButtonClass}
                    >
                      <Pencil className="h-[18px] w-[18px]" />
                    </button>
                    {g.id !== undefined && (
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            kind: 'goods',
                            id: g.id!,
                            label: name.primary,
                          })
                        }
                        aria-label={t.delete}
                        className={deleteButtonClass}
                      >
                        <Trash2 className="h-[18px] w-[18px]" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Add Receiver Form */}
      <Sheet
        open={showAddReceiver}
        onClose={() => setShowAddReceiver(false)}
        title={editingReceiver ? t.editShopTitle : t.addReceiverBtn}
        closeLabel={t.close}
      >
        <form
          onSubmit={handleCreateReceiver}
          noValidate
          className="space-y-4 pt-1"
        >
          <div>
            <label htmlFor="master-shop-name" className="label">
              {t.shopNameLabel}
            </label>
            <input
              id="master-shop-name"
              type="text"
              autoComplete="off"
              enterKeyHint="done"
              aria-invalid={
                (nameMissing && !newReceiverName.trim()) || undefined
              }
              value={newReceiverName}
              onChange={(e) => setNewReceiverName(e.target.value)}
              placeholder={t.shopNamePlaceholder}
              className="field"
            />
          </div>

          <div>
            <span className="label">{t.townLabel}</span>
            <div
              role="radiogroup"
              aria-label={t.townLabel}
              className="flex flex-wrap gap-2"
            >
              {TOWNS.map((town) => (
                <button
                  key={town.key}
                  type="button"
                  role="radio"
                  aria-checked={newReceiverTown === town.key}
                  onClick={() => setNewReceiverTown(town.key)}
                  className="chip"
                >
                  {town[lang]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="master-shop-phone"
              className="label flex items-baseline justify-between gap-2"
            >
              <span>{t.phoneLabel}</span>
              <OptionalTag text={t.optional} />
            </label>
            <input
              id="master-shop-phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              enterKeyHint="done"
              value={newReceiverPhone}
              onChange={(e) => setNewReceiverPhone(e.target.value)}
              className="field"
            />
          </div>

          <button type="submit" className="btn btn-primary w-full">
            {editingReceiver ? t.saveChanges : t.saveMasterBtn}
          </button>
        </form>
      </Sheet>

      {/* Add Goods Form */}
      <Sheet
        open={showAddGoods}
        onClose={() => setShowAddGoods(false)}
        title={editingGoods ? t.editGoodsTitle : t.addGoodsBtn}
        closeLabel={t.close}
      >
        <form
          onSubmit={handleCreateGoods}
          noValidate
          className="space-y-4 pt-1"
        >
          <div>
            <label htmlFor="master-goods-name" className="label">
              {t.goodsNameLabel}
            </label>
            <input
              id="master-goods-name"
              type="text"
              autoComplete="off"
              enterKeyHint="done"
              aria-invalid={(nameMissing && !newGoodsName.trim()) || undefined}
              value={newGoodsName}
              onChange={(e) => setNewGoodsName(e.target.value)}
              placeholder={t.goodsNamePlaceholder}
              className="field"
            />
          </div>

          <div>
            <label
              htmlFor="master-goods-rate"
              className="label flex items-baseline justify-between gap-2"
            >
              <span>{t.defaultRateLabel}</span>
              <OptionalTag text={t.optional} />
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[20px] font-bold text-ink-400">
                ₹
              </span>
              <NumberField
                id="master-goods-rate"
                value={newGoodsRate ?? 0}
                onChange={(value) => setNewGoodsRate(value || undefined)}
                maxDigits={6}
                className="field pl-10 text-[20px] font-extrabold"
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary w-full">
            {editingGoods ? t.saveChanges : t.saveMasterBtn}
          </button>
        </form>
      </Sheet>

      <ConfirmSheet
        open={pendingDelete !== null}
        question={t.deleteMasterConfirm}
        detail={pendingDelete?.label}
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete || saving.current) return;
          saving.current = true;
          try {
            if (pendingDelete.kind === 'receiver')
              await onDeleteReceiver(pendingDelete.id);
            else await onDeleteGoods(pendingDelete.id);
            setPendingDelete(null);
          } catch {
            toast(t.saveFailed);
          } finally {
            saving.current = false;
          }
        }}
      />
    </div>
  );
};
