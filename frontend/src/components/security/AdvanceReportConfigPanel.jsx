import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Loader2, Save, Settings, Bell } from 'lucide-react';
import advanceReportService from '../../services/advanceReportService';
import './AdvanceReportConfigPanel.css';

const DEFAULTS = {
  due_date: '',
  pre_due_window_days: '15',
  pre_due_interval_days: '3',
  post_due_interval_days: '7',
  specific_override_dates: '',
  allowed_extensions: 'pdf,pptx',
  max_size_mb: '20',
  login_modal_delay_ms: '1200',
  enabled: 'true',
  min_project_age_months: '3',
  period_months: '3',
  due_day: '0',
  eligible_states: 'ACTIVO,CON_RETRASOS,EN_REVISION',
};

const ESTADOS_PROYECTO = [
  'PENDIENTE_COMPLETAR', 'PLANIFICACION', 'ACTIVO', 'CON_RETRASOS',
  'EN_REVISION', 'CERRADO', 'CERRADO_FORZOSO', 'FINALIZADO',
];

const AdvanceReportConfigPanel = () => {
  const [settings, setSettings] = useState({ ...DEFAULTS });
  const [original, setOriginal] = useState({ ...DEFAULTS });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadSettings = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await advanceReportService.getSettings();
      const merged = { ...DEFAULTS, ...data };
      setSettings(merged);
      setOriginal(merged);
    } catch {
      setError('Error al cargar la configuracion del informe de avance.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleChange = (key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setNotice('');
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      setError('');
      setNotice('');
      await advanceReportService.updateSettings(settings);
      setOriginal({ ...settings });
      setNotice('Configuracion guardada correctamente.');
    } catch {
      setError('Error al guardar la configuracion.');
    } finally {
      setSaving(false);
    }
  };

  const hasChanges = JSON.stringify(settings) !== JSON.stringify(original);

  const estadosSeleccionados = (settings.eligible_states || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  const toggleEstado = (estado) => {
    const actual = new Set(estadosSeleccionados);
    if (actual.has(estado)) actual.delete(estado);
    else actual.add(estado);
    handleChange('eligible_states', ESTADOS_PROYECTO.filter((e) => actual.has(e)).join(','));
  };

  if (loading) {
    return (
      <div className="arp-loading">
        <Loader2 size={24} className="arp-spin" />
        <span>Cargando configuracion...</span>
      </div>
    );
  }

  return (
    <div className="arp-panel">
      <div className="arp-header">
        <div className="arp-header-icon">
          <Settings size={20} />
        </div>
        <div>
          <h3>Configuracion del Informe de Avance</h3>
          <p>Parametros de notificacion, ventanas de tiempo y modal de login.</p>
        </div>
      </div>

      {error && (
        <div className="arp-alert arp-alert--error">
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="arp-alert arp-alert--success">
          <CheckCircle2 size={15} />
          <span>{notice}</span>
        </div>
      )}

      <div className="arp-section">
        <h4><Clock size={15} /> Periodo y Elegibilidad</h4>
        <div className="arp-grid">
          <div className="arp-field">
            <label htmlFor="arp-period-months">Frecuencia del periodo</label>
            <select
              id="arp-period-months"
              value={settings.period_months}
              onChange={(e) => handleChange('period_months', e.target.value)}
            >
              <option value="1">Mensual (1 mes)</option>
              <option value="3">Trimestral (3 meses)</option>
              <option value="6">Semestral (6 meses)</option>
              <option value="12">Anual (12 meses)</option>
            </select>
            <span className="arp-hint">Define el formato del periodo (ej. 2026-Q3).</span>
          </div>
          <div className="arp-field">
            <label htmlFor="arp-due-day">Dia de vencimiento</label>
            <input
              id="arp-due-day"
              type="number"
              min="0"
              max="28"
              value={settings.due_day}
              onChange={(e) => handleChange('due_day', e.target.value)}
            />
            <span className="arp-hint">Dia del periodo. 0 = ultimo dia del periodo.</span>
          </div>
          <div className="arp-field">
            <label htmlFor="arp-min-project-age">Antiguedad minima del proyecto (meses)</label>
            <input
              id="arp-min-project-age"
              type="number"
              min="0"
              max="60"
              value={settings.min_project_age_months}
              onChange={(e) => handleChange('min_project_age_months', e.target.value)}
            />
            <span className="arp-hint">Meses desde fecha_inicio para ser elegible.</span>
          </div>
        </div>
        <div className="arp-field arp-field--full" style={{ marginTop: '0.6rem' }}>
          <span style={{ fontSize: 'var(--text-sm)', fontWeight: 700, color: 'var(--text-main)' }}>Estados del proyecto que generan obligacion</span>
          <div className="arp-check-grid">
            {ESTADOS_PROYECTO.map((estado) => (
              <label key={estado} className="arp-check">
                <input
                  type="checkbox"
                  checked={estadosSeleccionados.includes(estado)}
                  onChange={() => toggleEstado(estado)}
                />
                {estado.replaceAll('_', ' ')}
              </label>
            ))}
          </div>
          <span className="arp-hint">Solo los proyectos en estos estados y con informe pendiente generan recordatorios.</span>
        </div>
      </div>

      <div className="arp-section">
        <h4><Clock size={15} /> Fechas y Ventanas</h4>
        <div className="arp-grid">
          <div className="arp-field">
            <label htmlFor="arp-due-date">Fecha de corte del informe</label>
            <input
              id="arp-due-date"
              type="date"
              value={settings.due_date}
              onChange={(e) => handleChange('due_date', e.target.value)}
            />
            <span className="arp-hint">Fecha tope para cargar el informe de avance.</span>
          </div>
          <div className="arp-field">
            <label htmlFor="arp-pre-due-window-days">Ventana previa (dias)</label>
            <input
              id="arp-pre-due-window-days"
              type="number"
              min="1"
              max="60"
              value={settings.pre_due_window_days}
              onChange={(e) => handleChange('pre_due_window_days', e.target.value)}
            />
            <span className="arp-hint">Dias antes de la fecha de corte para iniciar notificaciones.</span>
          </div>
          <div className="arp-field">
            <label htmlFor="arp-pre-due-interval-days">Intervalo previo (dias)</label>
            <input
              id="arp-pre-due-interval-days"
              type="number"
              min="1"
              max="30"
              value={settings.pre_due_interval_days}
              onChange={(e) => handleChange('pre_due_interval_days', e.target.value)}
            />
            <span className="arp-hint">Cada cuantos dias se notifica antes de vencer.</span>
          </div>
          <div className="arp-field">
            <label htmlFor="arp-post-due-interval-days">Intervalo post-vencimiento (dias)</label>
            <input
              id="arp-post-due-interval-days"
              type="number"
              min="1"
              max="30"
              value={settings.post_due_interval_days}
              onChange={(e) => handleChange('post_due_interval_days', e.target.value)}
            />
            <span className="arp-hint">Cada cuantos dias se notifica despues de vencido.</span>
          </div>
        </div>
      </div>

      <div className="arp-section">
        <h4><Bell size={15} /> Fechas Especificas (Override)</h4>
        <div className="arp-field arp-field--full">
          <label htmlFor="arp-specific-override-dates">Fechas de disparo manual</label>
          <input
            id="arp-specific-override-dates"
            type="text"
            value={settings.specific_override_dates}
            onChange={(e) => handleChange('specific_override_dates', e.target.value)}
            placeholder="2026-10-01, 2026-10-15"
          />
          <span className="arp-hint">Fechas exactas en las que se envia notificacion sin importar la ventana. Separar con coma.</span>
        </div>
      </div>

      <div className="arp-section">
        <h4><Settings size={15} /> Archivos y Modal</h4>
        <div className="arp-grid">
          <div className="arp-field">
            <label htmlFor="arp-enabled">Modal de login habilitado</label>
            <select
              id="arp-enabled"
              value={settings.enabled}
              onChange={(e) => handleChange('enabled', e.target.value)}
            >
              <option value="true">Si</option>
              <option value="false">No</option>
            </select>
            <span className="arp-hint">Muestra el modal de informes pendientes al iniciar sesion.</span>
          </div>
          <div className="arp-field">
            <label htmlFor="arp-allowed-extensions">Extensiones permitidas</label>
            <input
              id="arp-allowed-extensions"
              type="text"
              value={settings.allowed_extensions}
              onChange={(e) => handleChange('allowed_extensions', e.target.value)}
              placeholder="pdf,pptx"
            />
            <span className="arp-hint">Separadas por coma.</span>
          </div>
          <div className="arp-field">
            <label htmlFor="arp-max-size-mb">Tamano maximo (MB)</label>
            <input
              id="arp-max-size-mb"
              type="number"
              min="1"
              max="100"
              value={settings.max_size_mb}
              onChange={(e) => handleChange('max_size_mb', e.target.value)}
            />
            <span className="arp-hint">Limite en megabytes por archivo.</span>
          </div>
          <div className="arp-field">
            <label htmlFor="arp-login-modal-delay-ms">Delay del modal de login (ms)</label>
            <input
              id="arp-login-modal-delay-ms"
              type="number"
              min="0"
              max="10000"
              step="100"
              value={settings.login_modal_delay_ms}
              onChange={(e) => handleChange('login_modal_delay_ms', e.target.value)}
            />
            <span className="arp-hint">Milisegundos de espera antes de mostrar el modal tras login.</span>
          </div>
        </div>
      </div>

      <div className="arp-footer">
        <button
          className="arp-btn arp-btn--save"
          onClick={handleSave}
          disabled={saving || !hasChanges}
        >
          {saving ? <Loader2 size={14} className="arp-spin" /> : <Save size={14} />}
          Guardar cambios
        </button>
      </div>
    </div>
  );
};

export default AdvanceReportConfigPanel;
