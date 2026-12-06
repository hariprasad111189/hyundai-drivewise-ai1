import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from './StatusBadge';

describe('StatusBadge', () => {
  it('renders labelled badges for key statuses', () => {
    const { rerender } = render(<StatusBadge status="pending" />);
    expect(screen.getByTestId('status-badge-pending')).toHaveTextContent('Pending');

    rerender(<StatusBadge status="completed" />);
    expect(screen.getByTestId('status-badge-completed')).toHaveTextContent('Completed');

    rerender(<StatusBadge status="failed" />);
    expect(screen.getByTestId('status-badge-failed')).toHaveTextContent('Failed');
  });
});
