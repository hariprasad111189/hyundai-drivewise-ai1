import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { UploadDialog } from './UploadDialog';

describe('UploadDialog', () => {
  it('shows client-side validation when submitting without a file', async () => {
    const user = userEvent.setup();
    render(<UploadDialog open onClose={vi.fn()} onUploaded={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Upload' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a PDF file');
  });

  it('rejects files that are not application/pdf', async () => {
    const user = userEvent.setup();
    render(<UploadDialog open onClose={vi.fn()} onUploaded={vi.fn()} />);

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    // Named .pdf so the input accept filter allows the change event; MIME still wrong.
    const file = new File(['hello'], 'notes.pdf', { type: 'text/plain' });
    await user.upload(input, file);

    expect(screen.getByRole('alert')).toHaveTextContent('Only PDF files are allowed');
  });
});
