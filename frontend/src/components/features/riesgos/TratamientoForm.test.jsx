import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TratamientoForm from './TratamientoForm';
import riskService from '../../../services/riskService';

vi.mock('../../../services/riskService', () => ({
  default: { crearTratamiento: vi.fn() },
}));

describe('TratamientoForm', () => {
  beforeEach(() => vi.clearAllMocks());

  it('exige fecha de mitigacion antes de permitir el registro', () => {
    render(<TratamientoForm proyectoId="P1" riesgoId={1} />);
    fireEvent.change(screen.getByLabelText(/Comentario/), { target: { value: 'Accion tomada' } });
    expect(screen.getByLabelText(/Fecha de mitigaci/)).toBeRequired();
    expect(screen.getByRole('button', { name: /Guardar tratamiento/ })).toBeDisabled();
    expect(riskService.crearTratamiento).not.toHaveBeenCalled();
  });

  it('envia la fecha y el PDF al guardar', async () => {
    riskService.crearTratamiento.mockResolvedValue({});
    const onSuccess = vi.fn();
    render(<TratamientoForm proyectoId="P1" riesgoId={1} onSuccess={onSuccess} />);
    fireEvent.change(screen.getByLabelText(/Comentario/), { target: { value: 'Accion tomada' } });
    fireEvent.change(screen.getByLabelText(/Fecha de mitigaci/), { target: { value: '2026-12-15' } });
    const file = new File(['%PDF-1.4'], 'soporte.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/Elegir archivos/), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar tratamiento/ }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(riskService.crearTratamiento).toHaveBeenCalledWith('P1', 1, 'Accion tomada', [file], expect.any(Function), '2026-12-15');
  });
});
