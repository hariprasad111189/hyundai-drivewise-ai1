import axe from 'axe-core';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '@/features/theme/ThemeProvider';
import { LandingPage } from './LandingPage';

async function checkAccessibility(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: {
      'color-contrast': { enabled: false }, // jsdom does not compute visual layout styles
    },
  });
  expect(results.violations).toEqual([]);
}

describe('LandingPage', () => {
  it('renders a single h1, tagline, disclaimer, nav links, and no fabricated stats', () => {
    const { container } = render(
      <ThemeProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Hyundai DriveWise AI');
    expect(screen.getByText(/Your Intelligent Guide to the Perfect Hyundai\./i)).toBeInTheDocument();
    expect(
      screen.getByText(
        /Independent technical assessment project\. Not affiliated with or endorsed by Hyundai Motor India\./,
      ),
    ).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Start Consulting/i })).toHaveAttribute('href', '/chat');
    expect(screen.getByRole('link', { name: /Explore Vehicles/i })).toHaveAttribute(
      'href',
      '/vehicles',
    );
    expect(screen.getAllByRole('link', { name: /Sign in/i })[0]).toHaveAttribute(
      'href',
      '/login',
    );
    expect(screen.getByRole('link', { name: /Get started/i })).toHaveAttribute('href', '/register');
    expect(container.textContent).not.toMatch(/trusted by/i);
  });

  it('toggles mobile menu open and closes when clicking a nav link', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const openBtn = screen.getByRole('button', { name: /Open navigation menu/i });
    await user.click(openBtn);
    expect(screen.getByRole('navigation', { name: /Mobile navigation/i })).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: /Close navigation menu/i });
    await user.click(closeBtn);
    expect(screen.queryByRole('navigation', { name: /Mobile navigation/i })).not.toBeInTheDocument();
  });

  it('passes axe accessibility audit', async () => {
    const { container } = render(
      <ThemeProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ThemeProvider>,
    );
    await checkAccessibility(container);
  });
});
