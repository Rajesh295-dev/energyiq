import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CameraPresetsBar } from '../scene/CameraPresetsBar';

describe('CameraPresetsBar compact dropdown', () => {
  it('displays Overview by default, lists all eight presets, auto-closes on selection, and supports Escape', async () => {
    const user = userEvent.setup();
    const onSelectPreset = vi.fn();

    render(
      <CameraPresetsBar
        selectedId="overview"
        hasSelectedVehicle={false}
        followEvActive={false}
        onSelectPreset={onSelectPreset}
        onToggleFollowEv={vi.fn()}
      />,
    );

    const trigger = screen.getByTestId('camera-preset-dropdown-trigger');
    expect(trigger).toHaveTextContent('Overview');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Follow EV/i })).toBeNull();

    await user.click(trigger);
    const menu = screen.getByRole('listbox');
    expect(menu).toBeInTheDocument();

    const expectedLabels = [
      'Overview',
      'Entrance',
      'EV Hub A',
      'EV Hub B',
      'Solar Canopy',
      'Quad & Library',
      'Battery',
      'Substation',
    ];
    const options = screen.getAllByRole('option');
    expect(options.map((el) => el.textContent?.replace('✓', '').trim())).toEqual(expectedLabels);

    await user.click(screen.getByRole('option', { name: 'Quad & Library' }));
    expect(onSelectPreset).toHaveBeenCalledWith('bld-library');
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('preserves Follow EV toggle when a vehicle is selected', async () => {
    const user = userEvent.setup();
    const onToggleFollowEv = vi.fn();

    const { rerender } = render(
      <CameraPresetsBar
        selectedId="ev-west-hub"
        hasSelectedVehicle
        followEvActive={false}
        onSelectPreset={vi.fn()}
        onToggleFollowEv={onToggleFollowEv}
      />,
    );

    expect(screen.getByTestId('camera-preset-dropdown-trigger')).toHaveTextContent('EV Hub A');
    const followBtn = screen.getByRole('button', { name: 'Follow EV' });
    await user.click(followBtn);
    expect(onToggleFollowEv).toHaveBeenCalledTimes(1);

    rerender(
      <CameraPresetsBar
        selectedId="ev-west-hub"
        hasSelectedVehicle
        followEvActive
        onSelectPreset={vi.fn()}
        onToggleFollowEv={onToggleFollowEv}
      />,
    );
    expect(screen.getByRole('button', { name: 'Following EV' })).toHaveAttribute('aria-pressed', 'true');
  });
});
