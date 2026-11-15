import React, { useRef, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { Language, StaffMasterItem, StaffRole } from '../types';
import { translations } from '../i18n/translations';
import { formatINR, splitName } from '../lib/format';
import { isDuplicateMaster } from '../db';
import { Sheet } from './ui/Sheet';
import { ConfirmSheet } from './ui/ConfirmSheet';
import { NumberField } from './ui/NumberField';
import { toast } from './ui/Toast';
import { CallLink } from './ui/CallLink';

interface Props {
  lang: Language;
  staff: StaffMasterItem[];
  search: string;
  onAdd: (item: Omit<StaffMasterItem, 'id'>) => Promise<void>;
  onUpdate: (
    id: number,
    item: Omit<StaffMasterItem, 'id' | 'uuid'>,
  ) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}
export const StaffDirectory: React.FC<Props> = ({
  lang,
  staff,
  search,
  onAdd,
  onUpdate,
  onDelete,
}) => {
  const t = translations[lang];
  const [open, setOpen] = useState(false);
  // The add form doubles as the edit form: this holds the person being changed
  const [editing, setEditing] = useState<StaffMasterItem | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<StaffRole>('OFFICE_ASSISTANT');
  const [wage, setWage] = useState(450);
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<StaffMasterItem | null>(
    null,
  );
  const busy = useRef(false);
  const roles = [
    { key: 'OFFICE_ASSISTANT', label: t.roleOfficeAssistantShort },
    { key: 'DRIVER', label: t.roleDriverShort },
    { key: 'LOADMAN', label: t.roleLoadmanShort },
  ] as const;
  const filtered = staff.filter((member) =>
    `${member.name} ${member.phone ?? ''} ${roles.find((r) => r.key === member.role)?.label}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !Number.isFinite(wage) || wage <= 0) {
      setInvalid(true);
      return;
    }
    const item = {
      name: name.trim(),
      role,
      defaultWage: wage,
      phone: phone.trim() || undefined,
      notes: notes.trim() || undefined,
    };
    if (
      isDuplicateMaster(
        staff.filter((member) => member.id !== editing?.id),
        item,
      )
    ) {
      toast(t.staffDuplicate, splitName(item.name, lang).primary);
      return;
    }
    if (busy.current) return;
    busy.current = true;
    try {
      if (editing?.id !== undefined) await onUpdate(editing.id, item);
      else await onAdd(item);
      setOpen(false);
      setEditing(null);
      setName('');
      setPhone('');
      setNotes('');
      setInvalid(false);
    } catch {
      toast(t.saveFailed);
    } finally {
      busy.current = false;
    }
  };
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setInvalid(false);
          // A form last used to edit someone starts empty for a new person
          if (editing) {
            setEditing(null);
            setName('');
            setRole('OFFICE_ASSISTANT');
            setWage(450);
            setPhone('');
            setNotes('');
          }
          setOpen(true);
        }}
        className="btn mt-3 w-full border-2 border-dashed border-pen-300 bg-pen-50 text-pen-800"
      >
        <Plus className="h-5 w-5" />
        {t.addStaffBtn}
      </button>
      <div className="mt-4 divide-y divide-paper-300 rounded-2xl border border-paper-300 bg-paper-50 px-3">
        {filtered.length === 0 && (
          <p className="py-6 text-center text-[15px] text-ink-500">
            {t.emptyStaff}
          </p>
        )}
        {filtered.map((member) => (
          <div key={member.id} className="flex items-center gap-2 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-bold text-ink">
                {splitName(member.name, lang).primary}
              </p>
              <p className="text-[14px] text-ink-500">
                {roles.find((r) => r.key === member.role)?.label} ·{' '}
                {formatINR(member.defaultWage)}
              </p>
              {member.phone && (
                <CallLink
                  phone={member.phone}
                  label={t.callBtn}
                  className="-ml-1 mt-1"
                />
              )}
              {member.notes && (
                <p className="text-[14px] text-ink-500">{member.notes}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setInvalid(false);
                setEditing(member);
                setName(member.name);
                setRole(member.role);
                setWage(member.defaultWage);
                setPhone(member.phone ?? '');
                setNotes(member.notes ?? '');
                setOpen(true);
              }}
              aria-label={`${t.editBooking} ${splitName(member.name, lang).primary}`}
              className="icon-btn text-ink-500"
            >
              <Pencil className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setPendingDelete(member)}
              aria-label={t.delete}
              className="icon-btn text-kumkum-700"
            >
              <Trash2 className="h-5 w-5" />
            </button>
          </div>
        ))}
      </div>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? t.editStaffTitle : t.addStaffBtn}
        closeLabel={t.close}
      >
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="staff-name" className="label">
              {t.staffNameLabel}
            </label>
            <input
              id="staff-name"
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={invalid && !name.trim()}
            />
          </div>
          <div>
            <span className="label">{t.staffRoleLabel}</span>
            <div
              role="radiogroup"
              aria-label={t.staffRoleLabel}
              className="flex flex-wrap gap-2"
            >
              {roles.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  className="chip"
                  role="radio"
                  aria-checked={r.key === role}
                  onClick={() => setRole(r.key)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="staff-wage" className="label">
              {t.defaultWageLabel}
            </label>
            <NumberField
              id="staff-wage"
              className="field"
              value={wage}
              onChange={setWage}
              invalid={invalid && wage <= 0}
            />
          </div>
          <div>
            <label htmlFor="staff-phone" className="label">
              {t.phoneLabel}
            </label>
            <input
              id="staff-phone"
              type="tel"
              className="field"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="staff-notes" className="label">
              {t.staffNotes}
            </label>
            <input
              id="staff-notes"
              className="field"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary w-full">
            {editing ? t.saveChanges : t.saveMasterBtn}
          </button>
        </form>
      </Sheet>
      <ConfirmSheet
        open={!!pendingDelete}
        question={t.deleteMasterConfirm}
        detail={pendingDelete?.name}
        confirmLabel={t.delete}
        cancelLabel={t.cancel}
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (pendingDelete?.id === undefined || busy.current) return;
          busy.current = true;
          try {
            await onDelete(pendingDelete.id);
            setPendingDelete(null);
          } catch {
            toast(t.saveFailed);
          } finally {
            busy.current = false;
          }
        }}
      />
    </>
  );
};
