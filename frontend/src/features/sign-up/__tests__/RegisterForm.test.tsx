import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import RegisterForm from '@/features/sign-up/RegisterForm';

describe('the registration form', () => {
  it('offers the data description in a new tab, so nothing typed is lost', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RegisterForm />
      </QueryClientProvider>
    );

    const link = screen.getByRole('link', {
      name: 'How Orbita uses your data (opens in a new tab)',
    });
    expect(link).toHaveAttribute('href', '/privacy');
    expect(link).toHaveAttribute('target', '_blank');
  });
});
