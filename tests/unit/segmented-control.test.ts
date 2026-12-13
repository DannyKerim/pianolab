import { fireEvent, render, screen } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import SegmentedControl from '../../src/ui/components/SegmentedControl.svelte';

const options = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
];

describe('SegmentedControl', () => {
  it('marca la opción activa y avisa al cambiar', async () => {
    const onchange = vi.fn();
    render(SegmentedControl, { legend: 'Tema', name: 'tema', options, value: 'light', onchange });

    expect(screen.getByRole('group', { name: 'Tema' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Claro' })).toBeChecked();

    await fireEvent.click(screen.getByRole('radio', { name: 'Oscuro' }));
    expect(onchange).toHaveBeenCalledWith('dark');
  });
});
