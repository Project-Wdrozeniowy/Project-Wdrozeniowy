import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDisclosure } from '@/shared/lib/useDisclosure';

function Demo() {
  const { open, toggle, closeAndFocusButton, panelId, buttonRef, containerProps } = useDisclosure();
  return (
    <div>
      <button type="button">outside before</button>
      <div {...containerProps}>
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={toggle}
        >
          Menu
        </button>
        {open && (
          <div id={panelId}>
            <button type="button" onClick={closeAndFocusButton}>
              Choice
            </button>
            <button type="button">Last</button>
          </div>
        )}
      </div>
      <button type="button">outside after</button>
    </div>
  );
}

const menu = () => screen.getByRole('button', { name: 'Menu' });
const isOpen = () => menu().getAttribute('aria-expanded') === 'true';

describe('a button that shows a panel', () => {
  it('opens and closes on the button, and points at its panel', async () => {
    render(<Demo />);
    const user = userEvent.setup();
    expect(isOpen()).toBe(false);

    await user.click(menu());
    expect(isOpen()).toBe(true);
    expect(document.getElementById(menu().getAttribute('aria-controls')!)).not.toBeNull();

    await user.click(menu());
    expect(isOpen()).toBe(false);
  });

  it('closes on Escape and gives the focus back to the button', async () => {
    render(<Demo />);
    const user = userEvent.setup();
    await user.click(menu());
    screen.getByRole('button', { name: 'Choice' }).focus();

    await user.keyboard('{Escape}');

    expect(isOpen()).toBe(false);
    expect(menu()).toHaveFocus();
  });

  it('ignores Escape while it is closed', async () => {
    render(<Demo />);
    screen.getByRole('button', { name: 'outside after' }).focus();

    await userEvent.setup().keyboard('{Escape}');

    expect(screen.getByRole('button', { name: 'outside after' })).toHaveFocus();
  });

  it('closes on a tap or click outside, and stays open for one inside', async () => {
    render(<Demo />);
    const user = userEvent.setup();
    await user.click(menu());

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Last' }));
    expect(isOpen()).toBe(true);

    fireEvent.pointerDown(screen.getByRole('button', { name: 'outside after' }));
    expect(isOpen()).toBe(false);
  });

  it('closes when keyboard focus moves out of it, and not when it moves inside', async () => {
    render(<Demo />);
    const user = userEvent.setup();
    await user.click(menu());

    await user.tab();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Last' })).toHaveFocus();
    expect(isOpen()).toBe(true);

    await user.tab();
    expect(screen.getByRole('button', { name: 'outside after' })).toHaveFocus();
    expect(isOpen()).toBe(false);
  });

  it('does not close on a blur without a target, which is what a tap on a touch screen gives', async () => {
    render(<Demo />);
    await userEvent.setup().click(menu());

    fireEvent.blur(screen.getByRole('button', { name: 'Choice' }), { relatedTarget: null });

    expect(isOpen()).toBe(true);
  });

  it('closes and focuses the button when a choice is made inside', async () => {
    render(<Demo />);
    const user = userEvent.setup();
    await user.click(menu());

    await user.click(screen.getByRole('button', { name: 'Choice' }));

    expect(isOpen()).toBe(false);
    expect(menu()).toHaveFocus();
  });
});
