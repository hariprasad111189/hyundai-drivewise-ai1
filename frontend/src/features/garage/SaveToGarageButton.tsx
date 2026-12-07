import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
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
            ? 'rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted'
            : 'rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted'
        }
      >
        Save to My Garage
      </button>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-primary/30 bg-accent/40 p-3 text-xs">
      <p className="font-semibold text-foreground capitalize">Save Hyundai {slug} to Garage</p>
      {variants.length > 0 ? (
        <Select
          size="sm"
          aria-label="Optional variant"
          value={variantName}
          onChange={(e) => setVariantName(e.target.value)}
        >
          <option value="">Any / no specific variant</option>
          {variants.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </Select>
      ) : (
        <Input
          size="sm"
          type="text"
          value={variantName}
          onChange={(e) => setVariantName(e.target.value)}
          placeholder="Optional variant (e.g. Signature)"
          maxLength={80}
        />
      )}
      <Input
        size="sm"
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Optional note"
        maxLength={200}
      />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="rounded-md bg-primary px-3 py-1.5 font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Confirm save'}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-md border border-border bg-card px-3 py-1.5 text-foreground hover:bg-muted"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
