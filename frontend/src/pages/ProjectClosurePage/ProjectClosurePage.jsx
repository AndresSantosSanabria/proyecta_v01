import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Download, FileText, Send, ShieldAlert, Clock, XCircle, X, Plus, Trash2, Eye } from 'lucide-react';
import projectService from '../../services/projectService';
import securityService from '../../services/securityService';
import apiClient from '../../api/axiosConfig';
import { usePermission } from '../../hooks/usePermission';
import { useAuthContext } from '../../context/AuthContext';
import SpellCheckerTextarea from '../../components/common/SpellCheckerTextarea';
import { resolveLoadErrorMessage } from '../../utils/accessMessages';
import { createSafePdfObjectUrl } from '../../utils/safePdfPreview';
import './ProjectClosurePage.css';

const triggerBlobDownload = (blob, fileName) => {
  if (!(blob instanceof Blob)) return;
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName || 'acta-cierre.pdf';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

const getFilenameFromDisposition = (disposition, fallback) => {
  if (!disposition) return fallback;
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try { return decodeURIComponent(utf8Match[1]); } catch { return utf8Match[1]; }
  }
  const asciiMatch = disposition.match(/filename="?([^"]+)"?/i);
  return asciiMatch?.[1] || fallback;
};

const ProjectClosurePage = () => {
  const { id } = useParams();
  const { hasRole } = useAuthContext();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [downloadingActa, setDownloadingActa] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [actaFileName, setActaFileName] = useState(null);
  const [requestingClosure, setRequestingClosure] = useState(false);
  const [cierreSolicitado, setCierreSolicitado] = useState(false);
  const [cierreEstado, setCierreEstado] = useState(null);
  const [cierreObservaciones, setCierreObservaciones] = useState(null);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectObservaciones, setRejectObservaciones] = useState('');
  const [rejectingClosure, setRejectingClosure] = useState(false);
  const [approvingClosure, setApprovingClosure] = useState(false);
  const [showSolicitConfirm, setShowSolicitConfirm] = useState(false);
  const [showApproveConfirm, setShowApproveConfirm] = useState(false);
  const [showExtraordinaryConfirm, setShowExtraordinaryConfirm] = useState(false);
  const [extraordinaryClosureLoading, setExtraordinaryClosureLoading] = useState(false);
  const [transferenciaEntries, setTransferenciaEntries] = useState([{ actividad: '', fecha: '', evidenciaNombre: '', evidenciaFile: null }]);

  const [summaryData, setSummaryData] = useState({
    id,
    nombre: '',
    director: '',
    directorCargo: '',
    directorEntidad: '',
    patrocinadorNombre: '',
    patrocinadorCargo: '',
    patrocinadorEntidad: '',
    fechaInicio: '',
    objetivoGeneral: '',
    objetivosEspecificos: [],
    avanceTotal: 0,
    estado: 'ACTIVO',
    totalFases: 0,
    totalHitos: 0,
    entregablesConformes: 0,
    totalEntregables: 0,
    puedeCerrar: false,
    entregables: [],
  });

  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [questionsLoading, setQuestionsLoading] = useState(true);
  const [resolvedTemplate, setResolvedTemplate] = useState(null);
  const [missingQuestions, setMissingQuestions] = useState([]);

  const TRANSFERENCIA_FIELD_ID = 'transferencia_actividad';

  const parseTransferenciaEntries = (jsonStr) => {
    if (!jsonStr || typeof jsonStr !== 'string') return [{ actividad: '', fecha: '', evidenciaNombre: '' }];
    try {
      const parsed = JSON.parse(jsonStr);
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : [{ actividad: '', fecha: '', evidenciaNombre: '' }];
    } catch {
      return [{ actividad: jsonStr, fecha: '', evidenciaNombre: '' }];
    }
  };

  useEffect(() => {
    const fetchAll = async () => {
      try {
        setLoading(true);
        const response = await projectService.getSummary(id);
        const apiData = response.data || response;

        if (apiData) {
          setSummaryData({
            id: apiData.id || id,
            nombre: apiData.nombre || '',
            director: apiData.director || '',
            directorCargo: apiData.directorCargo || '',
            directorEntidad: apiData.directorEntidad || '',
            patrocinadorNombre: apiData.patrocinadorNombre || '',
            patrocinadorCargo: apiData.patrocinadorCargo || '',
            patrocinadorEntidad: apiData.patrocinadorEntidad || '',
            fechaInicio: apiData.fechaInicio || '',
            objetivoGeneral: apiData.objetivoGeneral || '',
            objetivosEspecificos: Array.isArray(apiData.objetivosEspecificos) ? apiData.objetivosEspecificos : [],
            avanceTotal: apiData.avanceTotal || apiData.avance_total || apiData.progresoEjecutado || 0,
            estado: apiData.estado || 'ACTIVO',
            totalFases: apiData.totalFases || 0,
            totalHitos: apiData.totalHitos || 0,
            entregablesConformes: apiData.entregablesConformes || apiData.entregablesConformidad || 0,
            totalEntregables: apiData.totalEntregables || 0,
            puedeCerrar: apiData.puede_cerrar !== undefined ? apiData.puede_cerrar : false,
            entregables: apiData.entregables || [],
          });
          setCierreSolicitado(apiData.cierre_solicitado || false);
          setCierreEstado(apiData.cierre_estado || null);
          setCierreObservaciones(apiData.cierre_observaciones || null);
        }
      } catch (err) {
        console.error('Error fetching project summary:', err);
        setError(resolveLoadErrorMessage(err, 'No se pudo cargar el resumen del proyecto.'));
      } finally {
        setLoading(false);
      }
    };

    fetchAll();
  }, [id]);

  useEffect(() => {
    const fetchQuestionsAndAnswers = async () => {
      try {
        setQuestionsLoading(true);
        const [aRes, tRes, missingRes, qRes] = await Promise.all([
          securityService.getClosureAnswers(id).catch(() => ({ data: [] })),
          securityService.getClosureDraftTemplate(id).catch(() => ({ data: null })),
          securityService.getMissingClosureQuestions(id).catch(() => ({ data: [] })),
          // Banco activo de preguntas del acta de cierre (fallback del formulario)
          securityService.listActiveClosureQuestions().catch(() => ({ data: [] })),
        ]);

        const aData = aRes?.data?.data ?? aRes?.data ?? aRes;
        if (Array.isArray(aData)) {
          const map = {};
          aData.forEach((a) => { map[a.questionId] = a.respuesta || ''; });
          setAnswers(map);
          const tData2 = tRes?.data?.data ?? tRes?.data ?? tRes;
          let parsedTemplate = null;
          if (tData2) {
            try { parsedTemplate = typeof tData2 === 'string' ? JSON.parse(tData2) : tData2; } catch { parsedTemplate = null; }
          }
          if (parsedTemplate && Array.isArray(parsedTemplate.secciones)) {
            for (const s of parsedTemplate.secciones) {
              for (const c of (s.campos || [])) {
                if (c.id === TRANSFERENCIA_FIELD_ID && c.questionId && map[c.questionId]) {
                  setTransferenciaEntries(parseTransferenciaEntries(map[c.questionId]));
                }
              }
            }
          }
        }

        const tData = tRes?.data?.data ?? tRes?.data ?? tRes;
        if (tData) {
          try {
            const parsed = typeof tData === 'string' ? JSON.parse(tData) : tData;
            setResolvedTemplate(parsed);
          } catch { setResolvedTemplate(null); }
        }

        const missingData = missingRes?.data?.data ?? missingRes?.data ?? missingRes;
        setMissingQuestions(Array.isArray(missingData) ? missingData : []);

        const questionsData = qRes?.data?.data ?? qRes?.data ?? qRes;
        setQuestions(Array.isArray(questionsData) ? questionsData : []);
      } catch (err) {
        console.error('Error loading questions/answers:', err);
      } finally {
        setQuestionsLoading(false);
      }
    };
    if (id) fetchQuestionsAndAnswers();
  }, [id]);

  const updateAnswer = (questionId, value) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const updateTransferenciaEntry = (index, field, value) => {
    setTransferenciaEntries((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const addTransferenciaEntry = () => {
    setTransferenciaEntries((prev) => [...prev, { actividad: '', fecha: '', evidenciaNombre: '', evidenciaFile: null }]);
  };

  const removeTransferenciaEntry = (index) => {
    setTransferenciaEntries((prev) => prev.filter((_, i) => i !== index));
  };

  const handleDownloadActa = async () => {
    try {
      setDownloadingActa(true);
      setError(null);
      await saveAnswersIfDynamic();
      await saveClosureDraft();
      const downloadResponse = await projectService.downloadClosureActa(id);
      const blob = downloadResponse.data;
      const disposition = downloadResponse.headers?.['content-disposition'];
      const fallbackName = actaFileName || `acta_cierre_${id}.docx`;
      const fileName = getFilenameFromDisposition(disposition, fallbackName);
      triggerBlobDownload(blob, fileName);
      setActaFileName(fileName);
    } catch (downloadError) {
      console.error('Error descargando acta de cierre:', downloadError);
      const errData = downloadError.response?.data;
      const backendMsg = typeof errData === 'string' ? errData : errData?.message || errData?.errorBanner;
      setError(backendMsg || 'No se pudo descargar el acta de cierre. Verifique que la plantilla este configurada y las respuestas esten completas.');
    } finally {
      setDownloadingActa(false);
    }
  };

  const handleSolicitarCierre = async () => {
    setShowSolicitConfirm(true);
  };

  const confirmSolicitarCierre = async () => {
    setShowSolicitConfirm(false);
    try {
      setRequestingClosure(true);
      setError(null);
      await saveAnswersIfDynamic();
      const response = await projectService.solicitarCierre(id);

      if (response.success) {
        setCierreSolicitado(true);
        setCierreEstado('PENDIENTE');
        setCierreObservaciones(null);
        setSuccessMsg(response.message || 'Solicitud de cierre enviada exitosamente al Gestor.');
      } else {
        setError(response.errorBanner || response.message || 'No se pudo enviar la solicitud de cierre.');
      }
    } catch (err) {
      console.error('Error requesting closure:', err);
      const errData = err.response?.data;
      setError(errData?.errorBanner || errData?.message || 'No se pudo enviar la solicitud de cierre.');
    } finally {
      setRequestingClosure(false);
    }
  };

  const handleAprobarCierre = async () => {
    setShowApproveConfirm(true);
  };

  const confirmAprobarCierre = async () => {
    setShowApproveConfirm(false);
    try {
      setApprovingClosure(true);
      setError(null);
      const response = await projectService.aprobarCierre(id);

      if (response.success) {
        setCierreEstado('APROBADO');
        setSuccessMsg(response.message || 'Cierre verificado exitosamente.');
      } else {
        setError(response.errorBanner || response.message || 'No se pudo verificar el cierre.');
      }
    } catch (err) {
      console.error('Error approving closure:', err);
      const errData = err.response?.data;
      setError(errData?.errorBanner || errData?.message || 'No se pudo verificar el cierre.');
    } finally {
      setApprovingClosure(false);
    }
  };

  const handleExtraordinaryClosure = () => {
    setShowExtraordinaryConfirm(true);
  };

  const confirmExtraordinaryClosure = async () => {
    setShowExtraordinaryConfirm(false);
    try {
      setExtraordinaryClosureLoading(true);
      setError(null);
      await saveAnswersIfDynamic();
      await saveClosureDraft();

      const response = await projectService.cierreExtraordinario(id, {});

      if (response.success) {
        setSuccessMsg(response.message || 'Proyecto cerrado extraordinariamente con exito.');
        setActaFileName(response.archivoPdf || `acta_cierre_${id}.docx`);
        setSummaryData((prev) => ({ ...prev, estado: 'CERRADO', puedeCerrar: false }));

        try {
          setDownloadingActa(true);
          const downloadResponse = await projectService.downloadClosureActa(id);
          const blob = downloadResponse.data;
          const disposition = downloadResponse.headers?.['content-disposition'];
          const fallbackName = response.archivoPdf || `acta_cierre_${id}.docx`;
          const fileName = getFilenameFromDisposition(disposition, fallbackName);
          triggerBlobDownload(blob, fileName);
          setActaFileName(fileName);
        } catch (downloadError) {
          console.error('No se pudo descargar automaticamente el acta:', downloadError);
        } finally {
          setDownloadingActa(false);
        }
      } else {
        setError(response.errorBanner || response.message || 'No se pudo completar el cierre extraordinario.');
      }
    } catch (err) {
      console.error('Error en cierre extraordinario:', err);
      const errData = err.response?.data;
      setError(errData?.errorBanner || errData?.message || errData?.detail || 'No se pudo completar el cierre extraordinario del proyecto.');
    } finally {
      setExtraordinaryClosureLoading(false);
    }
  };

  const handleRechazarCierre = async () => {
    if (!rejectObservaciones.trim()) {
      setError('Debe ingresar un motivo o observación del rechazo.');
      return;
    }

    try {
      setRejectingClosure(true);
      setError(null);
      const response = await projectService.rechazarCierre(id, rejectObservaciones.trim());

      if (response.success) {
        setCierreSolicitado(false);
        setCierreEstado('RECHAZADO');
        setCierreObservaciones(rejectObservaciones.trim());
        setShowRejectModal(false);
        setRejectObservaciones('');
        setSuccessMsg(response.message || 'Solicitud de cierre rechazada. El Director será notificado.');
      } else {
        setError(response.errorBanner || response.message || 'No se pudo rechazar el cierre.');
      }
    } catch (err) {
      console.error('Error rejecting closure:', err);
      const errData = err.response?.data;
      setError(errData?.errorBanner || errData?.message || 'No se pudo rechazar el cierre.');
    } finally {
      setRejectingClosure(false);
    }
  };

  const getTransferenciaQuestionId = () => {
    if (!Array.isArray(resolvedTemplate?.secciones)) return null;
    for (const s of resolvedTemplate.secciones) {
      for (const c of (s.campos || [])) {
        if (c.id === TRANSFERENCIA_FIELD_ID && c.questionId) return c.questionId;
      }
    }
    return null;
  };

  const saveAnswersIfDynamic = async () => {
    const questionIds = new Set();
    (missingQuestions || []).forEach((q) => questionIds.add(q.id));
    // Preguntas del banco activo renderizadas como fallback del formulario
    (questions || []).forEach((q) => questionIds.add(q.id));
    if (Array.isArray(resolvedTemplate?.secciones)) {
      resolvedTemplate.secciones.forEach((s) => {
        (s.campos || []).forEach((c) => {
          if (c.questionId) questionIds.add(c.questionId);
        });
      });
    }
    if (questionIds.size === 0) return;
    const transferenciaQId = getTransferenciaQuestionId();
    const entriesWithFiles = transferenciaEntries.map(async (entry) => {
      if (entry.evidenciaFile) {
        try {
          const result = await projectService.uploadTransferenciaEvidence(id, entry.evidenciaFile);
          return { ...entry, evidenciaNombre: result.fileName || entry.evidenciaFile.name, evidenciaStoredName: result.storedName, evidenciaFile: null };
        } catch (err) {
          console.error('Error uploading transferencia evidence:', err);
          return { ...entry, evidenciaNombre: entry.evidenciaFile.name, evidenciaFile: null };
        }
      }
      return entry;
    });
    const resolvedEntries = await Promise.all(entriesWithFiles);
    setTransferenciaEntries(resolvedEntries);
    const payload = Array.from(questionIds).map((qId) => ({
      questionId: qId,
      respuesta: qId === transferenciaQId ? JSON.stringify(resolvedEntries.map((entry) => Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'evidenciaFile')))) : (answers[qId] || ''),
    }));
    await securityService.saveClosureAnswers(id, payload);
  };

  const saveClosureDraft = async () => {
    const payload = {
      fields: answers,
    };
    await securityService.saveClosureRecord(id, JSON.stringify(payload));
  };

  const handleSaveDraft = async () => {
    try {
      setSavingDraft(true);
      setError(null);
      await saveAnswersIfDynamic();
      await saveClosureDraft();
      setSuccessMsg('Borrador del acta guardado correctamente.');
    } catch (err) {
      console.error('Error saving closure draft:', err);
      const errData = err.response?.data;
      setError(errData?.errorBanner || errData?.message || 'No se pudo guardar el borrador del acta.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!summaryData.puedeCerrar) return;

    try {
      setSubmitting(true);
      setError(null);
      await saveAnswersIfDynamic();
      await saveClosureDraft();

      const closurePayload = {};
      const response = await projectService.closeProject(id, closurePayload);

      if (response.success) {
        setSuccessMsg(response.message || 'Proyecto cerrado formalmente con exito.');
        setActaFileName(response.archivoPdf || `acta_cierre_${id}.pdf`);
        setSummaryData((prev) => ({ ...prev, estado: 'CERRADO', puedeCerrar: false }));

        try {
          setDownloadingActa(true);
          const downloadResponse = await projectService.downloadClosureActa(id);
          const blob = downloadResponse.data;
          const disposition = downloadResponse.headers?.['content-disposition'];
          const fallbackName = response.archivoPdf || `acta_cierre_${id}.docx`;
          const fileName = getFilenameFromDisposition(disposition, fallbackName);
          triggerBlobDownload(blob, fileName);
          setActaFileName(fileName);
        } catch (downloadError) {
          console.error('No se pudo descargar automaticamente el acta:', downloadError);
        } finally {
          setDownloadingActa(false);
        }
      } else {
        // Una solicitud aprobada en una versión anterior puede fallar al
        // cerrar si se eliminó una evidencia. El backend la devuelve a
        // PENDIENTE para que el Gestor la revise de nuevo.
        setCierreSolicitado(true);
        setCierreEstado('PENDIENTE');
        setError(response.errorBanner || response.message || 'Ocurrió un error al procesar el cierre.');
      }
    } catch (err) {
      console.error('Error closing project:', err);
      const errData = err.response?.data;
      setError(errData?.errorBanner || errData?.message || errData?.detail || 'No se pudo completar el cierre del proyecto.');
    } finally {
      setSubmitting(false);
    }
  };

  // CWE-rules-of-hooks: usePermission debe ejecutarse SIEMPRE en el mismo orden
  // de render; se declara antes del early-return de loading.
  const permCierreSolicitar = usePermission('CIERRE:SOLICITAR');
  const permCierreAprobar = usePermission('CIERRE:APROBAR');
  const permCierreExtraordinario = usePermission('CIERRE:EXTRAORDINARIO');

  if (loading) {
    return (
      <div className="closure-page-loading">
        <div className="spinner"></div>
        <p>Cargando información de cierre del proyecto...</p>
      </div>
    );
  }

  const isRechazado = cierreEstado === 'RECHAZADO';
  const isAprobado = cierreEstado === 'APROBADO';
  const isClosed = summaryData.estado === 'CERRADO' || summaryData.estado === 'CERRADO_FORZOSO';
  const isDisabled = isClosed || cierreSolicitado || isAprobado || submitting;
  const isDirector = hasRole('DIRECTOR_PROYECTO');
  const canRequestClosure = isDirector && permCierreSolicitar && summaryData.puedeCerrar && !isClosed && !cierreSolicitado;
  const canReviewClosure = permCierreAprobar && cierreSolicitado && cierreEstado === 'PENDIENTE' && !isClosed;
  // Una solicitud de cierre pendiente debe resolverse por el flujo normal;
  // el cierre extraordinario no debe competir con esa decisión.
  const canExtraordinaryClosure = permCierreExtraordinario
    && !cierreSolicitado
    && !isClosed
    && summaryData.estado !== 'FINALIZADO';
  // El acta solo existe como documento oficial cuando el cierre ya se completó.
  // Una aprobación es una autorización para cerrar, no un cierre ejecutado.
  const canDownloadActa = isClosed;
  const missingQuestionIds = new Set((missingQuestions || []).map((q) => q.id));

  const isEditableClosureField = (campo) => {
    if (!campo || campo.activo === false) return false;
    if (campo.readonly) return false;
    if (isRechazado) return true;
    if (campo.resolvedValue !== undefined && campo.resolvedValue !== null && `${campo.resolvedValue}`.trim() !== '') return false;
    if (campo.questionId && !missingQuestionIds.has(campo.questionId)) return false;
    return true;
  };

  const isReadOnlyClosureField = (campo) => {
    if (!campo || campo.activo === false) return false;
    return true;
  };

  const visibleSections = Array.isArray(resolvedTemplate?.secciones)
    ? resolvedTemplate.secciones
        .map((seccion) => {
          if (seccion.tipo_seccion !== 'formulario') return null;
          const filterFn = isDisabled ? isReadOnlyClosureField : isEditableClosureField;
          const campos = Array.isArray(seccion.campos)
            ? seccion.campos.filter(filterFn)
            : [];
          return { ...seccion, campos };
        })
        .filter((seccion) => {
          if (!seccion || seccion.campos.length === 0) return false;
          const allReadonly = seccion.campos.every((c) => c.readonly);
          if (allReadonly) return false;
          return true;
        })
    : [];

  const renderQuestion = (q) => {
    const value = answers[q.id] || '';
    if (q.tipoRespuesta === 'fecha') {
      return (
        <div key={q.id} className="closure-dyn-field">
          <label className="closure-dyn-label">{q.texto}</label>
          <input type="date" className="closure-dyn-input" value={value} onChange={(e) => updateAnswer(q.id, e.target.value)} disabled={isDisabled} />
        </div>
      );
    }
    if (q.tipoRespuesta === 'numero') {
      return (
        <div key={q.id} className="closure-dyn-field">
          <label className="closure-dyn-label">{q.texto}</label>
          <input type="number" className="closure-dyn-input" value={value} onChange={(e) => updateAnswer(q.id, e.target.value)} disabled={isDisabled} />
        </div>
      );
    }
    if (q.tipoRespuesta === 'seleccion_unica') {
      const opts = Array.isArray(q.opciones) ? q.opciones : [];
      return (
        <div key={q.id} className="closure-dyn-field">
          <label className="closure-dyn-label">{q.texto}</label>
          <div className="closure-dyn-options">
            {opts.map((opt, i) => (
              <label key={i} className="closure-dyn-option">
                <input type="radio" name={`q_${q.id}`} value={opt} checked={value === opt} onChange={(e) => updateAnswer(q.id, e.target.value)} disabled={isDisabled} />
                <span>{opt}</span>
              </label>
            ))}
          </div>
        </div>
      );
    }
    if (q.tipoRespuesta === 'seleccion_multiple') {
      const opts = Array.isArray(q.opciones) ? q.opciones : [];
      const selected = value ? value.split(',').filter(Boolean) : [];
      const toggleOpt = (opt) => {
        const next = selected.includes(opt) ? selected.filter((s) => s !== opt) : [...selected, opt];
        updateAnswer(q.id, next.join(', '));
      };
      return (
        <div key={q.id} className="closure-dyn-field">
          <label className="closure-dyn-label">{q.texto}</label>
          <div className="closure-dyn-options">
            {opts.map((opt, i) => (
              <label key={i} className="closure-dyn-option">
                <input type="checkbox" checked={selected.includes(opt)} onChange={() => toggleOpt(opt)} disabled={isDisabled} />
                <span>{opt}</span>
              </label>
            ))}
          </div>
        </div>
      );
    }
    return (
      <div key={q.id} className="closure-dyn-field">
        <label className="closure-dyn-label">{q.texto}</label>
        <SpellCheckerTextarea className="closure-dyn-textarea" value={value} onChange={(e) => updateAnswer(q.id, e.target.value)} disabled={isDisabled} maxLength={2000} rows={4} />
      </div>
    );
  };

  return (
    <div className="closure-page-container">
      <header className="closure-header">
        <div className="title-group">
          <h1>Cierre del Proyecto</h1>
          <p className="subtitle">{summaryData.id} - {summaryData.nombre || 'Proyecto'}</p>
        </div>
        {!isClosed && (
          <div className="closure-header-actions">
            <button type="button" className="btn-secondary-closure" onClick={handleSaveDraft} disabled={savingDraft || isDisabled}>
              {savingDraft ? 'Guardando...' : 'Guardar borrador'}
            </button>
            {canDownloadActa && (
              <button type="button" className="btn-primary-closure" onClick={handleDownloadActa} disabled={downloadingActa}>
                <Download size={16} style={{ marginRight: '8px' }} />
                {downloadingActa ? 'Descargando acta...' : 'Descargar acta'}
              </button>
            )}
          </div>
        )}
      </header>

      {successMsg && (
        <div className="success-banner">
          <CheckCircle2 className="success-icon" size={20} />
          <div className="banner-content">
            <strong>Exito en el cierre</strong>
            <p>{successMsg}</p>
            {actaFileName && <p>Archivo generado: {actaFileName}</p>}
            {canDownloadActa && (
              <button type="button" className="btn-primary-closure" onClick={handleDownloadActa} disabled={downloadingActa} style={{ marginTop: '12px' }}>
                <Download size={16} style={{ marginRight: '8px' }} />
                {downloadingActa ? 'Descargando acta...' : 'Descargar acta de cierre'}
              </button>
            )}
          </div>
        </div>
      )}

      {!summaryData.puedeCerrar && !isClosed && (
        <div className="validation-warning-banner" id="warning-closure-banner">
          <AlertTriangle className="warning-icon" size={22} />
          <div className="banner-content">
            <p>No es posible cerrar el proyecto aun. Todos los entregables deben estar verificados y con su evidencia cargada para habilitar la solicitud de cierre.</p>
          </div>
        </div>
      )}

      {summaryData.estado === 'CERRADO' && !successMsg && (
        <div className="info-closed-banner">
          <CheckCircle2 className="closed-icon" size={22} />
          <div className="banner-content">
            <p><strong>Proyecto cerrado.</strong> Este proyecto ha finalizado su ciclo de vida y cuenta con acta de cierre verificada.</p>
            <button type="button" className="btn-primary-closure" onClick={handleDownloadActa} disabled={downloadingActa} style={{ marginTop: '12px' }}>
              <Download size={16} style={{ marginRight: '8px' }} />
              {downloadingActa ? 'Descargando acta...' : 'Descargar acta de cierre'}
            </button>
          </div>
        </div>
      )}

      {summaryData.estado === 'CERRADO_FORZOSO' && !successMsg && (
        <div className="info-closed-banner force-closed-banner">
          <ShieldAlert className="closed-icon" size={22} />
          <div className="banner-content">
            <p><strong>Proyecto cerrado forzosamente (cierre extraordinario).</strong></p>
            {cierreObservaciones && (
              <div className="force-close-reason-detail">
                <span>Motivo del cierre:</span>
                <p>"{cierreObservaciones}"</p>
              </div>
            )}
            <button type="button" className="btn-primary-closure" onClick={handleDownloadActa} disabled={downloadingActa} style={{ marginTop: '12px' }}>
              <Download size={16} style={{ marginRight: '8px' }} />
              {downloadingActa ? 'Descargando acta...' : 'Descargar acta de cierre'}
            </button>
          </div>
        </div>
      )}

      <div className="closure-card">
        <div className="card-header">
          <div className="card-title">
            <FileText size={20} className="header-icon" />
            <h2>Acta de Cierre del Proyecto</h2>
          </div>
          <span className={`status-badge ${summaryData.estado.toLowerCase()}`}>{summaryData.estado}</span>
        </div>

        <div>
        <form onSubmit={handleSubmit} className="closure-form">
          {questionsLoading ? (
            <div className="closure-dyn-loading"><span>Cargando preguntas...</span></div>
          ) : visibleSections.length > 0 ? (
            <div className="closure-dyn-questions">
              {visibleSections.map((seccion) => (
                <div key={seccion.id || seccion.titulo} className="closure-dyn-section">
                  <h3 className="closure-dyn-section-title">{seccion.titulo}</h3>
                  {seccion.tipo_seccion === 'formulario' && seccion.campos?.map((campo) => {
                    if (campo.id === TRANSFERENCIA_FIELD_ID) {
                      return (
                        <div key={campo.id} className="closure-dyn-field">
                          <label className="closure-dyn-label">
                            {campo.label}
                            {campo.questionId && <span className="closure-dyn-linked-badge">VINCULADO</span>}
                          </label>
                          <div className="transferencia-table">
                            {transferenciaEntries.map((entry, idx) => (
                              <div key={idx} className="transferencia-row">
                                <div className="transferencia-row-header">
                                  <span className="transferencia-row-num">Actividad {idx + 1}</span>
                                  {!isDisabled && transferenciaEntries.length > 1 && (
                                    <button type="button" className="transferencia-remove-btn" onClick={() => removeTransferenciaEntry(idx)}>
                                      <Trash2 size={14} /> Eliminar
                                    </button>
                                  )}
                                </div>
                                <div className="transferencia-fields">
                                  <div className="transferencia-field-group">
                                    <label className="transferencia-sublabel">Actividad ejecutada</label>
                                    <SpellCheckerTextarea className="closure-dyn-textarea" value={entry.actividad} onChange={(e) => updateTransferenciaEntry(idx, 'actividad', e.target.value)} disabled={isDisabled} maxLength={2000} rows={3} placeholder="Describa la actividad de transferencia de conocimiento..." />
                                  </div>
                                  <div className="transferencia-field-row">
                                    <div className="transferencia-field-group transferencia-date">
                                      <label className="transferencia-sublabel">Fecha</label>
                                      <input type="date" className="closure-dyn-input" value={entry.fecha} onChange={(e) => updateTransferenciaEntry(idx, 'fecha', e.target.value)} disabled={isDisabled} />
                                    </div>
                                    <div className="transferencia-field-group transferencia-evidence">
                                      <label className="transferencia-sublabel">Evidencia</label>
                                      <input type="file" className="closure-dyn-input closure-dyn-file" accept=".pdf" disabled={isDisabled} onChange={(e) => {
                                        const file = e.target.files?.[0] || null;
                                        setTransferenciaEntries((prev) => {
                                          const next = [...prev];
                                          next[idx] = { ...next[idx], evidenciaNombre: file ? file.name : '', evidenciaFile: file };
                                          return next;
                                        });
                                      }} />
                                      {entry.evidenciaNombre && !entry.evidenciaFile && (
                                        <span className="transferencia-file-name">
                                          {entry.evidenciaNombre}
                                          <button type="button" className="transferencia-view-btn" onClick={async () => {
                                            try {
                                              const storedName = entry.evidenciaStoredName || entry.evidenciaNombre;
                                              const resp = await apiClient.get(`/proyectos/${id}/cierre/evidencia-transferencia/${encodeURIComponent(storedName)}`, { responseType: 'blob' });
                                              const blobUrl = await createSafePdfObjectUrl(resp.data);
                                              if (blobUrl) {
                                                window.open(blobUrl, '_blank', 'noopener,noreferrer');
                                              } else {
                                                console.error('La evidencia no es un PDF valido para visualizar');
                                              }
                                            } catch (err) {
                                              console.error('Error viewing evidence:', err);
                                            }
                                          }} title="Ver evidencia">
                                            <Eye size={14} />
                                          </button>
                                        </span>
                                      )}
                                      {entry.evidenciaFile && (
                                        <span className="transferencia-file-name">{entry.evidenciaFile.name}</span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            ))}
                            {!isDisabled && (
                              <button type="button" className="transferencia-add-btn" onClick={addTransferenciaEntry}>
                                <Plus size={16} /> Agregar otra actividad
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    }
                    const value = answers[campo.questionId] || campo.resolvedValue || '';
                    const isLinked = !!campo.questionId;

                    return (
                      <div key={campo.id} className="closure-dyn-field">
                        <label className="closure-dyn-label">
                          {campo.label}
                          {isLinked && <span className="closure-dyn-linked-badge">VINCULADO</span>}
                        </label>
                        {campo.tipo_input === 'texto_largo' ? (
                          <SpellCheckerTextarea className="closure-dyn-textarea" value={value} onChange={(e) => {
                            if (campo.questionId) updateAnswer(campo.questionId, e.target.value);
                          }} disabled={isDisabled} maxLength={2000} rows={4} />
                        ) : campo.tipo_input === 'fecha' ? (
                          <input type="date" className="closure-dyn-input" value={value} onChange={(e) => {
                            if (campo.questionId) updateAnswer(campo.questionId, e.target.value);
                          }} disabled={isDisabled} />
                        ) : (
                          <input type="text" className="closure-dyn-input" value={value} onChange={(e) => {
                            if (campo.questionId) updateAnswer(campo.questionId, e.target.value);
                          }} disabled={isDisabled} maxLength={500} />
                        )}
                        {isLinked && !value && <span className="closure-dyn-empty-hint">Sin respuesta en el banco de preguntas</span>}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : missingQuestions.length > 0 ? (
            <div className="closure-dyn-questions">
              {missingQuestions.map(renderQuestion)}
            </div>
          ) : questions.length > 0 ? (
            <div className="closure-dyn-questions">
              {questions.map(renderQuestion)}
            </div>
          ) : (
            <div className="closure-dyn-empty"><p>No hay preguntas configuradas para el acta de cierre.</p></div>
          )}

          {isRechazado && !cierreSolicitado && isDirector && (
            <div className="rejection-banner">
              <XCircle className="rejection-icon" size={22} />
              <div className="banner-content">
                <p><strong>La solicitud de cierre fue rechazada.</strong> Revise las observaciones del Gestor y corrija lo indicado para poder solicitar nuevamente el cierre.</p>
                {cierreObservaciones && (
                  <div className="rejection-observaciones">"{cierreObservaciones}"</div>
                )}
                <p className="rejection-hint">Complete o corrija la información del acta de cierre y vuelva a enviar la solicitud.</p>
              </div>
            </div>
          )}

          {isRechazado && !cierreSolicitado && !isDirector && (
            <div className="form-actions">
              <div className="closure-pending-note">
                <Clock size={18} />
                <span>La solicitud de cierre fue rechazada. Esperando que el Director genere una nueva solicitud.</span>
              </div>
            </div>
          )}

          {summaryData.puedeCerrar && !isClosed && cierreSolicitado && !canReviewClosure && !isAprobado && (
            <div className="form-actions">
              <div className="closure-ready-note">
                <Clock size={18} />
                <span>Solicitud de cierre enviada. Esperando respuesta del Gestor.</span>
              </div>
            </div>
          )}

          {canRequestClosure && (
            <div className="form-actions">
              <div className="closure-ready-note">
                <CheckCircle2 size={18} />
                <span>{isRechazado ? 'Puede volver a enviar la solicitud de cierre después de corregir las observaciones.' : 'El proyecto está listo para solicitar cierre.'}</span>
              </div>
              <button type="button" className="btn-primary-closure" onClick={handleSolicitarCierre} disabled={requestingClosure}>
                <Send size={16} style={{ marginRight: '8px' }} />
                {requestingClosure ? 'Enviando solicitud...' : 'Solicitar Cierre al Gestor'}
              </button>
            </div>
          )}

          {canExtraordinaryClosure && (
            <div className="form-actions">
              <div className="closure-extraordinary-note">
                <ShieldAlert size={18} />
                <span>Si el proyecto está atascado en estado ACTIVO y no puede cerrarse por el flujo normal, utilice el cierre extraordinario.</span>
              </div>
              <button type="button" className="btn-extraordinary-closure" onClick={handleExtraordinaryClosure} disabled={extraordinaryClosureLoading}>
                <ShieldAlert size={16} style={{ marginRight: '8px' }} />
                {extraordinaryClosureLoading ? 'Procesando...' : 'Cierre Extraordinario'}
              </button>
            </div>
          )}

          {!cierreSolicitado && !canRequestClosure && !isRechazado && summaryData.puedeCerrar && !isClosed && (
            <div className="form-actions">
              <div className="closure-pending-note">
                <Clock size={18} />
                <span>El Director de Proyecto aún no ha realizado la solicitud de cierre para este proyecto.</span>
              </div>
            </div>
          )}

          {canReviewClosure && (
            <div className="form-actions">
              <div className="closure-ready-note">
                <CheckCircle2 size={18} />
                <span>El Director ha solicitado el cierre. Apruebe o rechace la solicitud.</span>
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn-approve-closure" onClick={handleAprobarCierre} disabled={approvingClosure}>
                  <CheckCircle2 size={16} style={{ marginRight: '4px' }} />
                   {approvingClosure ? 'Verificando...' : 'Verificar y Cerrar Proyecto'}
                </button>
                <button type="button" className="btn-reject-closure" onClick={() => setShowRejectModal(true)} disabled={rejectingClosure}>
                  <XCircle size={16} style={{ marginRight: '4px' }} />
                  Rechazar
                </button>
              </div>
            </div>
          )}

          {isAprobado && summaryData.puedeCerrar && !isClosed && (
            <div className="form-actions">
              <div className="closure-ready-note">
                <CheckCircle2 size={18} />
                <span>La solicitud de cierre fue verificada. Puede proceder a cerrar el proyecto formalmente.</span>
              </div>
              <button type="submit" className="btn-primary-closure" disabled={submitting}>
                {submitting ? 'Procesando cierre...' : 'Cerrar Proyecto'}
              </button>
            </div>
          )}

      {isClosed && !successMsg && (
            <div className="form-actions">
              <button type="button" className="btn-primary-closure" onClick={handleDownloadActa} disabled={downloadingActa}>
                <Download size={16} style={{ marginRight: '8px' }} />
                {downloadingActa ? 'Descargando acta...' : 'Descargar acta de cierre'}
              </button>
            </div>
          )}

          {error && (
            <div className="error-message-box">
              <ShieldAlert size={18} />
              <span>{error}</span>
            </div>
          )}
        </form>
        </div>
      </div>

      {showRejectModal && (
        <div className="closure-confirm-overlay" onClick={() => { if (!rejectingClosure) { setShowRejectModal(false); setRejectObservaciones(''); setError(null); } }} onKeyDown={(e) => { if (e.key === 'Escape') { if (!rejectingClosure) { setShowRejectModal(false); setRejectObservaciones(''); setError(null); } } }}>
          <div className="closure-confirm-modal closure-reject-modal" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <div className="reject-modal-header">
              <div className="closure-confirm-icon-wrapper reject-icon-wrapper">
                <XCircle size={24} />
              </div>
              <button className="reject-modal-close" onClick={() => { setShowRejectModal(false); setRejectObservaciones(''); setError(null); }} disabled={rejectingClosure}>
                <X size={20} />
              </button>
            </div>
            <h3>Rechazar solicitud de cierre</h3>
            <p>Indique el motivo por el cual rechaza la solicitud de cierre. Esta información será notificada al <strong>Director de Proyecto</strong> para que realice las correcciones necesarias.</p>
            <SpellCheckerTextarea
              className="reject-observaciones-textarea"
              placeholder="Describa las razones del rechazo y las correcciones requeridas..."
              value={rejectObservaciones}
              onChange={(e) => setRejectObservaciones(e.target.value)}
              rows={5}
              maxLength={2000}
              disabled={rejectingClosure}
            />
            <div className="reject-char-count">{rejectObservaciones.length}/2000</div>
            {error && (
              <div className="error-message-box" style={{ marginBottom: '1rem' }}>
                <ShieldAlert size={18} />
                <span>{error}</span>
              </div>
            )}
            <div className="closure-confirm-actions">
              <button className="closure-confirm-btn-cancel" onClick={() => { setShowRejectModal(false); setRejectObservaciones(''); setError(null); }} disabled={rejectingClosure}>
                Cancelar
              </button>
              <button className="btn-reject-closure-modal" onClick={handleRechazarCierre} disabled={rejectingClosure || !rejectObservaciones.trim()}>
                {rejectingClosure ? 'Rechazando...' : 'Rechazar solicitud'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showSolicitConfirm && (
        <div className="closure-confirm-overlay" onClick={() => setShowSolicitConfirm(false)} onKeyDown={(e) => { if (e.key === 'Escape') setShowSolicitConfirm(false); }}>
          <div className="closure-confirm-modal" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <div className="reject-modal-header">
              <div className="closure-confirm-icon-wrapper" style={{ backgroundColor: 'rgba(59, 130, 246, 0.15)' }}>
                <Send size={24} style={{ color: '#3b82f6' }} />
              </div>
              <button className="reject-modal-close" onClick={() => setShowSolicitConfirm(false)} disabled={requestingClosure}>
                <X size={20} />
              </button>
            </div>
            <h3>Solicitar cierre de proyecto</h3>
            <p>¿Está seguro de que desea solicitar el cierre del proyecto? El <strong>Gestor del Proyecto</strong> será notificado para revisar y verificar la solicitud.</p>
            <div className="closure-confirm-actions">
              <button className="closure-confirm-btn-cancel" onClick={() => setShowSolicitConfirm(false)} disabled={requestingClosure}>
                Cancelar
              </button>
              <button className="btn-primary-closure" onClick={confirmSolicitarCierre} disabled={requestingClosure} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Send size={16} />
                {requestingClosure ? 'Enviando...' : 'Confirmar solicitud'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showApproveConfirm && (
        <div className="closure-confirm-overlay" onClick={() => setShowApproveConfirm(false)} onKeyDown={(e) => { if (e.key === 'Escape') setShowApproveConfirm(false); }}>
          <div className="closure-confirm-modal" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <div className="reject-modal-header">
              <div className="closure-confirm-icon-wrapper" style={{ backgroundColor: 'rgba(34, 197, 94, 0.15)' }}>
                <CheckCircle2 size={24} style={{ color: '#22c55e' }} />
              </div>
              <button className="reject-modal-close" onClick={() => setShowApproveConfirm(false)} disabled={approvingClosure}>
                <X size={20} />
              </button>
            </div>
            <h3>Verificar cierre de proyecto</h3>
            <p>¿Está seguro de que desea verificar el cierre del proyecto? Se generará el acta de cierre formal y el proyecto pasará a estado <strong>CERRADO</strong>.</p>
            <div className="closure-confirm-actions">
              <button className="closure-confirm-btn-cancel" onClick={() => setShowApproveConfirm(false)} disabled={approvingClosure}>
                Cancelar
              </button>
              <button className="btn-approve-closure" onClick={confirmAprobarCierre} disabled={approvingClosure} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CheckCircle2 size={16} />
                {approvingClosure ? 'Verificando...' : 'Verificar y cerrar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showExtraordinaryConfirm && (
        <div className="closure-confirm-overlay" onClick={() => setShowExtraordinaryConfirm(false)} onKeyDown={(e) => { if (e.key === 'Escape') setShowExtraordinaryConfirm(false); }}>
          <div
            className="closure-confirm-modal closure-confirm-modal--danger"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="extraordinary-confirm-title"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <div className="reject-modal-header">
              <div className="closure-confirm-icon-wrapper" style={{ backgroundColor: 'rgba(239, 68, 68, 0.15)' }}>
                <ShieldAlert size={24} style={{ color: '#ef4444' }} />
              </div>
              <button className="reject-modal-close" onClick={() => setShowExtraordinaryConfirm(false)} disabled={extraordinaryClosureLoading} aria-label="Cerrar">
                <X size={20} />
              </button>
            </div>
            <h3 id="extraordinary-confirm-title">Cierre Extraordinario del Proyecto</h3>

            <div className="force-close-danger" role="alert">
              <div className="force-close-danger__icon" aria-hidden="true">
                <AlertTriangle size={18} />
              </div>
              <div className="force-close-danger__body">
                <strong>¿Está seguro de cerrar el proyecto?</strong>
                <p>
                  Esta acción <mark>NO es reversible</mark>. El proyecto pasará al estado{' '}
                  <strong>CERRADO FORZOSO</strong> y no podrá reabrirse por el flujo normal.
                </p>
              </div>
            </div>

            <p>
              Esta acción cierra el proyecto <strong>saltándose las validaciones normales</strong> de cierre.
              Se generará el acta de cierre formal.
            </p>
            <p style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: 'var(--text-muted)', background: 'rgba(239,68,68,0.06)', padding: '0.75rem', borderRadius: '8px', borderLeft: '3px solid var(--danger)' }}>
              <strong>Nota:</strong> Este tipo de cierre solo está disponible para roles con permisos especiales (Administrador o Gestor de Proyectos). Use esta opción solo cuando el proyecto esté atascado y no pueda cerrarse por el flujo normal.
            </p>
            <div className="closure-confirm-actions">
              <button className="closure-confirm-btn-cancel" onClick={() => setShowExtraordinaryConfirm(false)} disabled={extraordinaryClosureLoading}>
                Cancelar
              </button>
              <button className="btn-extraordinary-closure-modal" onClick={confirmExtraordinaryClosure} disabled={extraordinaryClosureLoading} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <ShieldAlert size={16} />
                {extraordinaryClosureLoading ? 'Procesando...' : 'Sí, cerrar definitivamente'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectClosurePage;
