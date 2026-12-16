import { useEffect, useState } from 'react';
import configCatalogService from '../../../../services/configCatalogService';
import projectService from '../../../../services/projectService';
import SpellCheckerTextarea from '../../../common/SpellCheckerTextarea';
import SpellCheckerInput from '../../../common/SpellCheckerInput';
import { AutocompleteSelect } from '../../../common/AutocompleteSelect';

const MAX_PATROCINADOR_TEXT_LENGTH = 300;

const Paso2PatrocinadorEquipo = ({ data, onChange, errors }) => {
  const [rolesEquipo, setRolesEquipo] = useState([]);
  const [patrocinadores, setPatrocinadores] = useState([]);
  const [lengthErrors, setLengthErrors] = useState({});

  useEffect(() => {
    const loadRoles = async () => {
      try {
        const values = await configCatalogService.listarValoresParametrica('ROL_EQUIPO');
        if (Array.isArray(values) && values.length > 0) setRolesEquipo(values);
      } catch {
        setRolesEquipo([]);
      }
    };
    const loadPatrocinadores = async () => {
      try {
        const list = await projectService.getPatrocinadores();
        setPatrocinadores(list);
      } catch {
        setPatrocinadores([]);
      }
    };
    loadRoles();
    loadPatrocinadores();
  }, []);

  const handlePatrocinador = (field, value) => {
    onChange({ patrocinador: { ...(data.patrocinador || {}), [field]: value } });
  };

  const limitText = (errorKey, value, onValidValue) => {
    const exceedsLimit = value.length > MAX_PATROCINADOR_TEXT_LENGTH;
    setLengthErrors((current) => ({
      ...current,
      [errorKey]: exceedsLimit
        ? `Excedió el límite de ${MAX_PATROCINADOR_TEXT_LENGTH} caracteres. El texto fue ajustado automáticamente.`
        : '',
    }));
    onValidValue(value.slice(0, MAX_PATROCINADOR_TEXT_LENGTH));
  };

  const handleNombrePatrocinador = (value) => {
    const encontrado = patrocinadores.find(
      (p) => p.nombre?.toLowerCase() === value.toLowerCase()
    );
    if (encontrado) {
      onChange({
        patrocinador: {
          nombre: encontrado.nombre,
          cargo: encontrado.cargo || '',
          procesoSigc: encontrado.procesoSigc || '',
          procedimientoSigc: encontrado.procedimientoSigc || '',
        },
      });
    } else {
      handlePatrocinador('nombre', value);
    }
  };

  const handleIntegranteChange = (index, field, value) => {
    const nuevos = [...(data.equipoTrabajo || [])];
    nuevos[index] = { ...nuevos[index], [field]: value };
    onChange({ equipoTrabajo: nuevos });
  };

  const handleIntegranteAdd = () => {
    onChange({ equipoTrabajo: [...(data.equipoTrabajo || []), { nombre: '', cargo: '', rol: '', dependencia: '', telefono: '', correo: '' }] });
  };

  const handleIntegranteRemove = (index) => {
    onChange({ equipoTrabajo: (data.equipoTrabajo || []).filter((_, i) => i !== index) });
  };

  const handleStakeholderChange = (index, field, value) => {
    const nuevos = [...(data.stakeholders || [])];
    nuevos[index] = { ...nuevos[index], [field]: value };
    onChange({ stakeholders: nuevos });
  };

  const handleStakeholderAdd = () => {
    onChange({ stakeholders: [...(data.stakeholders || []), { rol: '', descripcion: '', interes: '', impacto: '' }] });
  };

  const handleStakeholderRemove = (index) => {
    onChange({ stakeholders: (data.stakeholders || []).filter((_, i) => i !== index) });
  };

  return (
    <div className="step-form">
      <h3 className="step-title">Patrocinador del Proyecto</h3>

      <datalist id="patrocinadores-list">
        {patrocinadores.map((p, i) => (
          <option key={i} value={p.nombre} />
        ))}
      </datalist>

      <div className="form-grid">
        <div className="form-group">
          <label className="form-label">Nombre del Patrocinador *</label>
          <SpellCheckerInput
            className={`form-input ${errors.patrocinadorNombre ? 'input-error' : ''}`}
            value={data.patrocinador?.nombre || ''}
            onChange={(e) => handleNombrePatrocinador(e.target.value)}
            placeholder="Nombre completo"
            list="patrocinadores-list"
          />
          {errors.patrocinadorNombre && <span className="error-text">{errors.patrocinadorNombre}</span>}
        </div>

        <div className="form-group">
          <label className="form-label">Cargo *</label>
          <SpellCheckerInput
            className={`form-input ${errors.patrocinadorCargo ? 'input-error' : ''}`}
            value={data.patrocinador?.cargo || ''}
            onChange={(e) => handlePatrocinador('cargo', e.target.value)}
            placeholder="Ej: Secretario de TIC"
          />
          {errors.patrocinadorCargo && <span className="error-text">{errors.patrocinadorCargo}</span>}
        </div>

        <div className="form-group">
          <label className="form-label">Proceso SIGC</label>
          <SpellCheckerInput
            className={`form-input ${errors.patrocinadorProcesoSigc ? 'input-error' : ''}`}
            value={data.patrocinador?.procesoSigc || ''}
            onChange={(e) => handlePatrocinador('procesoSigc', e.target.value)}
          />
          {errors.patrocinadorProcesoSigc && <span className="error-text">{errors.patrocinadorProcesoSigc}</span>}
        </div>

        <div className="form-group">
          <label className="form-label">Procedimiento SIGC</label>
          <SpellCheckerInput
            className={`form-input ${lengthErrors.procedimientoSigc || errors.patrocinadorProcedimientoSigc ? 'input-error' : ''}`}
            value={data.patrocinador?.procedimientoSigc || ''}
            onChange={(e) => limitText(
              'procedimientoSigc',
              e.target.value,
              (value) => handlePatrocinador('procedimientoSigc', value),
            )}
          />
          <span className="help-text">{(data.patrocinador?.procedimientoSigc || '').length}/{MAX_PATROCINADOR_TEXT_LENGTH} caracteres</span>
          {(lengthErrors.procedimientoSigc || errors.patrocinadorProcedimientoSigc) && (
            <span className="error-text">{lengthErrors.procedimientoSigc || errors.patrocinadorProcedimientoSigc}</span>
          )}
        </div>
      </div>

      <h3 className="step-title" style={{ marginTop: '2rem' }}>Equipo de Trabajo</h3>
      <p className="help-text">Registre los integrantes del equipo TIC que participarán en el proyecto.</p>

      {(data.equipoTrabajo || []).map((miembro, i) => (
        <div key={i} className="array-card">
          <div className="array-card-header">
            <strong>Integrante #{i + 1}</strong>
            <button type="button" className="btn-icon-danger" onClick={() => handleIntegranteRemove(i)}>✕</button>
          </div>
          <div className="form-grid array-card-body">
            <div className="form-group">
              <label className="form-label">Nombre *</label>
              <SpellCheckerInput
                className={`form-input ${errors[`integrante_${i}_nombre`] ? 'input-error' : ''}`}
                value={miembro.nombre || ''}
                onChange={(e) => handleIntegranteChange(i, 'nombre', e.target.value)}
                placeholder="Nombre del integrante"
              />
              {errors[`integrante_${i}_nombre`] && <span className="error-text">{errors[`integrante_${i}_nombre`]}</span>}
            </div>
            <div className="form-group">
              <label className="form-label">Cargo *</label>
              <SpellCheckerInput
                className={`form-input ${errors[`integrante_${i}_cargo`] ? 'input-error' : ''}`}
                value={miembro.cargo || ''}
                onChange={(e) => handleIntegranteChange(i, 'cargo', e.target.value)}
                placeholder="Cargo en la entidad"
              />
              {errors[`integrante_${i}_cargo`] && <span className="error-text">{errors[`integrante_${i}_cargo`]}</span>}
            </div>
            <div className="form-group">
              <label className="form-label">Rol en el Proyecto *</label>
              <AutocompleteSelect
                value={miembro.rol || ''}
                onChange={(val) => handleIntegranteChange(i, 'rol', val)}
                options={rolesEquipo.map((rol) => ({ value: rol, label: rol }))}
                placeholder="Seleccione un rol"
                allLabel=""
                allValue=""
                className={errors[`integrante_${i}_rol`] ? 'input-error' : ''}
              />
              {errors[`integrante_${i}_rol`] && <span className="error-text">{errors[`integrante_${i}_rol`]}</span>}
            </div>
            <div className="form-group">
              <label className="form-label">Dependencia / entidad</label>
              <SpellCheckerInput
                className={`form-input ${lengthErrors[`integrante_${i}_dependencia`] || errors[`integrante_${i}_dependencia`] ? 'input-error' : ''}`}
                value={miembro.dependencia || ''}
                onChange={(e) => limitText(
                  `integrante_${i}_dependencia`,
                  e.target.value,
                  (value) => handleIntegranteChange(i, 'dependencia', value),
                )}
                placeholder="Dependencia o área"
              />
              <span className="help-text">{(miembro.dependencia || '').length}/{MAX_PATROCINADOR_TEXT_LENGTH} caracteres</span>
              {(lengthErrors[`integrante_${i}_dependencia`] || errors[`integrante_${i}_dependencia`]) && (
                <span className="error-text">{lengthErrors[`integrante_${i}_dependencia`] || errors[`integrante_${i}_dependencia`]}</span>
              )}
            </div>
            <div className="form-group">
              <label className="form-label">Teléfono *</label>
              <input
                className={`form-input ${errors[`integrante_${i}_telefono`] ? 'input-error' : ''}`}
                inputMode="numeric"
                pattern="[0-9]*"
                value={miembro.telefono || ''}
                onChange={(e) => {
                  const soloNumeros = e.target.value.replace(/[^0-9]/g, '');
                  handleIntegranteChange(i, 'telefono', soloNumeros);
                }}
                placeholder="Solo números"
              />
              {errors[`integrante_${i}_telefono`] && <span className="error-text">{errors[`integrante_${i}_telefono`]}</span>}
            </div>
            <div className="form-group">
              <label className="form-label">Correo electrónico *</label>
              <input
                className={`form-input ${errors[`integrante_${i}_correo`] ? 'input-error' : ''}`}
                type="email"
                pattern="[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}"
                value={miembro.correo || ''}
                onChange={(e) => handleIntegranteChange(i, 'correo', e.target.value)}
                placeholder="correo@ejemplo.com"
              />
              {errors[`integrante_${i}_correo`] && <span className="error-text">{errors[`integrante_${i}_correo`]}</span>}
            </div>
          </div>
        </div>
      ))}

      <button type="button" className="btn-add" onClick={handleIntegranteAdd}>
        + Agregar integrante
      </button>
      {errors.equipoTrabajo && <span className="error-text">{errors.equipoTrabajo}</span>}

      <h3 className="step-title" style={{ marginTop: '2rem' }}>Grupo de Interes (Stakeholders)</h3>
      <p className="help-text">Identifique los grupos de interes del proyecto y su nivel de impacto.</p>

      {(data.stakeholders || []).map((stakeholder, i) => (
        <div key={i} className="array-card">
          <div className="array-card-header">
            <strong>Stakeholder #{i + 1}</strong>
            <button type="button" className="btn-icon-danger" onClick={() => handleStakeholderRemove(i)}>✕</button>
          </div>
          <div className="form-grid array-card-body">
            <div className="form-group">
              <label className="form-label">Rol *</label>
              <SpellCheckerInput
                className={`form-input ${errors[`stakeholder_${i}_rol`] ? 'input-error' : ''}`}
                value={stakeholder.rol || ''}
                onChange={(e) => handleStakeholderChange(i, 'rol', e.target.value)}
                placeholder="Ej: Gestores de cuentas de cobro"
              />
              {errors[`stakeholder_${i}_rol`] && <span className="error-text">{errors[`stakeholder_${i}_rol`]}</span>}
            </div>
            <div className="form-group">
              <label className="form-label">Descripcion *</label>
              <SpellCheckerInput
                className={`form-input ${errors[`stakeholder_${i}_descripcion`] ? 'input-error' : ''}`}
                value={stakeholder.descripcion || ''}
                onChange={(e) => handleStakeholderChange(i, 'descripcion', e.target.value)}
                placeholder="Descripcion del grupo de interes"
              />
              {errors[`stakeholder_${i}_descripcion`] && <span className="error-text">{errors[`stakeholder_${i}_descripcion`]}</span>}
            </div>
            <div className="form-group">
              <label className="form-label">Interes / Expectativas *</label>
              <SpellCheckerTextarea
                className={`form-input form-textarea ${errors[`stakeholder_${i}_interes`] ? 'input-error' : ''}`}
                value={stakeholder.interes || ''}
                onChange={(e) => handleStakeholderChange(i, 'interes', e.target.value)}
                placeholder="Que espera obtener del proyecto"
                rows={3}
              />
              {errors[`stakeholder_${i}_interes`] && <span className="error-text">{errors[`stakeholder_${i}_interes`]}</span>}
            </div>
            <div className="form-group">
              <label className="form-label">Impacto en el Proyecto *</label>
              <SpellCheckerTextarea
                className={`form-input form-textarea ${errors[`stakeholder_${i}_impacto`] ? 'input-error' : ''}`}
                value={stakeholder.impacto || ''}
                onChange={(e) => handleStakeholderChange(i, 'impacto', e.target.value)}
                placeholder="Como impacta en el proyecto"
                rows={3}
              />
              {errors[`stakeholder_${i}_impacto`] && <span className="error-text">{errors[`stakeholder_${i}_impacto`]}</span>}
            </div>
          </div>
        </div>
      ))}

      <button type="button" className="btn-add" onClick={handleStakeholderAdd}>
        + Agregar stakeholder
      </button>
      {errors.stakeholders && <span className="error-text">{errors.stakeholders}</span>}
    </div>
  );
};

export default Paso2PatrocinadorEquipo;
