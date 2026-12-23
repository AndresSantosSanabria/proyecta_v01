import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import ProjectInfoCard from './ProjectInfoCard';

it('muestra la fecha de inicio del proyecto y no la fecha de corte', () => {
  render(<ProjectInfoCard displayResumen={{ fechaInicio: '2026-03-02', fechaCorte: '2026-12-11' }} expanded={false} />);
  expect(screen.getByText('Fecha de inicio del proyecto')).toBeInTheDocument();
  expect(screen.getByText('2026-03-02')).toBeInTheDocument();
  expect(screen.queryByText('2026-12-11')).not.toBeInTheDocument();
});
