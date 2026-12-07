import axe from 'axe-core';
import { fireEvent, render, screen } from '@testing-library/react';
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
    expect(
      screen.getByText(/Your Intelligent Guide to the Perfect Hyundai\./i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Independent technical assessment project\. Not affiliated with or endorsed by Hyundai Motor India\./,
      ),
    ).toBeInTheDocument();

    expect(screen.getAllByRole('link', { name: /Get Started/i })[0]).toHaveAttribute(
      'href',
      '/register',
    );
    expect(screen.getByRole('link', { name: /Log in/i })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: /Start Consulting/i })).toHaveAttribute(
      'href',
      '/chat',
    );
    expect(screen.getByRole('link', { name: /Explore Vehicles/i })).toHaveAttribute(
      'href',
      '/vehicles',
    );
    expect(screen.getAllByText(/Example/i).length).toBeGreaterThanOrEqual(2);
    expect(container.textContent).not.toMatch(/trusted by|10,000\+|\b99\.9%/i);
  });

  it('supports keyboard navigation and pause on hover/focus for hero carousel', () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const carousel = screen.getByRole('region', { name: /DriveWise Cockpit showcase/i });
    const slide1 = screen.getByRole('button', { name: 'Go to slide 1' });
    const slide2 = screen.getByRole('button', { name: 'Go to slide 2' });
    expect(slide1).toHaveAttribute('aria-current', 'true');

    fireEvent.keyDown(carousel, { key: 'ArrowRight' });
    expect(slide2).toHaveAttribute('aria-current', 'true');

    fireEvent.keyDown(carousel, { key: 'ArrowLeft' });
    expect(slide1).toHaveAttribute('aria-current', 'true');

    fireEvent.mouseEnter(carousel);
    expect(carousel).toHaveAttribute('data-carousel-paused', 'true');
  });

  it('uses the mapped vehicle photos in the split hero and prioritizes the first slide', () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    expect(screen.getByRole('img', { name: 'Hyundai Creta rear view' })).toBeInTheDocument();
    expect(screen.getByTestId('hero-photo-caption')).toHaveTextContent('Hyundai Creta · Rear view');
    expect(screen.getAllByRole('button', { name: /^Go to slide /i })).toHaveLength(4);
    expect(screen.getByRole('img', { name: 'Hyundai Creta rear view' })).toHaveAttribute(
      'fetchpriority',
      'high',
    );
  });

  it('toggles mobile menu open and closes when clicking close button', async () => {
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
    expect(
      screen.queryByRole('navigation', { name: /Mobile navigation/i }),
    ).not.toBeInTheDocument();
  });

  it('passes axe accessibility audit in both light and dark themes', async () => {
    for (const mode of ['light', 'dark'] as const) {
      window.localStorage.setItem('drivewise-theme', mode);
      const { container, unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <LandingPage />
          </MemoryRouter>
        </ThemeProvider>,
      );
      await checkAccessibility(container);
      unmount();
    }
  });
});
