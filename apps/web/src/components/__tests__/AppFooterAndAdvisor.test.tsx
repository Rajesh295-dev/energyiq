import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppFooter } from '../AppFooter';
import { AiAdvisorButton } from '../../features/advisor/AiAdvisorButton';
import EngineeringShell from '../../features/engineering/EngineeringShell';

describe('Shared AppFooter, AiAdvisorButton, and EngineeringShell', () => {
  it('renders standardized footer links, dynamic year, plain-text author, and optional disclaimer', async () => {
    const onEng = vi.fn();
    const user = userEvent.setup();
    const currentYear = String(new Date().getFullYear());

    render(
      <AppFooter
        onNavigateEngineering={onEng}
        disclaimer="Gautam University is a fictional university. All campus energy records are SIMULATED reference data, not real-world telemetry."
      />,
    );

    const footer = screen.getByTestId('app-footer');
    expect(footer).toHaveTextContent(`EnergyIQ © ${currentYear}`);
    expect(footer).toHaveTextContent('Built by Rajesh Gautam');
    expect(screen.queryByRole('link', { name: /Rajesh Gautam/i })).not.toBeInTheDocument();
    expect(footer).toHaveTextContent(/Gautam University is a fictional university/i);

    const caseStudy = screen.getByRole('link', { name: 'Engineering Case Study' });
    expect(caseStudy.querySelector('svg')).not.toBeNull();

    const gh = screen.getByRole('link', { name: /Source Code/i });
    expect(gh).toHaveAttribute('href', 'https://github.com/Rajesh295-dev/energyiq');
    expect(gh).toHaveAttribute('target', '_blank');
    expect(gh).toHaveAttribute('rel', 'noopener noreferrer');
    expect(gh.querySelector('svg')).not.toBeNull();

    await user.click(caseStudy);
    expect(onEng).toHaveBeenCalledTimes(1);
  });

  it('renders in-flow Advisor button with outline bot icon and accessible name', async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();

    render(<AiAdvisorButton onClick={onClick} open={false} />);
    const btn = screen.getByTestId('advisor-toggle-button');
    expect(btn).toHaveAttribute('aria-label', 'Open EnergyIQ Advisor');
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    expect(btn.querySelector('svg')).not.toBeNull();
    expect(btn).toHaveTextContent('Advisor');

    await user.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders /engineering case study shell with Live Twin and Source controls (no global Advisor)', async () => {
    const onReturn = vi.fn();
    const onSubRoute = vi.fn();
    const user = userEvent.setup();

    render(
      <EngineeringShell
        subRoute="overview"
        onNavigateSubRoute={onSubRoute}
        onReturnToCampus={onReturn}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Inside EnergyIQ' })).toBeInTheDocument();
    expect(
      screen.getByText(/Engineering an Intelligent Software System/i),
    ).toBeInTheDocument();
    const gh = screen.getAllByRole('link', { name: /Source/i })[0];
    expect(gh).toHaveAttribute('href', 'https://github.com/Rajesh295-dev/energyiq');
    expect(screen.queryByTestId('advisor-toggle-button')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Live Twin/i }));
    expect(onReturn).toHaveBeenCalledTimes(1);
  });
});
