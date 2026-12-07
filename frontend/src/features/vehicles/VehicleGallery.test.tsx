import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { getNamedImage, getVehicleImage } from '@/constants/images';
import { VehicleGallery } from './VehicleGallery';

const EMPTY_MANIFEST = { generatedAt: '', images: [] };

describe('VehicleGallery', () => {
  it('selects the thumbnail-only Aura side image without enlarging it', async () => {
    const user = userEvent.setup();
    render(<VehicleGallery model="aura" />);

    await user.click(
      screen.getByRole('button', { name: 'Show Hyundai Aura side view thumbnail only' }),
    );

    expect(screen.getByText(/photograph shown in thumbnail only/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Full-size Hyundai Aura side photo unavailable' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('img', { name: 'Hyundai Aura side view thumbnail' }),
    ).toBeInTheDocument();
  });

  it('opens and closes the accessible lightbox for a full-size image', async () => {
    const user = userEvent.setup();
    render(<VehicleGallery model="i20" />);

    await user.click(screen.getByRole('button', { name: 'Open Hyundai i20 front photo' }));
    expect(screen.getByRole('dialog', { name: 'Hyundai i20 · Front view' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close photo' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not return an unrelated image when a requested asset is missing', () => {
    expect(getNamedImage('auth-cockpit', EMPTY_MANIFEST)).toBeNull();
    expect(getVehicleImage('alcazar', 'rear', EMPTY_MANIFEST)).toBeNull();
  });
});
