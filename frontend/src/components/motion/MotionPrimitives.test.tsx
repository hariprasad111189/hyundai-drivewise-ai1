import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getHeroImages } from '@/constants/images';
import { HeroCarousel } from '@/features/landing/HeroCarousel';
import { CountUp, ParallaxLayer, TiltCard } from './index';

function mockReducedMotion(enabled: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? enabled : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

describe('Motion primitives and image fallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('disables parallax, tilt, and carousel autoplay under prefers-reduced-motion', () => {
    mockReducedMotion(true);

    const { container } = render(
      <div>
        <ParallaxLayer>
          <span>Parallax Content</span>
        </ParallaxLayer>
        <TiltCard>
          <span>Tilt Content</span>
        </TiltCard>
        <HeroCarousel imagesOverride={null} />
      </div>,
    );

    expect(container.querySelector('[data-parallax-disabled="true"]')).toBeInTheDocument();
    expect(container.querySelector('[data-tilt-disabled="true"]')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /DriveWise Cockpit showcase/i })).toHaveAttribute(
      'data-carousel-paused',
      'true',
    );
  });

  it('renders exact final numeric value in CountUp', () => {
    mockReducedMotion(true);
    render(
      <div>
        <CountUp value={0} />
        <span data-testid="big">
          <CountUp value={1234} />
        </span>
      </div>,
    );

    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByTestId('big')).toHaveTextContent('1,234');
  });

  it('returns null from getHeroImages and renders SVG fallback scene when manifest is empty', () => {
    expect(getHeroImages({ generatedAt: '2026-12-07T00:00:00Z', images: [] })).toBeNull();

    render(<HeroCarousel imagesOverride={null} />);
    expect(screen.getByTestId('hero-svg-fallback')).toBeInTheDocument();
  });
});
