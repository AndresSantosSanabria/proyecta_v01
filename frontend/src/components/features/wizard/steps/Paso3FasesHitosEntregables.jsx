import { useState } from 'react';
import { AlertTriangle, CheckCircle, FileText, Flag, Layers, Package, Upload, X } from 'lucide-react';
import RetroactiveFileUploadModal from '../../../common/RetroactiveFileUploadModal/RetroactiveFileUploadModal';
import SpellCheckerInput from '../../../common/SpellCheckerInput';
import HierarchySidebar from '../../../common/HierarchySidebar';
import './Paso3FasesHitosEntregables.css';

const sumPonderacion = (items) => items.reduce(
  (sum, item) => sum + (Number.parseFloat(String(item.ponderacion ?? '').replace(',', '.')) || 0),
  0,
);
const hasPersistentId = (item) => Boolean(item?.id || item?.faseId || item?.hitoId || item?.entregableId);

const getRemainingWeight = (items) => {
  const remaining = 100 - sumPonderacion(items || []);
  if (remaining <= 0) return '';
  return Number.isInteger(remaining) ? String(remaining) : remaining.toFixed(2);
};

const createEntregable = (ponderacion = '100', numero = 1) => ({
  nombre: `E${String(numero).padStart(2, '0')}`,
  descripcion: '',
  ponderacion,
  fechaInicio: '',
  fechaLimite: '',
});
const createHito = (ponderacion = '100', numero = 1) => ({
  nombre: `H${String(numero).padStart(2, '0')}`,
  descripcion: '',
  ponderacion,
  entregables: [createEntregable()],
});
const createFase = (ponderacion = '100', numero = 1) => ({
  nombre: `F${String(numero).padStart(2, '0')}`,
  descripcion: '',
  ponderacion,
  hitos: [createHito()],
});

const normalizeHierarchyNames = (fases = []) => {
  let hitoCounter = 0;
  let entregableCounter = 0;
  return (fases || []).map((fase, faseIndex) => ({
    ...fase,
    nombre: `F${String(faseIndex + 1).padStart(2, '0')}`,
    hitos: (fase.hitos || []).map((hito) => {
      hitoCounter += 1;
      const entregables = (hito.entregables || []).map((entregable) => {
        entregableCounter += 1;
        return {
          ...entregable,
          nombre: `E${String(entregableCounter).padStart(2, '0')}`,
        };
      });
      return {
        ...hito,
        nombre: `H${String(hitoCounter).padStart(2, '0')}`,
        entregables,
      };
    }),
  }));
};

const PesoIndicator = ({ actual }) => {
  const ok = Math.round(actual * 100) === 10_000;
  return (
    <span className={`peso-indicator ${ok ? 'peso-ok' : 'peso-error'}`}>
      {ok ? <CheckCircle size={14} /> : <AlertTriangle size={14} />}
      Suma: {actual.toFixed(2)}%
    </span>
  );
};

const Paso3FasesHitosEntregables = ({
  data,
  onChange,
  errors = {},
  lockExistingDates = false,
  lockExistingDescriptions = false,
  protectExistingItems = false,
  allowEmpty = true,
  onFileChange,
  pendingFiles = {},
}) => {
  const fases = normalizeHierarchyNames(data.fases || []);
  const [uploadModal, setUploadModal] = useState({ open: false, fIndex: -1, hIndex: -1, eIndex: -1 });
  const [deleteFileModal, setDeleteFileModal] = useState({ open: false, fIndex: -1, hIndex: -1, eIndex: -1 });

  const handleOpenUploadModal = (fIndex, hIndex, eIndex) => {
    setUploadModal({ open: true, fIndex, hIndex, eIndex });
  };

  const handleCloseUploadModal = () => {
    setUploadModal({ open: false, fIndex: -1, hIndex: -1, eIndex: -1 });
  };

  const handleConfirmUpload = (file) => {
    if (onFileChange) {
      onFileChange(uploadModal.fIndex, uploadModal.hIndex, uploadModal.eIndex, file);
    }
    handleCloseUploadModal();
  };

  const handleOpenDeleteFileModal = (fIndex, hIndex, eIndex) => {
    setDeleteFileModal({ open: true, fIndex, hIndex, eIndex });
  };

  const handleCloseDeleteFileModal = () => {
    setDeleteFileModal({ open: false, fIndex: -1, hIndex: -1, eIndex: -1 });
  };

  const handleConfirmDeleteFile = () => {
    if (onFileChange) {
      onFileChange(deleteFileModal.fIndex, deleteFileModal.hIndex, deleteFileModal.eIndex, null);
    }
    handleCloseDeleteFileModal();
  };

  const getPendingFileName = (fIndex, hIndex, eIndex) => {
    const file = pendingFiles[`${fIndex}-${hIndex}-${eIndex}`];
    return file?.name || null;
  };

  const isRetroactiveDate = (fechaLimite) => {
    if (!fechaLimite) return false;
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const fecha = new Date(`${fechaLimite}T00:00:00`);
    return fecha < hoy;
  };

  const updateFase = (fIndex, field, value) => {
    const nuevas = [...fases];
    nuevas[fIndex] = { ...nuevas[fIndex], [field]: value };
    onChange({ fases: nuevas });
  };

  const addFase = () => {
    onChange({ fases: [...fases, createFase(getRemainingWeight(fases), fases.length + 1)] });
  };

  const removeFase = (fIndex) => {
    if (protectExistingItems && hasPersistentId(fases[fIndex])) return;
    onChange({ fases: fases.filter((_, i) => i !== fIndex) });
  };

  const addHito = (fIndex) => {
    const nuevas = [...fases];
    const hitosActuales = nuevas[fIndex].hitos || [];
    const totalHitos = nuevas.reduce((sum, f) => sum + (f.hitos || []).length, 0);
    nuevas[fIndex] = {
      ...nuevas[fIndex],
      hitos: [...hitosActuales, createHito(getRemainingWeight(hitosActuales), totalHitos + 1)],
    };
    onChange({ fases: nuevas });
  };

  const updateHito = (fIndex, hIndex, field, value) => {
    const nuevas = [...fases];
    const hitos = [...(nuevas[fIndex].hitos || [])];
    hitos[hIndex] = { ...hitos[hIndex], [field]: value };
    nuevas[fIndex] = { ...nuevas[fIndex], hitos };
    onChange({ fases: nuevas });
  };

  const removeHito = (fIndex, hIndex) => {
    const hito = (fases[fIndex].hitos || [])[hIndex];
    if (protectExistingItems && hasPersistentId(hito)) return;
    const nuevas = [...fases];
    nuevas[fIndex] = {
      ...nuevas[fIndex],
      hitos: (nuevas[fIndex].hitos || []).filter((_, i) => i !== hIndex),
    };
    onChange({ fases: nuevas });
  };

  const addEntregable = (fIndex, hIndex) => {
    const nuevas = [...fases];
    const hitos = [...(nuevas[fIndex].hitos || [])];
    const entregablesActuales = hitos[hIndex].entregables || [];
    const totalEntregables = nuevas.reduce((sum, f) =>
      sum + (f.hitos || []).reduce((s, h) => s + (h.entregables || []).length, 0), 0);
    hitos[hIndex] = {
      ...hitos[hIndex],
      entregables: [...entregablesActuales, createEntregable(getRemainingWeight(entregablesActuales), totalEntregables + 1)],
    };
    nuevas[fIndex] = { ...nuevas[fIndex], hitos };
    onChange({ fases: nuevas });
  };

  const updateEntregable = (fIndex, hIndex, eIndex, field, value) => {
    const nuevas = [...fases];
    const hitos = [...(nuevas[fIndex].hitos || [])];
    const entregables = [...(hitos[hIndex].entregables || [])];
    entregables[eIndex] = { ...entregables[eIndex], [field]: value };
    hitos[hIndex] = { ...hitos[hIndex], entregables };
    nuevas[fIndex] = { ...nuevas[fIndex], hitos };
    onChange({ fases: nuevas });
  };

  const removeEntregable = (fIndex, hIndex, eIndex) => {
    const entregable = ((fases[fIndex].hitos || [])[hIndex]?.entregables || [])[eIndex];
    if (protectExistingItems && hasPersistentId(entregable)) return;
    const nuevas = [...fases];
    const hitos = [...(nuevas[fIndex].hitos || [])];
    hitos[hIndex] = {
      ...hitos[hIndex],
      entregables: (hitos[hIndex].entregables || []).filter((_, i) => i !== eIndex),
    };
    nuevas[fIndex] = { ...nuevas[fIndex], hitos };
    onChange({ fases: nuevas });
  };

  const sumaFases = sumPonderacion(fases);

  return (
    <div className="step-form">
      <div className="step-header-row">
        <h3 className="step-title">Configuración de Fases, Hitos y Entregables</h3>
        {fases.length > 0 && <PesoIndicator actual={sumaFases} />}
      </div>
      <p className="help-text">
        Registre la estructura del proyecto lo más precisa posible. Es obligatorio al menos una fase, un hito y un entregable.
      </p>

      <div className="hierarchy-rule-banner">
        <AlertTriangle size={16} />
        <span>
          <strong>Regla de ponderacion:</strong> la suma de fases debe ser 100%. Lo mismo aplica para hitos dentro de cada fase y entregables dentro de cada hito.
        </span>
      </div>

      <div className="hierarchy-layout">
        <div className="hierarchy-layout__main">
          <div className="hierarchy-summary-grid">
            <article className="hierarchy-summary-card fases">
              <Layers size={22} />
              <strong>Fases</strong>
              <span>Contenedores principales del proyecto. La suma total debe ser 100%.</span>
            </article>
            <article className="hierarchy-summary-card hitos">
              <Flag size={22} />
              <strong>Hitos</strong>
              <span>Puntos de control por fase. Cada fase debe sumar 100%.</span>
            </article>
            <article className="hierarchy-summary-card entregables">
              <Package size={22} />
              <strong>Entregables</strong>
              <span>Resultados verificables. Cada hito debe sumar 100%.</span>
            </article>
          </div>

          {fases.length === 0 && (
        <div className="hierarchy-empty-state">
          <strong>Sin jerarquia configurada por ahora.</strong>
          <span>
            {allowEmpty
              ? 'Puedes continuar y configurarla más adelante desde el avance del proyecto.'
              : 'Agrega una fase para comenzar la estructura del proyecto.'}
          </span>
        </div>
      )}

      {fases.map((fase, fIndex) => {
        const sumaHitos = sumPonderacion(fase.hitos || []);
        const canRemoveFase = !protectExistingItems || !hasPersistentId(fase);
        const faseDescriptionLocked = lockExistingDescriptions && hasPersistentId(fase);

        return (
          <div key={fase.id || `fase-${fIndex}`} className="jerarquia-card fase-card">
            <div className="jerarquia-card-header">
              <strong>Fase #{fIndex + 1}</strong>
              <div className="jerarquia-card-actions">
                <PesoIndicator actual={sumaHitos} />
                {canRemoveFase && (
                  <button type="button" className="btn-icon-danger" onClick={() => removeFase(fIndex)}>x</button>
                )}
              </div>
            </div>
            <div className="form-grid">
              <div className="form-group">
                <label className="form-label" htmlFor={`p3-fase-nombre-${fIndex}`}>Nombre de la Fase *</label>
                <input
                  id={`p3-fase-nombre-${fIndex}`}
                  className={`form-input form-input-muted form-input-code ${errors['fase_' + fIndex + '_nombre'] ? 'input-error' : ''}`}
                  value={fase.nombre || ''}
                  readOnly
                  aria-readonly="true"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor={`p3-fase-ponderacion-${fIndex}`}>Ponderacion (%) *</label>
                <input
                  id={`p3-fase-ponderacion-${fIndex}`}
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  className={`form-input ${errors['fase_' + fIndex + '_ponderacion'] ? 'input-error' : ''}`}
                  value={fase.ponderacion}
                  onChange={(e) => updateFase(fIndex, 'ponderacion', e.target.value)}
                  placeholder="Ej: 50"
                />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor={`p3-fase-desc-${fIndex}`}>Descripcion</label>
              <SpellCheckerInput
                id={`p3-fase-desc-${fIndex}`}
                className={`form-input ${faseDescriptionLocked ? 'form-input-muted' : ''} ${errors[`fase_${fIndex}_descripcion`] ? 'input-error' : ''}`}
                value={fase.descripcion || ''}
                onChange={faseDescriptionLocked ? undefined : (e) => updateFase(fIndex, 'descripcion', e.target.value)}
                placeholder="Descripcion opcional de la fase"
                readOnly={faseDescriptionLocked}
                aria-readonly={faseDescriptionLocked}
              />
              <span className="field-help">{(fase.descripcion || '').length}/400 caracteres</span>
              {errors[`fase_${fIndex}_descripcion`] && <span className="error-text">{errors[`fase_${fIndex}_descripcion`]}</span>}
              {faseDescriptionLocked && (
                <span className="field-help">La descripcion de fases existentes no se puede editar.</span>
              )}
            </div>

            {(fase.hitos || []).map((hito, hIndex) => {
              const sumaEntregables = sumPonderacion(hito.entregables || []);
              const canRemoveHito = !protectExistingItems || !hasPersistentId(hito);
              const hitoDescriptionLocked = lockExistingDescriptions && hasPersistentId(hito);

              return (
                <div key={hito.id || `hito-${fIndex}-${hIndex}`} className="jerarquia-card hito-card">
                  <div className="jerarquia-card-header">
                    <strong>Hito #{fIndex + 1}.{hIndex + 1}</strong>
                    <div className="jerarquia-card-actions">
                      <PesoIndicator actual={sumaEntregables} />
                      {canRemoveHito && (
                        <button type="button" className="btn-icon-danger" onClick={() => removeHito(fIndex, hIndex)}>x</button>
                      )}
                    </div>
                  </div>
                  <div className="form-grid">
                    <div className="form-group">
                      <label className="form-label" htmlFor={`p3-hito-nombre-${fIndex}-${hIndex}`}>Nombre del Hito *</label>
                      <input
                        id={`p3-hito-nombre-${fIndex}-${hIndex}`}
                        className={`form-input form-input-muted form-input-code ${errors['hito_' + fIndex + '_' + hIndex + '_nombre'] ? 'input-error' : ''}`}
                        value={hito.nombre || ''}
                        readOnly
                        aria-readonly="true"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor={`p3-hito-ponderacion-${fIndex}-${hIndex}`}>Ponderacion (%) *</label>
                      <input
                        id={`p3-hito-ponderacion-${fIndex}-${hIndex}`}
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        className={`form-input ${errors['hito_' + fIndex + '_' + hIndex + '_ponderacion'] ? 'input-error' : ''}`}
                        value={hito.ponderacion}
                        onChange={(e) => updateHito(fIndex, hIndex, 'ponderacion', e.target.value)}
                        placeholder="Ej: 100"
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor={`p3-hito-desc-${fIndex}-${hIndex}`}>Descripcion</label>
                    <SpellCheckerInput
                      id={`p3-hito-desc-${fIndex}-${hIndex}`}
                      className={`form-input ${hitoDescriptionLocked ? 'form-input-muted' : ''} ${errors[`hito_${fIndex}_${hIndex}_descripcion`] ? 'input-error' : ''}`}
                      value={hito.descripcion || ''}
                      onChange={hitoDescriptionLocked ? undefined : (e) => updateHito(fIndex, hIndex, 'descripcion', e.target.value)}
                      placeholder="Descripcion opcional del hito"
                      readOnly={hitoDescriptionLocked}
                      aria-readonly={hitoDescriptionLocked}
                    />
                    <span className="field-help">{(hito.descripcion || '').length}/400 caracteres</span>
                    {errors[`hito_${fIndex}_${hIndex}_descripcion`] && <span className="error-text">{errors[`hito_${fIndex}_${hIndex}_descripcion`]}</span>}
                    {hitoDescriptionLocked && (
                      <span className="field-help">La descripcion de hitos existentes no se puede editar.</span>
                    )}
                  </div>

                  {(hito.entregables || []).map((ent, eIndex) => {
                    const canRemoveEntregable = !protectExistingItems || !hasPersistentId(ent);
                    const dateLocked = lockExistingDates && hasPersistentId(ent);
                    const entregableDescriptionLocked = lockExistingDescriptions && hasPersistentId(ent);

                    return (
                      <div key={ent.id || `entregable-${fIndex}-${hIndex}-${eIndex}`} className="jerarquia-card entregable-card">
                        <div className="jerarquia-card-header">
                          <strong>Entregable #{fIndex + 1}.{hIndex + 1}.{eIndex + 1}</strong>
                          {canRemoveEntregable && (
                            <button type="button" className="btn-icon-danger" onClick={() => removeEntregable(fIndex, hIndex, eIndex)}>x</button>
                          )}
                        </div>
                        <div className="form-grid">
                          <div className="form-group">
                            <label className="form-label" htmlFor={`p3-ent-nombre-${fIndex}-${hIndex}-${eIndex}`}>Nombre *</label>
                            <input
                              id={`p3-ent-nombre-${fIndex}-${hIndex}-${eIndex}`}
                              className={`form-input form-input-muted form-input-code ${errors['ent_' + fIndex + '_' + hIndex + '_' + eIndex + '_nombre'] ? 'input-error' : ''}`}
                              value={ent.nombre || ''}
                              readOnly
                              aria-readonly="true"
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label" htmlFor={`p3-ent-ponderacion-${fIndex}-${hIndex}-${eIndex}`}>Ponderacion (%) *</label>
                            <input
                              id={`p3-ent-ponderacion-${fIndex}-${hIndex}-${eIndex}`}
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              className={`form-input ${errors['ent_' + fIndex + '_' + hIndex + '_' + eIndex + '_ponderacion'] ? 'input-error' : ''}`}
                              value={ent.ponderacion}
                              onChange={(e) => updateEntregable(fIndex, hIndex, eIndex, 'ponderacion', e.target.value)}
                              placeholder="Ej: 100"
                            />
                          </div>
                          <div className="form-group">
                            <label className="form-label" htmlFor={`p3-ent-fechainicio-${fIndex}-${hIndex}-${eIndex}`}>Fecha inicio *</label>
                            <input
                              id={`p3-ent-fechainicio-${fIndex}-${hIndex}-${eIndex}`}
                              type="date"
                              className={`form-input ${dateLocked ? 'form-input-muted' : ''} ${errors['ent_' + fIndex + '_' + hIndex + '_' + eIndex + '_fechaInicio'] ? 'input-error' : ''}`}
                              value={ent.fechaInicio || ''}
                              onChange={(e) => updateEntregable(fIndex, hIndex, eIndex, 'fechaInicio', e.target.value)}
                              disabled={dateLocked}
                              max={ent.fechaLimite || ''}
                            />
                            {!dateLocked && isRetroactiveDate(ent.fechaLimite) && (
                              <span className="field-help field-help-warning">Este entregable es retroactivo: puedes seleccionar fechas anteriores a hoy.</span>
                            )}
                          </div>
                          <div className="form-group">
                            <label className="form-label" htmlFor={`p3-ent-fechalimite-${fIndex}-${hIndex}-${eIndex}`}>Fecha de corte *</label>
                            <input
                              id={`p3-ent-fechalimite-${fIndex}-${hIndex}-${eIndex}`}
                              type="date"
                              className={`form-input ${dateLocked ? 'form-input-muted' : ''} ${errors['ent_' + fIndex + '_' + hIndex + '_' + eIndex + '_fechaLimite'] ? 'input-error' : ''}`}
                              value={ent.fechaLimite || ''}
                              onChange={(e) => updateEntregable(fIndex, hIndex, eIndex, 'fechaLimite', e.target.value)}
                              disabled={dateLocked}
                            />
                            {dateLocked && (
                              <span className="field-help">Las fechas no se pueden editar en entregables existentes.</span>
                            )}
                            {!dateLocked && isRetroactiveDate(ent.fechaLimite) && (
                              <span className="field-help field-help-warning">Entregable retroactivo: debes adjuntar un archivo de soporte que lo respalde.</span>
                            )}
                          </div>
                          {!dateLocked && isRetroactiveDate(ent.fechaLimite) && (
                            <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                              <label className="form-label" htmlFor={`p3-ent-archivo-${fIndex}-${hIndex}-${eIndex}`}>
                                Archivo de soporte (PDF) *<span className="retroactive-badge">Obligatorio (entregable retroactivo)</span>
                              </label>
                              {getPendingFileName(fIndex, hIndex, eIndex) ? (
                                <div className="retroactive-file-attached">
                                  <FileText size={15} />
                                  <span>{getPendingFileName(fIndex, hIndex, eIndex)}</span>
                                  <button
                                    id={`p3-ent-archivo-${fIndex}-${hIndex}-${eIndex}`}
                                    type="button"
                                    className="retroactive-change-btn"
                                    onClick={() => handleOpenUploadModal(fIndex, hIndex, eIndex)}
                                  >
                                    Cambiar
                                  </button>
                                  <button
                                    type="button"
                                    className="retroactive-delete-btn"
                                    title="Eliminar archivo cargado"
                                    aria-label={`Eliminar archivo cargado del entregable ${fIndex + 1}.${hIndex + 1}.${eIndex + 1}`}
                                    onClick={() => handleOpenDeleteFileModal(fIndex, hIndex, eIndex)}
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  id={`p3-ent-archivo-${fIndex}-${hIndex}-${eIndex}`}
                                  type="button"
                                  className={`retroactive-upload-btn ${errors['ent_' + fIndex + '_' + hIndex + '_' + eIndex + '_archivo'] ? 'input-error' : ''}`}
                                  onClick={() => handleOpenUploadModal(fIndex, hIndex, eIndex)}
                                >
                                  <Upload size={15} />
                                  Seleccionar archivo de soporte
                                </button>
                              )}
                              {errors[`ent_${fIndex}_${hIndex}_${eIndex}_archivo`] && (
                                <span className="error-text">{errors[`ent_${fIndex}_${hIndex}_${eIndex}_archivo`]}</span>
                              )}
                            </div>
                          )}
                          <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                            <label className="form-label" htmlFor={`p3-ent-desc-${fIndex}-${hIndex}-${eIndex}`}>Descripcion *</label>
                            <SpellCheckerInput
                              id={`p3-ent-desc-${fIndex}-${hIndex}-${eIndex}`}
                              className={`form-input ${entregableDescriptionLocked ? 'form-input-muted' : ''} ${errors[`ent_${fIndex}_${hIndex}_${eIndex}_descripcion`] ? 'input-error' : ''}`}
                              value={ent.descripcion || ''}
                              onChange={entregableDescriptionLocked ? undefined : (e) => updateEntregable(fIndex, hIndex, eIndex, 'descripcion', e.target.value)}
                              placeholder="Descripcion obligatoria del entregable"
                              readOnly={entregableDescriptionLocked}
                              aria-readonly={entregableDescriptionLocked}
                              aria-required="true"
                            />
                            <span className="field-help">{(ent.descripcion || '').length}/400 caracteres</span>
                            {errors[`ent_${fIndex}_${hIndex}_${eIndex}_descripcion`] && (
                              <span className="error-text">{errors[`ent_${fIndex}_${hIndex}_${eIndex}_descripcion`]}</span>
                            )}
                            {entregableDescriptionLocked && (
                              <span className="field-help">La descripcion de entregables existentes no se puede editar.</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <button type="button" className="btn-add btn-add-sm" onClick={() => addEntregable(fIndex, hIndex)}>
                    + Agregar entregable
                  </button>
                </div>
              );
            })}
            <button type="button" className="btn-add btn-add-sm" onClick={() => addHito(fIndex)}>
              + Agregar hito
            </button>
          </div>
        );
      })}

      <button type="button" className="btn-add" onClick={addFase}>
        + Agregar fase
      </button>

        </div>

        {fases.length > 0 && (
          <HierarchySidebar
            fases={fases}
            onUpdateFase={(fIdx, field, value) => updateFase(fIdx, field, value)}
            onUpdateHito={(fIdx, hIdx, field, value) => updateHito(fIdx, hIdx, field, value)}
            onUpdateEntregable={(fIdx, hIdx, eIdx, field, value) => updateEntregable(fIdx, hIdx, eIdx, field, value)}
          />
        )}
      </div>

      <RetroactiveFileUploadModal
        open={uploadModal.open}
        entregableNombre={
          uploadModal.fIndex >= 0 && uploadModal.hIndex >= 0 && uploadModal.eIndex >= 0
            ? (() => {
                const ent = (fases[uploadModal.fIndex]?.hitos || [])[uploadModal.hIndex]?.entregables?.[uploadModal.eIndex];
                return ent ? `${ent.nombre || ''} (${uploadModal.fIndex + 1}.${uploadModal.hIndex + 1}.${uploadModal.eIndex + 1})` : '';
              })()
            : ''
        }
        onConfirm={handleConfirmUpload}
        onClose={handleCloseUploadModal}
      />

      {deleteFileModal.open && (
        <div
          className="retroactive-delete-overlay"
          role="presentation"
          onClick={(e) => { if (e.target === e.currentTarget) handleCloseDeleteFileModal(); }}
        >
          <div
            className="retroactive-delete-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="retroactive-delete-title"
            aria-describedby="retroactive-delete-desc"
          >
            <div className="retroactive-delete-header">
              <span className="retroactive-delete-icon">
                <AlertTriangle size={22} />
              </span>
              <div>
                <h3 id="retroactive-delete-title">Eliminar archivo cargado</h3>
                <p className="retroactive-delete-subtitle">
                  {(() => {
                    const ent = (fases[deleteFileModal.fIndex]?.hitos || [])[deleteFileModal.hIndex]?.entregables?.[deleteFileModal.eIndex];
                    return ent ? `Entregable ${ent.nombre || ''} (${deleteFileModal.fIndex + 1}.${deleteFileModal.hIndex + 1}.${deleteFileModal.eIndex + 1})` : 'Entregable';
                  })()}
                </p>
              </div>
            </div>
            <div className="retroactive-delete-body">
              <p id="retroactive-delete-desc">
                El archivo <strong>{getPendingFileName(deleteFileModal.fIndex, deleteFileModal.hIndex, deleteFileModal.eIndex)}</strong> sera eliminado.
              </p>
              <p className="retroactive-delete-warning">
                Esta accion no se puede deshacer. ¿Esta seguro de que desea eliminarlo?
              </p>
            </div>
            <div className="retroactive-delete-actions">
              <button type="button" className="retroactive-cancel-btn" onClick={handleCloseDeleteFileModal}>
                Cancelar
              </button>
              <button type="button" className="retroactive-delete-confirm-btn" onClick={handleConfirmDeleteFile}>
                <X size={15} />
                Eliminar archivo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Paso3FasesHitosEntregables;
