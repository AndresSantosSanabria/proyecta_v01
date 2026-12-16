import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Save, X } from 'lucide-react';
import { usePermission } from '../../hooks/usePermission';
import { useAuthContext } from '../../context/AuthContext';
import Paso2PatrocinadorEquipo from '../features/wizard/steps/Paso2PatrocinadorEquipo';
import Paso3FasesHitosEntregables from '../features/wizard/steps/Paso3FasesHitosEntregables';
import { SpellCheckInput } from '../common/SpellCheckInput/SpellCheckInput';
import { AutocompleteSelect } from '../common/AutocompleteSelect';
import Paso4PetiComunicaciones from '../features/wizard/steps/Paso4PetiComunicaciones';
import Paso5Furag from '../features/wizard/steps/Paso5Furag';
import Paso6MatrizRiesgos from '../features/wizard/steps/Paso6MatrizRiesgos';
import Paso7GestionDocumental from '../features/wizard/steps/Paso6GestionDocumental';
import configCatalogService from '../../services/configCatalogService';
import projectService from '../../services/projectService';
import documentService from '../../services/documentService';
import { emitToast } from '../../utils/feedback';
import '../../pages/NewProjectPage/NewProjectPage.css';
import './ProjectOnboardingWizard.css';

const normalizeFurag = (furag) => {
  if (!furag || typeof furag !== 'object' || Array.isArray(furag)) return {};
  return furag.respuestas && typeof furag.respuestas === 'object' && !Array.isArray(furag.respuestas)
    ? furag.respuestas
    : furag;
};

const STEPS = [
  { id: 1, label: 'Documentos del proyecto' },
  { id: 2, label: 'Datos complementarios' },
  { id: 3, label: 'Patrocinador y equipo' },
  { id: 4, label: 'Fases / hitos / entregables' },
  { id: 5, label: 'PETI y comunicaciones' },
  { id: 6, label: 'FURAG' },
  { id: 7, label: 'Matriz de riesgos' },
];

const MAX_DOCUMENT_SIZE_MB = 45;
const MAX_DOCUMENT_SIZE_BYTES = MAX_DOCUMENT_SIZE_MB * 1024 * 1024;
const formatFileSize = (sizeBytes) => `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;

const initialForm = (project) => ({
  dependencia: project?.dependencia || '',
  fechaInicio: project?.fechaInicio || new Date().toISOString().slice(0, 10),
  alcanceDetallado: project?.alcanceDetallado || project?.alcanceDetalle || project?.alcance || '',
  presupuestoEstimado: project?.presupuestoEstimado ?? project?.presupuesto ?? '',
  objetivosEspecificos: Array.isArray(project?.objetivosEspecificos) ? project.objetivosEspecificos : [],
  patrocinador: project?.patrocinador || { nombre: '', cargo: '', procesoSigc: '', procedimientoSigc: '' },
  equipoTrabajo: Array.isArray(project?.equipoTrabajo) ? project.equipoTrabajo : [],
  stakeholders: Array.isArray(project?.stakeholders) ? project.stakeholders : [],
  fases: Array.isArray(project?.fases) ? project.fases : [],
  peti: project?.peti ?? null,
  vigenciaPeti: project?.vigenciaPeti || '',
  estrategiaPeti: project?.estrategiaPeti || null,
  furag: normalizeFurag(project?.furag),
  riesgosIniciales: Array.isArray(project?.riesgosIniciales) ? project.riesgosIniciales : [],
  actaConstitucionPdf: null,
  cronogramaPdf: null,
  planComunicacionesPdf: null,
});

const parsePonderacion = (value) => Number.parseFloat(String(value ?? '').replace(',', '.')) || 0;
const sumPonderacionCentimos = (items = []) => items.reduce(
  (sum, item) => sum + Math.round(parsePonderacion(item?.ponderacion) * 100),
  0,
);
const isValidPonderacion = (value) => {
  if (value == null || String(value).trim() === '') return false;
  const parsed = Number(String(value).replace(',', '.'));
  return Number.isFinite(parsed)
    && parsed >= 1
    && parsed <= 100
    && Math.abs(parsed * 100 - Math.round(parsed * 100)) < 1e-7;
};

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

const exceedsTextLimit = (value, limit) => String(value || '').length > limit;
const textLimitMessage = (label, limit) => `${label} no puede superar los ${limit} caracteres.`;

// FURAG field keys are fully dynamic — they come from petiCatalog.furagPreguntas at runtime.
// Do NOT hardcode them here. This allows admins to add/remove FURAG questions from
// the configuration panel without any frontend code changes.

const normalizeFuragValue = (value) => {
  if (value == null) return null;
  const normalized = String(value).trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (normalized === 'NA' || normalized === 'N/A' || normalized === 'NOAPLICA') return 'NO_APLICA';
  if (normalized === 'SI' || normalized === 'S') return 'SI';
  if (normalized === 'NO' || normalized === 'N') return 'NO';
  if (normalized === 'NO_APLICA') return 'NO_APLICA';
  return null;
};

const getFuragValue = (furagState, key) => {
  if (!furagState || !key) return null;

  const exactValue = furagState[key];
  if (exactValue != null) return exactValue;

  const normalizedKey = String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
  const entry = Object.entries(furagState).find(([candidateKey]) => {
    const normalizedCandidate = String(candidateKey).toLowerCase().replace(/[^a-z0-9]/g, '');
    return normalizedCandidate === normalizedKey
      || normalizedCandidate.includes(normalizedKey)
      || normalizedKey.includes(normalizedCandidate);
  });

  return entry ? entry[1] : null;
};

const getStorageKey = (project) => {
  const projectId = project?.id || project?.codigo || project?.projectId;
  return projectId ? `wizard_onboarding_${projectId}` : null;
};

const loadSavedState = (project) => {
  const key = getStorageKey(project);
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      step: typeof parsed.step === 'number' ? parsed.step : 1,
      form: parsed.form || null,
      entregableFiles: parsed.entregableFiles || {},
    };
  } catch {
    return null;
  }
};

const saveState = (project, step, form, entregableFiles = {}) => {
  const key = getStorageKey(project);
  if (!key) return;
  try {
    const serializable = { ...form };
    delete serializable.actaConstitucionPdf;
    delete serializable.cronogramaPdf;
    delete serializable.planComunicacionesPdf;
    localStorage.setItem(key, JSON.stringify({ step, form: serializable, entregableFiles }));
  } catch {
    // silently fail
  }
};

const clearSavedState = (project) => {
  const key = getStorageKey(project);
  if (!key) return;
  try {
    localStorage.removeItem(key);
  } catch {
    // silently fail
  }
};

const buildDraftPayload = (step, form, fasesCompletadas, entregableFiles = {}) => ({
  faseActual: step,
  fasesCompletadas: fasesCompletadas || {},
  datosFase1: {
    dependencia: form.dependencia || '',
    fechaInicio: form.fechaInicio || '',
    presupuestoEstimado: form.presupuestoEstimado || '',
    alcance: form.alcanceDetallado || '',
    objetivosEspecificos: form.objetivosEspecificos || [],
  },
  datosFase2: {
    patrocinador: form.patrocinador || null,
    equipoTrabajo: form.equipoTrabajo || [],
    stakeholders: form.stakeholders || [],
  },
  datosFase3: {
    fases: form.fases || [],
  },
    datosFase4: {
      peti: form.peti,
      vigenciaPeti: form.vigenciaPeti || null,
      estrategiaPeti: form.estrategiaPeti || null,
    },
  datosFase5: {
    furag: { respuestas: normalizeFurag(form.furag) },
  },
  datosFase6: {
    riesgos: form.riesgosIniciales || [],
  },
  datosFase7: {
    documentos: Object.fromEntries(
      Object.entries(entregableFiles)
        .filter(([, file]) => file?.staged)
        .map(([fileKey, file]) => [fileKey, file.name]),
    ),
  },
  ultimoGuardado: new Date().toISOString(),
});

const InfoEditCard = ({ label, value, onSave, onChange, disabled = false, wide = false }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);

  const startEditing = () => { setDraft(value); setEditing(true); };

  const handleSave = async () => {
    if (draft === value) { setEditing(false); return; }
    setSaving(true);
    try {
      await onSave(draft);
      setEditing(false);
    } catch {
      setDraft(value);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => { setDraft(value); setEditing(false); };

  return (
    <article className={`project-onboarding__locked-card ${wide ? 'project-onboarding__locked-card--wide' : ''} ${editing ? 'is-editing' : ''}`}>
      <span>{label}</span>
      {disabled || !onSave ? (
        <strong>{value}</strong>
      ) : editing ? (
        <div className="plg-info-edit">
          {wide ? (
            <textarea
              className="plg-info-edit-input"
              value={draft}
              onChange={(e) => { setDraft(e.target.value); onChange?.(e.target.value); }}
              rows={3}
              autoFocus
            />
          ) : (
            <input
              className="plg-info-edit-input"
              type="text"
              value={draft}
              onChange={(e) => { setDraft(e.target.value); onChange?.(e.target.value); }}
              autoFocus
            />
          )}
          <div className="plg-info-edit-actions">
            <button type="button" className="plg-info-edit-btn plg-info-edit-btn--save" onClick={handleSave} disabled={saving}>
              {saving ? 'Guardando...' : 'Guardar'}
            </button>
            <button type="button" className="plg-info-edit-btn plg-info-edit-btn--cancel" onClick={handleCancel} disabled={saving}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="plg-info-edit-trigger">
          <strong>{value}</strong>
          <button type="button" className="plg-info-edit-icon" onClick={startEditing} title="Editar">
            ✎
          </button>
        </div>
      )}
    </article>
  );
};

const ProjectOnboardingWizard = ({
  project,
  saving = false,
  error = '',
  onComplete,
}) => {
  const canEditFechaRegistro = usePermission('PROYECTO:EDITAR_FECHA_REGISTRO');
  // Solo un Gestor (o Administrador) puede editar el nombre y el objetivo general;
  // el Director de Proyecto solo los consulta.
  const { hasRole, isAdminLocal, transversal } = useAuthContext();
  const isGestor = isAdminLocal || transversal || hasRole('ADMIN') || hasRole('GESTOR_PROYECTOS') || hasRole('GESTOR_TIC');
  const [savedState] = useState(() => loadSavedState(project));
  const [step, setStep] = useState(savedState?.step || 1);
  const [form, setForm] = useState(() => savedState?.form || initialForm(project));
  const [errors, setErrors] = useState({});
  const [petiCatalog, setPetiCatalog] = useState(null);
  const [petiCatalogLoading, setPetiCatalogLoading] = useState(false);
  const [dependencias, setDependencias] = useState([]);
  const [entregableFiles, setEntregableFiles] = useState(() => savedState?.entregableFiles || {});
  const [uploadingDocuments, setUploadingDocuments] = useState({});

  // Backend draft states
  const [fasesCompletadas, setFasesCompletadas] = useState({});
  const [savingDraft, setSavingDraft] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const isInitializedRef = useRef(false);

  useEffect(() => {
    let active = true;
    const loadDependencias = async () => {
      try {
        const data = await configCatalogService.listarValoresParametrica('DEPENDENCIA');
        if (active && Array.isArray(data)) {
          setDependencias(data);
        }
      } catch {
        if (active) setDependencias([]);
      }
    };
    loadDependencias();
    return () => { active = false; };
  }, []);

  // Load draft from backend on mount
  useEffect(() => {
    let active = true;
    const loadBackendDraft = async () => {
      if (!project?.id) return;

      try {
        const response = await projectService.getCompletionDraft(project.id);
        const localState = loadSavedState(project);
        const draft = response?.data?.data ?? response?.data ?? response;
        
        console.log('[DRAFT] Response completa:', response);
        console.log('[DRAFT] Draft parseado:', draft);
        
        if (!active || !draft) return;
        
        // Restore form data from draft
        const restoredForm = { ...initialForm(project) };
        
        if (draft.datosFase1) {
          restoredForm.dependencia = draft.datosFase1.dependencia || restoredForm.dependencia;
          restoredForm.fechaInicio = draft.datosFase1.fechaInicio || restoredForm.fechaInicio;
          restoredForm.alcanceDetallado = draft.datosFase1.alcance || restoredForm.alcanceDetallado;
          restoredForm.presupuestoEstimado = draft.datosFase1.presupuestoEstimado || restoredForm.presupuestoEstimado;
          restoredForm.objetivosEspecificos = draft.datosFase1.objetivosEspecificos || restoredForm.objetivosEspecificos;
        }
        
        if (draft.datosFase2) {
          restoredForm.patrocinador = draft.datosFase2.patrocinador || restoredForm.patrocinador;
          restoredForm.equipoTrabajo = draft.datosFase2.equipoTrabajo || restoredForm.equipoTrabajo;
          restoredForm.stakeholders = draft.datosFase2.stakeholders || restoredForm.stakeholders;
        }
        
        if (draft.datosFase3) {
          restoredForm.fases = draft.datosFase3.fases || restoredForm.fases;
        }
        
        if (draft.datosFase4) {
          restoredForm.peti = draft.datosFase4.peti ?? restoredForm.peti;
          restoredForm.vigenciaPeti = draft.datosFase4.vigenciaPeti || restoredForm.vigenciaPeti;
          restoredForm.estrategiaPeti = draft.datosFase4.estrategiaPeti || restoredForm.estrategiaPeti;
        }
        
        if (draft.datosFase5) {
          restoredForm.furag = normalizeFurag(draft.datosFase5.furag);
        }
        
        if (draft.datosFase6) {
          restoredForm.riesgosIniciales = draft.datosFase6.riesgos || restoredForm.riesgosIniciales;
        }
        
        const draftFurag = restoredForm.furag;
        if (localState?.form) {
          Object.assign(restoredForm, localState.form);
          restoredForm.furag = { ...draftFurag, ...normalizeFurag(localState.form.furag) };
        }

        // El borrador y los documentos se recuperan en peticiones paralelas.
        // Conserva los documentos que ya haya aplicado loadUploadedDocuments
        // si su respuesta llega antes que la del borrador.
        setForm((current) => ({
          ...restoredForm,
          actaConstitucionPdf: current.actaConstitucionPdf || restoredForm.actaConstitucionPdf,
          cronogramaPdf: current.cronogramaPdf || restoredForm.cronogramaPdf,
          planComunicacionesPdf: current.planComunicacionesPdf || restoredForm.planComunicacionesPdf,
        }));
        setFasesCompletadas(draft.fasesCompletadas || {});

        // Restore step from draft or localStorage
        const targetStep = localState?.step || draft.faseActual || 1;
        setStep(targetStep);

        const draftEvidence = draft.datosFase7?.documentos || {};
        const restoredEvidenceFiles = Object.fromEntries(
          Object.entries(draftEvidence).map(([fileKey, name]) => [fileKey, {
            name,
            staged: true,
            persisted: true,
          }]),
        );
        setEntregableFiles((current) => ({ ...restoredEvidenceFiles, ...current }));
        
        isInitializedRef.current = true;
      } catch (err) {
        console.error('Error cargando borrador del backend:', err);
        // Fallback to localStorage state
        isInitializedRef.current = true;
      }
    };
    
    loadBackendDraft();
    return () => { active = false; };
  // Solo se recarga el borrador cuando cambia el proyecto: project/savedState
  // cambian en cada render y anadirlos provocaria bucles de carga. Es intencional.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id]);

  useEffect(() => {
    let active = true;
    const loadUploadedDocuments = async () => {
      if (!project?.id) return;
      try {
        const response = await documentService.listarDocumentos(project.id);
        const data = response?.data?.data ?? response?.data ?? response;
        const byType = Object.fromEntries((data?.documentos || []).map((doc) => [doc.tipoDocumento, doc]));
        if (!active) return;
        setForm((current) => ({
          ...current,
          actaConstitucionPdf: byType.ACTA_CONSTITUCION
            ? { name: byType.ACTA_CONSTITUCION.nombreOriginal, size: byType.ACTA_CONSTITUCION.tamanoBytes, persisted: true }
            : current.actaConstitucionPdf,
          cronogramaPdf: byType.CRONOGRAMA
            ? { name: byType.CRONOGRAMA.nombreOriginal, size: byType.CRONOGRAMA.tamanoBytes, persisted: true }
            : current.cronogramaPdf,
        }));
      } catch (loadError) {
        console.error('No fue posible recuperar los documentos guardados:', loadError);
      }
    };
    void loadUploadedDocuments();
    return () => { active = false; };
  }, [project?.id]);

  const projectSummary = useMemo(() => ({
    codigo: project?.codigo || project?.id || 'PENDIENTE',
    nombre: project?.nombre || project?.nombreProyecto || 'Proyecto sin nombre',
    objetivo: project?.objetivoGeneral || project?.objetivo || 'Sin objetivo general',
    director: project?.directorNombre || project?.director || 'Sin director',
  }), [project]);

  const handleInfoSave = async (fields) => {
    const [field, value] = Object.entries(fields)[0] || [];
    if (field === 'nombre' && exceedsTextLimit(value, 300)) {
      const message = textLimitMessage('El nombre del proyecto', 300);
      emitToast({ tone: 'error', title: 'Información no guardada', message });
      throw new Error(message);
    }
    try {
      await projectService.update(project.id, fields);
      emitToast({ tone: 'success', title: 'Guardado', message: 'Información actualizada correctamente.' });
    } catch (saveError) {
      const backendMessage = saveError?.response?.data?.errors?.nombre
        || saveError?.response?.data?.detail
        || saveError?.response?.data?.message
        || 'No se pudo guardar la información. Revise el valor ingresado.';
      emitToast({ tone: 'error', title: 'Información no guardada', message: backendMessage });
      throw saveError;
    }
  };

  useEffect(() => {
    let active = true;

    const loadPetiCatalog = async () => {
      setPetiCatalogLoading(true);
      try {
        const catalog = await configCatalogService.getPetiCatalog();
        if (active) {
          setPetiCatalog(catalog);
        }
      } catch (catalogError) {
        console.error('Error cargando catalogo PETI:', catalogError);
        if (active) {
          setPetiCatalog(null);
        }
      } finally {
        if (active) {
          setPetiCatalogLoading(false);
        }
      }
    };

    loadPetiCatalog();
    return () => {
      active = false;
    };
  }, []);

  const mergeForm = (current, partialData) => {
    const merged = { ...current };
    for (const key of Object.keys(partialData)) {
      const value = partialData[key];
      if (value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof File)) {
        merged[key] = { ...(merged[key] || {}), ...value };
      } else {
        merged[key] = value;
      }
    }
    return merged;
  };

  const handleChange = async (partialData) => {
    const documentFields = { actaConstitucionPdf: 'ACTA_CONSTITUCION', cronogramaPdf: 'CRONOGRAMA' };
    const fileEntry = Object.entries(partialData).find(([field, value]) =>
      documentFields[field] && typeof File !== 'undefined' && value instanceof File);
    if (fileEntry) {
      const [field, file] = fileEntry;
      if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
        const message = `El PDF "${file.name}" pesa ${formatFileSize(file.size)} y el máximo permitido es ${MAX_DOCUMENT_SIZE_MB} MB.`;
        setErrors((current) => ({ ...current, [field]: message }));
        emitToast({ tone: 'error', title: 'Archivo demasiado grande', message });
        return;
      }
      setUploadingDocuments((current) => ({ ...current, [field]: true }));
      setErrors((current) => {
        if (!(field in current)) return current;
        const next = { ...current };
        delete next[field];
        return next;
      });
      try {
        await documentService.cargarDocumento(project.id, documentFields[field], file,
          'Documento cargado durante el proceso de completar información del proyecto');
        const persistedFile = { name: file.name, size: file.size, persisted: true };
        setForm((current) => {
          const merged = mergeForm(current, { [field]: persistedFile });
          saveState(project, step, merged, entregableFiles);
          return merged;
        });
      } catch (uploadError) {
        const detail = uploadError?.response?.data?.detail || uploadError?.response?.data?.message;
        const message = uploadError?.response?.status === 413
          ? `El PDF "${file.name}" pesa ${formatFileSize(file.size)} y el máximo permitido es ${MAX_DOCUMENT_SIZE_MB} MB.`
          : (detail || 'No fue posible guardar el archivo en el servidor. Intente nuevamente.');
        setErrors((current) => ({ ...current, [field]: `No se pudo guardar el documento: ${message}` }));
        emitToast({ tone: 'error', title: 'Documento no guardado', message });
      } finally {
        setUploadingDocuments((current) => ({ ...current, [field]: false }));
      }
      return;
    }
    const merged = mergeForm(form, partialData);
    setForm(merged);
    saveState(project, step, merged, entregableFiles);
    // Solo re-valida en vivo si ya hubo un intento fallido: mantiene marcados
    // los campos pendientes y limpia cada marca en cuanto el campo se completa.
    setErrors((prev) => (Object.keys(prev).length > 0 ? validateStep(step, merged) : prev));
  };

  const handleObjetivoAdd = () => {
    handleChange({ objetivosEspecificos: [...(form.objetivosEspecificos || []), ''] });
  };

  const handleObjetivoChange = (index, value) => {
    const next = [...(form.objetivosEspecificos || [])];
    next[index] = value;
    handleChange({ objetivosEspecificos: next });
  };

  const handleObjetivoRemove = (index) => {
    handleChange({ objetivosEspecificos: (form.objetivosEspecificos || []).filter((_, i) => i !== index) });
  };

  const handleEntregableFileChange = async (fIndex, hIndex, eIndex, file) => {
    const key = `${fIndex}-${hIndex}-${eIndex}`;
    const uploadKey = `retroactive_${key}`;
    setUploadingDocuments((current) => ({ ...current, [uploadKey]: true }));

    try {
      if (file) {
        await projectService.uploadCompletionDraftEvidence(project.id, key, file);
      } else {
        await projectService.deleteCompletionDraftEvidence(project.id, key);
      }

      const nextFiles = { ...entregableFiles };
      if (file) {
        nextFiles[key] = { name: file.name, staged: true, persisted: true };
      } else {
        delete nextFiles[key];
      }

      const nextForm = { ...form, fases: [...(form.fases || [])] };
      const fase = { ...nextForm.fases[fIndex], hitos: [...(nextForm.fases[fIndex]?.hitos || [])] };
      const hito = { ...fase.hitos[hIndex], entregables: [...(fase.hitos[hIndex]?.entregables || [])] };
      const entregable = { ...hito.entregables[eIndex] };
      if (file) entregable.archivoPdf = file.name;
      else delete entregable.archivoPdf;
      hito.entregables[eIndex] = entregable;
      fase.hitos[hIndex] = hito;
      nextForm.fases[fIndex] = fase;

      setEntregableFiles(nextFiles);
      setForm(nextForm);
      saveState(project, step, nextForm, nextFiles);
      await projectService.saveCompletionDraft(
        project.id,
        buildDraftPayload(step, nextForm, fasesCompletadas, nextFiles),
      );
    } catch (uploadError) {
      const detail = uploadError?.response?.data?.detail || uploadError?.message || 'No fue posible guardar el archivo.';
      emitToast({ tone: 'error', title: 'Soporte no guardado', message: detail });
    } finally {
      setUploadingDocuments((current) => ({ ...current, [uploadKey]: false }));
    }
  };

  const isRetroactiveDate = (fechaLimite) => {
    if (!fechaLimite) return false;
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const fecha = new Date(`${fechaLimite}T00:00:00`);
    return fecha < hoy;
  };

  const validateStep = (targetStep, source = form) => {
    const nextErrors = {};

    if (targetStep === 1) {
      if (!source.actaConstitucionPdf) nextErrors.actaConstitucionPdf = 'El Acta de Constitución es obligatoria.';
      if (!source.cronogramaPdf) nextErrors.cronogramaPdf = 'El Cronograma del Proyecto es obligatorio.';
    }

    if (targetStep === 2) {
      if (!source.dependencia) nextErrors.dependencia = 'Seleccione una dependencia.';
      if ((source.dependencia || '').length > 300) {
        nextErrors.dependencia = 'La dependencia o entidad no puede superar los 300 caracteres.';
      }
      if (!String(source.alcanceDetallado || '').trim()) nextErrors.alcanceDetallado = 'El alcance es obligatorio.';
      if (source.presupuestoEstimado === '' || source.presupuestoEstimado == null) {
        nextErrors.presupuestoEstimado = 'El presupuesto estimado es obligatorio.';
      } else if (Number(source.presupuestoEstimado) < 0) {
        nextErrors.presupuestoEstimado = 'El presupuesto no puede ser negativo.';
      } else if (Number(source.presupuestoEstimado) > 1e15) {
        nextErrors.presupuestoEstimado = 'El presupuesto no puede superar $9.999.999.999.999.999.';
      }
      const objetivosValidos = (source.objetivosEspecificos || []).filter((o) => o?.trim());
      if (objetivosValidos.length === 0) {
        nextErrors.objetivosEspecificos = 'Debe agregar al menos un objetivo específico.';
      }
    }

    if (targetStep === 3) {
      if (!source.patrocinador?.nombre?.trim()) nextErrors.patrocinadorNombre = 'El nombre del patrocinador es obligatorio.';
      if (!source.patrocinador?.cargo?.trim()) nextErrors.patrocinadorCargo = 'El cargo del patrocinador es obligatorio.';
      if (exceedsTextLimit(source.patrocinador?.nombre, 120)) nextErrors.patrocinadorNombre = textLimitMessage('El nombre del patrocinador', 120);
      if (exceedsTextLimit(source.patrocinador?.cargo, 100)) nextErrors.patrocinadorCargo = textLimitMessage('El cargo del patrocinador', 100);
      if (exceedsTextLimit(source.patrocinador?.procesoSigc, 100)) nextErrors.patrocinadorProcesoSigc = textLimitMessage('El proceso SIGC', 100);
      if ((source.patrocinador?.procedimientoSigc || '').length > 300) {
        nextErrors.patrocinadorProcedimientoSigc = 'El procedimiento SIGC no puede superar los 300 caracteres.';
      }

      const equipo = source.equipoTrabajo || [];
      if (equipo.length === 0) {
        nextErrors.equipoTrabajo = 'Debe agregar al menos un integrante al equipo de trabajo.';
      }
      equipo.forEach((miembro, i) => {
        if (!miembro?.nombre?.trim()) nextErrors[`integrante_${i}_nombre`] = `Integrante #${i + 1}: el nombre es obligatorio.`;
        if (!miembro?.cargo?.trim()) nextErrors[`integrante_${i}_cargo`] = `Integrante #${i + 1}: el cargo es obligatorio.`;
        if (!miembro?.rol?.trim()) nextErrors[`integrante_${i}_rol`] = `Integrante #${i + 1}: seleccione el rol en el proyecto.`;
        if (exceedsTextLimit(miembro?.nombre, 120)) nextErrors[`integrante_${i}_nombre`] = `Integrante #${i + 1}: el nombre no puede superar los 120 caracteres.`;
        if (exceedsTextLimit(miembro?.cargo, 100)) nextErrors[`integrante_${i}_cargo`] = `Integrante #${i + 1}: el cargo no puede superar los 100 caracteres.`;
        if (exceedsTextLimit(miembro?.rol, 100)) nextErrors[`integrante_${i}_rol`] = `Integrante #${i + 1}: el rol no puede superar los 100 caracteres.`;
        if (!miembro?.telefono?.trim()) {
          nextErrors[`integrante_${i}_telefono`] = `Integrante #${i + 1}: el teléfono es obligatorio.`;
        }
        if (!miembro?.correo?.trim()) {
          nextErrors[`integrante_${i}_correo`] = `Integrante #${i + 1}: el correo electrónico es obligatorio.`;
        } else if (!EMAIL_REGEX.test(miembro.correo.trim())) {
          nextErrors[`integrante_${i}_correo`] = `Integrante #${i + 1}: el correo electrónico no es válido.`;
        }
        if (exceedsTextLimit(miembro?.telefono, 30)) nextErrors[`integrante_${i}_telefono`] = `Integrante #${i + 1}: el teléfono no puede superar los 30 caracteres.`;
        if (exceedsTextLimit(miembro?.correo, 150)) nextErrors[`integrante_${i}_correo`] = `Integrante #${i + 1}: el correo electrónico no puede superar los 150 caracteres.`;
        if ((miembro?.dependencia || '').length > 300) {
          nextErrors[`integrante_${i}_dependencia`] = `Integrante #${i + 1}: la dependencia o entidad no puede superar los 300 caracteres.`;
        }
      });

      const stakeholders = source.stakeholders || [];
      if (stakeholders.length === 0) {
        nextErrors.stakeholders = 'Debe agregar al menos un stakeholder.';
      }
      stakeholders.forEach((stakeholder, i) => {
        if (!stakeholder?.rol?.trim()) nextErrors[`stakeholder_${i}_rol`] = `Stakeholder #${i + 1}: el rol es obligatorio.`;
        if (exceedsTextLimit(stakeholder?.rol, 150)) nextErrors[`stakeholder_${i}_rol`] = `Stakeholder #${i + 1}: el rol no puede superar los 150 caracteres.`;
        if (!stakeholder?.descripcion?.trim()) nextErrors[`stakeholder_${i}_descripcion`] = `Stakeholder #${i + 1}: la descripción es obligatoria.`;
        if (!stakeholder?.interes?.trim()) nextErrors[`stakeholder_${i}_interes`] = `Stakeholder #${i + 1}: el interés / expectativas es obligatorio.`;
        if (!stakeholder?.impacto?.trim()) nextErrors[`stakeholder_${i}_impacto`] = `Stakeholder #${i + 1}: el impacto en el proyecto es obligatorio.`;
      });
    }

    if (targetStep === 4) {
      if (!(source.fases || []).length) {
        nextErrors.fases = 'Debe configurar al menos una fase con hito y entregable.';
      }

      (source.fases || []).forEach((fase, faseIndex) => {
        if ((fase.descripcion || '').length > 400) nextErrors[`fase_${faseIndex}_descripcion`] = `La descripción de la fase supera el máximo de 400 caracteres (actual: ${fase.descripcion.length}).`;
        if (!fase.nombre?.trim()) nextErrors[`fase_${faseIndex}_nombre`] = 'El nombre de la fase es obligatorio.';
        if (exceedsTextLimit(fase.nombre, 150)) nextErrors[`fase_${faseIndex}_nombre`] = 'El nombre de la fase no puede superar los 150 caracteres.';
          if (!isValidPonderacion(fase.ponderacion)) nextErrors[`fase_${faseIndex}_ponderacion`] = 'La ponderacion debe estar entre 1 y 100, con máximo dos decimales.';
        if (!(fase.hitos || []).length) {
          nextErrors[`fase_${faseIndex}_hitos`] = `La fase ${faseIndex + 1} debe tener al menos un hito.`;
        }

        (fase.hitos || []).forEach((hito, hitoIndex) => {
          if ((hito.descripcion || '').length > 400) nextErrors[`hito_${faseIndex}_${hitoIndex}_descripcion`] = `La descripción del hito supera el máximo de 400 caracteres (actual: ${hito.descripcion.length}).`;
          if (!hito.nombre?.trim()) nextErrors[`hito_${faseIndex}_${hitoIndex}_nombre`] = 'El nombre del hito es obligatorio.';
          if (exceedsTextLimit(hito.nombre, 150)) nextErrors[`hito_${faseIndex}_${hitoIndex}_nombre`] = 'El nombre del hito no puede superar los 150 caracteres.';
            if (!isValidPonderacion(hito.ponderacion)) nextErrors[`hito_${faseIndex}_${hitoIndex}_ponderacion`] = 'La ponderacion del hito debe estar entre 1 y 100, con máximo dos decimales.';
          if (!(hito.entregables || []).length) {
            nextErrors[`hito_${faseIndex}_${hitoIndex}_entregables`] = `El hito ${faseIndex + 1}.${hitoIndex + 1} debe tener al menos un entregable.`;
          }

          (hito.entregables || []).forEach((entregable, entregableIndex) => {
            if ((entregable.descripcion || '').length > 400) nextErrors[`ent_${faseIndex}_${hitoIndex}_${entregableIndex}_descripcion`] = `La descripción del entregable supera el máximo de 400 caracteres (actual: ${entregable.descripcion.length}).`;
            if (!entregable.nombre?.trim()) nextErrors[`ent_${faseIndex}_${hitoIndex}_${entregableIndex}_nombre`] = 'El nombre del entregable es obligatorio.';
            if (exceedsTextLimit(entregable.nombre, 150)) nextErrors[`ent_${faseIndex}_${hitoIndex}_${entregableIndex}_nombre`] = 'El nombre del entregable no puede superar los 150 caracteres.';
            if (!entregable.descripcion?.trim()) nextErrors[`ent_${faseIndex}_${hitoIndex}_${entregableIndex}_descripcion`] = 'La descripción del entregable es obligatoria.';
            if (!isValidPonderacion(entregable.ponderacion)) nextErrors[`ent_${faseIndex}_${hitoIndex}_${entregableIndex}_ponderacion`] = 'La ponderacion del entregable debe estar entre 1 y 100, con máximo dos decimales.';
            if (!entregable.fechaInicio) nextErrors[`ent_${faseIndex}_${hitoIndex}_${entregableIndex}_fechaInicio`] = 'La fecha de inicio es obligatoria.';
            if (!entregable.fechaLimite) nextErrors[`ent_${faseIndex}_${hitoIndex}_${entregableIndex}_fechaLimite`] = 'La fecha límite es obligatoria.';
            if (entregable.fechaInicio && entregable.fechaLimite && new Date(entregable.fechaLimite) < new Date(entregable.fechaInicio)) {
              nextErrors[`ent_${faseIndex}_${hitoIndex}_${entregableIndex}_fechaLimite`] = 'La fecha límite debe ser mayor o igual a la fecha de inicio.';
            }
            if (entregable.fechaLimite && isRetroactiveDate(entregable.fechaLimite)) {
              const fileKey = `${faseIndex}-${hitoIndex}-${entregableIndex}`;
              if (!entregableFiles[fileKey]) {
                nextErrors[`ent_${faseIndex}_${hitoIndex}_${entregableIndex}_archivo`] = 'Debes adjuntar un archivo de soporte porque la fecha límite es anterior a hoy.';
              }
            }
          });

          const sumaEntregablesCentimos = sumPonderacionCentimos(hito.entregables || []);
          if ((hito.entregables || []).length > 0 && sumaEntregablesCentimos !== 10_000) {
            nextErrors[`hito_${faseIndex}_${hitoIndex}_ponderacion_suma`] = `Los entregables del hito ${faseIndex + 1}.${hitoIndex + 1} deben sumar 100%.`;
          }
        });

        const sumaHitosCentimos = sumPonderacionCentimos(fase.hitos || []);
        if ((fase.hitos || []).length > 0 && sumaHitosCentimos !== 10_000) {
          nextErrors[`fase_${faseIndex}_ponderacion_suma`] = `Los hitos de la fase ${faseIndex + 1} deben sumar 100%.`;
        }
      });

      const sumaFasesCentimos = sumPonderacionCentimos(source.fases || []);
      if ((source.fases || []).length > 0 && sumaFasesCentimos !== 10_000) {
        nextErrors.fases = 'La suma total de fases debe ser exactamente 100%.';
      }
    }

    if (targetStep === 5) {
      if (source.peti === null) nextErrors.peti = 'Debe indicar si el proyecto esta en PETI.';
      if (source.peti === true) {
        if (!source.vigenciaPeti) nextErrors.vigenciaPeti = 'Seleccione la vigencia PETI.';
        if (!source.estrategiaPeti) nextErrors.estrategiaPeti = 'Seleccione la estrategia PETI.';
      }
    }

    if (targetStep === 6) {
      // Validate using dynamic catalog keys — not hardcoded ones
      const preguntasFurag = petiCatalog?.furagPreguntas || [];
      if (preguntasFurag.length === 0) {
        nextErrors.furag = 'No se pudieron cargar las preguntas FURAG.';
      } else {
        preguntasFurag.forEach((p) => {
          const qKey = p?.key || p?.codigo || p?.id;
          if (qKey && !normalizeFuragValue(source.furag?.[qKey])) {
            nextErrors[`furag_${qKey}`] = 'Debe seleccionar una respuesta.';
          }
        });
      }
    }

    if (targetStep === 7) {
      const riesgos = source.riesgosIniciales || [];
      if (riesgos.length < 2) {
        nextErrors.riesgosIniciales = 'Debe registrar al menos 2 riesgos en la matriz de riesgos.';
      }
      const tieneGeneral = riesgos.some((r) => (r.tipoRiesgo || 'GENERAL') === 'GENERAL' && r.descripcion?.trim());
      const tieneSeguridad = riesgos.some((r) => r.tipoRiesgo === 'SEGURIDAD' && r.descripcion?.trim());
      if (!tieneGeneral) nextErrors.riesgoGeneral = 'Debe registrar al menos un riesgo general.';
      if (!tieneSeguridad) nextErrors.riesgoSeguridad = 'Debe registrar al menos un riesgo de seguridad de la información.';
      riesgos.forEach((r, i) => {
        if (!r.descripcion?.trim()) nextErrors[`riesgo_${i}_descripcion`] = 'La descripcion del riesgo es obligatoria.';
        else if (r.descripcion.length > 400) nextErrors[`riesgo_${i}_descripcion`] = `La descripción del riesgo supera el máximo de 400 caracteres (actual: ${r.descripcion.length}).`;
        if (!r.probabilidad) nextErrors[`riesgo_${i}_probabilidad`] = 'La probabilidad es obligatoria.';
        if (!r.impacto) nextErrors[`riesgo_${i}_impacto`] = 'El impacto es obligatorio.';
      });
    }

    return nextErrors;
  };

  const announceValidationErrors = () => {
    requestAnimationFrame(() => {
      document.querySelector('.project-onboarding .input-error, .project-onboarding .doc-card.has-error')
        ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleStepChange = async (targetStep) => {
    if (Object.values(uploadingDocuments).some(Boolean)) return;
    if (targetStep === step) return;
    if (targetStep > step) {
      for (let stepToValidate = step; stepToValidate < targetStep; stepToValidate += 1) {
        const nextErrors = validateStep(stepToValidate);
        if (Object.keys(nextErrors).length > 0) {
          setErrors(nextErrors);
          announceValidationErrors();
          return;
        }
      }
    }
    try {
      setSavingDraft(true);
      const nextFasesCompletadas = targetStep > step
        ? { ...fasesCompletadas, ...Object.fromEntries(Array.from(
          { length: targetStep - step },
          (_, index) => [step + index, true],
        )) }
        : fasesCompletadas;
      await projectService.saveCompletionDraft(
        project.id,
        buildDraftPayload(targetStep, form, nextFasesCompletadas, entregableFiles),
      );
      saveState(project, targetStep, form, entregableFiles);
      setFasesCompletadas(nextFasesCompletadas);
      setStep(targetStep);
      setErrors({});
    } catch (saveError) {
      saveState(project, step, form, entregableFiles);
      emitToast({
        tone: 'error',
        title: 'Borrador no guardado',
        message: saveError?.response?.data?.detail || 'No fue posible guardar los cambios antes de avanzar.',
      });
    } finally {
      setSavingDraft(false);
    }
  };

  const handleCloseWizard = () => {
    if (Object.values(uploadingDocuments).some(Boolean)) return;
    setShowCloseConfirm(true);
  };

  const confirmCloseWizard = async () => {
    setShowCloseConfirm(false);
    saveState(project, step, form, entregableFiles);
    try {
      setSavingDraft(true);
      const draftData = buildDraftPayload(step, form, fasesCompletadas, entregableFiles);
      await projectService.saveCompletionDraft(project.id, draftData);
      clearSavedState(project);
    } catch (err) {
      console.error('Error guardando borrador al cerrar:', err);
    } finally {
      setSavingDraft(false);
    }
    // BASE_URL conserva el prefijo de despliegue (subruta) al recargar.
    window.location.href = `${import.meta.env.BASE_URL}projects`;
  };

  const cancelCloseWizard = () => {
    setShowCloseConfirm(false);
  };

  const buildPayload = () => {
    // Build the FURAG respuestas map dynamically from catalog keys.
    // To prevent validation errors on the backend due to fuzzy-matching mismatches
    // (such as "digitalizacionOAutomatizacion" not containing "digitalizacionautomatizacion" because of the "O"),
    // we map the catalog question keys to the exact hardcoded keys expected by the backend
    // whenever a match is detected.
    const catalogPreguntas = petiCatalog?.furagPreguntas || [];
    const furagRespuestas = {};
    
    const backendKeys = [
      'infraestructuraDatos',
      'interoperabilidad',
      'digitalizacionAutomatizacion',
      'contratacionPublica',
      'serviciosNube',
      'sandbox',
      'tecnologiasEmergentes'
    ];

    const normalizeString = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

    catalogPreguntas.forEach((p) => {
      const qKey = p?.key || p?.codigo || p?.id;
      if (!qKey) return;

      const userValue = normalizeFuragValue(form.furag?.[qKey]) ?? null;
      const normalizedQKey = normalizeString(qKey);

      // Check if this catalog question maps to one of our 7 standard backend fields
      let matchedBackendKey = null;
      for (const bKey of backendKeys) {
        const normalizedBKey = normalizeString(bKey);
        // Match if keys are equal, or if the question key contains the backend key,
        // or if we do a smart match for common variations (e.g. digitalizacion/automatizacion)
        if (
          normalizedQKey.includes(normalizedBKey) ||
          normalizedBKey.includes(normalizedQKey) ||
          (bKey === 'digitalizacionAutomatizacion' && normalizedQKey.includes('digitalizacion') && normalizedQKey.includes('automatizacion'))
        ) {
          matchedBackendKey = bKey;
          break;
        }
      }

      // If it maps to a standard field, send it under the exact expected key.
      // Otherwise, send it with its original catalog key.
      if (matchedBackendKey) {
        furagRespuestas[matchedBackendKey] = userValue;
      } else {
        furagRespuestas[qKey] = userValue;
      }
    });

    // Verify that all 7 required backend keys are populated. If any was missed by the
    // catalog map, assign it its value using a looser fallback check on form.furag.
    backendKeys.forEach((bKey) => {
      if (furagRespuestas[bKey] == null) {
        // Fallback search in form.furag keys
        const foundVal = getFuragValue(form.furag, bKey);
        if (foundVal != null) {
          furagRespuestas[bKey] = normalizeFuragValue(foundVal);
        }
      }
    });

    return {
      dependencia: form.dependencia,
      fechaInicio: form.fechaInicio,
      alcanceDetallado: String(form.alcanceDetallado || '').trim(),
      presupuestoEstimado: Number(form.presupuestoEstimado) || 0,
      objetivosEspecificos: (form.objetivosEspecificos || []).map((value) => value?.trim()).filter(Boolean),
      patrocinador: {
        nombre: form.patrocinador?.nombre || '',
        cargo: form.patrocinador?.cargo || '',
        procesoSigc: form.patrocinador?.procesoSigc || null,
        procedimientoSigc: form.patrocinador?.procedimientoSigc || null,
      },
      equipoTrabajo: (form.equipoTrabajo || []).map((member) => ({
        nombre: member.nombre,
        cargo: member.cargo,
        rol: member.rol,
        dependencia: member.dependencia || null,
        telefono: member.telefono || null,
        correo: member.correo || null,
      })),
      stakeholders: (form.stakeholders || []).map((s) => ({
        rol: s.rol || null,
        descripcion: s.descripcion || null,
        interes: s.interes || null,
        impacto: s.impacto || null,
      })),
      fases: (form.fases || []).map((fase, fIndex) => ({
        nombre: fase.nombre,
        descripcion: fase.descripcion || null,
        ponderacion: parseFloat(fase.ponderacion),
        hitos: (fase.hitos || []).map((hito, hIndex) => ({
          nombre: hito.nombre,
          descripcion: hito.descripcion || null,
          ponderacion: parseFloat(hito.ponderacion),
          entregables: (hito.entregables || []).map((entregable, eIndex) => {
            const fileKey = `${fIndex}-${hIndex}-${eIndex}`;
            const file = entregableFiles[fileKey];
            return {
              nombre: entregable.nombre,
              descripcion: entregable.descripcion?.trim() || null,
              ponderacion: parseFloat(entregable.ponderacion),
              fechaInicio: entregable.fechaInicio,
              fechaLimite: entregable.fechaLimite,
              archivoPdf: file ? file.name : null,
            };
          }),
        })),
      })),
      peti: form.peti,
      vigenciaPeti: form.peti === true ? form.vigenciaPeti : null,
      estrategiaPeti: form.peti === true ? form.estrategiaPeti : null,
      tienePlanComunicaciones: true,
      // FuragDTO expects { respuestas: Map<String, RespuestaFurag> }
      furag: { respuestas: furagRespuestas },
      riesgosIniciales: (form.riesgosIniciales || []).map((r) => ({
        descripcion: r.descripcion || '',
        probabilidad: r.probabilidad || 'TRES',
        impacto: r.impacto || 'TRES',
        tratamiento: r.tratamiento || null,
        entidadResponsable: r.entidadResponsable || '',
        accionesMitigacion: r.accionesMitigacion || null,
        fechaAccion: r.fechaAccion || null,
        tipoRiesgo: r.tipoRiesgo || 'GENERAL',
      })),
    };
  };


  const handleSubmit = async (event) => {
    event.preventDefault();

    if (step < STEPS.length) {
      handleStepChange(step + 1);
      return;
    }

    for (const targetStep of STEPS.map((item) => item.id)) {
      const nextErrors = validateStep(targetStep);
      if (Object.keys(nextErrors).length > 0) {
        setStep(targetStep);
        setErrors(nextErrors);
        announceValidationErrors();
        return;
      }
    }

    setErrors({});
    const payload = buildPayload();
    const completedPhases = Object.fromEntries(STEPS.map(({ id }) => [id, true]));
    try {
      setSavingDraft(true);
      await projectService.saveCompletionDraft(
        project.id,
        buildDraftPayload(step, form, completedPhases, entregableFiles),
      );
      setFasesCompletadas(completedPhases);
    } catch (saveError) {
      emitToast({
        tone: 'error',
        title: 'Borrador no guardado',
        message: saveError?.response?.data?.detail || 'No fue posible guardar los cambios antes de completar.',
      });
      return;
    } finally {
      setSavingDraft(false);
    }
    clearSavedState(project);
    console.log('[FURAG] Body enviado al backend:', JSON.stringify(payload.furag, null, 2));
    console.log('[PAYLOAD COMPLETO]', JSON.stringify(payload, null, 2));
    onComplete?.(payload, {
      entregableFiles,
      onValidationErrors: (serverErrors) => {
        const mapped = {};
        let firstInvalidStep = null;
        Object.entries(serverErrors || {}).forEach(([path, message]) => {
          if (path === 'dependencia') {
            mapped.dependencia = message;
            firstInvalidStep = firstInvalidStep ?? 2;
            return;
          }
          const patrocinadorMatch = path.match(/^patrocinador\.(nombre|cargo|procesoSigc|procedimientoSigc)$/);
          if (patrocinadorMatch) {
            const patrocinadorFields = {
              nombre: 'patrocinadorNombre',
              cargo: 'patrocinadorCargo',
              procesoSigc: 'patrocinadorProcesoSigc',
              procedimientoSigc: 'patrocinadorProcedimientoSigc',
            };
            mapped[patrocinadorFields[patrocinadorMatch[1]]] = message;
            firstInvalidStep = firstInvalidStep ?? 3;
            return;
          }
          const equipoMatch = path.match(/^equipoTrabajo\[(\d+)\]\.(nombre|cargo|rol|dependencia|telefono|correo)$/);
          if (equipoMatch) {
            mapped[`integrante_${equipoMatch[1]}_${equipoMatch[2]}`] = message;
            firstInvalidStep = firstInvalidStep ?? 3;
            return;
          }
          const stakeholderMatch = path.match(/^stakeholders\[(\d+)\]\.(rol|descripcion|interes|impacto)$/);
          if (stakeholderMatch) {
            mapped[`stakeholder_${stakeholderMatch[1]}_${stakeholderMatch[2]}`] = message;
            firstInvalidStep = firstInvalidStep ?? 3;
            return;
          }
          const faseMatch = path.match(/^fases\[(\d+)\]\.(nombre|descripcion)$/);
          if (faseMatch) {
            mapped[`fase_${faseMatch[1]}_${faseMatch[2]}`] = message;
            firstInvalidStep = firstInvalidStep ?? 4;
            return;
          }
          const hitoMatch = path.match(/^fases\[(\d+)\]\.hitos\[(\d+)\]\.(nombre|descripcion)$/);
          if (hitoMatch) {
            mapped[`hito_${hitoMatch[1]}_${hitoMatch[2]}_${hitoMatch[3]}`] = message;
            firstInvalidStep = firstInvalidStep ?? 4;
            return;
          }
          const entregableMatch = path.match(/^fases\[(\d+)\]\.hitos\[(\d+)\]\.entregables\[(\d+)\]\.(nombre|descripcion)$/);
          if (entregableMatch) {
            mapped[`ent_${entregableMatch[1]}_${entregableMatch[2]}_${entregableMatch[3]}_${entregableMatch[4]}`] = message;
            firstInvalidStep = firstInvalidStep ?? 4;
            return;
          }
          const match = path.match(/riesgosIniciales\[(\d+)\]\.(descripcion|probabilidad|impacto|entidadResponsable)/);
          if (!match) return;
          const field = match[2] === 'entidadResponsable' ? 'responsable' : match[2];
          mapped[`riesgo_${match[1]}_${field}`] = message;
          firstInvalidStep = firstInvalidStep ?? 7;
        });
        if (Object.keys(mapped).length) {
          setStep(firstInvalidStep);
          setErrors(mapped);
          announceValidationErrors();
        }
      },
    });
  };

  const renderStep = () => {
    if (step === 1) {
      return <Paso7GestionDocumental data={form} onChange={handleChange} errors={errors} uploading={uploadingDocuments} />;
    }

    if (step === 2) {
      return (
        <div className="step-form">
          <h3 className="step-title">Datos complementarios</h3>
          <div className="form-grid">
            <div className="form-group">
              <label className="form-label">Dependencia y/o Secretaria Responsable *</label>
              <AutocompleteSelect
                value={form.dependencia || ''}
                onChange={(val) => handleChange({ dependencia: val })}
                options={dependencias.map((d) => ({ value: d, label: d }))}
                placeholder="Seleccione una dependencia"
                allLabel=""
                allValue=""
                className={errors.dependencia ? 'input-error' : ''}
              />
              {errors.dependencia && <span className="error-text">{errors.dependencia}</span>}
            </div>

            <div className="form-group">
              <label className="form-label">Fecha de Registro</label>
              <input
                type="date"
                className={`form-input ${canEditFechaRegistro ? '' : 'form-input-muted'}`}
                value={form.fechaInicio || ''}
                readOnly={!canEditFechaRegistro}
                onChange={canEditFechaRegistro ? (event) => handleChange({ fechaInicio: event.target.value }) : undefined}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Presupuesto estimado *</label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                min="0"
                className={`form-input ${errors.presupuestoEstimado ? 'input-error' : ''}`}
                value={form.presupuestoEstimado}
                onChange={(event) => {
                  const onlyDigits = event.target.value.replace(/[^0-9]/g, '');
                  handleChange({ presupuestoEstimado: onlyDigits });
                }}
                placeholder="0"
              />
              {errors.presupuestoEstimado && <span className="error-text">{errors.presupuestoEstimado}</span>}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Alcance *</label>
            <SpellCheckInput
              as="textarea"
              className={`form-input form-textarea ${errors.alcanceDetallado ? 'input-error' : ''}`}
              value={form.alcanceDetallado || ''}
              onChange={(event) => handleChange({ alcanceDetallado: event.target.value })}
              rows={5}
              placeholder="Describa alcance, limites y resultados esperados."
            />
            {errors.alcanceDetallado && <span className="error-text">{errors.alcanceDetallado}</span>}
          </div>

          <div className="form-group">
            <label className="form-label">Objetivos especificos</label>
            {(form.objetivosEspecificos || []).map((objective, index) => (
              <div key={`objective-${index}`} className="array-field-row">
                <SpellCheckInput
                  className="form-input"
                  value={objective}
                  onChange={(event) => handleObjetivoChange(index, event.target.value)}
                  placeholder={`Objetivo especifico ${index + 1}`}
                />
                <button type="button" className="btn-icon-danger" onClick={() => handleObjetivoRemove(index)}>
                  x
                </button>
              </div>
            ))}
            <button type="button" className="btn-add" onClick={handleObjetivoAdd}>
              + Agregar objetivo especifico
            </button>
          </div>
        </div>
      );
    }

    if (step === 3) {
      console.log('[RENDER Paso3] form.patrocinador:', form.patrocinador);
      console.log('[RENDER Paso3] form.equipoTrabajo:', form.equipoTrabajo);
      return <Paso2PatrocinadorEquipo data={form} onChange={handleChange} errors={errors} />;
    }

    if (step === 4) {
      return (
        <Paso3FasesHitosEntregables
          data={form}
          onChange={handleChange}
          errors={errors}
          allowEmpty={false}
          onFileChange={handleEntregableFileChange}
          pendingFiles={entregableFiles}
        />
      );
    }

    if (step === 5) {
      return (
        <Paso4PetiComunicaciones
          data={form}
          onChange={handleChange}
          errors={errors}
          catalog={petiCatalog}
          loadingCatalog={petiCatalogLoading}
        />
      );
    }

    if (step === 6) {
      return <Paso5Furag data={form} onChange={handleChange} errors={errors} preguntas={petiCatalog?.furagPreguntas} />;
    }

    return <Paso6MatrizRiesgos data={form} onChange={handleChange} errors={errors} />;
  };

  return (
    <div className="project-onboarding">
      <div className="project-onboarding__shell">
        <form className="project-onboarding__panel card-surface" onSubmit={handleSubmit}>
          <div className="project-onboarding__header project-onboarding__hero">
            <div className="project-onboarding__hero-copy">
              <span className="modal-flow-badge">Momento {step} - Director de Proyecto</span>
              <h2 className="page-title">Completar información del proyecto</h2>
              <p className="page-subtitle">
                El proyecto fue registrado por el Gestor. Complete la información pendiente para habilitar los módulos operativos.
              </p>
            </div>
            <div className="project-onboarding__status-card">
              <span>Estado actual</span>
              <strong>Pendiente de Completar</strong>
              <small>Los módulos operativos siguen bloqueados hasta guardar este asistente.</small>
              {savingDraft && (
                <small className="project-onboarding__saving-indicator">
                  Guardando borrador...
                </small>
              )}
            </div>
            <button
              type="button"
              className="btn-ghost project-onboarding__close-btn"
              onClick={handleCloseWizard}
              disabled={Object.values(uploadingDocuments).some(Boolean)}
              title="Cerrar y guardar progreso"
            >
              <X size={18} />
            </button>
          </div>

          <div className="project-onboarding__locked-grid" aria-label="Datos del proyecto">
            <InfoEditCard
              label="Codigo"
              value={projectSummary.codigo}
              disabled
            />
            <InfoEditCard
              label="Proyecto"
              value={form.nombreProyecto || projectSummary.nombre}
              disabled={!isGestor}
              onSave={(val) => handleInfoSave({ nombre: val })}
              onChange={(val) => setForm((prev) => ({ ...prev, nombreProyecto: val }))}
            />
            <InfoEditCard
              label="Director asignado"
              value={projectSummary.director}
              disabled
            />
            <InfoEditCard
              label="Objetivo general"
              value={form.objetivoGeneral || projectSummary.objetivo}
              disabled={!isGestor}
              onSave={(val) => handleInfoSave({ objetivoGeneral: val })}
              onChange={(val) => setForm((prev) => ({ ...prev, objetivoGeneral: val }))}
              wide
            />
          </div>

          <div className="project-onboarding__stepbar-heading">
            <span>Asistente obligatorio de completitud</span>
            <strong>Paso {step} de {STEPS.length}</strong>
          </div>

          <div className="project-onboarding__steps">
            {STEPS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`project-onboarding__step ${step === item.id ? 'active' : ''} ${fasesCompletadas[item.id] ? 'completed' : ''}`}
                aria-current={step === item.id ? 'step' : undefined}
                onClick={() => handleStepChange(item.id)}
              >
                {fasesCompletadas[item.id] ? (
                  <Check size={14} className="step-check" />
                ) : null}
                {String(item.id).padStart(2, '0')} {item.label}
              </button>
            ))}
          </div>

          {renderStep()}

          {Object.values(errors).some(Boolean) && (
            <div className="error-banner error-banner--summary" role="alert">
              <AlertTriangle size={18} />
              <div className="error-banner__body">
                <strong>
                  Faltan {Object.values(errors).filter(Boolean).length} campo(s) por completar o corregir en este paso.
                </strong>
                <ul className="error-banner__list">
                  {Object.values(errors).filter(Boolean).slice(0, 8).map((message, index) => (
                    <li key={index}>{message}</li>
                  ))}
                  {Object.values(errors).filter(Boolean).length > 8 && (
                    <li>y {Object.values(errors).filter(Boolean).length - 8} campo(s) más marcados arriba.</li>
                  )}
                </ul>
              </div>
            </div>
          )}

          {error ? <div className="error-banner">{error}</div> : null}

          <div className="project-onboarding__footer">
            <div className="project-onboarding__step-actions">
              {step > 1 && (
                <button type="button" className="btn-ghost" onClick={() => handleStepChange(step - 1)}>
                  Anterior
                </button>
              )}
            </div>
            <div className="compact-toolbar">
              <button
                type="button"
                className="btn-primary"
                onClick={step < STEPS.length ? () => handleStepChange(step + 1) : handleSubmit}
                disabled={saving || Object.values(uploadingDocuments).some(Boolean)}
              >
                <Save size={16} />
                {Object.values(uploadingDocuments).some(Boolean)
                  ? 'Guardando documentos...'
                  : saving
                    ? 'Guardando...'
                    : step < STEPS.length ? 'Siguiente' : 'Completar proyecto'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Close confirmation modal */}
      {showCloseConfirm && (
        <div className="modal-overlay" onClick={cancelCloseWizard} onKeyDown={(e) => { if (e.key === 'Escape') cancelCloseWizard(); }}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <h3>Cerrar asistente</h3>
            <p>
              Su progreso se ha guardado automaticamente. Puede continuar donde se quedo 
              la proxima vez que abra este proyecto.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={cancelCloseWizard}>
                Continuar editando
              </button>
              <button type="button" className="btn-primary" onClick={confirmCloseWizard}>
                Cerrar y guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectOnboardingWizard;
