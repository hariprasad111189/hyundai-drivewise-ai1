import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ApiError } from '@/services/api';
import { uploadDocument, type DocumentCategory, type VehicleModel } from '@/services/documents-api';

const MODELS: { value: VehicleModel; label: string }[] = [
  { value: 'alcazar', label: 'Alcazar' },
  { value: 'creta', label: 'Creta' },
  { value: 'i20', label: 'i20' },
  { value: 'aura', label: 'Aura' },
  { value: 'other', label: 'Other' },
];

const CATEGORIES: { value: DocumentCategory; label: string }[] = [
  { value: 'brochure', label: 'Brochure' },
  { value: 'variant_features', label: 'Variant features' },
  { value: 'technical_specs', label: 'Technical specs' },
  { value: 'price_list', label: 'Price list' },
  { value: 'warranty', label: 'Warranty' },
  { value: 'accessories', label: 'Accessories' },
  { value: 'owner_manual', label: 'Owner manual' },
  { value: 'other', label: 'Other' },
];

const MAX_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB ?? 50);

type Props = {
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;
};

export function UploadDialog({ open, onClose, onUploaded }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [model, setModel] = useState<VehicleModel>('creta');
  const [modelYear, setModelYear] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('brochure');
  const [displayName, setDisplayName] = useState('');
  const [clientError, setClientError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  if (!open) return null;

  const reset = () => {
    setFile(null);
    setModel('creta');
    setModelYear('');
    setCategory('brochure');
    setDisplayName('');
    setClientError(null);
    setProgress(null);
    setSubmitting(false);
    setDragOver(false);
  };

  const close = () => {
    if (submitting) return;
    reset();
    onClose();
  };

  const pickFile = (next: File | null) => {
    setClientError(null);
    if (!next) {
      setFile(null);
      return;
    }
    if (!next.name.toLowerCase().endsWith('.pdf') || next.type !== 'application/pdf') {
      setClientError('Only PDF files are allowed');
      setFile(null);
      return;
    }
    if (next.size > MAX_MB * 1024 * 1024) {
      setClientError(`File must be ${MAX_MB}MB or smaller`);
      setFile(null);
      return;
    }
    setFile(next);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    pickFile(event.dataTransfer.files?.[0] ?? null);
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setClientError(null);
    if (!file) {
      setClientError('Choose a PDF file');
      return;
    }

    const form = new FormData();
    form.append('file', file);
    form.append('model', model);
    form.append('category', category);
    if (displayName.trim()) form.append('display_name', displayName.trim());
    if (modelYear) form.append('model_year', modelYear);

    setSubmitting(true);
    setProgress(0);
    try {
      await uploadDocument(form, setProgress);
      toast.success('Brochure uploaded — queued for processing');
      reset();
      onUploaded();
      onClose();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        toast.error(`Duplicate file: ${error.message}`);
        setClientError(error.message);
      } else if (error instanceof ApiError) {
        toast.error(error.message);
        setClientError(error.message);
      } else {
        toast.error('Upload failed');
        setClientError('Upload failed');
      }
    } finally {
      setSubmitting(false);
      setProgress(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-title"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card text-card-foreground shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 id="upload-title" className="text-lg font-semibold text-foreground">
            Upload brochure
          </h2>
          <button
            type="button"
            onClick={close}
            className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            disabled={submitting}
          >
            Close
          </button>
        </div>

        <form onSubmit={(e) => void onSubmit(e)} className="space-y-4 px-5 py-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={`rounded-xl border border-dashed px-4 py-8 text-center transition ${
              dragOver
                ? 'border-primary bg-accent/50'
                : 'border-border bg-muted/40'
            }`}
          >
            <p className="text-sm text-muted-foreground">Drag and drop a PDF here, or</p>
            <button
              type="button"
              className="mt-2 rounded-lg bg-primary px-3.5 py-1.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              onClick={() => inputRef.current?.click()}
            >
              Choose file
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            />
            <p className="mt-3 text-xs text-muted-foreground">
              {file ? file.name : `PDF only · max ${MAX_MB}MB`}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="block font-medium text-foreground">Model</span>
              <Select
                value={model}
                onChange={(e) => setModel(e.target.value as VehicleModel)}
              >
                {MODELS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="block font-medium text-foreground">Model year</span>
              <Input
                type="number"
                min={2015}
                max={2035}
                value={modelYear}
                onChange={(e) => setModelYear(e.target.value)}
                placeholder="Optional"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="block font-medium text-foreground">Category</span>
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
              >
                {CATEGORIES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="block font-medium text-foreground">Display name</span>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Optional"
              />
            </label>
          </div>

          {clientError ? (
            <p
              className="rounded-lg border border-rose-500/30 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-200"
              role="alert"
            >
              {clientError}
            </p>
          ) : null}

          {progress != null ? (
            <div>
              <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                <span>Uploading…</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
              </div>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={close}
              disabled={submitting}
              className="min-h-10 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-10 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting ? 'Uploading…' : 'Upload'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
