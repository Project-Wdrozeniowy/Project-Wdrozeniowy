import { toast as sonnerToast } from 'sonner';
import { vi } from 'vitest';
import { toast } from '@/shared/lib/toast';

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

describe('toast', () => {
  it('passes a success notice its description, duration and button on to the toaster', () => {
    const onClick = vi.fn();

    toast.success('Done', {
      description: 'More',
      duration: 5000,
      action: { label: 'Open', onClick },
    });

    expect(sonnerToast.success).toHaveBeenCalledWith('Done', {
      description: 'More',
      duration: 5000,
      action: { label: 'Open', onClick },
    });
  });

  it('shows a plain message with no options', () => {
    toast.success('Saved');

    expect(sonnerToast.success).toHaveBeenCalledWith('Saved', undefined);
  });

  it('keeps one id for the API failure notices, so a new one replaces the old one', () => {
    toast.error('Failed', 'api-error');

    expect(sonnerToast.error).toHaveBeenCalledWith('Failed', { id: 'api-error' });
  });
});
