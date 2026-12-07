import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError } from '@/services/api';
import { saveVehicleToGarage } from '@/services/garage-api';
import type { VehicleSlug } from '@/services/vehicles-api';

export function SaveToGarageButton({
  slug,
  variants = [],
  compact = false,
}: {
  slug: VehicleSlug;
  variants?: string[];
  compact?: boolean;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [variantName, setVariantName] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveVehicleToGarage({
        slug,
        ...(variantName.trim() ? { variantName: variantName.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      await queryClient.invalidateQueries({ queryKey: ['garage-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['garage-vehicles'] });
      toast.success(`Saved Hyundai ${slug} to My Garage`);
      setOpen(false);
      setNote('');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        toast.info(err.message);
      } else {
        toast.error(err instanceof Error ? err.message : 'Unable to save to My Garage');
      }
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          compact
            ? 'rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50'
            : 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50'
        }
      >
        Save to My Garage
      </button>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-xs">
      <p className="font-semibold text-slate-900 capitalize">Save Hyundai {slug} to Garage</p>
      {variants.length > 0 ? (
        <select
          aria-label="Optional variant"
          value={variantName}
          onChange={(e) => setVariantName(e.target.value)}
          className="block w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
        >
          <option value="">Any / no specific variant</option>
          {variants.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      ) : (
        <input
          type="text"
          value={variantName}
          onChange={(e) => setVariantName(e.target.value)}
          placeholder="Optional variant (e.g. Signature)"
          maxLength={80}
          className="block w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
        />
      )}
      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Optional note"
        maxLength={200}
        className="block w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
      />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="rounded bg-sky-600 px-2.5 py-1 font-medium text-white hover:bg-sky-500 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Confirm save'}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-slate-700"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
