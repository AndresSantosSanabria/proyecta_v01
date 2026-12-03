import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  Calendar,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  User,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Pie,
  PieChart,
} from 'recharts';
import { domToCanvas } from 'modern-screenshot';
import { jsPDF } from 'jspdf';
import analyticsService from '../../services/analyticsService';
import { AutocompleteSelect } from '../../components/common/AutocompleteSelect';
import './AnalyticsPage.css';

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Constants â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
const SORT_OPTIONS = [
  { value: 'avance_desc', label: 'Avance descendente' },
  { value: 'eficacia_desc', label: 'Eficacia descendente' },
  { value: 'eficiencia_desc', label: 'Eficiencia descendente' },
  { value: 'furag_desc', label: 'Cobertura FURAG descendente' },
  { value: 'mitigacion_desc', label: 'Mitigación descendente' },
  { value: 'atrasos_desc', label: 'Atrasos descendentes' },
  { value: 'nombre_asc', label: 'Nombre A-Z' },
];

const DEFAULT_FILTERS = {
  query: '',
  director: '',
  dependencia: 'ALL',
  peti: 'ALL',
  estado: 'ALL',
  sortBy: 'avance_desc',
  fechaInicio: '',
  fechaFin: '',
};

const CHART_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#f97316', '#84cc16'];
const PORTFOLIO_STATE_COLORS = { EN_TIEMPO: '#10b981', NO_EN_TIEMPO: '#ef4444' };
const COMPARISON_PAGE_SIZE = 3;

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
const clampPercent = (value) => {
  const numeric = Number(value ?? 0);
  if (Number.isNaN(numeric)) return 0;
  return Math.max(0, Math.min(100, numeric));
};

const normalizeText = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const formatPercent = (value) =>
  `${clampPercent(value).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

const formatNumber = (value) => {
  const numeric = Number(value ?? 0);
  if (Number.isNaN(numeric)) return '0';
  return numeric.toLocaleString('es-CO');
};

const average = (items, accessor) => {
  const values = items
    .map((item) => Number(accessor(item) ?? 0))
    .filter(Number.isFinite);
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
};

const averageAvailable = (items, accessor) => {
  const values = items
    .map((item) => accessor(item))
    .filter((value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)))
    .map(Number);
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
};

const toneClass = (value) => {
  const numeric = Number(value ?? 0);
  if (numeric >= 80) return 'analytics-tone analytics-tone--positive';
  if (numeric >= 50) return 'analytics-tone analytics-tone--warning';
  return 'analytics-tone analytics-tone--negative';
};

/* Cuadrante de desempeño según eficacia (logro del plan) y eficiencia (entregas a tiempo). */
const QUADRANTS = {
  IDEAL: { label: 'Cuadrante ideal', tone: 'success' },
  EFICACIA_ALTA: { label: 'Eficacia alta / eficiencia baja', tone: 'warning' },
  EFICIENCIA_ALTA: { label: 'Eficiencia alta / eficacia baja', tone: 'warning' },
  MEDIO: { label: 'Rendimiento intermedio', tone: 'neutral' },
  BAJO: { label: 'Bajo rendimiento', tone: 'danger' },
};

const classifyQuadrant = (project) => {
  const eficacia = clampPercent(project?.eficacia);
  const eficiencia = clampPercent(project?.eficiencia);
  if (eficacia >= 80 && eficiencia >= 80) return QUADRANTS.IDEAL;
  if (eficacia >= 80) return QUADRANTS.EFICACIA_ALTA;
  if (eficiencia >= 80) return QUADRANTS.EFICIENCIA_ALTA;
  if (eficacia < 50 && eficiencia < 50) return QUADRANTS.BAJO;
  return QUADRANTS.MEDIO;
};

/* Métricas mostradas en la tabla de desempeño, en orden fijo. */
const PERF_METRICS = [
  { key: 'Eficiencia', label: 'Eficiencia', color: '#f59e0b' },
  { key: 'Eficacia', label: 'Eficacia', color: '#10b981' },
  { key: 'Avance', label: 'Avance', color: '#3b82f6' },
];

const compareProjects = (items, sortBy, getFuragCoverage) => {
  return [...items].sort((a, b) => {
    switch (sortBy) {
      case 'eficacia_desc': return clampPercent(b?.eficacia) - clampPercent(a?.eficacia);
      case 'eficiencia_desc': return clampPercent(b?.eficiencia) - clampPercent(a?.eficiencia);
      case 'furag_desc': return clampPercent(getFuragCoverage(b)) - clampPercent(getFuragCoverage(a));
      case 'mitigacion_desc': return clampPercent(b?.indiceMitigacion) - clampPercent(a?.indiceMitigacion);
      case 'atrasos_desc': return Number(b?.atrasados ?? 0) - Number(a?.atrasados ?? 0);
      case 'nombre_asc': return normalizeText(a?.nombre).localeCompare(normalizeText(b?.nombre), 'es');
      case 'avance_desc':
      default: return clampPercent(b?.avance) - clampPercent(a?.avance);
    }
  });
};

const isPeti = (project) => Boolean(project?.peti);
const isPetiDefined = (project) => project?.petiDefinido !== false;
const isSinDefinir = (project) => project?.petiDefinido === false;

const portfolioStateKey = (projectState) => {
  const state = normalizeText(projectState).replace(/[_-]+/g, ' ');
  return state.includes('en tiempo') && !/\b(no|fuera|sin)\b.*\btiempo\b/.test(state)
    ? 'EN_TIEMPO'
    : 'NO_EN_TIEMPO';
};

const matchesState = (projectState, filterState) =>
  filterState === 'ALL' || portfolioStateKey(projectState) === filterState;

const matchesPeti = (project, filterPeti) => {
  if (filterPeti === 'ALL') return true;
  if (filterPeti === 'SIN_DEFINIR') return isSinDefinir(project);
  if (!isPetiDefined(project)) return false;
  return filterPeti === 'PETI' ? isPeti(project) : !isPeti(project);
};

const isInDateRange = (project, fechaInicio, fechaFin) => {
  if (!fechaInicio && !fechaFin) return true;
  const fechaInicioProject = project?.fechaInicio ?? project?.fecha_inicio ?? project?.startDate;
  const fechaFinProject = project?.fechaFin ?? project?.fecha_fin ?? project?.endDate;
  const inicio = fechaInicio ? new Date(fechaInicio) : null;
  const fin = fechaFin ? new Date(fechaFin) : null;
  const pInicio = fechaInicioProject ? new Date(fechaInicioProject) : null;
  const pFin = fechaFinProject ? new Date(fechaFinProject) : null;

  if (inicio && pFin && pFin < inicio) return false;
  if (fin && pInicio && pInicio > fin) return false;
  return true;
};

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Custom Tooltip Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
const BarTooltipContent = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <strong className="chart-tooltip__title">{label}</strong>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="chart-tooltip__row">
          <span style={{ color: entry.color }}>{entry.name}</span>
          <span>{formatPercent(entry.value)}</span>
        </div>
      ))}
    </div>
  );
};

const DonutTooltipContent = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const d = payload[0];
  return (
    <div className="chart-tooltip">
      <strong className="chart-tooltip__title">{d?.name}</strong>
      <div className="chart-tooltip__row"><span>Proyectos</span><span>{d?.value}</span></div>
      <div className="chart-tooltip__row"><span>Porcentaje</span><span>{formatPercent(d?.payload?.percentage)}</span></div>
    </div>
  );
};

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Custom Donut Label â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
const renderCustomLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, payload }) => {
  if (Number(payload?.percentage ?? 0) < 5) return null;
  const RADIAN = Math.PI / 180;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={700}>
      {formatPercent(payload?.percentage)}
    </text>
  );
};

/* â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Main Component â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */
/* ── Exportación PDF: pagina el tablero por paneles en formato A4 ──
   Cada panel se coloca completo; si no cabe en el espacio restante de la
   pagina salta a la siguiente (los graficos nunca se cortan por la mitad). */
const PDF_MARGIN_MM = 6;
const PDF_PAGE_WIDTH_MM = 210;
const PDF_PAGE_HEIGHT_MM = 297;

const parseHexColor = (hex) => {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!match) return [11, 16, 22];
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

const buildPdfFromSections = (canvases, pageWidthPx, bgMain) => {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const contentWidthMm = PDF_PAGE_WIDTH_MM - PDF_MARGIN_MM * 2;
  const contentHeightMm = PDF_PAGE_HEIGHT_MM - PDF_MARGIN_MM * 2;
  const gapMm = Math.max(2, (16 * contentWidthMm) / (pageWidthPx || 1520)); // gap original del tablero

  const fillPageBackground = () => {
    pdf.setFillColor(...parseHexColor(bgMain));
    pdf.rect(0, 0, PDF_PAGE_WIDTH_MM, PDF_PAGE_HEIGHT_MM, 'F');
  };
  const startNewPage = () => {
    pdf.addPage();
    fillPageBackground();
    return PDF_MARGIN_MM;
  };

  fillPageBackground();
  let yMm = PDF_MARGIN_MM;

  for (const canvas of canvases) {
    if (!canvas || canvas.width === 0 || canvas.height === 0) continue;
    const fullHeightMm = (canvas.height / canvas.width) * contentWidthMm;

    if (fullHeightMm <= contentHeightMm) {
      // Panel completo: si no cabe en el espacio restante, salta de pagina
      if (yMm + fullHeightMm > PDF_MARGIN_MM + contentHeightMm) {
        yMm = startNewPage();
      }
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', PDF_MARGIN_MM, yMm, contentWidthMm, fullHeightMm);
      yMm += fullHeightMm + gapMm;
      continue;
    }

    // Panel mas alto que una pagina: se pagina en cortes de pagina completos
    if (yMm > PDF_MARGIN_MM) yMm = startNewPage();
    let srcY = 0;
    while (srcY < canvas.height) {
      const spaceMm = PDF_MARGIN_MM + contentHeightMm - yMm;
      const slicePx = Math.max(1, Math.min(canvas.height - srcY, Math.round((spaceMm / fullHeightMm) * canvas.height)));
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = slicePx;
      const ctx = slice.getContext('2d');
      ctx.fillStyle = bgMain || '#0b1016';
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(canvas, 0, srcY, canvas.width, slicePx, 0, 0, canvas.width, slicePx);
      const sliceMm = (slicePx / canvas.height) * fullHeightMm;
      pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', PDF_MARGIN_MM, yMm, contentWidthMm, sliceMm);
      srcY += slicePx;
      yMm = srcY < canvas.height ? startNewPage() : yMm + sliceMm + gapMm;
    }
  }
  return pdf;
};

const SkeletonLoader = () => (
  <div className="analytics-page">
    <section className="analytics-hero">
      <div>
        <span className="analytics-kicker">Gobernanza analítica</span>
        <h1>TABLERO DE CONTROL - ANALITICA DE PORTAFOLIO</h1>
        <p>Cargando datos del portafolio ejecutivo...</p>
      </div>
      <div className="analytics-hero__actions">
        <button className="analytics-refresh" disabled>
          <RefreshCw size={18} /> Actualizando…
        </button>
      </div>
    </section>
    <div className="analytics-skeleton-grid">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="analytics-skeleton-card">
          <div className="skeleton-line skeleton-line--label" />
          <div className="skeleton-line skeleton-line--value" />
          <div className="skeleton-line skeleton-line--detail" />
          <div className="skeleton-line skeleton-line--bar" />
        </div>
      ))}
    </div>
    <div className="analytics-skeleton-charts">
      {Array.from({ length: 2 }).map((_, i) => (
        <div key={i} className="analytics-skeleton-chart">
          <div className="skeleton-chart-header">
            <div className="skeleton-line" />
          </div>
          <div className="skeleton-chart-body" />
        </div>
      ))}
    </div>
  </div>
);

const AnalyticsPage = () => {
  const pageRef = useRef(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [comparisonPage, setComparisonPage] = useState(1);
  // Marca que el usuario usó el selector "Ordenar por": al activarse,
  // la sección "Comparativa entre proyectos" pasa a ser la primera gráfica.
  const [sortApplied, setSortApplied] = useState(false);
  const [docFilter, setDocFilter] = useState('all');
  const [docGestor, setDocGestor] = useState('all');
  const [docPage, setDocPage] = useState(1);
  const DOCS_PER_PAGE = 8;

  const loadAnalytics = async () => {
    try {
      setLoading(true);
      setError(null);
      const payload = await analyticsService.getPortfolio();
      setData(payload);
    } catch (err) {
      console.error('Error cargando analíticas del portafolio:', err);
      setError('No fue posible cargar las analíticas del portafolio.');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const handleDownloadPdf = async () => {
    try {
      setDownloadingPdf(true);
      // Espera a que React pinte el overlay de carga antes de capturar
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const element = pageRef.current;
      if (!element) throw new Error('No se encontro el tablero para exportar.');

      // Captura el tablero tal cual se ve en pantalla: mismo titulo, KPIs, graficos y filtros activos.
      // Se captura panel por panel para paginar sin cortar las graficas.
      // Se excluyen los botones de accion (estado transitorio "Generando...").
      const scale = Math.max(1, Math.min(2, 1800 / (element.offsetWidth || 1800)));
      const bgMain = getComputedStyle(document.body).getPropertyValue('--bg-main').trim() || '#0b1016';
      const captureOptions = {
        scale,
        backgroundColor: bgMain,
        maximumCanvasSize: 16000,
        timeout: 60000,
        filter: (node) => !(node instanceof Element && node.classList.contains('analytics-hero__actions')),
      };
      const canvases = [];
      for (const child of Array.from(element.children)) {
        canvases.push(await domToCanvas(child, captureOptions));
      }

      buildPdfFromSections(canvases, element.offsetWidth, bgMain).save('analitica-portafolio.pdf');
    } catch (err) {
      console.error('Error exportando el tablero a PDF:', err);
      // Fallback: reporte institucional generado por el backend
      try {
        const blob = await analyticsService.downloadPortfolioPdf();
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'analitica-portafolio.pdf';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      } catch (fallbackErr) {
        console.error('Error descargando el reporte:', fallbackErr);
        setError('No fue posible generar la descarga del tablero.');
      }
    } finally {
      setDownloadingPdf(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadAnalytics();
  }, []);

  const projects = useMemo(() => Array.isArray(data?.proyectos) ? data.proyectos : [], [data]);

  const furagProjects = useMemo(() => Array.isArray(data?.furag?.proyectos) ? data.furag.proyectos : [], [data]);

  const dependencyOptions = useMemo(() =>
    [...new Set(projects.map((p) => p?.dependencia?.trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'es'))
      .map((v) => ({ value: v, label: v })),
    [projects]
  );

  const statusOptions = [
    { value: 'EN_TIEMPO', label: 'En tiempo' },
    { value: 'NO_EN_TIEMPO', label: 'No están en tiempo' },
  ];

  const furagLookup = useMemo(
    () => new Map(furagProjects.map((item) => [normalizeText(item?.proyectoId), item])),
    [furagProjects]
  );

  const getFuragCoverage = useCallback(
    (project) => {
      const directValue = Number(project?.furagCobertura ?? 0);
      if (Number.isFinite(directValue) && directValue > 0) return directValue;
      const byId = furagLookup.get(normalizeText(project?.proyectoId));
      if (byId) return Number(byId?.cobertura ?? 0);
      return 0;
    },
    [furagLookup]
  );

  const filteredProjectsWithoutState = useMemo(() => {
    const query = normalizeText(filters.query);
    return projects.filter((project) => {
      const director = project?.director || project?.correoDirector || '';
      const haystack = [project?.proyectoId, project?.nombre, project?.dependencia, director, project?.correoDirector, project?.estrategia, project?.estado, isSinDefinir(project) ? 'SIN DEFINIR' : project?.peti ? 'PETI' : 'NO PETI']
        .filter(Boolean).join(' ');
      if (query && !normalizeText(haystack).includes(query)) return false;
      if (filters.director && !normalizeText(`${director} ${project?.correoDirector || ''}`).includes(normalizeText(filters.director))) return false;
      if (filters.dependencia !== 'ALL' && normalizeText(project?.dependencia) !== normalizeText(filters.dependencia)) return false;
      if (!matchesPeti(project, filters.peti)) return false;
      if (!isInDateRange(project, filters.fechaInicio, filters.fechaFin)) return false;
      return true;
    });
  }, [filters.query, filters.director, filters.dependencia, filters.peti, filters.fechaInicio, filters.fechaFin, projects]);

  const filteredProjects = useMemo(
    () => filteredProjectsWithoutState.filter((project) => matchesState(project?.estado, filters.estado)),
    [filteredProjectsWithoutState, filters.estado]
  );

  const quickStateFilterCounts = useMemo(() => ({
    enTiempo: filteredProjectsWithoutState.filter((project) => portfolioStateKey(project?.estado) === 'EN_TIEMPO').length,
    enAtraso: filteredProjectsWithoutState.filter((project) => portfolioStateKey(project?.estado) === 'NO_EN_TIEMPO').length,
  }), [filteredProjectsWithoutState]);

  const filteredProjectsSorted = useMemo(() =>
    compareProjects(filteredProjects, filters.sortBy, getFuragCoverage),
    [filters.sortBy, filteredProjects, getFuragCoverage]
  );

  const comparisonProjects = useMemo(() => filteredProjectsSorted.slice(0, 10), [filteredProjectsSorted]);
  const comparisonTotalPages = Math.max(1, Math.ceil(comparisonProjects.length / COMPARISON_PAGE_SIZE));
  const comparisonPageSafe = Math.min(comparisonPage, comparisonTotalPages);
  const comparisonProjectsPage = useMemo(() => {
    const start = (comparisonPageSafe - 1) * COMPARISON_PAGE_SIZE;
    return comparisonProjects.slice(start, start + COMPARISON_PAGE_SIZE);
  }, [comparisonPageSafe, comparisonProjects]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setComparisonPage(1);
  }, [filters.sortBy, filteredProjects.length]);

  const summary = useMemo(() => {
    const total = filteredProjects.length;
    const petiProjects = filteredProjects.filter((p) => isPetiDefined(p) && isPeti(p)).length;
    const sinDefinirProjects = filteredProjects.filter(isSinDefinir).length;
    const noPetiProjects = total - petiProjects - sinDefinirProjects;
    const avancePromedio = average(filteredProjects, (p) => p?.avance);
    const eficaciaPromedio = average(filteredProjects, (p) => p?.eficacia);
    const eficienciaPromedio = average(filteredProjects, (p) => p?.eficiencia);
    const furagElegibles = filteredProjects.filter((p) => (
      Number(p?.furagObligatorias ?? furagLookup.get(normalizeText(p?.proyectoId))?.respuestasObligatorias ?? 0) > 0
    ));
    const furagPromedio = averageAvailable(furagElegibles, (p) => getFuragCoverage(p));
    const mitigacionRiesgos = filteredProjects.reduce((totals, project) => ({
      total: totals.total + Number(project?.riesgosTotal ?? project?.riesgos?.total ?? 0),
      tratados: totals.tratados + Number(project?.riesgosTratados ?? project?.riesgos?.tratados ?? 0),
    }), { total: 0, tratados: 0 });
    const mitigacionPromedio = mitigacionRiesgos.total > 0
      ? (mitigacionRiesgos.tratados / mitigacionRiesgos.total) * 100
      : averageAvailable(filteredProjects, (p) => p?.indiceMitigacion);
    const enTiempo = filteredProjects.filter((p) => portfolioStateKey(p?.estado) === 'EN_TIEMPO').length;
    const enAtraso = filteredProjects.length - enTiempo;
    const proyectosConEstado = filteredProjects;
    const saludPortafolio = proyectosConEstado.length > 0 ? (enTiempo / proyectosConEstado.length) * 100 : 0;
    const docsCargados = filteredProjects.filter((p) => Boolean(p?.documentosCargados)).length;
    const docsVerificados = filteredProjects.filter((p) => Boolean(p?.documentosVerificados)).length;
    const conViabilidad = filteredProjects.filter((p) => p?.viabilidadEstado === 'CARGADA' || p?.viabilidadEstado === 'APROBADA').length;
    const conCronograma = filteredProjects.filter((p) => Boolean(p?.tieneCronograma)).length;
    const conActa = filteredProjects.filter((p) => Boolean(p?.tieneActaConstitucion)).length;
    const conPlanComunicaciones = filteredProjects.filter((p) => Boolean(p?.tienePlanComunicaciones)).length;
    const isMissingAnyDoc = (p) =>
      !(p?.viabilidadEstado === 'CARGADA' || p?.viabilidadEstado === 'APROBADA')
      || !p?.tieneCronograma
      || !p?.tieneActaConstitucion
      || !p?.tienePlanComunicaciones;
    const docsPendientes = filteredProjects.filter(isMissingAnyDoc).length;
    const cumplimientoDocumental = total > 0
      ? ((conViabilidad + conCronograma + conActa + conPlanComunicaciones) / (total * 4)) * 100
      : 0;
    return {
      total, petiProjects, noPetiProjects, sinDefinirProjects, avancePromedio, eficaciaPromedio, eficienciaPromedio,
      petiPorcentaje: total > 0 ? (petiProjects / total) * 100 : 0,
      furagPromedio, furagProyectosEvaluados: furagElegibles.length, mitigacionPromedio,
      riesgosTotal: mitigacionRiesgos.total, riesgosTratados: mitigacionRiesgos.tratados,
      enTiempo, enAtraso, proyectosConEstado: proyectosConEstado.length, saludPortafolio,
      docsCargados, docsVerificados, docsPendientes, conViabilidad, conCronograma, conActa,
      conPlanComunicaciones, cumplimientoDocumental, isMissingAnyDoc
    };
  }, [filteredProjects, furagLookup, getFuragCoverage]);

  /* â”€â”€â”€ Chart Data â”€â”€â”€ */
  const performanceRows = useMemo(() => filteredProjects.map((project) => {
    const fullName = project?.nombre ?? project?.proyectoId ?? 'Proyecto';
    return {
      id: project?.proyectoId ?? fullName,
      fullName,
      dependencia: project?.dependencia ?? '',
      Eficiencia: clampPercent(project?.eficiencia),
      Eficacia: clampPercent(project?.eficacia),
      Avance: clampPercent(project?.avance),
      cuadrante: classifyQuadrant(project),
    };
  }), [filteredProjects]);

  const barByDependencyData = useMemo(() => {
    const grouped = new Map();
    filteredProjects.forEach((p) => {
      const key = p?.dependencia?.trim() || 'Sin dependencia';
      const cur = grouped.get(key) ?? { dependencia: key, avance: 0, eficacia: 0, eficiencia: 0, count: 0 };
      cur.avance += clampPercent(p?.avance);
      cur.eficacia += clampPercent(p?.eficacia);
      cur.eficiencia += clampPercent(p?.eficiencia);
      cur.count += 1;
      grouped.set(key, cur);
    });
    return [...grouped.values()]
      .map((item) => ({
        name: item.dependencia.length > 18 ? item.dependencia.slice(0, 18) + '…' : item.dependencia,
        fullName: item.dependencia,
        Avance: item.avance / item.count,
        Eficacia: item.eficacia / item.count,
        Eficiencia: item.eficiencia / item.count,
        proyectos: item.count,
      }))
      .sort((a, b) => b.Avance - a.Avance)
      .slice(0, 8);
  }, [filteredProjects]);

  const donutData = useMemo(() => {
    const labels = {
      EN_TIEMPO: 'En tiempo',
      NO_EN_TIEMPO: 'No están en tiempo',
    };
    const groups = new Map([['EN_TIEMPO', 0], ['NO_EN_TIEMPO', 0]]);
    filteredProjects.forEach((p) => {
      const stateKey = portfolioStateKey(p?.estado);
      groups.set(stateKey, groups.get(stateKey) + 1);
    });
    const total = filteredProjects.length;
    if (!total) return [];
    const distribution = [...groups.entries()]
      .filter(([, value]) => value > 0)
      .map(([key, value]) => ({ key, name: labels[key], value, percentage: Math.round((value / total) * 1000) / 10 }));
    const tenthsRemaining = 1000 - distribution.reduce((sum, item) => sum + Math.round(item.percentage * 10), 0);
    if (distribution.length && tenthsRemaining !== 0) {
      distribution[0].percentage = Math.round((distribution[0].percentage + tenthsRemaining / 10) * 10) / 10;
    }
    return distribution.sort((a, b) => b.value - a.value);
  }, [filteredProjects]);

  const radarData = useMemo(() => {
    if (!filteredProjects.length) return [];
    const portAvg = {
      Avance: summary.avancePromedio,
      Eficacia: summary.eficaciaPromedio,
      Eficiencia: summary.eficienciaPromedio,
      FURAG: summary.furagPromedio,
      Mitigacion: summary.mitigacionPromedio,
    };
    return [
      { metric: 'Avance', Portafolio: portAvg.Avance },
      { metric: 'Eficacia', Portafolio: portAvg.Eficacia },
      { metric: 'Eficiencia', Portafolio: portAvg.Eficiencia },
      { metric: 'FURAG', Portafolio: portAvg.FURAG },
      { metric: 'Mitigacion', Portafolio: portAvg.Mitigacion },
    ];
  }, [filteredProjects, summary]);

  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (filters.query) chips.push({ key: 'query', label: `Búsqueda: ${filters.query}` });
    if (filters.director) chips.push({ key: 'director', label: `Director: ${filters.director}` });
    if (filters.dependencia !== 'ALL') chips.push({ key: 'dependencia', label: `Dependencia: ${filters.dependencia}` });
    if (filters.peti !== 'ALL') {
      const petiLabels = { PETI: 'Solo PETI', NO_PETI: 'Solo NO PETI', SIN_DEFINIR: 'Sin definir' };
      chips.push({ key: 'peti', label: petiLabels[filters.peti] || filters.peti });
    }
    if (filters.estado !== 'ALL') {
      const stateLabels = { EN_TIEMPO: 'En tiempo', NO_EN_TIEMPO: 'No están en tiempo' };
      chips.push({ key: 'estado', label: `Estado: ${stateLabels[filters.estado] || filters.estado}` });
    }
    if (filters.fechaInicio) chips.push({ key: 'fechaInicio', label: `Desde: ${filters.fechaInicio}` });
    if (filters.fechaFin) chips.push({ key: 'fechaFin', label: `Hasta: ${filters.fechaFin}` });
    return chips;
  }, [filters]);

  const updateFilter = (field, value) => setFilters((cur) => ({ ...cur, [field]: value }));
  const toggleStateFilter = (state) => updateFilter('estado', filters.estado === state ? 'ALL' : state);
  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setSortApplied(false);
  };

  /* â”€â”€â”€ Recharts shared axis tick style â”€â”€â”€ */
  const axisStyle = { fontSize: 11, fill: 'var(--text-muted)' };

  /* — Comparativa entre proyectos (reubicable) —
     Cuando el usuario usa el selector "Ordenar por" (sortApplied), esta sección
     se renderiza antes de las demás gráficas; en caso contrario conserva su
     posición original al final del tablero. */
  const comparisonSection = (
    <section className="analytics-panel">
      <div className="analytics-panel__header">
        <div>
          <h2>Comparativa entre proyectos</h2>
          <p>Ranking de los top 10 proyectos con el filtro activo - Avance · Eficacia · Eficiencia.</p>
        </div>
        <div className="analytics-panel__meta">
          <button type="button" className={`analytics-quick-filter analytics-quick-filter--on-time${filters.estado === 'EN_TIEMPO' ? ' is-active' : ''}`} aria-pressed={filters.estado === 'EN_TIEMPO'} onClick={() => toggleStateFilter('EN_TIEMPO')} title="Filtrar proyectos en tiempo">
            <TrendingUp size={14} /> {formatNumber(quickStateFilterCounts.enTiempo)} en tiempo
          </button>
          <button type="button" className={`analytics-quick-filter analytics-quick-filter--delayed${filters.estado === 'NO_EN_TIEMPO' ? ' is-active' : ''}`} aria-pressed={filters.estado === 'NO_EN_TIEMPO'} onClick={() => toggleStateFilter('NO_EN_TIEMPO')} title="Filtrar proyectos que no están en tiempo">
            <TrendingDown size={14} /> {formatNumber(quickStateFilterCounts.enAtraso)} en atraso
          </button>
        </div>
      </div>
      <div className="project-bars">
        {comparisonProjects.length === 0 ? (
          <div className="analytics-empty">No hay proyectos para el filtro activo.</div>
        ) : (
          <>
            <div className="project-bars__list">
              {comparisonProjectsPage.map((project, index) => {
                const isDelayed = normalizeText(project?.estado).includes('atras');
                const statusClass = isDelayed ? 'analytics-project-tag analytics-project-tag--danger' : 'analytics-project-tag analytics-project-tag--success';
                return (
                  <div key={project.proyectoId} className="project-bars__row">
                    <div className="project-bars__icon"><Building2 size={18} /></div>
                    <div className="project-bars__meta">
                      <strong>{project.nombre}</strong>
                      <span>{project.dependencia}</span>
                      <div className="project-bars__tags">
                        <span className={`analytics-project-tag ${isSinDefinir(project) ? 'analytics-project-tag--warning' : isPeti(project) ? 'analytics-project-tag--primary' : 'analytics-project-tag--soft'}`}>{isSinDefinir(project) ? 'SIN DEFINIR' : isPeti(project) ? 'PETI' : 'NO PETI'}</span>
                        <span className={statusClass}>{project.estado ?? 'Sin estado'}</span>
                      </div>
                    </div>
                    <div className="project-bars__metric">
                      <div className="project-bars__metric-head"><span>Avance</span><strong>{formatPercent(project.avance)}</strong></div>
                      <div className="project-bars__track"><span style={{ width: `${clampPercent(project.avance)}%`, background: CHART_COLORS[index % CHART_COLORS.length] }} /></div>
                    </div>
                    <div className="project-bars__metric">
                      <div className="project-bars__metric-head"><span>Eficacia</span><strong className={toneClass(project.eficacia)}>{formatPercent(project.eficacia)}</strong></div>
                      <div className="project-bars__track project-bars__track--secondary"><span style={{ width: `${clampPercent(project.eficacia)}%`, background: 'linear-gradient(90deg, var(--success), color-mix(in srgb, var(--success) 55%, var(--primary)))' }} /></div>
                    </div>
                    <div className="project-bars__metric">
                      <div className="project-bars__metric-head"><span>Eficiencia</span><strong className={toneClass(project.eficiencia)}>{formatPercent(project.eficiencia)}</strong></div>
                      <div className="project-bars__track project-bars__track--tertiary"><span style={{ width: `${clampPercent(project.eficiencia)}%`, background: 'linear-gradient(90deg, var(--warning), color-mix(in srgb, var(--warning) 55%, var(--primary)))' }} /></div>
                    </div>
                    <button type="button" className="project-bars__chevron" aria-label={`Ver ${project.nombre}`}>
                      <ChevronRight size={18} />
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="analytics-pagination">
              <span className="analytics-pagination__summary">Mostrando {Math.min((comparisonPageSafe - 1) * COMPARISON_PAGE_SIZE + 1, comparisonProjects.length)} a {Math.min(comparisonPageSafe * COMPARISON_PAGE_SIZE, comparisonProjects.length)} de {comparisonProjects.length} proyectos</span>
              <div className="analytics-pagination__controls">
                <button type="button" className="analytics-pagination__button" onClick={() => setComparisonPage((current) => Math.max(1, current - 1))} disabled={comparisonPageSafe <= 1}>‹</button>
                {Array.from({ length: comparisonTotalPages }, (_, index) => index + 1).map((page) => (
                  <button key={page} type="button" className={`analytics-pagination__button ${page === comparisonPageSafe ? 'is-active' : ''}`} onClick={() => setComparisonPage(page)}>{page}</button>
                ))}
                <button type="button" className="analytics-pagination__button" onClick={() => setComparisonPage((current) => Math.min(comparisonTotalPages, current + 1))} disabled={comparisonPageSafe >= comparisonTotalPages}>›</button>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );

  if (loading && !data) {
    return <SkeletonLoader />;
  }

  return (
    <>
    <div className="analytics-page" ref={pageRef}>
      {/* â”€â”€ Hero â”€â”€ */}
      <section className="analytics-hero">
        <div>
          <span className="analytics-kicker">Gobernanza analítica</span>
          <h1>TABLERO DE CONTROL - ANALITICA DE PORTAFOLIO</h1>
          <p>
            Tablero ejecutivo interactivo con KPIs de eficiencia y eficacia, gráficos avanzados y filtros
            que reaccionan en todos los visuales.
          </p>
        </div>
        <div className="analytics-hero__actions">
          <button className="analytics-refresh" onClick={loadAnalytics} disabled={loading}>
            <RefreshCw size={18} className={loading ? 'analytics-refresh__icon--spin' : undefined} />
            {loading ? 'Actualizando…' : 'Actualizar'}
          </button>
          <button className="analytics-refresh analytics-refresh--download" onClick={handleDownloadPdf} disabled={downloadingPdf || loading}>
            <Download size={18} className={downloadingPdf ? 'analytics-refresh__icon--spin' : undefined} />
            {downloadingPdf ? 'Generando…' : 'Descargar'}
          </button>
          <button className="analytics-refresh analytics-refresh--secondary" onClick={resetFilters}>
            <X size={18} /> Limpiar filtros
          </button>
        </div>
      </section>

      {/* â”€â”€ Error â”€â”€ */}
      {error ? (
        <div className="analytics-alert">
          <AlertTriangle size={18} /><span>{error}</span>
        </div>
      ) : null}

      {/* â”€â”€ Filters â”€â”€ */}
      <section className="analytics-panel analytics-filters">
        <div className="analytics-panel__header analytics-panel__header--filters">
          <div>
            <h2>Filtros interactivos</h2>
            <p>Slicers que cruzan todos los visuales al estilo de un tablero ejecutivo.</p>
          </div>
          <div className="analytics-panel__meta">
            <span><SlidersHorizontal size={14} /> {activeFilterChips.length} activos</span>
            <span><Search size={14} /> {formatNumber(filteredProjects.length)} / {formatNumber(projects.length)} proyectos</span>
          </div>
        </div>

        <div className="analytics-filters__grid analytics-filters__grid--extended">
          <label className="analytics-filter">
            <span><Search size={14} /> Buscar</span>
            <input type="search" value={filters.query} onChange={(e) => updateFilter('query', e.target.value)} placeholder="Nombre, código, dependencia…" />
          </label>

          <label className="analytics-filter">
            <span><Building2 size={14} /> Dependencia</span>
            <AutocompleteSelect
              value={filters.dependencia}
              onChange={(val) => updateFilter('dependencia', val)}
              options={dependencyOptions}
              placeholder="Buscar dependencia..."
              allLabel="Todas"
              allValue="ALL"
            />
          </label>

          <label className="analytics-filter">
            <span><User size={14} /> Director</span>
            <input type="search" value={filters.director} onChange={(e) => updateFilter('director', e.target.value)} placeholder="Buscar director..." />
          </label>

          <label className="analytics-filter">
            <span><Sparkles size={14} /> Clasificación</span>
            <AutocompleteSelect
              value={filters.peti}
              onChange={(val) => updateFilter('peti', val)}
              options={[
                { value: 'PETI', label: 'Solo PETI' },
                { value: 'NO_PETI', label: 'Solo NO PETI' },
                { value: 'SIN_DEFINIR', label: 'Sin definir' },
              ]}
              placeholder="Filtrar por PETI..."
              allLabel="PETI y NO PETI"
              allValue="ALL"
            />
          </label>

          <label className="analytics-filter">
            <span><Activity size={14} /> Estado</span>
            <AutocompleteSelect
              value={filters.estado}
              onChange={(val) => updateFilter('estado', val)}
              options={statusOptions}
              placeholder="Buscar estado..."
              allLabel="Todos"
              allValue="ALL"
            />
          </label>

          <label className="analytics-filter">
            <span><Calendar size={14} /> Fecha inicio desde</span>
            <input type="date" value={filters.fechaInicio} onChange={(e) => updateFilter('fechaInicio', e.target.value)} />
          </label>

          <label className="analytics-filter">
            <span><Calendar size={14} /> Fecha fin hasta</span>
            <input type="date" value={filters.fechaFin} onChange={(e) => updateFilter('fechaFin', e.target.value)} />
          </label>

          <label className="analytics-filter">
            <span><SlidersHorizontal size={14} /> Ordenar por</span>
            <AutocompleteSelect
              value={filters.sortBy}
              onChange={(val) => {
                updateFilter('sortBy', val);
                // Al usar el ordenamiento, "Comparativa entre proyectos" pasa a la primera posición.
                setSortApplied(true);
              }}
              options={SORT_OPTIONS}
              placeholder="Seleccionar orden..."
              sortAlphabetically={false}
            />
          </label>

          <div className="analytics-filter analytics-filter--summary">
            <span><Sparkles size={14} /> Resumen</span>
            <strong>{formatNumber(summary.total)} proyectos</strong>
            <small>{formatNumber(summary.petiProjects)} PETI · {formatNumber(summary.noPetiProjects)} NO PETI{summary.sinDefinirProjects > 0 ? ` · ${formatNumber(summary.sinDefinirProjects)} SIN DEFINIR` : ''}</small>
          </div>
        </div>

        {activeFilterChips.length > 0 ? (
          <div className="analytics-active-filters">
            {activeFilterChips.map((chip) => (
              <button key={chip.key} type="button" className="analytics-chip"
                onClick={() => {
                  if (chip.key === 'query') updateFilter('query', '');
                  if (chip.key === 'director') updateFilter('director', '');
                  if (chip.key === 'dependencia') updateFilter('dependencia', 'ALL');
                  if (chip.key === 'peti') updateFilter('peti', 'ALL');
                  if (chip.key === 'estado') updateFilter('estado', 'ALL');
                  if (chip.key === 'fechaInicio') updateFilter('fechaInicio', '');
                  if (chip.key === 'fechaFin') updateFilter('fechaFin', '');
                }}>
                {chip.label}<X size={13} />
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {/* â”€â”€ KPI Cards â”€â”€ */}
      <section className="analytics-kpis">
        <article className={`analytics-kpi-card analytics-kpi-card--accent ${toneClass(summary.saludPortafolio)}`} style={{ '--kpi-color': summary.saludPortafolio >= 80 ? '#10b981' : summary.saludPortafolio >= 50 ? '#f59e0b' : '#ef4444' }}>
          <span><Target size={14} /> Proyectos</span>
          <strong>{formatNumber(summary.total)}</strong>
          <small>{formatNumber(summary.enTiempo)} en tiempo · {formatNumber(summary.enAtraso)} en atraso</small>
          <div className="kpi-progress" style={{ '--kpi-val': `${clampPercent(summary.saludPortafolio)}%`, '--kpi-color': summary.saludPortafolio >= 80 ? '#10b981' : summary.saludPortafolio >= 50 ? '#f59e0b' : '#ef4444' }} />
        </article>
        <article className={`analytics-kpi-card ${toneClass(summary.petiPorcentaje)}`} style={{ '--kpi-color': summary.petiPorcentaje >= 80 ? '#10b981' : summary.petiPorcentaje >= 50 ? '#f59e0b' : '#ef4444' }}>
          <span><Sparkles size={14} /> PETI / No PETI</span>
          <strong>{formatNumber(summary.petiProjects)} <small className="kpi-slash">/ {formatNumber(summary.noPetiProjects)}</small></strong>
          <small>Estratégicos vs operativos{summary.sinDefinirProjects > 0 ? ` · ${formatNumber(summary.sinDefinirProjects)} sin definir` : ''}</small>
          <div className="kpi-progress" style={{ '--kpi-val': `${clampPercent(summary.petiPorcentaje)}%`, '--kpi-color': summary.petiPorcentaje >= 80 ? '#10b981' : summary.petiPorcentaje >= 50 ? '#f59e0b' : '#ef4444' }} />
        </article>
        <article className={`analytics-kpi-card ${toneClass(summary.avancePromedio)}`} style={{ '--kpi-color': summary.avancePromedio >= 80 ? '#10b981' : summary.avancePromedio >= 50 ? '#f59e0b' : '#ef4444' }}>
          <span><BarChart3 size={14} /> Avance promedio</span>
          <strong>{formatPercent(summary.avancePromedio)}</strong>
          <small>Progreso físico del portafolio</small>
          <div className="kpi-progress" style={{ '--kpi-val': `${clampPercent(summary.avancePromedio)}%`, '--kpi-color': summary.avancePromedio >= 80 ? '#10b981' : summary.avancePromedio >= 50 ? '#f59e0b' : '#ef4444' }} />
        </article>
        <article className={`analytics-kpi-card ${toneClass(summary.eficaciaPromedio)}`} style={{ '--kpi-color': summary.eficaciaPromedio >= 80 ? '#10b981' : summary.eficaciaPromedio >= 50 ? '#f59e0b' : '#ef4444' }}>
          <span><Target size={14} /> Eficacia promedio</span>
          <strong className={toneClass(summary.eficaciaPromedio)}>{formatPercent(summary.eficaciaPromedio)}</strong>
          <small>Programado vs ejecutado</small>
          <div className="kpi-progress" style={{ '--kpi-val': `${clampPercent(summary.eficaciaPromedio)}%`, '--kpi-color': summary.eficaciaPromedio >= 80 ? '#10b981' : summary.eficaciaPromedio >= 50 ? '#f59e0b' : '#ef4444' }} />
        </article>
        <article className={`analytics-kpi-card ${toneClass(summary.eficienciaPromedio)}`} style={{ '--kpi-color': summary.eficienciaPromedio >= 80 ? '#10b981' : summary.eficienciaPromedio >= 50 ? '#f59e0b' : '#ef4444' }}>
          <span><Zap size={14} /> Eficiencia promedio</span>
          <strong className={toneClass(summary.eficienciaPromedio)}>{formatPercent(summary.eficienciaPromedio)}</strong>
          <small>Entregas a tiempo / total entregas</small>
          <div className="kpi-progress" style={{ '--kpi-val': `${clampPercent(summary.eficienciaPromedio)}%`, '--kpi-color': summary.eficienciaPromedio >= 80 ? '#10b981' : summary.eficienciaPromedio >= 50 ? '#f59e0b' : '#ef4444' }} />
        </article>
        <article className={`analytics-kpi-card ${toneClass(summary.furagPromedio)}`} style={{ '--kpi-color': summary.furagPromedio >= 80 ? '#10b981' : summary.furagPromedio >= 50 ? '#f59e0b' : '#ef4444' }}>
          <span><TrendingUp size={14} /> Cobertura FURAG</span>
          <strong>{formatPercent(summary.furagPromedio)}</strong>
          <small>{formatNumber(summary.furagProyectosEvaluados)} proyectos con preguntas obligatorias</small>
          <div className="kpi-progress" style={{ '--kpi-val': `${clampPercent(summary.furagPromedio)}%`, '--kpi-color': summary.furagPromedio >= 80 ? '#10b981' : summary.furagPromedio >= 50 ? '#f59e0b' : '#ef4444' }} />
        </article>
        <article className={`analytics-kpi-card ${toneClass(summary.mitigacionPromedio)}`} style={{ '--kpi-color': summary.mitigacionPromedio >= 80 ? '#10b981' : summary.mitigacionPromedio >= 50 ? '#f59e0b' : '#ef4444' }}>
          <span><ShieldCheck size={14} /> Mitigación riesgos</span>
          <strong>{formatPercent(summary.mitigacionPromedio)}</strong>
          <small>{formatNumber(summary.riesgosTratados)} tratados de {formatNumber(summary.riesgosTotal)} en el filtro</small>
          <div className="kpi-progress" style={{ '--kpi-val': `${clampPercent(summary.mitigacionPromedio)}%`, '--kpi-color': summary.mitigacionPromedio >= 80 ? '#10b981' : summary.mitigacionPromedio >= 50 ? '#f59e0b' : '#ef4444' }} />
        </article>
        <article className={`analytics-kpi-card analytics-kpi-card--health ${toneClass(summary.saludPortafolio)}`} style={{ '--kpi-color': summary.saludPortafolio >= 80 ? '#10b981' : summary.saludPortafolio >= 50 ? '#f59e0b' : '#ef4444' }}>
          <span><Activity size={14} /> Salud portafolio</span>
          <strong className={toneClass(summary.saludPortafolio)}>{formatPercent(summary.saludPortafolio)}</strong>
          <small>{formatNumber(summary.enTiempo)} proyectos en tiempo</small>
          <div className="kpi-progress" style={{ '--kpi-val': `${clampPercent(summary.saludPortafolio)}%`, '--kpi-color': summary.saludPortafolio >= 80 ? '#10b981' : summary.saludPortafolio >= 50 ? '#f59e0b' : '#ef4444' }} />
        </article>
      </section>

      {/* Cuando se usa el selector "Ordenar por", la comparativa pasa a ser la primera gráfica */}
      {sortApplied ? comparisonSection : null}

      {/* — Document Metrics — */}
      <section className="analytics-panel">
        <div className="analytics-panel__header">
          <div>
            <h2>Estado Documental del Portafolio</h2>
            <p>Carga y verificación de los documentos iniciales requeridos por proyecto.</p>
          </div>
          <div className="analytics-panel__meta">
            <span><FileText size={14} /> {formatNumber(summary.total)} proyectos</span>
            <span><CheckCircle2 size={14} /> {formatNumber(summary.docsVerificados)} verificados</span>
          </div>
        </div>

        <div className="doc-topbar">
          <div className="doc-topbar__stat">
            <span className="doc-topbar__stat-icon doc-topbar__stat-icon--ok"><CheckCircle2 size={16} /></span>
            <div className="doc-topbar__stat-text">
              <strong>{formatNumber(summary.docsCargados)}</strong>
              <span>Documentos cargados</span>
            </div>
          </div>
          <div className="doc-topbar__divider" />
          <div className="doc-topbar__stat">
            <span className="doc-topbar__stat-icon doc-topbar__stat-icon--danger"><XCircle size={16} /></span>
            <div className="doc-topbar__stat-text">
              <strong>{formatNumber(summary.docsPendientes)}</strong>
              <span>Incompletos</span>
            </div>
          </div>
          <div className="doc-topbar__divider" />
          <div className="doc-topbar__stat">
            <span className="doc-topbar__stat-icon doc-topbar__stat-icon--warn"><Clock size={16} /></span>
            <div className="doc-topbar__stat-text">
              <strong>{formatPercent(summary.cumplimientoDocumental)}</strong>
              <span>Cumplimiento documental</span>
            </div>
          </div>
          <div className="doc-topbar__divider" />
          <div className="doc-topbar__stat">
            <span className="doc-topbar__stat-icon doc-topbar__stat-icon--ok"><ShieldCheck size={16} /></span>
            <div className="doc-topbar__stat-text">
              <strong>{formatNumber(summary.docsVerificados)}</strong>
              <span>Verificados por director</span>
            </div>
          </div>
        </div>

        <div className="doc-metrics-grid">
          <div className="doc-metric-card" style={{ '--doc-accent': 'var(--primary)' }}>
            <div className="doc-metric-card__top">
              <span className="doc-metric-card__icon doc-metric-card__icon--viability"><FileText size={18} /></span>
              <div className="doc-metric-card__numbers">
                <strong>{formatNumber(summary.conViabilidad)}</strong>
                <small>de {formatNumber(summary.total)}</small>
              </div>
            </div>
            <div className="doc-metric-card__label">Viabilidad</div>
            <div className="doc-metric-card__bar">
              <div className="doc-metric-card__bar-fill" style={{ width: `${summary.total > 0 ? (summary.conViabilidad / summary.total * 100) : 0}%` }} />
            </div>
            <div className="doc-metric-card__percentage">
              <span>{formatPercent(summary.total > 0 ? (summary.conViabilidad / summary.total * 100) : 0)}</span>
              <strong>{summary.total - summary.conViabilidad} pendientes</strong>
            </div>
          </div>

          <div className="doc-metric-card" style={{ '--doc-accent': '#f59e0b' }}>
            <div className="doc-metric-card__top">
              <span className="doc-metric-card__icon doc-metric-card__icon--schedule"><Clock size={18} /></span>
              <div className="doc-metric-card__numbers">
                <strong>{formatNumber(summary.conCronograma)}</strong>
                <small>de {formatNumber(summary.total)}</small>
              </div>
            </div>
            <div className="doc-metric-card__label">Cronograma</div>
            <div className="doc-metric-card__bar">
              <div className="doc-metric-card__bar-fill" style={{ width: `${summary.total > 0 ? (summary.conCronograma / summary.total * 100) : 0}%` }} />
            </div>
            <div className="doc-metric-card__percentage">
              <span>{formatPercent(summary.total > 0 ? (summary.conCronograma / summary.total * 100) : 0)}</span>
              <strong>{summary.total - summary.conCronograma} pendientes</strong>
            </div>
          </div>

          <div className="doc-metric-card" style={{ '--doc-accent': '#10b981' }}>
            <div className="doc-metric-card__top">
              <span className="doc-metric-card__icon doc-metric-card__icon--constitution"><CheckCircle2 size={18} /></span>
              <div className="doc-metric-card__numbers">
                <strong>{formatNumber(summary.conActa)}</strong>
                <small>de {formatNumber(summary.total)}</small>
              </div>
            </div>
            <div className="doc-metric-card__label">Acta Constitución</div>
            <div className="doc-metric-card__bar">
              <div className="doc-metric-card__bar-fill" style={{ width: `${summary.total > 0 ? (summary.conActa / summary.total * 100) : 0}%` }} />
            </div>
            <div className="doc-metric-card__percentage">
              <span>{formatPercent(summary.total > 0 ? (summary.conActa / summary.total * 100) : 0)}</span>
              <strong>{summary.total - summary.conActa} pendientes</strong>
            </div>
          </div>

          <div className="doc-metric-card" style={{ '--doc-accent': '#8b5cf6' }}>
            <div className="doc-metric-card__top">
              <span className="doc-metric-card__icon doc-metric-card__icon--comms"><FileText size={18} /></span>
              <div className="doc-metric-card__numbers">
                <strong>{formatNumber(summary.conPlanComunicaciones)}</strong>
                <small>de {formatNumber(summary.total)}</small>
              </div>
            </div>
            <div className="doc-metric-card__label">Plan Comunicaciones</div>
            <div className="doc-metric-card__bar">
              <div className="doc-metric-card__bar-fill" style={{ width: `${summary.total > 0 ? (summary.conPlanComunicaciones / summary.total * 100) : 0}%` }} />
            </div>
            <div className="doc-metric-card__percentage">
              <span>{formatPercent(summary.total > 0 ? (summary.conPlanComunicaciones / summary.total * 100) : 0)}</span>
              <strong>{summary.total - summary.conPlanComunicaciones} pendientes</strong>
            </div>
          </div>
        </div>
      </section>

      {/* — Document Metrics by Gestor — */}
      {filteredProjects.length > 0 && (() => {
        const gestorMap = {};
        filteredProjects.forEach((p) => {
          const g = p.registradoInicialPor || 'Sin gestor';
          if (!gestorMap[g]) gestorMap[g] = { total: 0, docsCargados: 0, viabilidad: 0, cronograma: 0, acta: 0, plan: 0 };
          gestorMap[g].total++;
          if (p.documentosCargados) gestorMap[g].docsCargados++;
          if (p.viabilidadEstado === 'CARGADA' || p.viabilidadEstado === 'APROBADA') gestorMap[g].viabilidad++;
          if (p.tieneCronograma) gestorMap[g].cronograma++;
          if (p.tieneActaConstitucion) gestorMap[g].acta++;
          if (p.tienePlanComunicaciones) gestorMap[g].plan++;
        });

        const gestores = Object.entries(gestorMap)
          .map(([name, m]) => ({
            name,
            ...m,
            cumplimiento: m.total > 0 ? m.docsCargados / m.total : 0,
            viabPct: m.total > 0 ? m.viabilidad / m.total : 0,
            cronPct: m.total > 0 ? m.cronograma / m.total : 0,
            actaPct: m.total > 0 ? m.acta / m.total : 0,
            planPct: m.total > 0 ? m.plan / m.total : 0,
          }))
          .sort((a, b) => b.total - a.total);

        return (
          <section className="analytics-panel">
            <div className="analytics-panel__header">
              <div>
                <h2>Métricas por Gestor</h2>
                <p>Documentación cargada y verificada por cada gestor del portafolio.</p>
              </div>
              <div className="analytics-panel__meta">
                <span><User size={14} /> {gestores.length} gestores</span>
              </div>
            </div>
            <div className="doc-gestor-grid">
              {gestores.map((g) => (
                <div key={g.name} className="doc-gestor-card">
                  <div className="doc-gestor-card__header">
                    <div className="doc-gestor-card__avatar">
                      <User size={18} />
                    </div>
                    <div className="doc-gestor-card__title">
                      <strong>{g.name}</strong>
                      <span>{g.total} proyecto{g.total !== 1 ? 's' : ''}</span>
                    </div>
                    <div className="doc-gestor-card__badge">
                      {formatPercent(g.cumplimiento * 100)}
                    </div>
                  </div>

                  <div className="doc-gestor-card__bar-wrapper">
                    <div className="doc-gestor-card__bar">
                      <div className="doc-gestor-card__bar-fill" style={{ width: `${g.cumplimiento * 100}%` }} />
                    </div>
                  </div>

                  <div className="doc-gestor-card__docs">
                    <div className="doc-gestor-card__doc-item">
                      <FileText size={12} />
                      <span>Viabilidad</span>
                      <strong>{g.viabilidad}/{g.total}</strong>
                      <div className="doc-gestor-card__mini-bar">
                        <div className="doc-gestor-card__mini-fill doc-gestor-card__mini-fill--viab" style={{ width: `${g.viabPct * 100}%` }} />
                      </div>
                    </div>
                    <div className="doc-gestor-card__doc-item">
                      <Clock size={12} />
                      <span>Cronograma</span>
                      <strong>{g.cronograma}/{g.total}</strong>
                      <div className="doc-gestor-card__mini-bar">
                        <div className="doc-gestor-card__mini-fill doc-gestor-card__mini-fill--cron" style={{ width: `${g.cronPct * 100}%` }} />
                      </div>
                    </div>
                    <div className="doc-gestor-card__doc-item">
                      <CheckCircle2 size={12} />
                      <span>Acta</span>
                      <strong>{g.acta}/{g.total}</strong>
                      <div className="doc-gestor-card__mini-bar">
                        <div className="doc-gestor-card__mini-fill doc-gestor-card__mini-fill--acta" style={{ width: `${g.actaPct * 100}%` }} />
                      </div>
                    </div>
                    <div className="doc-gestor-card__doc-item">
                      <FileText size={12} />
                      <span>Plan Com.</span>
                      <strong>{g.plan}/{g.total}</strong>
                      <div className="doc-gestor-card__mini-bar">
                        <div className="doc-gestor-card__mini-fill doc-gestor-card__mini-fill--plan" style={{ width: `${g.planPct * 100}%` }} />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })()}

      {/* — Projects With Missing Documents (flags per project) — */}
      {summary.docsPendientes > 0 && (() => {
        const missingDocs = filteredProjects.filter((p) => summary.isMissingAnyDoc(p));
        const sorted = [...missingDocs].sort((a, b) => (a?.nombre || '').localeCompare(b?.nombre || '', 'es'));

        const uniqueGestores = [...new Set(sorted.map((p) => p.registradoInicialPor).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

        const isMissingViab = (p) => !(p.viabilidadEstado === 'CARGADA' || p.viabilidadEstado === 'APROBADA');
        const isMissingCron = (p) => !p.tieneCronograma;
        const isMissingActa = (p) => !p.tieneActaConstitucion;
        const isMissingPlan  = (p) => !p.tienePlanComunicaciones;

        const countMissing = (pred) => missingDocs.filter(pred).length;

        const filtered = sorted
          .filter((p) => docFilter === 'all'
            || (docFilter === 'viabilidad' && isMissingViab(p))
            || (docFilter === 'cronograma' && isMissingCron(p))
            || (docFilter === 'acta' && isMissingActa(p))
            || (docFilter === 'plan' && isMissingPlan(p)))
          .filter((p) => docGestor === 'all' || p.registradoInicialPor === docGestor);

        const totalPages = Math.ceil(filtered.length / DOCS_PER_PAGE);
        const paged = filtered.slice((docPage - 1) * DOCS_PER_PAGE, docPage * DOCS_PER_PAGE);

        const filterChips = [
          { key: 'all',        label: 'Todos',              count: missingDocs.length },
          { key: 'viabilidad', label: 'Sin Viabilidad',     count: countMissing(isMissingViab) },
          { key: 'cronograma', label: 'Sin Cronograma',     count: countMissing(isMissingCron) },
          { key: 'acta',       label: 'Sin Acta',           count: countMissing(isMissingActa) },
          { key: 'plan',       label: 'Sin Plan Com.',      count: countMissing(isMissingPlan) },
        ];

        const gestorCounts = missingDocs.reduce((acc, p) => {
          const g = p.registradoInicialPor || 'Sin gestor';
          acc[g] = (acc[g] || 0) + 1;
          return acc;
        }, {});

        return (
          <section className="analytics-panel">
            <div className="analytics-panel__header">
              <div>
                <h2>Estado Documental por Proyecto</h2>
                <p>Flags de carga por documento inicial (viabilidad, cronograma, acta y plan de comunicaciones).</p>
              </div>
              <div className="analytics-panel__meta">
                <span style={{ color: 'var(--danger)' }}><XCircle size={14} /> {formatNumber(summary.docsPendientes)} incompletos</span>
              </div>
            </div>

            <div className="doc-filter-bar">
              {filterChips.map((chip) => (
                <button
                  key={chip.key}
                  className={`doc-filter-chip ${docFilter === chip.key ? 'doc-filter-chip--active' : ''}`}
                  onClick={() => { setDocFilter(chip.key); setDocPage(1); }}
                >
                  <span>{chip.label}</span>
                  <span className="doc-filter-chip__count">{chip.count}</span>
                </button>
              ))}
              {uniqueGestores.length > 0 && (
                <div className="doc-gestor-filter">
                  <User size={13} className="doc-gestor-filter__icon" />
                  <select
                    className="doc-gestor-select"
                    value={docGestor}
                    onChange={(e) => { setDocGestor(e.target.value); setDocPage(1); }}
                  >
                    <option value="all">Todos los gestores</option>
                    {uniqueGestores.map((g) => (
                      <option key={g} value={g}>{g} ({gestorCounts[g] || 0})</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {filtered.length === 0 ? (
              <div className="analytics-empty">
                {docFilter === 'all' && docGestor === 'all'
                  ? 'Todos los proyectos filtrados tienen los 4 documentos iniciales cargados.'
                  : `No hay proyectos que coincidan con los filtros seleccionados.`}
              </div>
            ) : (
              <>
                <div className="doc-pending-list">
                  {paged.map((project) => (
                    <div key={project.proyectoId} className="doc-pending-row">
                      <div className="doc-pending-row__icon">
                        <Building2 size={16} />
                      </div>
                      <div className="doc-pending-row__info">
                        <strong>{project.nombre}</strong>
                        <span>{project.dependencia}</span>
                      </div>
                      <div className="doc-pending-row__docs">
                        <span className={`doc-chip ${project.viabilidadEstado === 'CARGADA' || project.viabilidadEstado === 'APROBADA' ? 'doc-chip--ok' : 'doc-chip--missing'}`}>
                          {project.viabilidadEstado === 'CARGADA' || project.viabilidadEstado === 'APROBADA' ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                          Viabilidad
                        </span>
                        <span className={`doc-chip ${project.tieneCronograma ? 'doc-chip--ok' : 'doc-chip--missing'}`}>
                          {project.tieneCronograma ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                          Cronograma
                        </span>
                        <span className={`doc-chip ${project.tieneActaConstitucion ? 'doc-chip--ok' : 'doc-chip--missing'}`}>
                          {project.tieneActaConstitucion ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                          Acta
                        </span>
                        <span className={`doc-chip ${project.tienePlanComunicaciones ? 'doc-chip--ok' : 'doc-chip--missing'}`}>
                          {project.tienePlanComunicaciones ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
                          Plan Com.
                        </span>
                      </div>
                      <div className="doc-pending-row__gestor">
                        {project.registradoInicialPor && (
                          <span className="doc-pending-row__tag">
                            <User size={11} />
                            {project.registradoInicialPor}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {totalPages > 1 && (
                  <div className="doc-pagination">
                    <button
                      className="doc-pagination__btn"
                      disabled={docPage <= 1}
                      onClick={() => setDocPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronRight size={14} style={{ transform: 'rotate(180deg)' }} />
                      Anterior
                    </button>
                    <div className="doc-pagination__pages">
                      {Array.from({ length: totalPages }, (_, i) => i + 1)
                        .filter((p) => p === 1 || p === totalPages || Math.abs(p - docPage) <= 2)
                        .reduce((acc, p, idx, arr) => {
                          if (idx > 0 && p - arr[idx - 1] > 1) acc.push('...');
                          acc.push(p);
                          return acc;
                        }, [])
                        .map((p, idx) =>
                          p === '...' ? (
                            <span key={`ellipsis-${idx}`} className="doc-pagination__ellipsis">…</span>
                          ) : (
                            <button
                              key={p}
                              className={`doc-pagination__page ${docPage === p ? 'doc-pagination__page--active' : ''}`}
                              onClick={() => setDocPage(p)}
                            >
                              {p}
                            </button>
                          )
                        )}
                    </div>
                    <button
                      className="doc-pagination__btn"
                      disabled={docPage >= totalPages}
                      onClick={() => setDocPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Siguiente
                      <ChevronRight size={14} />
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        );
      })()}

      <>
        <div className="analytics-charts-grid">
          <section className="analytics-panel analytics-panel--chart analytics-panel--wide">
            <div className="analytics-panel__header">
              <div>
                <h2>Desempeño por proyecto</h2>
                <p>Eficiencia, eficacia y avance físico de cada proyecto. Semáforo: óptimo ≥ 80%, en riesgo ≥ 50%, crítico &lt; 50%.</p>
              </div>
              <div className="analytics-panel__meta">
                <span><Zap size={14} /> {formatNumber(performanceRows.length)} proyectos</span>
              </div>
            </div>
            {performanceRows.length === 0 ? (
              <div className="analytics-empty">No hay datos disponibles para los filtros actuales.</div>
            ) : (
              <div className="perf-table">
                <div className="perf-table__head">
                  <span className="perf-table__col--name">Proyecto</span>
                  {PERF_METRICS.map((metric) => (
                    <span key={metric.key} className="perf-table__col">
                      <i className="perf-table__dot" style={{ background: metric.color }} />
                      {metric.label}
                    </span>
                  ))}
                </div>
                {performanceRows.map((row) => (
                  <div className="perf-row" key={row.id}>
                    <div className="perf-row__name">
                      <strong title={row.fullName}>{row.fullName}</strong>
                      {row.dependencia && <small>{row.dependencia}</small>}
                      <span className={`perf-chip perf-chip--${row.cuadrante.tone}`}>{row.cuadrante.label}</span>
                    </div>
                    {PERF_METRICS.map((metric) => {
                      const value = clampPercent(row[metric.key]);
                      return (
                        <div key={metric.key} className="perf-metric">
                          <div className="perf-metric__top">
                            <span className="perf-metric__value">{formatPercent(value)}</span>
                            <span className={`perf-metric__tag perf-metric__tag--${value >= 80 ? 'success' : value >= 50 ? 'warning' : 'danger'}`}>
                              {value >= 80 ? 'Óptimo' : value >= 50 ? 'En riesgo' : 'Crítico'}
                            </span>
                          </div>
                          <div className="perf-metric__track">
                            <span className="perf-metric__fill" style={{ width: `${value}%`, background: metric.color }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="analytics-panel analytics-panel--chart">
            <div className="analytics-panel__header">
              <div>
                <h2>Distribución de Estados</h2>
                <p>Composición del portafolio por estado actual.</p>
              </div>
            </div>
            {donutData.length === 0 ? (
              <div className="analytics-empty">No hay estados registrados.</div>
            ) : (
              <div className="chart-container">
                <ResponsiveContainer width="100%" height={280}>
                  <PieChart>
                    <Pie data={donutData} cx="50%" cy="50%" innerRadius={70} outerRadius={115} paddingAngle={3} dataKey="value" labelLine={false} label={renderCustomLabel}>
                      {donutData.map((entry) => (
                        <Cell key={entry.key} fill={PORTFOLIO_STATE_COLORS[entry.key]} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip content={<DonutTooltipContent />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="chart-donut-legend">
                  {donutData.map((entry) => (
                    <div key={entry.name} className="chart-donut-legend__item">
                      <span className="chart-donut-legend__dot" style={{ background: PORTFOLIO_STATE_COLORS[entry.key] }} />
                      <span className="chart-donut-legend__name">{entry.name}</span>
                      <strong>{entry.value} · {formatPercent(entry.percentage)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="analytics-panel analytics-panel--chart">
            <div className="analytics-panel__header">
              <div>
                <h2>Rendimiento por Dependencia</h2>
                <p>Avance, Eficacia y Eficiencia promedio por área organizacional.</p>
              </div>
              <div className="analytics-panel__meta">
                <span><Building2 size={14} /> Top {barByDependencyData.length} dependencias</span>
              </div>
            </div>
            {barByDependencyData.length === 0 ? (
              <div className="analytics-empty">Sin dependencias para el filtro activo.</div>
            ) : (
              <div className="chart-container">
                <ResponsiveContainer width="100%" height={340}>
                  <BarChart data={barByDependencyData} margin={{ top: 10, right: 10, left: 0, bottom: 80 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" vertical={false} />
                    <XAxis dataKey="name" tick={{ ...axisStyle, fontSize: 10 }} angle={-35} textAnchor="end" interval={0} height={72} />
                    <YAxis unit="%" domain={[0, 100]} tick={axisStyle} />
                    <Tooltip content={<BarTooltipContent />} cursor={{ fill: 'var(--border-color)', opacity: 0.3 }} />
                    <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: '12px', paddingBottom: '8px' }} />
                    <Bar dataKey="Avance" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={20} />
                    <Bar dataKey="Eficacia" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={20} />
                    <Bar dataKey="Eficiencia" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>

        <div className="analytics-charts-grid">
          <section className="analytics-panel analytics-panel--chart analytics-panel--wide">
            <div className="analytics-panel__header">
              <div>
                <h2>Radiografía del Portafolio</h2>
                <p>Equilibrio de los 5 indicadores clave del portafolio filtrado.</p>
              </div>
            </div>
            {radarData.length === 0 ? (
              <div className="analytics-empty">Sin datos para el filtro activo.</div>
            ) : (
              <div className="chart-container chart-container--centered">
                <ResponsiveContainer width="100%" height={320}>
                  <RadarChart data={radarData} margin={{ top: 20, right: 30, bottom: 20, left: 30 }}>
                    <PolarGrid stroke="var(--border-color)" />
                    <PolarAngleAxis dataKey="metric" tick={{ ...axisStyle, fontSize: 12, fontWeight: 700 }} />
                    <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ ...axisStyle, fontSize: 9 }} tickCount={5} />
                    <Radar name="Portafolio" dataKey="Portafolio" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.25} strokeWidth={2} dot={{ r: 4, fill: '#3b82f6' }} />
                    <Tooltip formatter={(v) => formatPercent(v)} />
                    <Legend />
                  </RadarChart>
                </ResponsiveContainer>
                <div className="radar-kpi-row">
                  {radarData.map((r) => (
                    <div key={r.metric} className="radar-kpi">
                      <span>{r.metric}</span>
                      <strong className={toneClass(r.Portafolio)}>{formatPercent(r.Portafolio)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {sortApplied ? null : comparisonSection}
      </>
      </div>
      {loading || downloadingPdf ? (
        <div className="analytics-loading-overlay" role="status" aria-live="polite">
          <div className="analytics-loading-overlay__box">
            <RefreshCw size={30} className="analytics-loading-overlay__spinner" />
            <p>{downloadingPdf ? 'Generando la descarga del tablero…' : 'Actualizando datos del portafolio…'}</p>
          </div>
        </div>
      ) : null}
    </>
  );
};

export default AnalyticsPage;
