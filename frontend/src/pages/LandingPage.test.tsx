import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LandingPage } from './LandingPage';

describe('LandingPage', () => {
  it('renders the product name and disclaimer', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Hyundai DriveWise AI' })).toBeInTheDocument();
    expect(
      screen.getByText(
        /Independent technical assessment project\. Not affiliated with or endorsed by Hyundai Motor India\./,
      ),
    ).toBeInTheDocument();
  });
});
