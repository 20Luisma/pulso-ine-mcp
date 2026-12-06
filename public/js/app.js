const searchInput = document.getElementById('buscar-municipio');
const searchResults = document.getElementById('search-results');
const totalMunicipiosEl = document.getElementById('total-municipios');
const ccaaSelect = document.getElementById('ccaa-select');
const provinciaSelect = document.getElementById('provincia-select');
const municipioSelect = document.getElementById('municipio-select');
const form = document.getElementById('territorio-form');
const consultarBtn = document.getElementById('consultar-btn');
const printBtn = document.getElementById('imprimir-btn');
const connectionBadge = document.getElementById('connection-badge');
const loadingBanner = document.getElementById('loading-banner');
const loadingText = document.getElementById('loading-text');
const avisoBanner = document.getElementById('aviso-banner');
const errorBanner = document.getElementById('error-banner');
const fichaSection = document.getElementById('ficha-section');
const inspectorSection = document.getElementById('inspector-section');

let provinciasCatalog = [];
let searchTimer = null;
let currentSearchItems = [];
let activeSearchIndex = -1;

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

async function loadMunicipiosForProvincia(provincia, selectedCodigoIne = null) {
  municipioSelect.disabled = true;
  clearElement(municipioSelect);
  const loadingOpt = document.createElement('option');
  loadingOpt.value = '';
  loadingOpt.textContent = `Cargando municipios de ${provincia}...`;
  municipioSelect.appendChild(loadingOpt);

  const res = await fetch(`api/territorios?provincia=${encodeURIComponent(provincia)}`);
  if (!res.ok) {
    municipioSelect.disabled = false;
    showError('No se pudieron cargar los municipios de la provincia seleccionada.');
    return;
  }
  const data = await res.json();
  populateSelect(
    municipioSelect,
    data.territorios,
    (m) => `${m.municipio} (${m.codigoIne})`,
    (m) => m.codigoIne,
  );
  if (selectedCodigoIne) {
    municipioSelect.value = selectedCodigoIne;
  }
  municipioSelect.disabled = false;
}

async function updateProvincias(selectedProvincia = null, selectedCodigoIne = null) {
  const ccaa = ccaaSelect.value;
  const provincias = provinciasCatalog
    .filter((p) => p.comunidadAutonoma === ccaa)
    .map((p) => p.provincia);

  populateSelect(provinciaSelect, provincias, (p) => p, (p) => p);
  if (selectedProvincia) {
    provinciaSelect.value = selectedProvincia;
  }
  if (provinciaSelect.value) {
    await loadMunicipiosForProvincia(provinciaSelect.value, selectedCodigoIne);
  }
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

async function fetchDossier(codigoIne, label = '') {
  hideError();
  if (consultarBtn) {
    consultarBtn.disabled = true;
    consultarBtn.textContent = 'Consultando INEbase...';
  }
  if (loadingBanner) {
    if (loadingText) {
      loadingText.textContent = label
        ? `Consultando datos oficiales de ${label} en INEbase vía MCP... El resultado aparecerá en unos segundos.`
        : 'Consultando datos oficiales en INEbase vía MCP... El resultado aparecerá en unos segundos.';
    }
    loadingBanner.hidden = false;
  }
  try {
    const response = await fetch(`api/dossier?municipio=${encodeURIComponent(codigoIne)}`);
    const data = await response.json();
    if (!response.ok) {
      showError(data.error ?? 'No se pudo obtener la ficha oficial.');
      return;
    }
    renderDossier(data);
  } catch {
    showError('Error de red al consultar el servidor local.');
  } finally {
    if (loadingBanner) {
      loadingBanner.hidden = true;
    }
    if (consultarBtn) {
      consultarBtn.disabled = false;
      consultarBtn.textContent = 'Consultar Ficha Oficial';
    }
  }
}

function closeSearchResults() {
  searchResults.hidden = true;
  searchInput.setAttribute('aria-expanded', 'false');
  activeSearchIndex = -1;
}

function updateActiveSearchOption(newIndex) {
  const buttons = searchResults.querySelectorAll('.search-result-btn');
  if (buttons.length === 0) {
    activeSearchIndex = -1;
    return;
  }
  activeSearchIndex = ((newIndex % buttons.length) + buttons.length) % buttons.length;
  buttons.forEach((btn, idx) => {
    const isActive = idx === activeSearchIndex;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    if (isActive) {
      btn.scrollIntoView({ block: 'nearest' });
    }
  });
}

async function selectSearchItem(item) {
  closeSearchResults();
  searchInput.value = `${item.municipio} (${item.codigoIne})`;
  ccaaSelect.value = item.comunidadAutonoma;
  await updateProvincias(item.provincia, item.codigoIne);
  await fetchDossier(item.codigoIne, item.municipio);
}

async function handleSearchQuery(query) {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    currentSearchItems = [];
    closeSearchResults();
    clearElement(searchResults);
    return;
  }
  const res = await fetch(`api/territorios?q=${encodeURIComponent(trimmed)}`);
  if (!res.ok) return;
  const data = await res.json();
  clearElement(searchResults);
  currentSearchItems = data.territorios;
  activeSearchIndex = -1;

  if (currentSearchItems.length === 0) {
    closeSearchResults();
    return;
  }

  currentSearchItems.forEach((item, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'search-result-btn';
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', 'false');

    const nameSpan = document.createElement('span');
    nameSpan.textContent = `${item.municipio} (${item.provincia})`;

    const metaSpan = document.createElement('span');
    metaSpan.className = 'search-result-meta';
    metaSpan.textContent = item.codigoIne;

    btn.append(nameSpan, metaSpan);
    btn.addEventListener('pointermove', () => updateActiveSearchOption(index));
    btn.addEventListener('click', () => void selectSearchItem(item));
    searchResults.appendChild(btn);
  });
  searchResults.hidden = false;
  searchInput.setAttribute('aria-expanded', 'true');
}

async function init() {
  try {
    const [healthRes, terrRes] = await Promise.all([
      fetch('api/health'),
      fetch('api/territorios'),
    ]);

    let activeMode = 'stub';
    if (healthRes.ok) {
      const health = await healthRes.json();
      activeMode = health.mode;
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
    provinciasCatalog = catalog.provincias;
    if (totalMunicipiosEl && typeof catalog.total === 'number') {
      totalMunicipiosEl.textContent = catalog.total.toLocaleString('es-ES');
    }

    populateSelect(ccaaSelect, catalog.comunidades, (c) => c, (c) => c);
    ccaaSelect.value = 'Comunidad de Madrid';
    await updateProvincias('Madrid', '28079');

    if (activeMode === 'stub' && municipioSelect.value) {
      await fetchDossier(municipioSelect.value);
    }
  } catch {
    connectionBadge.textContent = 'Sin conexión';
    connectionBadge.className = 'badge badge-error';
    showError('No se pudo inicializar la aplicación.');
  }
}

ccaaSelect.addEventListener('change', () => void updateProvincias());
provinciaSelect.addEventListener('change', () => void loadMunicipiosForProvincia(provinciaSelect.value));
searchInput.addEventListener('input', () => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => void handleSearchQuery(searchInput.value), 180);
});
searchInput.addEventListener('keydown', (event) => {
  if (searchResults.hidden || currentSearchItems.length === 0) return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    updateActiveSearchOption(activeSearchIndex + 1);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    updateActiveSearchOption(activeSearchIndex <= 0 ? currentSearchItems.length - 1 : activeSearchIndex - 1);
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const chosen = currentSearchItems[activeSearchIndex >= 0 ? activeSearchIndex : 0];
    if (chosen) {
      void selectSearchItem(chosen);
    }
  } else if (event.key === 'Escape') {
    event.preventDefault();
    closeSearchResults();
  }
});
document.addEventListener('click', (event) => {
  if (!searchResults.contains(event.target) && event.target !== searchInput) {
    closeSearchResults();
  }
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (municipioSelect.value) {
    const selectedLabel = municipioSelect.options[municipioSelect.selectedIndex]?.textContent ?? '';
    void fetchDossier(municipioSelect.value, selectedLabel.replace(/\s*\(\d{5}\)$/, ''));
  }
});
printBtn.addEventListener('click', () => window.print());

void init();
