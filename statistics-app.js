'use strict';

const $ = id => document.getElementById(id);
const stats = window.WeedLabStatistics;
if (!stats) {
  $('results').innerHTML = '<div class="alert">Não foi possível carregar o motor estatístico. Recarregue o aplicativo.</div>';
}
let dataset = null;
let evaluationBatch = null;
let mode = 'anova';
let lastResult = null;
let lastChart = null;
let currentScreen = 'input';
let graphSettings = null;
let lastGraphContext = null;
let graphZoom = 1;

const modeMeta = {
  anova: ['ANOVA', 'Compare tratamentos em um fator ou avalie efeitos principais e interações em experimentos fatoriais.'],
  drc: ['Regressão não linear', 'Ajuste modelos log-logísticos para caracterizar a resposta às doses e estimar doses efetivas.'],
};

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]));
}
function fmt(value, digits = 3) {
  if (!Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}
function pFmt(value) {
  if (!Number.isFinite(Number(value))) return '—';
  if (value < 0.001) return '< 0,001';
  return fmt(value, 4);
}
function columnOptions(selected) {
  return (dataset?.headers || []).map(column =>
    '<option value="' + esc(column) + '" ' + (column === selected ? 'selected' : '') + '>' + esc(column) + '</option>'
  ).join('');
}
function selectField(id, label, selected, hint) {
  const restrictedFactorialTreatment = id === 'stat-treatment' && dataset?.meta?.factorial;
  const allowed = restrictedFactorialTreatment
    ? [dataset.analysisHints?.treatmentColumn || 'Tratamento']
    : dataset?.headers || [];
  const choices = allowed.map(column =>
    '<option value="' + esc(column) + '" ' + (column === selected ? 'selected' : '') + '>' + esc(column) + '</option>'
  ).join('');
  return '<div class="field"><label for="' + id + '">' + label + '</label><select id="' + id + '">' +
    choices + '</select>' + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>';
}
function numericColumns() {
  return (dataset?.headers || []).filter(header => {
    const values = dataset.rows.map(row => row[header]).filter(value => String(value).trim() !== '');
    return values.length >= 2 && values.every(value => {
      try { stats.number(value); return true; } catch { return false; }
    });
  });
}
function status(message, error = false, success = false) {
  $('import-message').textContent = message;
  $('import-message').style.color = error ? 'var(--red)' : success ? 'var(--green)' : 'var(--muted2)';
}
function requestEvaluationSheets() {
  status('Buscando fichas de avaliação salvas...');
  window.parent.postMessage({ type: 'weedlab:request-evaluation-sheets' }, '*');
}
function closeEvaluationSheetPicker() {
  const root = $('evaluation-sheet-picker');
  if (root) root.innerHTML = '';
}
function openEvaluationSheetPicker(sheets = []) {
  const root = $('evaluation-sheet-picker');
  if (!root) return;
  const items = (Array.isArray(sheets) ? sheets : []).map(sheet => {
    const complete = Number(sheet.completePeriods || 0);
    const total = Number(sheet.totalPeriods || 0);
    const enabled = complete > 0;
    return '<button class="sheet-picker-item" type="button" data-sheet-id="' + esc(sheet.id) +
      '" onclick="analyzeSelectedEvaluationSheet(this.dataset.sheetId)" ' + (enabled ? '' : 'disabled') + '>' +
      '<span class="sheet-picker-icon" aria-hidden="true">▤</span>' +
      '<span class="sheet-picker-copy"><strong>' + esc(sheet.title || 'Ficha sem nome') + '</strong>' +
      '<small>' + esc(sheet.detail || '') + '</small>' +
      '<small>Variável: ' + esc(sheet.variableName || 'Variável') + ' · ' + complete + ' de ' + total + ' épocas completas</small></span>' +
      '<span class="sheet-picker-status ' + (enabled ? 'ready' : '') + '">' +
      (enabled ? 'Selecionar' : 'Sem dados completos') + '</span></button>';
  }).join('');
  root.innerHTML = '<div class="sheet-picker-overlay" role="presentation" onclick="if(event.target===this)closeEvaluationSheetPicker()">' +
    '<section class="sheet-picker-dialog" role="dialog" aria-modal="true" aria-labelledby="sheet-picker-title">' +
    '<div class="sheet-picker-head"><div><h2 id="sheet-picker-title">Selecionar ficha de avaliação</h2>' +
    '<p>Escolha uma ficha salva. A análise usará a variável selecionada nela e todas as épocas com dados completos.</p></div>' +
    '<button class="sheet-picker-close" type="button" onclick="closeEvaluationSheetPicker()" aria-label="Fechar">×</button></div>' +
    (items ? '<div class="sheet-picker-list">' + items + '</div>' :
      '<div class="sheet-picker-empty">Nenhuma ficha de avaliação foi salva ainda. Crie uma ficha na seção “Ficha de avaliação” e volte aqui para analisá-la.</div>') +
    '<div class="sheet-picker-footer"><button class="btn" type="button" onclick="closeEvaluationSheetPicker()">Cancelar</button></div>' +
    '</section></div>';
}
function analyzeSelectedEvaluationSheet(sheetId) {
  if (!sheetId) return;
  closeEvaluationSheetPicker();
  status('Preparando a ficha para análise estatística...');
  window.parent.postMessage({
    type: 'weedlab:analyze-evaluation-sheet',
    payload: { sheetId: String(sheetId) },
  }, '*');
}
function showDataset() {
  if (!dataset) {
    $('dataset-status').textContent = 'Nenhum conjunto de dados carregado';
    $('preview').innerHTML = '<div class="empty empty-action"><div>Importe uma planilha ou carregue um exemplo para conhecer a análise estatística.</div><button class="btn" type="button" onclick="loadExample()">Carregar exemplo de ANOVA</button></div>';
    $('mapping-box').classList.add('hidden');
    return;
  }
  $('dataset-status').textContent = dataset.rows.length + ' observações · ' + dataset.headers.length + ' colunas';
  const rows = dataset.rows.slice(0, 8);
  $('preview').innerHTML = '<table><thead><tr>' + dataset.headers.map(h => '<th>' + esc(h) + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map(row => '<tr>' + dataset.headers.map(h => '<td>' + esc(row[h]) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table>' + (dataset.rows.length > 8 ? '<div style="padding:8px 10px;font-size:9px;color:var(--muted2)">Exibindo 8 de ' + dataset.rows.length + ' linhas.</div>' : '');
  $('mapping-box').classList.remove('hidden');
  renderConfiguration();
}
function acceptData(parsed, name, analysisHints = null) {
  evaluationBatch = null;
  dataset = { ...parsed, name: name || parsed.name || 'Dados importados', analysisHints: analysisHints || parsed.analysisHints || null, meta: parsed.meta || null };
  lastResult = null;
  showInputScreen();
  $('results').innerHTML = '<div class="results-empty">Execute uma análise para visualizar os resultados.</div>';
  const back = $('back-to-evaluation');
  if (back) back.hidden = dataset.meta?.source !== 'evaluation-sheet';
  localStorage.setItem('weedlab.statistics.dataset', JSON.stringify(dataset));
  status('Dados carregados com sucesso: ' + dataset.name + ' · ' +
    dataset.rows.length + ' observações · ' + dataset.headers.length +
    ' colunas. Confira a prévia e configure a análise.', false, true);
  showDataset();
}
function loadPastedData(name = 'Dados colados') {
  try {
    const parsed = stats.parseDelimited($('raw-data').value);
    acceptData(parsed, name);
  } catch (error) {
    status(error.message, true);
  }
}
const rawDataEditor = $('raw-data');
if (rawDataEditor) {
  rawDataEditor.addEventListener('paste', () => window.setTimeout(() => loadPastedData(), 0));
}
function excelCellValue(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if (Object.prototype.hasOwnProperty.call(value, 'result')) return value.result ?? '';
    if (Object.prototype.hasOwnProperty.call(value, 'text')) return value.text ?? '';
    if (Array.isArray(value.richText)) return value.richText.map(part => part.text || '').join('');
    if (value.hyperlink) return value.text || value.hyperlink;
  }
  return value;
}
function xmlElements(root, localName) {
  return Array.from(root.getElementsByTagNameNS('*', localName));
}
function parseWorkbookXml(xml, label) {
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.getElementsByTagName('parsererror').length) {
    throw new Error('Não foi possível interpretar a estrutura XML de ' + label + '.');
  }
  return document;
}
function resolveWorkbookRelationship(target) {
  const value = String(target || '').replace(/\\\\/g, '/');
  const parts = value.startsWith('/') ? [] : ['xl'];
  for (const part of value.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}
function xlsxColumnIndex(reference) {
  const letters = String(reference || '').match(/^[A-Z]+/i)?.[0]?.toUpperCase();
  if (!letters) return -1;
  let result = 0;
  for (const letter of letters) result = result * 26 + letter.charCodeAt(0) - 64;
  return result - 1;
}
async function parseXlsx(file) {
  if (!window.JSZip?.loadAsync) {
    throw new Error('O leitor de Excel não foi carregado. Atualize o WeedLab e recarregue a página.');
  }
  const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
  const readXml = async (path, label, required = true) => {
    const entry = zip.file(path);
    if (!entry) {
      if (!required) return null;
      throw new Error('O arquivo Excel está incompleto: não foi encontrado ' + label + '.');
    }
    return parseWorkbookXml(await entry.async('string'), label);
  };

  const workbookDoc = await readXml('xl/workbook.xml', 'a lista de planilhas');
  const sheet = xmlElements(workbookDoc, 'sheet')[0];
  if (!sheet) throw new Error('A pasta de trabalho não contém nenhuma planilha.');
  const worksheetName = sheet.getAttribute('name') || 'Planilha 1';
  const relationshipId = sheet.getAttributeNS(
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'
  ) || sheet.getAttribute('r:id') || sheet.getAttribute('id');
  if (!relationshipId) throw new Error('Não foi possível identificar a primeira planilha do arquivo Excel.');

  const relationshipsDoc = await readXml('xl/_rels/workbook.xml.rels', 'as relações entre as planilhas');
  const relationship = xmlElements(relationshipsDoc, 'Relationship')
    .find(item => item.getAttribute('Id') === relationshipId);
  if (!relationship) throw new Error('O arquivo Excel contém uma referência inválida para a primeira planilha.');
  const worksheetPath = resolveWorkbookRelationship(relationship.getAttribute('Target'));
  const worksheetDoc = await readXml(worksheetPath, 'os dados da primeira planilha');

  let sharedStrings = [];
  const sharedStringsDoc = await readXml('xl/sharedStrings.xml', 'a lista de textos compartilhados', false);
  if (sharedStringsDoc) {
    sharedStrings = xmlElements(sharedStringsDoc, 'si').map(item =>
      xmlElements(item, 't').map(part => part.textContent || '').join('')
    );
  }

  const sheetData = xmlElements(worksheetDoc, 'sheetData')[0];
  if (!sheetData) throw new Error('A primeira planilha não contém uma tabela de dados.');
  const rowElements = xmlElements(sheetData, 'row');
  const matrix = rowElements.map(row => {
    const cells = Array.from(row.children || []).filter(cell => cell.localName === 'c');
    const values = [];
    for (const cell of cells) {
      const column = xlsxColumnIndex(cell.getAttribute('r'));
      if (column < 0) continue;
      const type = cell.getAttribute('t');
      let value = '';
      if (type === 'inlineStr') {
        value = xmlElements(cell, 't').map(part => part.textContent || '').join('');
      } else {
        const raw = Array.from(cell.children || []).find(child => child.localName === 'v')?.textContent ?? '';
        if (type === 's') {
          const index = Number(raw);
          value = Number.isInteger(index) ? (sharedStrings[index] ?? '') : '';
        } else if (type === 'b') {
          value = raw === '1' ? 'TRUE' : 'FALSE';
        } else {
          value = raw;
        }
      }
      values[column] = value;
    }
    return values;
  });

  const headerPosition = matrix.findIndex(values => values.some(value => String(value ?? '').trim() !== ''));
  if (headerPosition < 0) throw new Error('A primeira linha da planilha precisa conter os nomes das colunas.');
  const headerValues = matrix[headerPosition];
  const width = headerValues.length;
  const headers = Array.from({ length: width }, (_, index) =>
    String(headerValues[index] ?? '').trim() || 'Coluna ' + (index + 1)
  );
  if (new Set(headers).size !== headers.length) {
    throw new Error('A primeira linha contém nomes de colunas duplicados.');
  }
  const rows = matrix.slice(headerPosition + 1)
    .filter(values => values.some(value => String(value ?? '').trim() !== ''))
    .map(values => Object.fromEntries(headers.map((header, index) => [
      header, String(values[index] ?? '').trim()
    ])));
  if (rows.length < 2) throw new Error('A primeira planilha precisa ter pelo menos duas linhas de dados.');
  return { headers, rows, delimiter: 'xlsx', worksheetName };
}
async function loadFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const parsed = /\.xlsx$/i.test(file.name)
      ? await parseXlsx(file)
      : stats.parseDelimited(await file.text());
    $('raw-data').value = [parsed.headers, ...parsed.rows.map(row => parsed.headers.map(header => row[header]))]
      .map(row => row.join('\t')).join('\n');
    acceptData(parsed, file.name);
    const worksheetDetail = parsed.worksheetName ? ' · primeira planilha: "' + parsed.worksheetName + '"' : '';
    status('Arquivo "' + file.name + '" importado com sucesso' + worksheetDetail + ' · ' +
      parsed.rows.length + ' observações e ' + parsed.headers.length + ' colunas. Confira a prévia e configure a análise.', false, true);
  } catch (error) {
    status(error.message, true);
  } finally {
    event.target.value = '';
  }
}
function loadExample() {
  const example = [
    'Tratamento;Bloco;Resposta',
    'Testemunha;1;14,2',
    'Tratamento A;1;38,1',
    'Tratamento B;1;52,3',
    'Testemunha;2;15,0',
    'Tratamento A;2;40,5',
    'Tratamento B;2;54,1',
    'Testemunha;3;13,8',
    'Tratamento A;3;39,3',
    'Tratamento B;3;51,6',
    'Testemunha;4;14,7',
    'Tratamento A;4;41,2',
    'Tratamento B;4;53,4',
  ].join('\n');
  $('raw-data').value = example;
  loadPastedData('Exemplo de ANOVA');
}
function setWorkflowStep(activeStep) {
  document.querySelectorAll('.workflow-step').forEach((step, index) => {
    const number = index + 1;
    step.classList.toggle('active', number === activeStep);
    step.classList.toggle('done', number < activeStep);
  });
}
function showInputScreen() {
  currentScreen = 'input';
  $('input-screen').classList.remove('hidden');
  $('results-screen').classList.add('hidden');
  setWorkflowStep(dataset ? 2 : 1);
  window.scrollTo(0, 0);
}
function organizeResultPanels() {
  const root = $('results');
  const blocks = Array.from(root.children).filter(node => node.classList?.contains('result-block'));
  if (!blocks.length) return;

  const labels = mode === 'anova'
    ? { summary: 'Resumo', anova: 'ANOVA', means: 'Comparação de médias', charts: 'Gráficos' }
    : { summary: 'Resumo', curve: 'Curva dose–resposta', parameters: 'Parâmetros e EDs' };
  const grouped = Object.fromEntries(Object.keys(labels).map(key => [key, []]));

  for (const block of blocks) {
    const heading = (block.querySelector('.result-title')?.textContent || '').toLocaleLowerCase('pt-BR');
    let key = 'summary';
    if (mode === 'anova') {
      if (heading.includes('tabela de análise de variância')) key = 'anova';
      else if (heading.includes('teste de comparação de médias')) key = 'means';
      else if (heading.includes('distribuição das observações') || heading.includes('médias por grupo e variabilidade')) key = 'charts';

    } else {
      if (heading.includes('curva ajustada')) key = 'curve';
      else if (heading.includes('parâmetros do modelo')) key = 'parameters';
    }
    grouped[key].push(block);
  }

  const available = Object.keys(labels).filter(key => grouped[key].length);
  const tabs = document.createElement('div');
  tabs.className = 'result-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Seções dos resultados');

  const panels = document.createElement('div');
  panels.className = 'result-panels';
  let active = available[0];

  for (const key of available) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'result-tab' + (key === active ? ' active' : '');
    button.textContent = labels[key];
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', key === active ? 'true' : 'false');
    button.dataset.resultTab = key;
    button.addEventListener('click', () => setResultTab(key));
    tabs.appendChild(button);

    const panel = document.createElement('section');
    panel.className = 'result-panel';
    panel.dataset.resultPanel = key;
    panel.setAttribute('role', 'tabpanel');
    panel.hidden = key !== active;
    grouped[key].forEach(block => panel.appendChild(block));
    panels.appendChild(panel);
  }
  root.replaceChildren(tabs, panels);
}
function setResultTab(key) {
  document.querySelectorAll('.result-tab').forEach(button => {
    const active = button.dataset.resultTab === key;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('.result-panel').forEach(panel => {
    panel.hidden = panel.dataset.resultPanel !== key;
  });
}

function showResultsScreen(html, subtitle) {
  currentScreen = 'results';
  $('results').innerHTML = html;
  organizeResultPanels();
  $('result-page-title').textContent = mode === 'anova' && lastResult?.result?.factorColumns?.length >= 2
    ? 'Resultado · ANOVA fatorial' : 'Resultado · ' + modeMeta[mode][0];
  $('result-page-subtitle').textContent = (dataset?.name || 'Dados experimentais') + ' · ' + subtitle;
  const back = $('back-to-evaluation');
  if (back) back.hidden = dataset?.meta?.source !== 'evaluation-sheet';
  $('input-screen').classList.add('hidden');
  $('results-screen').classList.remove('hidden');
  setWorkflowStep(3);
  window.scrollTo(0, 0);
}

function setMode(next) {
  if (!Object.prototype.hasOwnProperty.call(modeMeta, next)) return;
  showInputScreen();
  mode = next;
  document.querySelectorAll('.mode').forEach(button => button.classList.toggle('active', button.dataset.mode === next));
  lastResult = null;
  if (dataset) renderConfiguration();
}
function renderConfiguration() {
  if (!dataset) return;
  const headers = dataset.headers;
  const numeric = numericColumns();
  const firstNumeric = numeric[0] || headers[headers.length - 1];
  const secondNumeric = numeric[1] || headers[0];
  let html = '';
  if (mode === 'anova') {
    const suggested = dataset.analysisHints?.factorColumns ||
      (dataset.meta?.factors || []).map(item => item.column).filter(Boolean);
    const excluded = new Set([
      dataset.analysisHints?.responseColumn || firstNumeric,
      dataset.analysisHints?.blockColumn || headers.find(h => /bloco|block|rep/i.test(h)) || '',
      dataset.analysisHints?.treatmentColumn || headers.find(h => /trat|grupo|popula/i.test(h)) || '',
    ]);
    const candidates = headers.filter(header => !excluded.has(header));
    const factorOptions = (id, label, selected, optional = false) =>
      '<div class="field"><label for="' + id + '">' + label + '</label><select id="' + id + '">' +
      (optional ? '<option value="">Não utilizar</option>' : '') +
      headers.map(header => '<option value="' + esc(header) + '" ' + (header === selected ? 'selected' : '') + '>' + esc(header) + '</option>').join('') +
      '</select></div>';
    const analysisType = dataset.analysisHints?.analysisType ||
      (dataset.meta?.factorial && suggested.length >= 2 ? 'factorial' : 'oneway');
    html = '<div class="row"><div class="field"><label for="stat-analysis-type">Modelo de ANOVA</label><select id="stat-analysis-type" onchange="toggleAnovaFields()">' +
      '<option value="oneway" ' + (analysisType === 'oneway' ? 'selected' : '') + '>ANOVA de um fator</option>' +
      '<option value="factorial" ' + (analysisType === 'factorial' ? 'selected' : '') + '>ANOVA fatorial (2 a 4 fatores)</option>' +
      '</select></div>' +
      '<div class="field"><label for="stat-response">Variável resposta</label><select id="stat-response">' +
      numeric.map(column => '<option value="' + esc(column) + '" ' + (column === (dataset.analysisHints?.responseColumn || firstNumeric) ? 'selected' : '') + '>' + esc(column) + '</option>').join('') +
      '</select></div></div>' +
      '<div class="row"><div class="field"><label for="stat-design">Delineamento</label><select id="stat-design" onchange="toggleAnovaFields()">' +
      '<option value="DBC" ' + ((dataset.analysisHints?.design || 'DBC') === 'DBC' ? 'selected' : '') + '>DBC · blocos casualizados</option>' +
      '<option value="DIC" ' + (dataset.analysisHints?.design === 'DIC' ? 'selected' : '') + '>DIC · inteiramente casualizado</option>' +
      '</select></div><div class="field"><label for="stat-block">Bloco (somente DBC)</label><select id="stat-block">' +
      '<option value="">Sem bloco</option>' + columnOptions(dataset.analysisHints?.blockColumn || headers.find(h => /bloco|block|rep/i.test(h)) || '') +
      '</select></div></div>' +
      '<div id="stat-oneway-fields" class="' + (analysisType === 'factorial' ? 'hidden' : '') + '">' +
      '<div class="row">' + selectField('stat-treatment', 'Tratamento / fator', dataset.analysisHints?.treatmentColumn || headers.find(h => /trat|grupo|popula/i.test(h)) || headers[0]) +
      '<div class="field"><label for="stat-posthoc">Comparação de médias</label><select id="stat-posthoc">' +
      '<option value="Tukey" selected>Tukey</option><option value="Duncan">Duncan</option><option value="none">Não realizar</option>' +
      '</select></div></div></div>' +
      '<div id="stat-factorial-fields" class="' + (analysisType === 'factorial' ? '' : 'hidden') + '">' +
      '<div class="hint">Selecione os fatores do experimento. A análise estima os efeitos principais e todas as interações entre os fatores escolhidos.</div>' +
      '<div class="row">' +
      factorOptions('stat-factor-1', 'Fator A', suggested[0] || candidates[0] || headers[0]) +
      factorOptions('stat-factor-2', 'Fator B', suggested[1] || candidates.find(column => column !== (suggested[0] || candidates[0])) || headers[1] || headers[0]) +
      '</div><div class="row">' +
      factorOptions('stat-factor-3', 'Fator C (opcional)', suggested[2] || '', true) +
      factorOptions('stat-factor-4', 'Fator D (opcional)', suggested[3] || '', true) +
      '</div><div class="hint">A ANOVA fatorial exige dados balanceados: todas as combinações dos níveis precisam estar presentes e ter o mesmo número de repetições. Em DBC, cada combinação deve ocorrer uma vez por bloco.</div>' +
      '<div class="field"><label for="stat-factorial-posthoc">Comparação de médias</label><select id="stat-factorial-posthoc"><option value="Tukey">Tukey</option><option value="none">Não realizar</option></select></div></div>' +
      '<div class="field"><label for="stat-alpha">Nível de significância</label><select id="stat-alpha">' +
      '<option value="0.05" ' + (Number(dataset.analysisHints?.alpha || 0.05) === 0.05 ? 'selected' : '') + '>5% (α = 0,05)</option>' +
      '<option value="0.01" ' + (Number(dataset.analysisHints?.alpha) === 0.01 ? 'selected' : '') + '>1% (α = 0,01)</option></select></div>';
  } else if (mode === 'correlation') {
    html = '<div class="row">' + selectField('stat-x', 'Variável X', numeric[0] || headers[0]) +
      selectField('stat-y', 'Variável Y', numeric[1] || headers[headers.length - 1]) + '</div>' +
      '<div class="field"><label for="stat-method">Método</label><select id="stat-method"><option>Pearson</option><option>Spearman</option></select></div>';
    if (numeric.length < 2) html += '<div class="warning">Foram identificadas menos de duas colunas numéricas. Confira os dados importados.</div>';
  } else if (mode === 'chi') {
    html = '<div class="row">' + selectField('stat-row', 'Variável em linhas', headers[0]) +
      selectField('stat-col', 'Variável em colunas', headers[1] || headers[0]) + '</div>' +
      '<div class="hint">Use contagens por observação, com uma categoria por linha. Não informe médias ou valores contínuos neste teste.</div>';
  } else if (mode === 'pca') {
    html = '<div class="field"><label for="stat-pca-columns">Variáveis numéricas (selecione duas ou mais)</label><select id="stat-pca-columns" multiple>' +
      numeric.map(col => '<option value="' + esc(col) + '" selected>' + esc(col) + '</option>').join('') + '</select><div class="hint">Use Ctrl (Windows) ou Command (Mac) para alterar a seleção. Por padrão, variáveis numéricas são padronizadas.</div></div>' +
      '<div class="field"><label for="stat-pca-scale">Tratamento da escala</label><select id="stat-pca-scale"><option value="standard">Padronizar (matriz de correlação)</option><option value="center">Somente centralizar (matriz de covariância)</option></select></div>';
  } else if (mode === 'drc') {
    html = '<div class="row">' + selectField('stat-dose', 'Dose (deve ser maior que zero)', numeric[0] || headers[0]) +
      selectField('stat-response', 'Variável resposta', numeric[1] || numeric[0] || headers[1] || headers[0]) + '</div>' +
      '<div class="field"><label for="stat-model">Modelo log-logístico</label><select id="stat-model"><option value="LL.4">LL.4 · quatro parâmetros</option><option value="LL.3">LL.3 · limite inferior fixado em zero</option></select></div>' +
      '<div class="hint">Os registros de dose zero (testemunha) são excluídos do ajuste logarítmico. Informe pelo menos quatro doses positivas distintas.</div>';
  }
  $('configuration').innerHTML = html;
  if (mode === 'anova') toggleAnovaFields();
}

function toggleAnovaFields() {
  const type = $('stat-analysis-type')?.value || 'oneway';
  $('stat-oneway-fields')?.classList.toggle('hidden', type !== 'oneway');
  $('stat-factorial-fields')?.classList.toggle('hidden', type !== 'factorial');
  const design = $('stat-design')?.value || 'DIC';
  const block = $('stat-block');
  if (block) block.disabled = design !== 'DBC';
}

function metric(label, value, foot) {
  return '<div class="metric"><span>' + label + '</span><strong>' + value + '</strong>' + (foot ? '<small>' + foot + '</small>' : '') + '</div>';
}
function table(headers, rows) {
  if (!rows.length) return '<div class="empty">Nenhum resultado disponível.</div>';
  return '<div class="preview-wrap"><table><thead><tr>' + headers.map(h => '<th>' + h + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map(value => '<td>' + value + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
}
function compactLetters(treatments, comparisons) {
  const ordered = treatments.slice().sort((a, b) => b.mean - a.mean);
  const significantPairs = new Set(comparisons.filter(item => item.significant)
    .map(item => [item.first, item.second].sort().join('|')));
  const adjacent = new Map(ordered.map(item => [item.treatment, new Set()]));
  ordered.forEach(a => ordered.forEach(b => {
    if (a.treatment !== b.treatment &&
        !significantPairs.has([a.treatment, b.treatment].sort().join('|'))) {
      adjacent.get(a.treatment).add(b.treatment);
    }
  }));
  const cliques = [];
  let visited = 0, exceeded = false;
  function bronKerbosch(current, possible, excluded) {
    if (++visited > 25000) { exceeded = true; return; }
    if (!possible.size && !excluded.size) {
      cliques.push(current.slice());
      return;
    }
    const pivotPool = [...possible, ...excluded];
    const pivot = pivotPool.sort((a, b) => adjacent.get(b).size - adjacent.get(a).size)[0];
    const candidates = [...possible].filter(vertex => !pivot || !adjacent.get(pivot).has(vertex));
    for (const vertex of candidates) {
      const neighbors = adjacent.get(vertex);
      bronKerbosch(
        [...current, vertex],
        new Set([...possible].filter(item => neighbors.has(item))),
        new Set([...excluded].filter(item => neighbors.has(item))),
      );
      possible.delete(vertex);
      excluded.add(vertex);
      if (exceeded) return;
    }
  }
  bronKerbosch([], new Set(ordered.map(item => item.treatment)), new Set());
  let groups = cliques;
  if (exceeded) {
    groups = [];
    ordered.forEach(item => {
      let found = false;
      ordered.forEach(other => {
        if (item.treatment !== other.treatment &&
            adjacent.get(item.treatment).has(other.treatment)) {
          groups.push([item.treatment, other.treatment]);
          found = true;
        }
      });
      if (!found) groups.push([item.treatment]);
    });
  }
  const rank = new Map(ordered.map((item, index) => [item.treatment, index]));
  groups.sort((a, b) => {
    const aHighest = Math.min(...a.map(name => rank.get(name) ?? Infinity));
    const bHighest = Math.min(...b.map(name => rank.get(name) ?? Infinity));
    return aHighest - bHighest || b.length - a.length;
  });
  const label = index => {
    let value = '', n = index;
    do { value = String.fromCharCode(97 + (n % 26)) + value; n = Math.floor(n / 26) - 1; } while (n >= 0);
    return value;
  };
  return Object.fromEntries(ordered.map(item => {
    const letters = groups.map((group, index) => group.includes(item.treatment) ? label(index) : null).filter(Boolean);
    return [item.treatment, letters.join('') || '—'];
  }));
}
function chartAxisScale(minimum, maximum, targetTicks = 5, includeZero = false) {
  let min = Number(minimum), max = Number(maximum);
  if (!Number.isFinite(min) || !Number.isFinite(max)) { min = 0; max = 1; }
  if (max < min) [min, max] = [max, min];
  if (includeZero && min >= 0) min = 0;
  if (max === min) {
    const delta = Math.abs(max) * 0.1 || 1;
    min -= delta; max += delta;
  }
  const rough = (max - min) / Math.max(1, targetTicks - 1);
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const fraction = rough / power;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  const step = niceFraction * power;
  const lower = includeZero && min >= 0 ? 0 : Math.floor(min / step) * step;
  const upper = Math.ceil(max / step) * step;
  const ticks = [];
  for (let value = lower, count = 0; value <= upper + step * 1e-7 && count < 20; value += step, count++) {
    ticks.push(Math.abs(value) < step * 1e-8 ? 0 : value);
  }
  return { min: lower, max: upper > lower ? upper : lower + step, step, ticks };
}
function chartTickFormat(value, step) {
  const digits = step >= 1 ? (Math.abs(step - Math.round(step)) < 1e-8 ? 0 : 1) :
    Math.min(4, Math.max(1, Math.ceil(-Math.log10(step)) + 1));
  return fmt(value, digits);
}
function chartLabelLines(value, maxChars = 15) {
  const words = String(value ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let line = '';
  words.forEach(word => {
    const candidate = line ? line + ' ' + word : word;
    if (candidate.length > maxChars && line) {
      lines.push(line); line = word;
    } else line = candidate;
  });
  if (line) lines.push(line);
  if (lines.length > 2) {
    lines[1] = lines.slice(1).join(' ');
    if (lines[1].length > maxChars + 2) lines[1] = lines[1].slice(0, maxChars - 1) + '…';
    lines.length = 2;
  }
  return lines;
}

const graphPalettes = {
  prism: ['#2d6f9f','#77a9c8','#3d927e','#d79a43','#9a75a8','#c6685d','#74869a','#8b9d58'],
  colorblind: ['#0072B2','#E69F00','#009E73','#D55E00','#CC79A7','#56B4E9','#F0E442','#333333'],
  mono: ['#1f2937','#475467','#667085','#98a2b3','#b7c0cb','#344054','#d0d5dd','#667085'],
};
function graphSettingsDefaults(type, result) {
  return {
    type,
    title: type === 'anova' ? 'Médias por tratamento' : type === 'drc' ? 'Curva dose–resposta' :
      type === 'correlation' ? 'Diagrama de dispersão' : 'Scores · PC1 × PC2',
    xLabel: type === 'anova' ? (result?.treatmentColumn || 'Tratamentos') :
      type === 'drc' ? ($('stat-dose')?.value || 'Dose') :
      type === 'correlation' ? (result?.xColumn || 'Variável X') : 'PC1',
    yLabel: type === 'anova' ? (result?.responseColumn || 'Resposta') :
      type === 'drc' ? ($('stat-response')?.value || 'Resposta') :
      type === 'correlation' ? (result?.yColumn || 'Variável Y') : 'PC2',
    showTitle:true,showXTitle:true,showYTitle:true,
    xMin:'',xMax:'',xTick:'',yMin:'',yMax:'',yTick:'',
    showGrid:true,showXGrid:true,showYGrid:true,
    showXAxis:true,showYAxis:true,showXNumbers:true,showYNumbers:true,
    fontSize:11,symbolSize:5,lineWidth:2.8,axisWidth:1.35,aspect:'normal',
    palette:'prism',primaryColor:'#2d6f9f',curveColor:'#236f9e',
    errorColor:'#26384b',axisColor:'#27364a',gridColor:'#e9edf2',backgroundColor:'#ffffff',
    markerShape:'circle',plotStyle:'bars',
    showRawPoints:true,showErrorBars:true,showLetters:true,showMeanValues:false,
    showCurve:true,showEd50:true,showTrend:true,showOrigin:true,
  };
}
function activateGraphSettings(type,result,extra={}) {
  const defaults=graphSettingsDefaults(type,result);
  let saved={};
  try { const all=JSON.parse(localStorage.getItem('weedlab.statistics.graphSettings')||'{}'); saved=all[type]&&typeof all[type]==='object'?all[type]:{}; } catch {}
  graphSettings={...defaults,...saved,type};
  graphZoom=1;
  lastGraphContext={type,result,rows:extra.rows||dataset?.rows||[],letters:extra.letters||{}};
}
function graphConfig(type,result) {
  return graphSettings?.type===type?graphSettings:graphSettingsDefaults(type,result);
}
function graphHeight(base) {
  const aspect=graphSettings?.aspect||'normal';
  const preferred=base*(aspect==='wide'?.88:aspect==='tall'?1.16:1);
  // Fit the complete SVG inside the iframe viewport, leaving room for the section title and controls.
  const viewportHeight=Number(window.innerHeight)||preferred+140;
  const available=Math.max(300,viewportHeight-140);
  return Math.round(Math.min(preferred,available));
}
function graphPaletteColor(index,config={}) {
  if(config.palette==='custom')return config.primaryColor||'#2d6f9f';
  const palette=graphPalettes[config.palette]||graphPalettes.prism;
  return palette[index%palette.length];
}
function graphTitleMarkup(width,config,y=27) {
  if(!config.showTitle||!String(config.title||'').trim())return '';
  return '<text x="'+(width/2)+'" y="'+y+'" text-anchor="middle" class="chart-title">'+esc(config.title)+'</text>';
}
function graphAxisScale(minimum,maximum,axis,targetTicks=5,includeZero=false) {
  const config=graphSettings||{};
  const automatic=chartAxisScale(minimum,maximum,targetTicks,includeZero);
  const customMin=config[axis+'Min']===''||config[axis+'Min']===undefined?null:Number(config[axis+'Min']);
  const customMax=config[axis+'Max']===''||config[axis+'Max']===undefined?null:Number(config[axis+'Max']);
  let min=Number.isFinite(customMin)?customMin:automatic.min;
  let max=Number.isFinite(customMax)?customMax:automatic.max;
  const customStep=config[axis+'Tick']===''||config[axis+'Tick']===undefined?null:Number(config[axis+'Tick']);
  if(Number.isFinite(customMin)&&!Number.isFinite(customMax)&&max<=min)max=min+(automatic.step||1)*5;
  if(!Number.isFinite(customMin)&&Number.isFinite(customMax)&&min>=max)min=max-(automatic.step||1)*5;
  if(!(max>min))return automatic;
  const zoom=Number.isFinite(graphZoom)&&graphZoom>0?graphZoom:1;
  if(zoom!==1){
    const center=(min+max)/2;
    const half=(max-min)/(2*zoom);
    min=center-half;
    max=center+half;
  }
  const autoStep=chartAxisScale(min,max,targetTicks,false).step;
  const step=Number.isFinite(customStep)&&customStep>0?customStep:autoStep;
  if(!(step>0))return automatic;
  const ticks=[],first=Math.ceil((min-step*1e-8)/step)*step;
  for(let value=first,count=0;value<=max+step*1e-7&&count<30;value+=step,count++)
    ticks.push(Math.abs(value)<step*1e-8?0:Number(value.toPrecision(10)));
  return {min,max,step,ticks};
}
function graphLogAxisScale(minimum,maximum) {
  const config=graphSettings||{};
  const autoMin=Math.pow(10,Math.floor(Math.log10(minimum)));
  const autoMax=Math.pow(10,Math.ceil(Math.log10(maximum)));
  const customMin=config.xMin!==''&&Number(config.xMin)>0?Number(config.xMin):null;
  const customMax=config.xMax!==''&&Number(config.xMax)>0?Number(config.xMax):null;
  let min=customMin??autoMin,max=customMax??autoMax;
  if(customMin!==null&&customMax===null&&max<=min)max=Math.pow(10,Math.ceil(Math.log10(min))+1);
  if(customMax!==null&&customMin===null&&min>=max)min=Math.pow(10,Math.floor(Math.log10(max))-1);
  if(!(max>min))return {min:autoMin,max:autoMax,logMin:Math.log10(autoMin),logMax:Math.log10(autoMax),interval:1,ticks:[autoMin,autoMax]};
  let logMin=Math.log10(min),logMax=Math.log10(max);
  const zoom=Number.isFinite(graphZoom)&&graphZoom>0?graphZoom:1;
  if(zoom!==1){
    const center=(logMin+logMax)/2;
    const half=(logMax-logMin)/(2*zoom);
    logMin=center-half;
    logMax=center+half;
    min=Math.pow(10,logMin);
    max=Math.pow(10,logMax);
  }
  const customInterval=config.xTick!==''&&Number(config.xTick)>0?Number(config.xTick):null;
  const span=logMax-logMin;
  const interval=customInterval??(span>5?2:span<1.6?.5:1);
  const ticks=[],first=Math.ceil((logMin-1e-8)/interval)*interval;
  for(let exponent=first,count=0;exponent<=logMax+1e-8&&count<30;exponent+=interval,count++)
    ticks.push(Math.pow(10,exponent));
  return {min,max,logMin,logMax,interval,ticks};
}
function chartMarker(x,y,size,color,shape,stroke='#ffffff') {
  const s=Number(size)||5,border=stroke||'none';
  if(shape==='square')return '<rect x="'+(x-s)+'" y="'+(y-s)+'" width="'+(2*s)+'" height="'+(2*s)+'" rx="1" fill="'+color+'" stroke="'+border+'" stroke-width="1.1"/>';
  if(shape==='diamond')return '<polygon points="'+x+','+(y-s*1.35)+' '+(x+s*1.15)+','+y+' '+x+','+(y+s*1.35)+' '+(x-s*1.15)+','+y+'" fill="'+color+'" stroke="'+border+'" stroke-width="1.1"/>';
  if(shape==='triangle')return '<polygon points="'+x+','+(y-s*1.25)+' '+(x+s*1.15)+','+(y+s)+' '+(x-s*1.15)+','+(y+s)+'" fill="'+color+'" stroke="'+border+'" stroke-width="1.1"/>';
  if(shape==='cross')return '<path d="M '+(x-s)+' '+y+' L '+(x+s)+' '+y+' M '+x+' '+(y-s)+' L '+x+' '+(y+s)+'" fill="none" stroke="'+color+'" stroke-width="2.2" stroke-linecap="round"/>';
  return '<circle cx="'+x+'" cy="'+y+'" r="'+s+'" fill="'+color+'" stroke="'+border+'" stroke-width="1.1"/>';
}
function graphTextField(key,label,value) {
  return '<label class="graph-setting-field"><span>'+label+'</span><input type="text" value="'+esc(value??'')+'" onchange="updateGraphSetting(\''+key+'\',this.value)"></label>';
}
function graphNumberField(key,label,value,hint='') {
  return '<label class="graph-setting-field"><span>'+label+'</span><input type="number" step="any" value="'+esc(value??'')+'" placeholder="Automático" onchange="updateGraphSetting(\''+key+'\',this.value)">'+(hint?'<small>'+hint+'</small>':'')+'</label>';
}
function graphColorField(key,label,value) {
  return '<label class="graph-setting-field graph-color-field"><span>'+label+'</span><input type="color" value="'+esc(value||'#2d6f9f')+'" onchange="updateGraphSetting(\''+key+'\',this.value)"></label>';
}
function graphRangeField(key,label,value,min,max,step) {
  return '<label class="graph-setting-field"><span>'+label+' <b id="graph-range-'+key+'">'+esc(value)+'</b></span><input type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'" onchange="updateGraphSetting(\''+key+'\',this.value)"></label>';
}
function graphCheckField(key,label,checked) {
  return '<label class="graph-check-field"><input type="checkbox" '+(checked?'checked':'')+' onchange="updateGraphSetting(\''+key+'\',this.checked)"><span>'+label+'</span></label>';
}
function graphSelectField(key,label,options,value) {
  return '<label class="graph-setting-field"><span>'+label+'</span><select onchange="updateGraphSetting(\''+key+'\',this.value)">'+
    options.map(item=>'<option value="'+item.value+'" '+(item.value===value?'selected':'')+'>'+item.label+'</option>').join('')+'</select></label>';
}
function graphAxisControls(axis,label,hint='') {
  return '<div class="graph-axis-controls"><h5>'+label+'</h5><div class="graph-settings-grid">'+
    graphNumberField(axis+'Min','Mínimo',graphSettings[axis+'Min'])+
    graphNumberField(axis+'Max','Máximo',graphSettings[axis+'Max'])+
    graphNumberField(axis+'Tick','Intervalo principal',graphSettings[axis+'Tick'])+
    '</div><small>'+(hint||'Deixe os campos vazios para usar os limites e intervalos automáticos.')+'</small></div>';
}
function graphSettingsMarkup() {
  if(!graphSettings||!lastGraphContext)return '';
  const type=lastGraphContext.type,isNumericX=type!=='anova';
  let appearance=type==='anova'?graphSelectField('plotStyle','Representação',[
    {value:'bars',label:'Colunas + pontos individuais'},
    {value:'mean',label:'Média ± EP + pontos individuais'},
    {value:'points',label:'Somente pontos individuais'}
  ],graphSettings.plotStyle):'';
  appearance+=graphSelectField('palette','Paleta de cores',[
    {value:'prism',label:'Prism · equilibrada'},{value:'colorblind',label:'Acessível · Okabe–Ito'},
    {value:'mono',label:'Monocromática'},{value:'custom',label:'Cor personalizada'}
  ],graphSettings.palette);
  appearance+=graphSelectField('markerShape','Formato dos símbolos',[
    {value:'circle',label:'Círculo'},{value:'square',label:'Quadrado'},{value:'diamond',label:'Losango'},
    {value:'triangle',label:'Triângulo'},{value:'cross',label:'Cruz'}
  ],graphSettings.markerShape);
  appearance+=graphSelectField('aspect','Proporção do gráfico',[
    {value:'normal',label:'Padrão'},{value:'wide',label:'Horizontal'},{value:'tall',label:'Vertical'}
  ],graphSettings.aspect);
  let visibility=graphCheckField('showTitle','Título do gráfico',graphSettings.showTitle)+
    graphCheckField('showXTitle','Título do eixo X',graphSettings.showXTitle)+
    graphCheckField('showYTitle','Título do eixo Y',graphSettings.showYTitle)+
    graphCheckField('showGrid','Grades',graphSettings.showGrid)+
    graphCheckField('showXNumbers','Numeração do eixo X',graphSettings.showXNumbers)+
    graphCheckField('showYNumbers','Numeração do eixo Y',graphSettings.showYNumbers)+
    graphCheckField('showXAxis','Linha do eixo X',graphSettings.showXAxis)+
    graphCheckField('showYAxis','Linha do eixo Y',graphSettings.showYAxis);
  if(type==='anova')visibility+=graphCheckField('showRawPoints','Observações individuais',graphSettings.showRawPoints)+
    graphCheckField('showErrorBars','Barras de erro (EP)',graphSettings.showErrorBars)+
    graphCheckField('showLetters','Letras do teste de médias',graphSettings.showLetters)+
    graphCheckField('showMeanValues','Valores das médias',graphSettings.showMeanValues);
  else if(type==='drc')visibility+=graphCheckField('showRawPoints','Observações experimentais',graphSettings.showRawPoints)+
    graphCheckField('showCurve','Curva ajustada',graphSettings.showCurve)+
    graphCheckField('showEd50','Linha de referência da ED50',graphSettings.showEd50);
  else if(type==='correlation')visibility+=graphCheckField('showRawPoints','Observações individuais',graphSettings.showRawPoints)+
    graphCheckField('showTrend','Linha de tendência',graphSettings.showTrend);
  else if(type==='pca')visibility+=graphCheckField('showRawPoints','Observações individuais',graphSettings.showRawPoints)+
    graphCheckField('showOrigin','Linhas de referência na origem',graphSettings.showOrigin);
  return '<details class="graph-customizer" id="graph-customizer"><summary><span class="graph-customizer-leading"><span class="graph-customizer-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9M13 4v6M7 14v6"/></svg></span><span class="graph-customizer-copy"><strong>Personalizar gráfico</strong><small>Edite título, eixos, cores, símbolos e elementos visíveis.</small></span></span><span class="graph-customizer-chevron" aria-hidden="true">⌄</span></summary><div class="graph-settings-body">'+
    '<section class="graph-settings-section"><h4>Identificação</h4><div class="graph-settings-grid">'+
    graphTextField('title','Título do gráfico',graphSettings.title)+
    graphTextField('xLabel','Título do eixo X',graphSettings.xLabel)+
    graphTextField('yLabel','Título do eixo Y',graphSettings.yLabel)+'</div></section>'+
    '<section class="graph-settings-section"><h4>Escalas e eixos</h4>'+
    (isNumericX?graphAxisControls('x','Eixo X',type==='drc'?'Escala logarítmica. Os limites devem ser positivos; o intervalo é informado em décadas.':''):'')+
    graphAxisControls('y','Eixo Y')+
    '<div class="graph-settings-message" id="graph-settings-message" aria-live="polite">Os campos vazios permanecem em automático.</div></section>'+
    '<section class="graph-settings-section"><h4>Aparência</h4><div class="graph-settings-grid">'+appearance+
    graphRangeField('fontSize','Tamanho da fonte',graphSettings.fontSize,8,18,1)+
    graphRangeField('symbolSize','Tamanho dos símbolos',graphSettings.symbolSize,2,10,.5)+
    graphRangeField('lineWidth','Espessura das linhas',graphSettings.lineWidth,1,5,.25)+
    graphRangeField('axisWidth','Espessura dos eixos',graphSettings.axisWidth,.8,2.8,.1)+
    graphColorField('primaryColor','Cor principal',graphSettings.primaryColor)+
    graphColorField('curveColor','Cor da curva',graphSettings.curveColor)+
    graphColorField('errorColor','Cor das barras de erro',graphSettings.errorColor)+
    graphColorField('axisColor','Cor dos eixos',graphSettings.axisColor)+
    graphColorField('gridColor','Cor das grades',graphSettings.gridColor)+
    graphColorField('backgroundColor','Fundo do gráfico',graphSettings.backgroundColor)+'</div></section>'+
    '<section class="graph-settings-section"><h4>Elementos visíveis</h4><div class="graph-check-grid">'+visibility+'</div></section>'+
    '<div class="graph-settings-footer"><button class="btn" type="button" onclick="resetGraphSettings()">Restaurar padrão</button><span>As alterações também serão aplicadas ao relatório PDF.</span></div></div></details>';
}
function validateGraphSettings(candidate) {
  for(const axis of ['x','y']){
    const min=candidate[axis+'Min']===''?null:Number(candidate[axis+'Min']);
    const max=candidate[axis+'Max']===''?null:Number(candidate[axis+'Max']);
    const tick=candidate[axis+'Tick']===''?null:Number(candidate[axis+'Tick']);
    if(min!==null&&!Number.isFinite(min))return 'Informe um limite mínimo válido no eixo '+axis.toUpperCase()+'.';
    if(max!==null&&!Number.isFinite(max))return 'Informe um limite máximo válido no eixo '+axis.toUpperCase()+'.';
    if(min!==null&&max!==null&&max<=min)return 'O máximo do eixo '+axis.toUpperCase()+' precisa ser maior que o mínimo.';
    if(tick!==null&&(!Number.isFinite(tick)||tick<=0))return 'O intervalo do eixo '+axis.toUpperCase()+' deve ser maior que zero.';
    if(min!==null&&max!==null&&tick!==null&&(max-min)/tick>30)return 'O intervalo do eixo '+axis.toUpperCase()+' está muito pequeno para essa faixa.';
    if(candidate.type==='drc'&&axis==='x'&&((min!==null&&min<=0)||(max!==null&&max<=0)))
      return 'Na escala logarítmica, os limites do eixo X devem ser maiores que zero.';
    if(candidate.type==='drc'&&axis==='x'&&min!==null&&max!==null&&tick!==null&&Math.log10(max/min)/tick>30)
      return 'O intervalo do eixo X está muito pequeno para a faixa logarítmica escolhida.';
  }
  return '';
}
function updateGraphSetting(key,value) {
  if(!graphSettings)return;
  const numeric=['fontSize','symbolSize','lineWidth','axisWidth'].includes(key)||/^(x|y)(Min|Max|Tick)$/.test(key);
  const next=numeric?(value===''?'':Number(value)):value;
  if(numeric&&value!==''&&!Number.isFinite(next))return;
  const candidate={...graphSettings,[key]:next};
  const validation=validateGraphSettings(candidate),message=$('graph-settings-message');
  if(validation){if(message)message.textContent=validation;return;}
  graphSettings=candidate;
  if(key==='palette'){
    if(next==='colorblind')graphSettings.primaryColor='#0072B2';
    else if(next==='mono')graphSettings.primaryColor='#475467';
    else if(next==='prism')graphSettings.primaryColor='#2d6f9f';
  }
  if(message)message.textContent='Personalização aplicada ao gráfico.';
  try{
    const all=JSON.parse(localStorage.getItem('weedlab.statistics.graphSettings')||'{}');
    all[graphSettings.type]=graphSettings;
    localStorage.setItem('weedlab.statistics.graphSettings',JSON.stringify(all));
  }catch{}
  if(lastResult){lastResult.graphSettings=graphSettings;try{localStorage.setItem('weedlab.statistics.lastResult',JSON.stringify(lastResult));}catch{}}
  redrawCurrentGraph();
  const output=$('graph-range-'+key);if(output)output.textContent=String(next);
}
function resetGraphSettings() {
  if(!lastGraphContext)return;
  graphSettings=graphSettingsDefaults(lastGraphContext.type,lastGraphContext.result);
  try{const all=JSON.parse(localStorage.getItem('weedlab.statistics.graphSettings')||'{}');delete all[graphSettings.type];localStorage.setItem('weedlab.statistics.graphSettings',JSON.stringify(all));}catch{}
  const root=$('graph-customizer'),wasOpen=root?.open||false;
  if(root){const wrap=document.createElement('div');wrap.innerHTML=graphSettingsMarkup();root.replaceWith(wrap.firstElementChild);if(wasOpen)$('graph-customizer').open=true;}
  redrawCurrentGraph();
}
function redrawCurrentGraph() {
  if(!lastGraphContext||!graphSettings)return;
  const target=$('result-chart');if(!target)return;
  const context=lastGraphContext,result=context.result;
  if(context.batchOutcomes){
    context.batchOutcomes.forEach((item,index)=>{
      const periodChart=$('result-chart-period-'+index);
      if(periodChart&&item.result?.treatments)periodChart.innerHTML=svgMeanChart(item.result,item.letters||{});
    });
    const first=$('result-chart-period-0');
    lastChart=first?.innerHTML||null;
    return;
  }
  let svg='';
  if(context.type==='anova')svg=svgMeanChart(result,context.letters);
  else if(context.type==='drc')svg=svgDoseResponse(result);
  else if(context.type==='correlation')svg=svgScatter(context.rows,result.xColumn,result.yColumn,result.method==='Pearson');
  else if(context.type==='pca')svg=svgPca(result);
  if(!svg)return;
  target.innerHTML=svg;lastChart=svg;
}
function addGraphCustomizer() {
  const chart=$('result-chart');
  const root=$('results');
  if(!chart||!root||!graphSettings||!lastGraphContext||$('graph-customizer'))return;
  const wrap=document.createElement('div');
  wrap.innerHTML=graphSettingsMarkup();
  const panel=wrap.firstElementChild;
  const tabs=root.querySelector('.result-tabs');
  // Keep the editor outside the tab panels: the chart tab starts hidden by default.
  if(tabs)root.insertBefore(panel,tabs);
  else root.prepend(panel);
}

function svgMeanChart(result,letters={}) {
  const G=graphConfig('anova',result),width=900,height=graphHeight(560),left=86,right=28;
  const top=G.showTitle&&G.title?58:30,bottom=148,plotW=width-left-right,plotH=height-top-bottom;
  const values=result.treatments.flatMap(item=>item.values);
  const minObserved=Math.min(0,...values,...result.treatments.map(item=>item.mean-(item.se||0)));
  const maxObserved=Math.max(...values,...result.treatments.map(item=>item.mean+(item.se||0)));
  const padding=(maxObserved-minObserved||1)*.08;
  const scale=graphAxisScale(minObserved<0?minObserved-padding:0,maxObserved+padding,'y',5,true);
  const y=value=>top+(scale.max-value)/(scale.max-scale.min)*plotH;
  const x=index=>left+(index+.5)*plotW/result.treatments.length;
  const step=plotW/result.treatments.length,barW=Math.min(54,step*.52),zeroY=y(0),plotBottom=top+plotH;
  const xAxisY=Math.max(top,Math.min(plotBottom,zeroY));
  let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Médias por tratamento com opções de visualização">'+
    '<style>text{font-family:Arial,Helvetica,sans-serif;fill:#27364a}.grid{stroke:'+G.gridColor+';stroke-width:1}.axis{stroke:'+G.axisColor+';stroke-width:'+G.axisWidth+'}.tick{stroke:'+G.axisColor+';stroke-width:1}.error{stroke:'+G.errorColor+';stroke-width:'+G.lineWidth+'}.tick-label{font-size:'+G.fontSize+'px;fill:#46566b}.group-label{font-size:'+G.fontSize+'px;fill:#34445a}.axis-label{font-size:'+(G.fontSize+2)+'px;font-weight:600;fill:#26364a}.chart-title{font-size:'+(G.fontSize+4)+'px;font-weight:700;fill:#1f2937}.letter{font-size:'+(G.fontSize+2)+'px;font-weight:700;fill:#1c2c3d}.mean-label{font-size:'+G.fontSize+'px;font-weight:700}</style>'+
    '<rect width="'+width+'" height="'+height+'" fill="'+G.backgroundColor+'"/>'+graphTitleMarkup(width,G);
  scale.ticks.forEach(value=>{
    const yy=y(value);
    if(G.showGrid&&G.showYGrid)svg+='<line class="grid" x1="'+left+'" y1="'+yy+'" x2="'+(width-right)+'" y2="'+yy+'"/>';
    if(G.showYNumbers)svg+='<line class="tick" x1="'+(left-5)+'" x2="'+left+'" y1="'+yy+'" y2="'+yy+'"/><text class="tick-label" x="'+(left-12)+'" y="'+(yy+4)+'" text-anchor="end">'+chartTickFormat(value,scale.step)+'</text>';
  });
  if(G.showYAxis)svg+='<line class="axis" x1="'+left+'" y1="'+top+'" x2="'+left+'" y2="'+plotBottom+'"/>';
  if(G.showXAxis)svg+='<line class="axis" x1="'+left+'" y1="'+xAxisY+'" x2="'+(width-right)+'" y2="'+xAxisY+'"/>';
  result.treatments.forEach((item,index)=>{
    const cx=x(index),meanY=y(item.mean),error=Number.isFinite(item.se)?item.se:0;
    const upperY=y(item.mean+error),lowerY=y(item.mean-error),color=graphPaletteColor(index,G);
    if(G.plotStyle==='bars'){
      const barFill=G.backgroundColor==='#ffffff'?'#dce8f2':G.backgroundColor;
      svg+='<rect x="'+(cx-barW/2)+'" y="'+Math.min(meanY,zeroY)+'" width="'+barW+'" height="'+Math.max(1,Math.abs(zeroY-meanY))+'" rx="2" fill="'+barFill+'" fill-opacity=".55" stroke="'+color+'" stroke-width="1.6"/>';
    }else if(G.plotStyle==='mean')svg+=chartMarker(cx,meanY,Number(G.symbolSize)+1,color,'diamond');
    if(G.showRawPoints)item.values.forEach((value,j)=>{
      const jitterMax=Math.min(10,step*.14),count=item.values.length;
      const jitter=count>1?((j/(count-1))-.5)*2*jitterMax:0;
      svg+=chartMarker(cx+jitter,y(value),G.symbolSize,color,G.markerShape);
    });
    if(G.showErrorBars&&G.plotStyle!=='points'){
      svg+='<line class="error" x1="'+cx+'" x2="'+cx+'" y1="'+upperY+'" y2="'+lowerY+'"/>'+
        '<line class="error" x1="'+(cx-7)+'" x2="'+(cx+7)+'" y1="'+upperY+'" y2="'+upperY+'"/>'+
        '<line class="error" x1="'+(cx-7)+'" x2="'+(cx+7)+'" y1="'+lowerY+'" y2="'+lowerY+'"/>';
    }
    if(G.showMeanValues)svg+='<text class="mean-label" x="'+cx+'" y="'+Math.max(top+13,upperY-8)+'" text-anchor="middle">'+fmt(item.mean,2)+'</text>';
    if(G.showLetters&&letters[item.treatment])svg+='<text class="letter" x="'+cx+'" y="'+Math.max(top+14,upperY-(G.showMeanValues?28:11))+'" text-anchor="middle">'+esc(letters[item.treatment])+'</text>';
    const labelLines=chartLabelLines(item.treatment,result.treatments.length>8?10:16);
    svg+='<text class="group-label" x="'+cx+'" y="'+(plotBottom+22)+'" text-anchor="middle">'+labelLines.map((line,i)=>'<tspan x="'+cx+'" dy="'+(i?13:0)+'">'+esc(line)+'</tspan>').join('')+'</text>';
  });
  if(G.showYTitle)svg+='<text transform="translate(22 '+(top+plotH/2)+') rotate(-90)" text-anchor="middle" class="axis-label">'+esc(G.yLabel)+'</text>';
  if(G.showXTitle)svg+='<text x="'+(left+plotW/2)+'" y="'+(height-32)+'" text-anchor="middle" dominant-baseline="middle" class="axis-label">'+esc(G.xLabel)+'</text>';
  return svg+'</svg>';
}
function renderAnova(result, posthoc, posthocMethod = 'Tukey') {
  const letters = posthoc ? compactLetters(result.treatments, posthoc.comparisons) : {};
  const significanceAlpha = Number(result.alpha || 0.05);
  const anovaSignificant = result.table[0].p < significanceAlpha;
  const terms = result.table.map(item => [
    esc(item.source), item.df, fmt(item.ss, 4), fmt(item.ms, 4), item.f === null ? '—' : fmt(item.f, 3), pFmt(item.p),
  ]);
  let html = '<div class="result-block"><div class="metric-grid">' +
    metric('F de tratamentos', fmt(result.table[0].f, 3)) +
    metric('Valor-p', pFmt(result.table[0].p)) +
    metric('CV experimental', fmt(result.cv, 2) + '%') +
    '</div><div class="note">Delineamento: ' + result.design + ' · ' + result.n + ' observações · ' + result.treatments.length + ' tratamentos · média geral: ' + fmt(result.grandMean, 4) + '.</div></div>';
  html += '<div class="result-block"><h3 class="result-title">Tabela de análise de variância</h3>' +
    table(['Fonte de variação', 'GL', 'SQ', 'QM', 'F', 'Valor-p'], terms) +
    '<div class="chart-caption">SQ: soma de quadrados; QM: quadrado médio; GL: graus de liberdade.</div></div>';
  if (dataset.meta?.source === 'evaluation-sheet') {
    const meta = dataset.meta;
    const context = [
      'Origem: ficha "' + (meta.sheetTitle || dataset.name) + '"',
      meta.species || '',
      meta.crop || '',
      meta.variableName || '',
      meta.periodLabel || '',
      meta.unit || '',
    ].filter(Boolean).join(' · ');
    html += '<div class="result-block"><div class="note">' + esc(context) + '</div>' +
      (meta.factorialWarning ? '<div class="warning">' + esc(meta.factorialWarning) + '</div>' : '') +
      '</div>';
  }

  html += '<div class="result-block"><h3 class="result-title">Estatística descritiva por tratamento</h3>' +
    table(['Tratamento', 'n', 'Média', 'DP', 'EP'], result.treatments.map(t => [
      esc(t.treatment), t.n, fmt(t.mean, 4), fmt(t.sd, 4), fmt(t.se, 4),
    ])) + '</div>';

  let comparisonContent = '';
  if (posthoc) {
    const orderedMeans = result.treatments.slice().sort((a, b) => b.mean - a.mean);
    const isTukey = String(posthoc.method).toLowerCase().includes('tukey');
    const equalReplication = result.treatments.every(item => item.n === result.treatments[0].n);
    const dms = isTukey && equalReplication
      ? posthoc.criticalValue * Math.sqrt(result._internal.msError / result.treatments[0].n)
      : null;
    const fValue = result.table[0].f;
    const fP = result.table[0].p;
    const fMark = fP < 0.01 ? '**' : fP < 0.05 ? '*' : 'ns';
    const testLabel = isTukey ? 'Tukey a ' + fmt(significanceAlpha * 100, 0) + '%' : posthoc.method;

    // Agronomic-paper convention: one treatment column and one response column,
    // with the grouping letter attached directly to the mean value.
    const meanRows = orderedMeans.map(item => [
      esc(item.treatment),
      fmt(item.mean, 2) + ' <strong>' + esc(letters[item.treatment] || '—') + '</strong>',
    ]);
    meanRows.push(
      ['F tratamentos', fmt(fValue, 2) + fMark],
      ['CV (%)', fmt(result.cv, 2)],
      ['DMS (' + (isTukey ? 'Tukey; ' + fmt(significanceAlpha * 100, 0) + '%' : esc(posthoc.method)) + ')',
        isTukey
          ? (dms === null ? 'Variável por par (Tukey–Kramer)' : fmt(dms, 2))
          : '—'],
    );
    comparisonContent += table(
      ['Tratamentos', esc(result.responseColumn || 'Média da variável resposta')],
      meanRows,
    );

    if (isTukey) {
      comparisonContent += '<div class="chart-caption">Médias seguidas por mesma letra, na coluna, não diferem entre si pelo teste de Tukey (p ≤ ' +
        fmt(significanceAlpha, 2) + ').' +
        (dms === null ? ' Como o número de repetições é desigual, o procedimento utiliza o ajuste de Tukey–Kramer e a diferença crítica varia entre pares.' : '') +
        ' * e ** indicam efeito de tratamentos significativo a 5% e 1%, respectivamente; ns = não significativo.</div>';
    } else {
      comparisonContent += '<div class="chart-caption">Médias seguidas por mesma letra, na coluna, não diferem entre si pelo teste de ' +
        esc(posthoc.method) + ' a ' + fmt(significanceAlpha * 100, 0) + '% de probabilidade.</div>';
    }

    const highest = orderedMeans[0];
    comparisonContent += '<div class="note"><strong>Interpretação:</strong> a ANOVA indicou efeito significativo de tratamentos (F(' +
      result.table[0].df + ', ' + result._internal.dfError + ') = ' + fmt(fValue, 3) +
      '; p ' + pFmt(fP) + '). A maior média numérica foi observada em ' + esc(highest.treatment) +
      ' (' + fmt(highest.mean, 2) + ' ' + esc(letters[highest.treatment] || '—') +
      '). Tratamentos que compartilham ao menos uma letra não diferem estatisticamente entre si pelo teste selecionado.</div>';
  } else if (!anovaSignificant) {
    comparisonContent += '<div class="note"><strong>Interpretação:</strong> não foi detectado efeito significativo de tratamentos pela ANOVA ao nível de ' +
      fmt(significanceAlpha * 100, 1) + '% (F(' + result.table[0].df + ', ' + result._internal.dfError +
      ') = ' + fmt(result.table[0].f, 3) + '; p = ' + pFmt(result.table[0].p) +
      '). Portanto, não foi realizado teste de comparação de médias.</div>';
  } else if (posthocMethod === 'none') {
    comparisonContent += '<div class="note"><strong>Interpretação:</strong> a ANOVA indicou efeito significativo de tratamentos (F(' +
      result.table[0].df + ', ' + result._internal.dfError + ') = ' + fmt(result.table[0].f, 3) +
      '; p ' + pFmt(result.table[0].p) +
      '), mas o teste de comparação de médias foi desativado na configuração. Selecione Tukey ou Duncan para obter o agrupamento por letras.</div>';
  } else {
    comparisonContent += '<div class="note">A ANOVA indicou efeito significativo de tratamentos, mas não foi possível gerar o agrupamento do teste selecionado.</div>';
  }
  html += '<div class="result-block"><h3 class="result-title">Teste de comparação de médias · ' +
    (posthoc ? esc(posthoc.method) : 'interpretação') + '</h3>' + comparisonContent + '</div>';

  html += '<div class="result-block"><h3 class="result-title">Médias por grupo e variabilidade</h3><div class="chartbox" id="result-chart">' +
    svgMeanChart(result, letters) + '</div><div class="chart-caption">Colunas: médias dos grupos. Barras: erro-padrão (EP). Pontos: observações individuais. Letras: agrupamentos do teste de médias, quando realizado.</div></div>';
  if (result.diagnostics.warning) html += '<div class="result-block"><div class="warning">' + esc(result.diagnostics.warning) + '</div></div>';
  html += '<div class="result-block"><div class="note">A interpretação pressupõe que o delineamento e as pressuposições do modelo sejam adequados; os diagnósticos dos resíduos ainda devem ser verificados.</div></div>';
  return html;
}
function svgScatter(rows,xColumn,yColumn,line=true) {
  const G=graphConfig('correlation',{xColumn,yColumn});
  const values=rows.map(row=>({x:stats.number(row[xColumn]),y:stats.number(row[yColumn])}));
  const width=900,height=graphHeight(500),left=86,right=30,top=G.showTitle&&G.title?58:28,bottom=82;
  const xMin=Math.min(...values.map(v=>v.x)),xMax=Math.max(...values.map(v=>v.x)),yMin=Math.min(...values.map(v=>v.y)),yMax=Math.max(...values.map(v=>v.y));
  const xScale=graphAxisScale(xMin-(xMax-xMin||1)*.08,xMax+(xMax-xMin||1)*.08,'x',5);
  const yScale=graphAxisScale(yMin-(yMax-yMin||1)*.08,yMax+(yMax-yMin||1)*.08,'y',5);
  const plotW=width-left-right,plotH=height-top-bottom,px=v=>left+(v-xScale.min)/(xScale.max-xScale.min)*plotW,py=v=>top+(yScale.max-v)/(yScale.max-yScale.min)*plotH;
  let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Diagrama de dispersão">'+
    '<style>text{font-family:Arial,Helvetica,sans-serif;fill:#27364a}.grid{stroke:'+G.gridColor+';stroke-width:1}.axis{stroke:'+G.axisColor+';stroke-width:'+G.axisWidth+'}.tick{stroke:'+G.axisColor+';stroke-width:1}.tick-label{font-size:'+G.fontSize+'px;fill:#46566b}.axis-label{font-size:'+(G.fontSize+2)+'px;font-weight:600;fill:#26364a}.chart-title{font-size:'+(G.fontSize+4)+'px;font-weight:700;fill:#1f2937}.trend{stroke:'+G.curveColor+';stroke-width:'+G.lineWidth+';fill:none}</style>'+
    '<rect width="'+width+'" height="'+height+'" fill="'+G.backgroundColor+'"/>'+graphTitleMarkup(width,G);
  yScale.ticks.forEach(value=>{
    const yy=py(value);
    if(G.showGrid&&G.showYGrid)svg+='<line class="grid" x1="'+left+'" x2="'+(width-right)+'" y1="'+yy+'" y2="'+yy+'"/>';
    if(G.showYNumbers)svg+='<line class="tick" x1="'+(left-5)+'" x2="'+left+'" y1="'+yy+'" y2="'+yy+'"/><text class="tick-label" x="'+(left-12)+'" y="'+(yy+4)+'" text-anchor="end">'+chartTickFormat(value,yScale.step)+'</text>';
  });
  xScale.ticks.forEach(value=>{
    const xx=px(value);
    if(G.showGrid&&G.showXGrid)svg+='<line class="grid" x1="'+xx+'" x2="'+xx+'" y1="'+top+'" y2="'+(height-bottom)+'"/>';
    if(G.showXNumbers)svg+='<line class="tick" x1="'+xx+'" x2="'+xx+'" y1="'+(height-bottom)+'" y2="'+(height-bottom+5)+'"/><text class="tick-label" x="'+xx+'" y="'+(height-bottom+22)+'" text-anchor="middle">'+chartTickFormat(value,xScale.step)+'</text>';
  });
  if(G.showYAxis)svg+='<line class="axis" x1="'+left+'" y1="'+top+'" x2="'+left+'" y2="'+(height-bottom)+'"/>';
  if(G.showXAxis)svg+='<line class="axis" x1="'+left+'" y1="'+(height-bottom)+'" x2="'+(width-right)+'" y2="'+(height-bottom)+'"/>';
  if(line&&G.showTrend&&values.length>1){
    const mx=values.reduce((sum,v)=>sum+v.x,0)/values.length,my=values.reduce((sum,v)=>sum+v.y,0)/values.length;
    const denom=values.reduce((sum,v)=>sum+(v.x-mx)**2,0),slope=denom>0?values.reduce((sum,v)=>sum+(v.x-mx)*(v.y-my),0)/denom:0,intercept=my-slope*mx;
    svg+='<path class="trend" d="M '+px(xScale.min)+' '+py(intercept+slope*xScale.min)+' L '+px(xScale.max)+' '+py(intercept+slope*xScale.max)+'"/>';
  }
  if(G.showRawPoints)values.forEach(v=>svg+='<g>'+chartMarker(px(v.x),py(v.y),G.symbolSize,G.primaryColor,G.markerShape)+'<title>'+esc(xColumn)+': '+fmt(v.x,4)+' · '+esc(yColumn)+': '+fmt(v.y,4)+'</title></g>');
  if(G.showXTitle)svg+='<text x="'+(left+plotW/2)+'" y="'+(height-32)+'" text-anchor="middle" dominant-baseline="middle" class="axis-label">'+esc(G.xLabel)+'</text>';
  if(G.showYTitle)svg+='<text transform="translate(22 '+(top+plotH/2)+') rotate(-90)" text-anchor="middle" class="axis-label">'+esc(G.yLabel)+'</text>';
  return svg+'</svg>';
}
function renderCorrelation(result) {
  return '<div class="result-block"><div class="metric-grid">' +
    metric('Coeficiente (' + result.method + ')', fmt(result.coefficient, 4)) +
    metric('Valor-p', pFmt(result.p)) + metric('n', result.n) + '</div>' +
    '<div class="note">' + (Math.abs(result.coefficient) >= .7 ? 'Associação forte' : Math.abs(result.coefficient) >= .4 ? 'Associação moderada' : 'Associação fraca') +
    (result.coefficient > 0 ? ' e positiva' : result.coefficient < 0 ? ' e negativa' : '') +
    (result.p < .05 ? ', estatisticamente significativa' : ', sem significância estatística') +
    ' ao nível de 5%. Correlação não demonstra causalidade.</div></div>' +
    '<div class="result-block"><h3 class="result-title">Diagrama de dispersão</h3><div class="chartbox" id="result-chart">' +
    svgScatter(dataset.rows, result.xColumn, result.yColumn, result.method === 'Pearson') +
    '</div><div class="chart-caption">A linha vermelha representa uma tendência linear visual; para Spearman, a inferência é baseada em postos.</div></div>';
}
function renderChi(result) {
  const body = result.observed.map((row, i) =>
    [esc(result.rowLevels[i]), ...row.map(value => value), result.rowTotals[i]]
  );
  return '<div class="result-block"><div class="metric-grid">' +
    metric('χ²', fmt(result.statistic, 4)) + metric('Graus de liberdade', result.df) +
    metric('Valor-p', pFmt(result.p)) + '</div>' +
    '<div class="note">' + (result.p < .05 ? 'Foi detectada associação estatística entre as variáveis categóricas.' : 'Não foi detectada associação estatística entre as variáveis categóricas.') +
    ' A interpretação depende da independência das observações e das frequências esperadas.</div></div>' +
    '<div class="result-block"><h3 class="result-title">Frequências observadas</h3>' +
    table([esc(result.rowColumn), ...result.colLevels.map(esc), 'Total'], body.concat([['Total', ...result.colTotals, result.total]])) +
    '<h3 class="result-title" style="margin-top:14px">Frequências esperadas</h3>' +
    table([esc(result.rowColumn), ...result.colLevels.map(esc)], result.expected.map((row, i) => [esc(result.rowLevels[i]), ...row.map(value => fmt(value, 2))])) +
    (result.warnings.length ? '<div class="warning">' + result.warnings.map(esc).join(' ') + '</div>' : '') + '</div>';
}
function svgPca(result) {
  const G=graphConfig('pca',result),pc1=result.scores.map(item=>item.scores.PC1),pc2=result.scores.map(item=>item.scores.PC2);
  const xMin=Math.min(...pc1),xMax=Math.max(...pc1),yMin=Math.min(...pc2),yMax=Math.max(...pc2);
  const xScale=graphAxisScale(xMin-(xMax-xMin||1)*.15,xMax+(xMax-xMin||1)*.15,'x',5),yScale=graphAxisScale(yMin-(yMax-yMin||1)*.15,yMax+(yMax-yMin||1)*.15,'y',5);
  const width=900,height=graphHeight(500),left=86,right=30,top=G.showTitle&&G.title?58:28,bottom=82,plotW=width-left-right,plotH=height-top-bottom;
  const px=v=>left+(v-xScale.min)/(xScale.max-xScale.min)*plotW,py=v=>top+(yScale.max-v)/(yScale.max-yScale.min)*plotH;
  let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Scores da análise de componentes principais">'+
    '<style>text{font-family:Arial,Helvetica,sans-serif;fill:#27364a}.grid{stroke:'+G.gridColor+';stroke-width:1}.zero{stroke:'+G.axisColor+';stroke-width:1.1;stroke-dasharray:4 4}.axis{stroke:'+G.axisColor+';stroke-width:'+G.axisWidth+'}.tick{stroke:'+G.axisColor+';stroke-width:1}.tick-label{font-size:'+G.fontSize+'px;fill:#46566b}.axis-label{font-size:'+(G.fontSize+2)+'px;font-weight:600;fill:#26364a}.chart-title{font-size:'+(G.fontSize+4)+'px;font-weight:700;fill:#1f2937}</style>'+
    '<rect width="'+width+'" height="'+height+'" fill="'+G.backgroundColor+'"/>'+graphTitleMarkup(width,G);
  yScale.ticks.forEach(value=>{
    const yy=py(value);
    if(G.showGrid&&G.showYGrid)svg+='<line class="grid" x1="'+left+'" x2="'+(width-right)+'" y1="'+yy+'" y2="'+yy+'"/>';
    if(G.showYNumbers)svg+='<line class="tick" x1="'+(left-5)+'" x2="'+left+'" y1="'+yy+'" y2="'+yy+'"/><text class="tick-label" x="'+(left-12)+'" y="'+(yy+4)+'" text-anchor="end">'+chartTickFormat(value,yScale.step)+'</text>';
  });
  xScale.ticks.forEach(value=>{
    const xx=px(value);
    if(G.showGrid&&G.showXGrid)svg+='<line class="grid" x1="'+xx+'" x2="'+xx+'" y1="'+top+'" y2="'+(height-bottom)+'"/>';
    if(G.showXNumbers)svg+='<line class="tick" x1="'+xx+'" x2="'+xx+'" y1="'+(height-bottom)+'" y2="'+(height-bottom+5)+'"/><text class="tick-label" x="'+xx+'" y="'+(height-bottom+22)+'" text-anchor="middle">'+chartTickFormat(value,xScale.step)+'</text>';
  });
  if(G.showOrigin&&xScale.min<0&&xScale.max>0)svg+='<line class="zero" x1="'+px(0)+'" x2="'+px(0)+'" y1="'+top+'" y2="'+(height-bottom)+'"/>';
  if(G.showOrigin&&yScale.min<0&&yScale.max>0)svg+='<line class="zero" x1="'+left+'" x2="'+(width-right)+'" y1="'+py(0)+'" y2="'+py(0)+'"/>';
  if(G.showYAxis)svg+='<line class="axis" x1="'+left+'" x2="'+left+'" y1="'+top+'" y2="'+(height-bottom)+'"/>';
  if(G.showXAxis)svg+='<line class="axis" x1="'+left+'" x2="'+(width-right)+'" y1="'+(height-bottom)+'" y2="'+(height-bottom)+'"/>';
  if(G.showRawPoints)result.scores.forEach((item,index)=>svg+='<g>'+chartMarker(px(item.scores.PC1),py(item.scores.PC2),G.symbolSize,G.primaryColor,G.markerShape)+'<title>Observação '+(index+1)+'</title></g>');
  if(G.showXTitle)svg+='<text x="'+(left+plotW/2)+'" y="'+(height-32)+'" text-anchor="middle" dominant-baseline="middle" class="axis-label">'+esc(G.xLabel)+' ('+fmt(result.components[0].varianceExplained,1)+'%)</text>';
  if(G.showYTitle)svg+='<text transform="translate(22 '+(top+plotH/2)+') rotate(-90)" text-anchor="middle" class="axis-label">'+esc(G.yLabel)+' ('+fmt(result.components[1].varianceExplained,1)+'%)</text>';
  return svg+'</svg>';
}
function renderPca(result) {
  return '<div class="result-block"><div class="metric-grid">' +
    metric('Variância PC1', fmt(result.components[0].varianceExplained, 2) + '%') +
    metric('Variância PC2', fmt(result.components[1].varianceExplained, 2) + '%') +
    metric('Acumulada PC1 + PC2', fmt(result.components[1].cumulativeVariance, 2) + '%') +
    '</div><div class="note">PCA realizada com ' + result.n + ' observações e ' + result.columns.length + ' variáveis. ' +
    esc(result.method) + '.</div></div>' +
    '<div class="result-block"><h3 class="result-title">Scores · PC1 × PC2</h3><div class="chartbox" id="result-chart">' + svgPca(result) +
    '</div><div class="chart-caption">Cada ponto representa uma observação. A identificação por grupos poderá ser configurada na próxima etapa.</div></div>' +
    '<div class="result-block"><h3 class="result-title">Autovalores e variância explicada</h3>' +
    table(['Componente', 'Autovalor', 'Variância (%)', 'Acumulada (%)'], result.components.map(c=>[
      c.component,fmt(c.eigenvalue,4),fmt(c.varianceExplained,2),fmt(c.cumulativeVariance,2)
    ])) + '<h3 class="result-title" style="margin-top:14px">Loadings</h3>' +
    table(['Variável','PC1','PC2'],result.columns.map(col=>[
      esc(col),fmt(result.components[0].loadings[col],3),fmt(result.components[1].loadings[col],3)
    ]))+'</div>';
}
function svgDoseResponse(result) {
  const G=graphConfig('drc',result),allX=result.observations.map(item=>item.x);
  const allY=result.observations.map(item=>item.y).concat(result.curve.map(item=>item.response));
  const minX=Math.min(...allX),maxX=Math.max(...allX),minY=Math.min(...allY),maxY=Math.max(...allY),pad=(maxY-minY||1)*.08;
  const yScale=graphAxisScale(minY-pad,maxY+pad,'y',5),xScale=graphLogAxisScale(minX,maxX);
  const width=900,height=graphHeight(560),left=88,right=32,top=G.showTitle&&G.title?60:32,bottom=96,plotW=width-left-right,plotH=height-top-bottom,bottomY=height-bottom;
  const px=v=>left+(Math.log10(v)-xScale.logMin)/(xScale.logMax-xScale.logMin)*plotW,py=v=>top+(yScale.max-v)/(yScale.max-yScale.min)*plotH;
  const line=result.curve.map((point,index)=>(index?'L':'M')+px(point.dose).toFixed(2)+' '+py(point.response).toFixed(2)).join(' ');
  let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Curva dose-resposta com ajustes personalizados">'+
    '<style>text{font-family:Arial,Helvetica,sans-serif;fill:#27364a}.grid{stroke:'+G.gridColor+';stroke-width:1}.minor-grid{stroke:'+G.gridColor+';stroke-width:.75;opacity:.55}.axis{stroke:'+G.axisColor+';stroke-width:'+G.axisWidth+'}.tick{stroke:'+G.axisColor+';stroke-width:1}.tick-label{font-size:'+G.fontSize+'px;fill:#46566b}.axis-label{font-size:'+(G.fontSize+2)+'px;font-weight:600;fill:#26364a}.chart-title{font-size:'+(G.fontSize+4)+'px;font-weight:700;fill:#1f2937}.curve{fill:none;stroke:'+G.curveColor+';stroke-width:'+G.lineWidth+';stroke-linecap:round;stroke-linejoin:round}.ed-line{stroke:'+G.errorColor+';stroke-width:'+G.axisWidth+';stroke-dasharray:6 4}.ed-label{font-size:'+G.fontSize+'px;font-weight:700;fill:'+G.errorColor+'}</style>'+
    '<rect width="'+width+'" height="'+height+'" fill="'+G.backgroundColor+'"/>'+graphTitleMarkup(width,G);
  yScale.ticks.forEach(value=>{
    const yy=py(value);
    if(G.showGrid&&G.showYGrid)svg+='<line class="grid" x1="'+left+'" x2="'+(width-right)+'" y1="'+yy+'" y2="'+yy+'"/>';
    if(G.showYNumbers)svg+='<line class="tick" x1="'+(left-5)+'" x2="'+left+'" y1="'+yy+'" y2="'+yy+'"/><text class="tick-label" x="'+(left-12)+'" y="'+(yy+4)+'" text-anchor="end">'+chartTickFormat(value,yScale.step)+'</text>';
  });
  for(let exponent=Math.floor(xScale.logMin);exponent<=Math.ceil(xScale.logMax);exponent++){
    [2,5].forEach(multiplier=>{
      const value=multiplier*Math.pow(10,exponent);
      if(value<=xScale.min||value>=xScale.max)return;
      const xx=px(value);
      if(G.showGrid&&G.showXGrid)svg+='<line class="minor-grid" x1="'+xx+'" x2="'+xx+'" y1="'+top+'" y2="'+bottomY+'"/>';
      svg+='<line class="tick" x1="'+xx+'" x2="'+xx+'" y1="'+bottomY+'" y2="'+(bottomY+4)+'"/>';
    });
  }
  xScale.ticks.forEach(value=>{
    const xx=px(value);
    if(G.showGrid&&G.showXGrid)svg+='<line class="grid" x1="'+xx+'" x2="'+xx+'" y1="'+top+'" y2="'+bottomY+'"/>';
    if(G.showXNumbers)svg+='<line class="tick" x1="'+xx+'" x2="'+xx+'" y1="'+bottomY+'" y2="'+(bottomY+5)+'"/><text class="tick-label" x="'+xx+'" y="'+(bottomY+22)+'" text-anchor="middle">'+fmt(value,value<1?3:value<10?2:0)+'</text>';
  });
  if(G.showYAxis)svg+='<line class="axis" x1="'+left+'" x2="'+left+'" y1="'+top+'" y2="'+bottomY+'"/>';
  if(G.showXAxis)svg+='<line class="axis" x1="'+left+'" x2="'+(width-right)+'" y1="'+bottomY+'" y2="'+bottomY+'"/>';
  if(G.showCurve)svg+='<path class="curve" d="'+line+'"/>';
  if(G.showRawPoints)result.observations.forEach(point=>svg+='<g>'+chartMarker(px(point.x),py(point.y),G.symbolSize,G.primaryColor,G.markerShape)+'<title>Dose: '+fmt(point.x,4)+' · Resposta: '+fmt(point.y,4)+'</title></g>');
  const ed50=Number(result.parameters.ed50);
  if(G.showEd50&&Number.isFinite(ed50)&&ed50>=xScale.min&&ed50<=xScale.max){
    const edX=px(ed50),middle=(Number(result.parameters.bottom)+Number(result.parameters.top))/2;
    svg+='<line class="ed-line" x1="'+edX+'" x2="'+edX+'" y1="'+top+'" y2="'+bottomY+'"/>'+
      '<text class="ed-label" x="'+Math.max(left+35,Math.min(width-right-35,edX))+'" y="'+(top+16)+'" text-anchor="middle">ED50 · '+fmt(ed50,3)+'</text>';
    if(Number.isFinite(middle))svg+='<circle cx="'+edX+'" cy="'+py(middle)+'" r="'+(G.symbolSize+.5)+'" fill="'+G.errorColor+'" stroke="#fff" stroke-width="1.3"/>';
  }
  if(G.showXTitle)svg+='<text x="'+(left+plotW/2)+'" y="'+(height-36)+'" text-anchor="middle" dominant-baseline="middle" class="axis-label">'+esc(G.xLabel)+' (escala logarítmica)</text>';
  if(G.showYTitle)svg+='<text transform="translate(22 '+(top+plotH/2)+') rotate(-90)" text-anchor="middle" class="axis-label">'+esc(G.yLabel)+'</text>';
  return svg+'</svg>';
}
function renderDrc(result) {
  return '<div class="result-block"><div class="metric-grid">' +
    metric('ED50', fmt(result.ed.ED50, 4)) + metric('R²', fmt(result.fit.r2, 4)) +
    metric('AIC', fmt(result.fit.aic, 3)) + '</div>' +
    '<div class="note">Modelo ' + result.model + ' · ' + result.observations.length + ' observações com doses positivas · ' +
    (result.fit.converged ? 'convergência numérica confirmada' : 'convergência não confirmada') + '.</div>' +
    result.warnings.map(w=>'<div class="warning">'+esc(w)+'</div>').join('') + '</div>' +
    '<div class="result-block"><h3 class="result-title">Curva ajustada e observações</h3><div class="chartbox" id="result-chart">' +
    svgDoseResponse(result) + '</div><div class="chart-caption">A curva é representada em escala logarítmica no eixo de dose. A linha vertical indica a estimativa de ED50.</div></div>' +
    '<div class="result-block"><h3 class="result-title">Parâmetros do modelo</h3>' +
    table(['Parâmetro','Estimativa'],Object.entries(result.parameters).map(([key,value])=>[esc(key),fmt(value,5)])) +
    '<h3 class="result-title" style="margin-top:14px">Doses efetivas estimadas</h3>' +
    table(['Parâmetro','Dose estimada'],Object.entries(result.ed).map(([key,value])=>[esc(key),fmt(value,5)])) +
    '<div class="warning">As estimativas de dose efetiva ainda não incluem intervalos de confiança. Não use os resultados sem avaliar a qualidade do ajuste e a adequação do modelo.</div></div>';
}

function factorialTukeyGroups(result, groups, alpha) {
  if (groups.length < 2) return null;
  if (groups.length > 30) return { skipped: true, reason: 'Mais de 30 níveis: a tabela de médias será exibida sem agrupamento de letras para evitar uma comparação excessivamente extensa.' };
  const posthoc = stats.tukey({ _internal: result._internal, treatments: groups }, alpha);
  return {
    posthoc,
    letters: compactLetters(groups, posthoc.comparisons),
    dms: posthoc.criticalValue * Math.sqrt(result._internal.msError / groups[0].n),
  };
}
function factorialPosthoc(result, alpha, method) {
  if (method === 'none') return [];
  const comparisons = [];
  result.factorColumns.forEach((factor, factorIndex) => {
    const interactions = result.effectTerms.filter(term =>
      term.indices.length >= 2 && term.indices.includes(factorIndex) && term.p < alpha
    );
    if (!interactions.length) {
      const mainEffect = result.effectTerms.find(term =>
        term.indices.length === 1 && term.indices[0] === factorIndex
      );
      if (mainEffect?.p >= alpha) return;
      const groups = result.factorSummaries[factor];
      const grouped = factorialTukeyGroups(result, groups, alpha);
      if (grouped) comparisons.push({
        type: 'main', factor, groups, ...grouped,
      });
      return;
    }

    const highestOrder = Math.max(...interactions.map(term => term.indices.length));
    const relevant = interactions.filter(term => term.indices.length === highestOrder);
    for (const interaction of relevant) {
      const contextIndices = interaction.indices.filter(index => index !== factorIndex);
      let contexts = [[]];
      contextIndices.forEach(index => {
        contexts = contexts.flatMap(prefix =>
          result.factorLevels[index].map(level => [...prefix, level])
        );
      });
      for (const contextValues of contexts) {
        const contextRows = result.observations.filter(observation =>
          contextIndices.every((index, position) =>
            observation.factorValues[index] === contextValues[position]
          )
        );
        const groups = result.factorLevels[factorIndex].map(level => {
          const values = contextRows
            .filter(observation => observation.factorValues[factorIndex] === level)
            .map(observation => observation.response);
          return {
            treatment: level, n: values.length, mean: values.reduce((sum, value) => sum + value, 0) / values.length,
            values,
          };
        });
        if (groups.some(group => !group.n)) continue;
        const grouped = factorialTukeyGroups(result, groups, alpha);
        if (grouped) comparisons.push({
          type: 'simple', factor,
          context: contextIndices.map((index, position) => ({
            factor: result.factorColumns[index], level: contextValues[position],
          })),
          interaction: interaction.source,
          groups, ...grouped,
        });
      }
    }
  });
  return comparisons;
}
function renderFactorialTukey(comparison, result, alpha) {
  if (comparison.skipped) {
    return '<div class="result-block"><h3 class="result-title">Comparação de médias · ' +
      esc(comparison.factor) + '</h3><div class="warning">' + esc(comparison.reason) + '</div></div>';
  }
  const heading = comparison.type === 'main'
    ? 'Efeito principal de ' + comparison.factor
    : 'Efeito simples de ' + comparison.factor + ' dentro de ' +
      comparison.context.map(item => item.factor + ' = ' + item.level).join(' · ');
  const responseLabel = result.responseColumn || 'Média da variável resposta';
  const rows = comparison.groups.slice().sort((a, b) => b.mean - a.mean).map(group => [
    esc(group.treatment),
    fmt(group.mean, 2) + ' <strong>' + esc(comparison.letters[group.treatment] || '—') + '</strong>',
  ]);
  rows.push(['CV (%)', fmt(result.cv, 2)]);
  rows.push(['DMS (Tukey; ' + fmt(alpha * 100, 0) + '%)', fmt(comparison.dms, 2)]);
  return '<div class="result-block"><h3 class="result-title">' + esc(heading) + '</h3>' +
    table([esc(comparison.factor), esc(responseLabel)], rows) +
    '<div class="chart-caption">Médias seguidas pela mesma letra minúscula, na coluna, não diferem entre si pelo teste de Tukey (p ≤ ' +
    fmt(alpha, 2) + '). ' +
    (comparison.type === 'simple' ? 'A comparação é feita dentro dos níveis indicados dos demais fatores.' : 'Comparação das médias marginais do fator.') +
    '</div></div>';
}
function renderFactorialAnova(result, alpha = 0.05, method = 'Tukey') {
  const terms = result.table.map(item => [
    esc(item.source), item.df, fmt(item.ss, 4), fmt(item.ms, 4),
    item.f === null ? '—' : fmt(item.f, 3), pFmt(item.p),
  ]);
  const effectsSignificant = result.effectTerms.filter(term => term.p < alpha);
  const interactionsSignificant = effectsSignificant.filter(term => term.indices.length >= 2);
  const mainRows = result.factorColumns.map((factor, index) => {
    const term = result.effectTerms.find(item => item.indices.length === 1 && item.indices[0] === index);
    return [esc(factor), fmt(term.f, 3), pFmt(term.p), term.p < alpha ? 'Significativo' : 'Não significativo'];
  });
  const comparisonResults = factorialPosthoc(result, alpha, method);
  let interpretation;
  if (!effectsSignificant.length) {
    interpretation = 'Não foram detectados efeitos principais ou interações significativas ao nível de ' +
      fmt(alpha * 100, 1) + '%. Não há comparação de médias a apresentar.';
  } else if (interactionsSignificant.length) {
    interpretation = 'Foram detectadas interações significativas: ' +
      interactionsSignificant.map(term => esc(term.source) + ' (p ' + pFmt(term.p) + ')').join('; ') +
      '. Nessa situação, os efeitos principais devem ser interpretados com cautela; por isso, são apresentadas comparações de efeitos simples nos níveis dos fatores envolvidos.';
  } else {
    interpretation = 'Foram detectados efeitos principais significativos: ' +
      effectsSignificant.map(term => esc(term.source) + ' (p ' + pFmt(term.p) + ')').join('; ') +
      '. As comparações de médias são apresentadas para os fatores significativos.';
  }
  const combinationRows = result.cellMeans.map(cell => [
    ...cell.factorValues.map(esc),
    fmt(cell.mean, 2) + ' ± ' + fmt(cell.se, 2),
  ]);
  let html = '<div class="result-block"><div class="metric-grid">' +
    metric('Fatores', result.factorColumns.length) +
    metric('Combinações', result.cellMeans.length) +
    metric('CV experimental', fmt(result.cv, 2) + '%') +
    '</div><div class="note">ANOVA fatorial ' + result.factorColumns.length + ' fatores · delineamento ' +
    esc(result.design) + ' · ' + result.n + ' observações · ' + fmt(alpha * 100, 0) +
    '% de significância.</div></div>' +
    '<div class="result-block"><h3 class="result-title">Tabela de análise de variância fatorial</h3>' +
    table(['Fonte de variação', 'GL', 'SQ', 'QM', 'F', 'Valor-p'], terms) +
    '<div class="chart-caption">Os termos de interação são apresentados como produto dos fatores (×). O resíduo é utilizado como denominador dos testes F.</div></div>' +
    '<div class="result-block"><h3 class="result-title">Efeitos principais</h3>' +
    table(['Fator', 'F', 'Valor-p', 'Conclusão'], mainRows) + '</div>' +
    '<div class="result-block"><h3 class="result-title">Interpretação</h3><div class="note">' + interpretation + '</div></div>';

  if (method === 'none') {
    html += '<div class="result-block"><div class="note">O teste de comparação de médias foi desativado na configuração.</div></div>';
  } else if (!comparisonResults.length) {
    html += '<div class="result-block"><div class="note">Nenhuma comparação de médias foi necessária ao nível de significância selecionado.</div></div>';
  } else {
    html += '<div class="result-block"><h3 class="result-title">Comparação de médias · Tukey</h3>' +
      '<div class="note">Quando uma interação é significativa, as comparações são feitas para os efeitos simples correspondentes, mantendo fixos os demais fatores envolvidos. Quando não há interação significativa envolvendo um fator, o teste é aplicado às suas médias marginais.</div></div>' +
      comparisonResults.map(item => renderFactorialTukey(item, result, alpha)).join('');
  }
  html += '<div class="result-block"><h3 class="result-title">Médias das combinações fatoriais</h3>' +
    table([...result.factorColumns.map(esc), esc(result.responseColumn || 'Média ± EP')], combinationRows) +
    '<div class="chart-caption">Valores apresentados como média ± erro-padrão do modelo. Esta tabela mostra todas as combinações dos níveis dos fatores.</div></div>';
  if (result.diagnostics.warning) html += '<div class="result-block"><div class="warning">' + esc(result.diagnostics.warning) + '</div></div>';
  html += '<div class="result-block"><div class="note">A interpretação pressupõe delineamento corretamente informado, independência das observações e adequação das pressuposições do modelo. Verifique os resíduos antes de concluir.</div></div>';
  return html;
}

function renderResults(html, subtitle, chart) {
  showResultsScreen(html, subtitle);
  lastChart = chart || $('result-chart')?.innerHTML || null;
}
function runAnalysis() {
  evaluationBatch = null;
  graphSettings=null; lastGraphContext=null; graphZoom=1;
  if (!dataset) { status('Importe os dados antes de executar uma análise.', true); return; }
  try {
    let result, html, posthoc = null;
    if (mode === 'anova') {
      const design = $('stat-design').value;
      const responseColumn = $('stat-response').value;
      const alpha = Number($('stat-alpha').value);
      const analysisType = $('stat-analysis-type')?.value || 'oneway';
      if (analysisType === 'factorial') {
        const factorColumns = ['stat-factor-1', 'stat-factor-2', 'stat-factor-3', 'stat-factor-4']
          .map(id => $(id)?.value || '').filter(Boolean);
        if (factorColumns.length < 2) throw new Error('Selecione pelo menos dois fatores para a ANOVA fatorial.');
        if (new Set(factorColumns).size !== factorColumns.length)
          throw new Error('Cada fator deve utilizar uma coluna diferente.');
        result = stats.factorialAnova(dataset.rows, {
          factorColumns, responseColumn, design, blockColumn: $('stat-block').value,
        });
        result.alpha = alpha;
        graphSettings=null; lastGraphContext=null;
        html = renderFactorialAnova(result, alpha, $('stat-factorial-posthoc').value);
      } else {
        result = stats.anova(dataset.rows, {
          treatmentColumn: $('stat-treatment').value,
          responseColumn,
          design,
          blockColumn: $('stat-block').value,
        });
        const method = $('stat-posthoc').value;
        result.alpha = alpha;
        if (result.table[0].p < alpha && method === 'Tukey') posthoc = stats.tukey(result, alpha);
        if (result.table[0].p < alpha && method === 'Duncan') posthoc = stats.duncan(result, alpha);
        activateGraphSettings('anova',result,{rows:dataset.rows,letters:posthoc?compactLetters(result.treatments,posthoc.comparisons):{}});
        html = renderAnova(result, posthoc, method);
      }
    } else if (mode === 'correlation') {
      result = stats.correlation(dataset.rows, {
        xColumn: $('stat-x').value, yColumn: $('stat-y').value, method: $('stat-method').value,
      });
      activateGraphSettings('correlation',result,{rows:dataset.rows});
      html = renderCorrelation(result);
    } else if (mode === 'chi') {
      result = stats.chiSquareIndependence(dataset.rows, {
        rowColumn: $('stat-row').value, columnColumn: $('stat-col').value,
      });
      html = renderChi(result);
    } else if (mode === 'pca') {
      const columns = [...$('stat-pca-columns').selectedOptions].map(option => option.value);
      if (columns.length < 2) throw new Error('Selecione pelo menos duas variáveis para a PCA.');
      result = stats.pca(dataset.rows, { columns, scale: $('stat-pca-scale').value === 'standard' });
      activateGraphSettings('pca',result,{rows:dataset.rows});
      html = renderPca(result);
    } else if (mode === 'drc') {
      result = stats.fitDoseResponse(dataset.rows, {
        doseColumn: $('stat-dose').value, responseColumn: $('stat-response').value, model: $('stat-model').value,
      });
      activateGraphSettings('drc',result,{rows:dataset.rows});
      html = renderDrc(result);
    }
    lastResult = { mode, datasetName: dataset.name, result, generatedAt: new Date().toISOString(), graphSettings };
    localStorage.setItem('weedlab.statistics.lastResult', JSON.stringify(lastResult));
    renderResults(html, 'Análise concluída · ' + new Date().toLocaleString('pt-BR'), $('result-chart')?.innerHTML);
  } catch (error) {
    showInputScreen();
    status(error.message || 'Não foi possível executar a análise.', true);
  }
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportReport() {
  if (!lastResult) { status('Execute uma análise antes de gerar o relatório.', true); return; }
  window.print();
}
function saveChartSvg() {
  const chart = $('result-chart');
  const svg = chart?.querySelector('svg');
  if (!svg) { status('Não há gráfico disponível para exportar.', true); return; }
  const clone = svg.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  downloadBlob(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' }), 'WeedLab_grafico.svg');
}
function graphZoomControlsMarkup() {
  return '<div class="chart-zoom-controls" role="group" aria-label="Zoom do gráfico">' +
    '<span class="chart-zoom-label">Zoom</span>' +
    '<button type="button" class="chart-zoom-btn" data-graph-zoom="out" onclick="updateGraphZoom(-1)" aria-label="Diminuir zoom" title="Diminuir zoom">−</button>' +
    '<output class="chart-zoom-level" aria-live="polite">'+Math.round(graphZoom*100)+'%</output>' +
    '<button type="button" class="chart-zoom-btn" data-graph-zoom="in" onclick="updateGraphZoom(1)" aria-label="Aumentar zoom" title="Aumentar zoom">+</button>' +
    '<button type="button" class="chart-zoom-reset" onclick="resetGraphZoom()" title="Voltar ao zoom inicial">Ajustar</button>' +
    '</div>';
}
function refreshGraphZoomControls() {
  document.querySelectorAll('.chart-zoom-level').forEach(node=>node.textContent=Math.round(graphZoom*100)+'%');
  document.querySelectorAll('[data-graph-zoom="in"]').forEach(node=>node.disabled=graphZoom>=4);
  document.querySelectorAll('[data-graph-zoom="out"]').forEach(node=>node.disabled=graphZoom<=0.4);
}
function updateGraphZoom(direction) {
  if(!lastGraphContext)return;
  const previous=graphZoom;
  graphZoom=Math.max(0.4,Math.min(4,graphZoom*(direction>0?1.25:0.8)));
  if(Math.abs(previous-graphZoom)<1e-8)return;
  redrawCurrentGraph();
  refreshGraphZoomControls();
}
function resetGraphZoom() {
  if(!lastGraphContext)return;
  graphZoom=1;
  redrawCurrentGraph();
  refreshGraphZoomControls();
}
function addBatchGraphZoomControls(root) {
  if(!root||$('chart-zoom-actions'))return;
  const toolbar=document.createElement('div');
  toolbar.className='chart-actions chart-zoom-only';
  toolbar.id='chart-zoom-actions';
  toolbar.innerHTML=graphZoomControlsMarkup();
  const customizer=$('graph-customizer');
  if(customizer)customizer.after(toolbar);
  else {
    const tabs=root.querySelector('.result-tabs');
    if(tabs)root.insertBefore(toolbar,tabs);else root.prepend(toolbar);
  }
}
function addChartExportButton() {
  if (!$('result-chart') || $('chart-export')) return;
  const button = document.createElement('div');
  button.className = 'chart-actions chart-zoom-toolbar';
  button.id = 'chart-export';
  button.innerHTML = graphZoomControlsMarkup() + '<button class="btn chart-export-button" type="button" onclick="saveChartSvg()">Exportar SVG</button>';
  $('result-chart').before(button);
}

const originalRenderResults = renderResults;
renderResults = function(html, subtitle, chart) {
  originalRenderResults(html, subtitle, chart);
  addChartExportButton();
  addGraphCustomizer();
};

function receiveEvaluationDataset(event) {
  if (event.source !== window.parent) return;
  if (event.data?.type === 'weedlab:theme') {
    document.documentElement.dataset.theme = event.data.theme === 'dark' ? 'dark' : 'light';
    return;
  }
  if (event.data?.type === 'weedlab:evaluation-sheets') {
    openEvaluationSheetPicker(event.data.payload?.sheets || []);
    return;
  }
  if (event.data?.type === 'weedlab:evaluation-sheet-error') {
    closeEvaluationSheetPicker();
    status(event.data.payload?.message || 'Não foi possível abrir a ficha selecionada.', true);
    return;
  }
  if (event.data?.type !== 'weedlab:load-evaluation-dataset') return;
  const payload = event.data.payload || {};
  const batch = payload.batch;
  if (batch?.datasets?.length) {
    const incoming = batch.datasets[0]?.dataset;
    if (!incoming?.headers?.length || !incoming?.rows?.length) {
      status('A ficha não possui dados completos para análise.', true);
      return;
    }
    setMode('anova');
    $('raw-data').value = [incoming.headers, ...incoming.rows.map(row => incoming.headers.map(header => row[header]))]
      .map(row => row.join('\t')).join('\n');
    acceptData(incoming, incoming.name || batch.sheetTitle || 'Ficha de avaliação', incoming.analysisHints || null);
    evaluationBatch = batch;
    const back = $('back-to-evaluation');
    if (back) back.hidden = false;
    status('Ficha "' + (batch.sheetTitle || incoming.name) + '" carregada com sucesso · ' +
      (batch.variableName || 'Variável') + ' · ' + batch.datasets.length +
      ' época(s) completa(s) pronta(s) para análise.', false, true);
    if (payload.autoRun) setTimeout(() => runEvaluationBatch(batch), 0);
    return;
  }
  const incoming = payload.dataset;
  if (!incoming?.headers?.length || !incoming?.rows?.length) {
    status('A ficha não possui dados suficientes para análise.', true);
    return;
  }
  setMode('anova');
  $('raw-data').value = [incoming.headers, ...incoming.rows.map(row => incoming.headers.map(header => row[header]))]
    .map(row => row.join('\t')).join('\n');
  acceptData(incoming, incoming.name || 'Ficha de avaliação', incoming.analysisHints || null);
  if (incoming.meta?.source === 'evaluation-sheet') {
    const back = $('back-to-evaluation');
    if (back) back.hidden = false;
    status('Ficha "' + (incoming.meta.sheetTitle || incoming.name) + '" carregada com sucesso · ' +
      (incoming.meta.variableName || 'Variável') + ' · ' + (incoming.meta.periodLabel || 'época não informada') + '.', false, true);
  }
  if (payload.autoRun) setTimeout(runAnalysis, 0);
}
window.addEventListener('message', receiveEvaluationDataset);

function showEvaluationBatchResults(batch, outcomes, failures = []) {
  currentScreen = 'results';
  const factorialBatch = Boolean(batch.datasets?.[0]?.dataset?.analysisHints?.analysisType === 'factorial');
  const summaryRows = outcomes.map(item => {
    if (item.result.factorColumns?.length >= 2) {
      const significant = item.result.effectTerms.filter(term => term.p < item.result.alpha);
      return [
        esc(item.periodLabel), item.result.n,
        significant.length ? significant.map(term => esc(term.source)).join(', ') : 'Nenhum efeito significativo',
        fmt(item.result.cv, 2) + '%',
        significant.length ? 'Tukey nos efeitos aplicáveis' : 'Não necessário',
      ];
    }
    const treatment = item.result.table[0];
    const significant = treatment.p < item.result.alpha;
    return [esc(item.periodLabel), item.result.n, fmt(treatment.f, 3), pFmt(treatment.p),
      fmt(item.result.cv, 2) + '%', significant ? 'Tukey aplicado' : 'ANOVA não significativa'];
  });
  let overview = '<div class="result-block"><h3 class="result-title">Resumo das avaliações</h3>' +
    '<div class="note">Cada época foi analisada separadamente para a variável ' +
    esc(batch.variableName || 'selecionada') + '. As observações de datas diferentes não foram combinadas.</div>' +
    (factorialBatch
      ? table(['Época', 'n', 'Efeitos significativos', 'CV (%)', 'Comparação de médias'], summaryRows)
      : table(['Época', 'n', 'F tratamentos', 'Valor-p', 'CV (%)', 'Comparação de médias'], summaryRows)) +
    '<div class="chart-caption">' + (factorialBatch
      ? 'Cada época apresenta os efeitos principais, as interações e as comparações de Tukey dos efeitos aplicáveis.'
      : 'O teste de Tukey é aplicado quando a ANOVA indica efeito significativo ao nível de 5%.') + '</div></div>';
  if (batch.skipped?.length || failures.length) {
    const rows = [
      ...(batch.skipped || []).map(item => [esc(item.periodLabel), esc(item.reason)]),
      ...failures.map(item => [esc(item.periodLabel), esc(item.reason)]),
    ];
    overview += '<div class="result-block"><h3 class="result-title">Épocas não analisadas</h3>' +
      '<div class="warning">As épocas abaixo não entraram na análise. Complete ou corrija os dados para incluí-las.</div>' +
      table(['Época', 'Motivo'], rows) + '</div>';
  }
  if (!outcomes.length) overview += '<div class="result-block"><div class="warning">Nenhuma época pôde ser analisada.</div></div>';

  const nav = [
    '<button class="result-tab active" type="button" data-result-tab="batch-summary" role="tab" aria-selected="true" onclick="setResultTab(\'batch-summary\')">Resumo geral</button>',
    ...outcomes.map((item, index) =>
      '<button class="result-tab" type="button" data-result-tab="batch-period-' + index +
      '" role="tab" aria-selected="false" onclick="setResultTab(\'batch-period-' + index + '\')">' +
      esc(item.periodLabel) + '</button>'
    ),
  ].join('');
  const panels = [
    '<section class="result-panel" data-result-panel="batch-summary" role="tabpanel">' + overview + '</section>',
    ...outcomes.map((item, index) => {
      const uniqueHtml = item.html.replace(/id="result-chart"/g, 'id="result-chart-period-' + index + '"');
      const treatmentCount = item.result.cellMeans?.length || item.result.treatments?.length || 0;
      const modelLabel = item.result.factorColumns?.length >= 2
        ? 'ANOVA fatorial · ' + item.result.factorColumns.length + ' fatores'
        : 'ANOVA · uma via';
      return '<section class="result-panel" data-result-panel="batch-period-' + index +
        '" role="tabpanel" hidden><div class="result-block"><h3 class="result-title">' +
        esc(item.periodLabel) + ' · ' + modelLabel + ' e comparação de médias</h3><div class="note">' +
        item.result.n + ' observações · ' + treatmentCount +
        ' combinações/grupos · delineamento ' + esc(item.result.design) + '.</div></div>' +
        uniqueHtml + '</section>';
    }),
  ].join('');

  $('results').innerHTML = '<div class="result-tabs" role="tablist" aria-label="Resultados por época">' +
    nav + '</div><div class="result-panels">' + panels + '</div>';
  $('result-page-title').textContent = factorialBatch ? 'ANOVA fatorial · todas as épocas' : 'ANOVA · todas as épocas';
  const firstDataset = batch.datasets[0]?.dataset;
  const completed = outcomes.length;
  const total = Number(batch.totalPeriods || completed + (batch.skipped?.length || 0));
  $('result-page-subtitle').textContent =
    (batch.sheetTitle || firstDataset?.name || 'Ficha de avaliação') + ' · ' +
    (batch.variableName || firstDataset?.meta?.variableName || 'Variável') + ' · ' +
    completed + ' de ' + total + ' épocas analisadas';
  const back = $('back-to-evaluation');
  if (back) back.hidden = firstDataset?.meta?.source !== 'evaluation-sheet';
  $('input-screen').classList.add('hidden');
  $('results-screen').classList.remove('hidden');
  setWorkflowStep(3);
  lastResult = { type: 'evaluation-batch', outcomes, failures, batch };
  lastChart = null;
  const graphOutcome=outcomes.find(item=>item.result?.treatments?.length);
  if(graphOutcome){
    activateGraphSettings('anova',graphOutcome.result,{letters:graphOutcome.letters||{}});
    lastGraphContext.batchOutcomes=outcomes;
    const wrap=document.createElement('div');wrap.innerHTML=graphSettingsMarkup();
    const panel=wrap.firstElementChild,root=$('results'),tabs=root.querySelector('.result-tabs');
    if(tabs)root.insertBefore(panel,tabs);else root.prepend(panel);
    redrawCurrentGraph();
    addBatchGraphZoomControls(root);
  }
}

function runEvaluationBatch(batch = evaluationBatch) {
  graphSettings=null; lastGraphContext=null; graphZoom=1;
  if (!batch?.datasets?.length) {
    status('Não há épocas completas preparadas para análise.', true);
    return;
  }
  const originalDataset = dataset;
  const outcomes = [];
  const failures = [];
  for (const item of batch.datasets) {
    try {
      dataset = item.dataset;
      const hints = dataset.analysisHints || {};
      const alpha = Number(hints.alpha || 0.05);
      const method = hints.posthoc || 'Tukey';
      const isFactorial = hints.analysisType === 'factorial' ||
        (hints.factorColumns || []).length >= 2 ||
        (dataset.meta?.factorial && (dataset.meta?.factors || []).length >= 2);
      let result, html, posthoc=null, letters={};
      if (isFactorial) {
        const factorColumns = hints.factorColumns?.length
          ? hints.factorColumns
          : (dataset.meta?.factors || []).map(factor => factor.column).filter(Boolean);
        result = stats.factorialAnova(dataset.rows, {
          factorColumns, responseColumn: hints.responseColumn || 'Resposta',
          design: hints.design || 'DBC', blockColumn: hints.blockColumn || 'Bloco',
        });
        result.alpha = alpha;
        html = renderFactorialAnova(result, alpha, method === 'none' ? 'none' : 'Tukey');
      } else {
        result = stats.anova(dataset.rows, {
          treatmentColumn: hints.treatmentColumn || 'Tratamento',
          responseColumn: hints.responseColumn || 'Resposta',
          design: hints.design || 'DBC',
          blockColumn: hints.blockColumn || 'Bloco',
        });
        result.alpha = alpha;
        posthoc = result.table[0].p < alpha
          ? (method === 'Duncan' ? stats.duncan(result, alpha) : stats.tukey(result, alpha))
          : null;
        letters = posthoc ? compactLetters(result.treatments,posthoc.comparisons) : {};
        html = renderAnova(result, posthoc, method);
      }
      outcomes.push({
        periodId: item.periodId,
        periodLabel: item.periodLabel || dataset.meta?.periodLabel || 'Época',
        result, html, rows:dataset.rows, letters,
      });
    } catch (error) {
      failures.push({
        periodLabel: item.periodLabel || item.dataset?.meta?.periodLabel || 'Época',
        reason: String(error?.message || 'Não foi possível calcular a ANOVA.'),
      });
    }
  }
  dataset = originalDataset || batch.datasets[0].dataset;
  showEvaluationBatchResults(batch, outcomes, failures);
}

function returnToEvaluation() {
  if (dataset?.meta?.source !== 'evaluation-sheet') return;
  window.parent.postMessage({
    type: 'weedlab:return-to-evaluation',
    payload: { sheetId: dataset.meta.sheetId, periodId: dataset.meta.periodId },
  }, '*');
}

(function boot() {
  try {
    const saved = JSON.parse(localStorage.getItem('weedlab.statistics.dataset') || 'null');
    if (saved?.headers?.length && saved?.rows?.length) {
      dataset = saved;
      $('raw-data').value = [saved.headers, ...saved.rows.map(row => saved.headers.map(h => row[h]))]
        .map(row => row.join('\t')).join('\n');
      showDataset();
      status('Conjunto de dados recuperado deste navegador.');
    }
  } catch { /* arquivo local inválido: não interromper a tela */ }
})();
