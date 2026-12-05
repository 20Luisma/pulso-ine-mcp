const ccaaSelect = document.getElementById('ccaa-select');
const provinciaSelect = document.getElementById('provincia-select');
const municipioSelect = document.getElementById('municipio-select');
const form = document.getElementById('territorio-form');
const printBtn = document.getElementById('imprimir-btn');
const connectionBadge = document.getElementById('connection-badge');
const avisoBanner = document.getElementById('aviso-banner');
const errorBanner = document.getElementById('error-banner');
const fichaSection = document.getElementById('ficha-section');
const inspectorSection = document.getElementById('inspector-section');

let territorios = [];

function clearElement(el) {
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

function populateSelect(selectEl, items, getLabel, getValue) {
  clearElement(selectEl);
  for (const item of items) {
    const option = document.createElement('option');
    option.value = getValue(item);
    option.textContent = getLabel(item);
    selectEl.appendChild(option);
  }
}

function showError(message) {
  errorBanner.textContent = message;
  errorBanner.hidden = false;
}

function hideError() {
  errorBanner.textContent = '';
  errorBanner.hidden = true;
}

function updateProvincias() {
  const ccaa = ccaaSelect.value;
  const provincias = Array.from(
    new Set(territorios.filter((t) => t.comunidadAutonoma === ccaa).map((t) => t.provincia)),
  ).sort((a, b) => a.localeCompare(b, 'es'));

  populateSelect(provinciaSelect, provincias, (p) => p, (p) => p);
  updateMunicipios();
}

function updateMunicipios() {
  const ccaa = ccaaSelect.value;
  const provincia = provinciaSelect.value;
  const municipios = territorios
    .filter((t) => t.comunidadAutonoma === ccaa && t.provincia === provincia)
    .sort((a, b) => a.municipio.localeCompare(b.municipio, 'es'));

  populateSelect(
    municipioSelect,
    municipios,
    (m) => `${m.municipio} (${m.codigoIne})`,
    (m) => m.codigoIne,
  );
}

function createIndicatorCard(indicador) {
  const article = document.createElement('article');
  article.className = 'indicator-card';

  const top = document.createElement('div');
  const title = document.createElement('h4');
  title.className = 'indicator-title';
  title.textContent = indicador.titulo;
  top.appendChild(title);

  const valueRow = document.createElement('div');
  valueRow.className = 'indicator-value-row';

  const valueEl = document.createElement('span');
  valueEl.className = 'indicator-value';
  valueEl.textContent = indicador.valorFormateado;
  valueRow.appendChild(valueEl);

  if (typeof indicador.variacionAnualPct === 'number') {
    const deltaEl = document.createElement('span');
    const isPositive = indicador.variacionAnualPct >= 0;
    deltaEl.className = `indicator-delta ${isPositive ? 'delta-positive' : 'delta-negative'}`;
    const sign = isPositive ? '+' : '';
    deltaEl.textContent = `${sign}${indicador.variacionAnualPct.toFixed(1).replace('.', ',')} % anual`;
    valueRow.appendChild(deltaEl);
  }

  const periodEl = document.createElement('p');
  periodEl.className = 'indicator-period';
  periodEl.textContent = `${indicador.periodo} · ${indicador.unidad}`;

  top.appendChild(valueRow);
  top.appendChild(periodEl);
  article.appendChild(top);

  const sourceEl = document.createElement('div');
  sourceEl.className = 'indicator-source';
  const codeText = document.createTextNode(
    `Fuente: INE · ${indicador.fuente.operationCode} (Tabla ${indicador.fuente.tableId}) · `,
  );
  const link = document.createElement('a');
  link.href = indicador.fuente.url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Verificar en INEbase';
  sourceEl.appendChild(codeText);
  sourceEl.appendChild(link);
  article.appendChild(sourceEl);

  return article;
}

function renderDossier(dossier) {
  document.getElementById('titulo-ficha').textContent = dossier.territorio.municipio;
  document.getElementById('ficha-meta').textContent =
    `${dossier.territorio.provincia} · ${dossier.territorio.comunidadAutonoma} · Generado: ${new Date(dossier.generatedAt).toLocaleString('es-ES')}`;
  document.getElementById('ficha-codigo').textContent = dossier.territorio.codigoIne;
  document.getElementById('ficha-resumen').textContent = dossier.resumenEjecutivo;

  if (dossier.aviso) {
    avisoBanner.textContent = dossier.aviso;
    avisoBanner.hidden = false;
  } else {
    avisoBanner.hidden = true;
  }

  const municipioContainer = document.getElementById('indicadores-municipio');
  const mercadoContainer = document.getElementById('indicadores-mercado');
  clearElement(municipioContainer);
  clearElement(mercadoContainer);

  for (const ind of dossier.indicadores) {
    const card = createIndicatorCard(ind);
    if (ind.ambito === 'municipio') {
      municipioContainer.appendChild(card);
    } else {
      mercadoContainer.appendChild(card);
    }
  }

  const tbody = document.getElementById('inspector-tbody');
  clearElement(tbody);
  for (const trace of dossier.trazasMcp) {
    const tr = document.createElement('tr');

    const tdStep = document.createElement('td');
    tdStep.textContent = String(trace.step);

    const tdTool = document.createElement('td');
    const codeTool = document.createElement('code');
    codeTool.textContent = trace.tool;
    tdTool.appendChild(codeTool);

    const tdArgs = document.createElement('td');
    const codeArgs = document.createElement('code');
    codeArgs.textContent = trace.argsSummary;
    tdArgs.appendChild(codeArgs);

    const tdMs = document.createElement('td');
    tdMs.textContent = `${trace.durationMs} ms`;

    const tdStatus = document.createElement('td');
    const badge = document.createElement('span');
    badge.className =
      trace.status === 'error'
        ? 'badge badge-error'
        : trace.status === 'cached'
          ? 'badge badge-warn'
          : 'badge badge-ok';
    badge.textContent = trace.status.toUpperCase();
    tdStatus.appendChild(badge);

    const tdDetail = document.createElement('td');
    tdDetail.textContent = trace.detail ?? '—';

    tr.append(tdStep, tdTool, tdArgs, tdMs, tdStatus, tdDetail);
    tbody.appendChild(tr);
  }

  fichaSection.hidden = false;
  inspectorSection.hidden = false;
}

async function fetchDossier(codigoIne) {
  hideError();
  try {
    const response = await fetch(`/api/dossier?municipio=${encodeURIComponent(codigoIne)}`);
    const data = await response.json();
    if (!response.ok) {
      showError(data.error ?? 'No se pudo obtener la ficha oficial.');
      return;
    }
    renderDossier(data);
  } catch {
    showError('Error de red al consultar el servidor local.');
  }
}

async function init() {
  try {
    const [healthRes, terrRes] = await Promise.all([
      fetch('/api/health'),
      fetch('/api/territorios'),
    ]);

    if (healthRes.ok) {
      const health = await healthRes.json();
      connectionBadge.textContent =
        health.mode === 'mcp' ? 'MCP INE en vivo' : 'Modo Stub (Local)';
      connectionBadge.className =
        health.mode === 'mcp' ? 'badge badge-ok' : 'badge badge-warn';
    }

    if (!terrRes.ok) {
      showError('No se pudo cargar el catálogo de territorios.');
      return;
    }

    const catalog = await terrRes.json();
    territorios = catalog.territorios;
    populateSelect(ccaaSelect, catalog.comunidades, (c) => c, (c) => c);
    updateProvincias();

    if (municipioSelect.value) {
      await fetchDossier(municipioSelect.value);
    }
  } catch {
    connectionBadge.textContent = 'Sin conexión';
    connectionBadge.className = 'badge badge-error';
    showError('No se pudo inicializar la aplicación.');
  }
}

ccaaSelect.addEventListener('change', updateProvincias);
provinciaSelect.addEventListener('change', updateMunicipios);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (municipioSelect.value) {
    void fetchDossier(municipioSelect.value);
  }
});
printBtn.addEventListener('click', () => window.print());

void init();
