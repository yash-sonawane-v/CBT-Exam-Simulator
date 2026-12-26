import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { VirtualCalculator } from '../components/VirtualCalculator';
import { OnScreenKeypad } from '../components/OnScreenKeypad';

describe('Virtual Calculator & Keypad UI', () => {
  it('evaluates scientific expressions in GATE mode (sin(30 deg) = 0.5)', () => {
    const onClose = vi.fn();
    render(<VirtualCalculator mode="scientific" onClose={onClose} />);

    fireEvent.click(screen.getByText('sin'));
    fireEvent.click(screen.getByText('3'));
    fireEvent.click(screen.getByText('0'));
    fireEvent.click(screen.getByText(')'));
    fireEvent.click(screen.getByText('='));

    expect(screen.getByText('0.5')).toBeTruthy();
  });

  it('hides scientific trig buttons in CAT basic mode', () => {
    const onClose = vi.fn();
    render(<VirtualCalculator mode="basic" onClose={onClose} />);

    expect(screen.queryByText('sin')).toBeNull();
    fireEvent.click(screen.getByText('8'));
    fireEvent.click(screen.getByText('×'));
    fireEvent.click(screen.getByText('7'));
    fireEvent.click(screen.getByText('='));

    expect(screen.getByText('56')).toBeTruthy();
  });

  it('supports mouse-first numeric entry on OnScreenKeypad', () => {
    let val = '';
    const onChange = vi.fn((next: string) => {
      val = next;
    });
    const { rerender } = render(
      <OnScreenKeypad value={val} onChange={onChange} strictMode={true} />
    );

    fireEvent.click(screen.getByText('4'));
    expect(onChange).toHaveBeenLastCalledWith('4');

    rerender(<OnScreenKeypad value="4" onChange={onChange} strictMode={true} />);
    fireEvent.click(screen.getByText('.'));
    expect(onChange).toHaveBeenLastCalledWith('4.');

    rerender(<OnScreenKeypad value="4." onChange={onChange} strictMode={true} />);
    fireEvent.click(screen.getByText('5'));
    expect(onChange).toHaveBeenLastCalledWith('4.5');

    rerender(<OnScreenKeypad value="4.5" onChange={onChange} strictMode={true} />);
    fireEvent.click(screen.getByText('+/−'));
    expect(onChange).toHaveBeenLastCalledWith('-4.5');
  });
});
