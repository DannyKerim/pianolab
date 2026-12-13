import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import NavBar from '../../src/ui/components/NavBar.svelte';

const props = { current: 'laboratorio', mode: 'explorar', onOpenSettings: () => {} } as const;

describe('NavBar', () => {
  it('muestra los modos como subsecciones de Laboratorio', () => {
    render(NavBar, props);
    const modes = screen.getByRole('list', { name: 'Modos del Laboratorio' });
    expect(within(modes).getByRole('link', { name: 'Explorar' })).toHaveAttribute(
      'href',
      '#/laboratorio',
    );
    expect(within(modes).getByRole('link', { name: 'Escuchar' })).toHaveAttribute(
      'href',
      '#/laboratorio/escuchar',
    );
    expect(within(modes).getByRole('link', { name: 'Explorar' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('Tocar es un enlace como los demás', () => {
    render(NavBar, props);
    const modes = screen.getByRole('list', { name: 'Modos del Laboratorio' });
    expect(within(modes).getByRole('link', { name: 'Tocar' })).toHaveAttribute(
      'href',
      '#/laboratorio/tocar',
    );
  });

  it('hacer clic en Laboratorio pliega y despliega los modos', async () => {
    render(NavBar, props);
    const lab = screen.getByRole('link', { name: /^Laboratorio/ });
    expect(lab).toHaveAttribute('aria-expanded', 'true');
    await fireEvent.click(lab);
    expect(lab).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Modos del Laboratorio' })).not.toBeInTheDocument();
    await fireEvent.click(lab);
    expect(screen.getByRole('list', { name: 'Modos del Laboratorio' })).toBeInTheDocument();
  });

  it('marca el modo activo con Escuchar', () => {
    render(NavBar, { ...props, mode: 'escuchar' });
    expect(screen.getByRole('link', { name: 'Escuchar' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: 'Explorar' })).not.toHaveAttribute('aria-current');
  });
});
