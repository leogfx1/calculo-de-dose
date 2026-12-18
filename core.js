// Cálculos do Cálculo de Dose (porte fiel de calculo_dose_core.py).
const fs = require('fs'), crypto = require('crypto');
const ExcelJS = require('exceljs-community');

const L = 'Líquido', S = 'Sólido';
const formulations = [['CS','Suspensão de cápsulas',L],['EC','Concentrado emulsionável',L],['EW','Emulsão óleo em água',L],['ME','Microemulsão',L],['OD','Dispersão oleosa',L],['SC','Suspensão concentrada',L],['SE','Suspoemulsão',L],['SL','Concentrado solúvel',L],['ZC','Formulação mista CS + SC',L],['GR','Granulado',S],['SG','Granulado solúvel em água',S],['SP','Pó solúvel em água',S],['WG','Granulado dispersível em água',S],['WP','Pó molhável',S]];
const aliases = { WDG:'WG', DF:'WG', DG:'WG', GDA:'WG', GRD:'WG', GRDA:'WG', FL:'SC', F:'SC', CE:'EC' };
const blocked = {
  GA:'A formulação GA é gasosa e não pode ser convertida em mL ou g por recipiente.',
  KK:'KK é uma embalagem combinada sólido/líquido. Cadastre cada componente separadamente.',
  KL:'KL é uma embalagem combinada líquido/líquido. Cadastre cada componente separadamente.',
  KP:'KP é uma embalagem combinada sólido/sólido. Cadastre cada componente separadamente.',
  PS:'PS indica semente revestida, não uma formulação para cálculo de calda.' };
const str = v => String(v ?? '').trim();
const makeId = () => crypto.randomUUID().replace(/-/g, '');
const now = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 19);

function parseNumber(value) {
  let t = str(value).replace(/[\u00a0 ]/g, '');
  if (!t) throw new Error('Informe um valor numérico.');
  if (t.includes(',') && t.includes('.'))
    t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(/,/g, '.') : t.replace(/,/g, '');
  else t = t.replace(/,/g, '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) || !Number.isFinite(Number(t))) throw new Error(`Valor numérico inválido: ${value}`);
  return Number(t);
}
const fmt = v => Number(v).toFixed(8).replace(/\.?0+$/, '').replace(/^-0$/, '0').replace('.', ',');

function state(code, manual = '') {
  const raw = str(code).toUpperCase();
  if (blocked[raw]) return '';
  const found = formulations.find(f => f[0] === (aliases[raw] || raw));
  return found ? found[2] : [L, S].includes(manual) ? manual : '';
}

function validateProduct(r, others) {
  const name = str(r.name), activeIngredient = str(r.activeIngredient), rawCode = str(r.formulationCode).toUpperCase(), code = aliases[rawCode] === 'WG' ? 'WG' : rawCode;
  if (!name) throw new Error('Informe o nome comercial do produto.');
  if (!activeIngredient) throw new Error('Informe o ingrediente ativo.');
  if (!code) throw new Error('Selecione a formulação.');
  if (blocked[code]) throw new Error(blocked[code]);
  const st = state(code, str(r.physicalState ?? r.form));
  if (!st) throw new Error('Não foi possível identificar o estado físico dessa formulação.');
  if (others.some(p => str(p.name).toLowerCase() === name.toLowerCase())) throw new Error('Este produto já está cadastrado.');
  let concentration = null;
  if (str(r.concentration) !== '') {
    concentration = parseNumber(r.concentration);
    if (concentration <= 0) throw new Error('A concentração deve ser maior que zero.');
  }
  return { id: r.id || makeId(), name, activeIngredient, formulationCode: code, form: st, physicalState: st, concentration, concentrationUnit: str(r.concentrationUnit) };
}

function treatment(label, sprayVolume, inputs) {
  label = str(label);
  if (!label) throw new Error('Informe a identificação do tratamento (ex.: T1).');
  const volume = parseNumber(sprayVolume);
  if (volume <= 0) throw new Error('Informe um volume de calda maior que zero.');
  if (inputs.length < 1 || inputs.length > 3) throw new Error('Cada tratamento deve ter de um a três produtos.');
  const products = inputs.map(i => {
    const name = str(i.name), rawCode = str(i.formulationCode).toUpperCase(), code = aliases[rawCode] === 'WG' ? 'WG' : rawCode;
    if (!name) throw new Error('Informe o nome comercial de todos os produtos.');
    if (blocked[code]) throw new Error(blocked[code]);
    if (!code) throw new Error('Selecione a formulação de cada produto.');
    const st = state(code, i.physicalState ?? i.form);
    if (!st) throw new Error(`Confirme o estado físico da formulação de ${name}.`);
    const dose = parseNumber(i.dose);
    if (dose <= 0) throw new Error(`Informe uma dose comercial maior que zero para ${name}.`);
    const solid = st === S, q100 = dose * (solid ? 0.1 : 100) / volume, q2000 = dose * (solid ? 2 : 2000) / volume;
    return { name, activeIngredient: str(i.activeIngredient), formulationCode: code, form: st, physicalState: st, dose,
      doseUnit: solid ? 'g/ha' : 'L/ha', q100, q2000, unit: solid ? 'g' : 'mL', stock: !solid && q100 < 0.1 };
  });
  return { id: makeId(), treatment: label, sprayVolume: volume, products, createdAt: now(), saved: false };
}


function createProtocol(name, treatments) {
  const title = str(name);
  if (!title) throw new Error('Informe um nome para o protocolo.');
  if (!Array.isArray(treatments) || !treatments.length) throw new Error('Adicione pelo menos um tratamento antes de salvar o protocolo.');
  const cloned = JSON.parse(JSON.stringify(treatments));
  return { id: makeId(), name: title, createdAt: now(), treatments: cloned };
}

function createCurveProtocol(name, curves) {
  const title = str(name);
  if (!title) throw new Error('Informe um nome para o protocolo de curva.');
  if (!Array.isArray(curves) || !curves.length) throw new Error('Calcule pelo menos uma curva antes de salvar o protocolo.');
  const cloned = JSON.parse(JSON.stringify(curves));
  cloned.forEach((curve, i) => {
    if (!curve || !curve.product || !str(curve.product.name) || !Array.isArray(curve.results) || !curve.results.length)
      throw new Error(`A curva ${i + 1} está incompleta.`);
    if (!str(curve.product.formulationCode) || !['Líquido','Sólido'].includes(curve.product.physicalState))
      throw new Error(`Confira a formulação de ${curve.product.name || `curva ${i + 1}`}.`);
  });
  return { id: makeId(), name: title, createdAt: now(), curves: cloned };
}

function safeReportText(value) {
  return Array.from(String(value ?? '')).filter(ch => {
    const cp = ch.codePointAt(0);
    return cp === 0x9 || cp === 0xA || cp === 0xD ||
      (cp >= 0x20 && cp <= 0xD7FF) ||
      (cp >= 0xE000 && cp <= 0xFFFD && cp !== 0xFFFE && cp !== 0xFFFF) ||
      (cp >= 0x10000 && cp <= 0x10FFFF);
  }).join('');
}

function excelColumnName(number) {
  let name = '';
  while (number > 0) {
    const remainder = (number - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    number = Math.floor((number - 1) / 26);
  }
  return name;
}

function reportNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  try { return parseNumber(value); } catch { return null; }
}

async function writeReportWorkbook(file, sheetName, headers, rows, widths) {
  if (!rows.length) throw new Error('Não há dados para exportar.');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Cálculo de Dose';
  workbook.lastModifiedBy = 'Cálculo de Dose';
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.calcProperties.fullCalcOnLoad = true;

  const sheet = workbook.addWorksheet(sheetName);
  sheet.columns = headers.map((header, index) => ({
    header,
    key: 'column' + (index + 1),
    width: widths[index] || 18,
  }));
  sheet.addRows(rows.map(row => row.map(value =>
    typeof value === 'string' ? safeReportText(value) : value
  )));
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = {
    from: 'A1',
    to: excelColumnName(headers.length) + String(rows.length + 1),
  };
  sheet.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };
  sheet.pageMargins = { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 };

  const header = sheet.getRow(1);
  header.height = 32;
  header.eachCell(cell => {
    cell.font = { name: 'Aptos', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF244B70' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { bottom: { style: 'medium', color: { argb: 'FF183B5B' } } };
  });

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    row.height = 23;
    row.eachCell(cell => {
      cell.alignment = { vertical: 'middle', wrapText: true };
      cell.border = {
        bottom: { style: 'hair', color: { argb: 'FFDCE4EE' } },
      };
      if (typeof cell.value === 'number' && Number.isFinite(cell.value)) {
        cell.numFmt = '0.########';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (typeof cell.value === 'string' && /^[=+\-@\t\r]/.test(cell.value)) {
        // Impede que texto fornecido pelo usuário seja interpretado como fórmula.
        cell.quotePrefix = true;
      }
    });
    if (rowNumber % 2 === 0) {
      row.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F8FC' } };
      });
    }
  });

  await workbook.xlsx.writeFile(file);
}

async function exportXlsx(calcs, file) {
  if (!Array.isArray(calcs) || !calcs.length) throw new Error('Não há tratamentos para exportar.');
  const hasProtocol = calcs.some(c => str(c.protocolName));
  const headers = [
    ...(hasProtocol ? ['Protocolo'] : []),
    'Tratamento',
    'Produto comercial',
    'Ingrediente ativo',
    'Formulação',
    'Estado físico',
    'Volume de calda (L/ha)',
    'Dose comercial',
    'Unidade da dose',
    'Quantidade para 100 mL',
    'Unidade',
    'Quantidade para 2 L',
    'Unidade',
  ];
  const widths = [
    ...(hasProtocol ? [28] : []),
    15, 28, 24, 13, 14, 19, 16, 15, 20, 10, 18, 10,
  ];
  const rows = calcs.flatMap(calculation =>
    (calculation.products || []).map(product => [
      ...(hasProtocol ? [calculation.protocolName || ''] : []),
      calculation.treatment || '',
      product.name || '',
      product.activeIngredient || '',
      product.formulationCode || '',
      product.physicalState || product.form || '',
      reportNumber(calculation.sprayVolume),
      reportNumber(product.dose),
      product.doseUnit || '',
      reportNumber(product.q100),
      product.unit || '',
      reportNumber(product.q2000),
      product.unit || '',
    ])
  );
  await writeReportWorkbook(file, 'Relatório de doses', headers, rows, widths);
}

async function exportCurveXlsx(protocols, file) {
  if (!Array.isArray(protocols) || !protocols.length || !protocols.some(p => (p.curves || []).length))
    throw new Error('Não há curvas para exportar.');
  const headers = [
    'Protocolo de curva',
    'Produto comercial',
    'Formulação',
    'Estado físico',
    'Nível',
    'Fator',
    'Dose comercial',
    'Unidade da dose',
    'Volume de calda (L/ha)',
    'Quantidade para 100 mL',
    'Unidade',
    'Quantidade para 2 L',
    'Unidade',
  ];
  const widths = [28, 28, 13, 14, 10, 12, 17, 15, 20, 21, 10, 19, 10];
  const rows = [];
  protocols.forEach(protocol => (protocol.curves || []).forEach(curve => {
    const product = curve.product || {};
    (curve.results || []).forEach((result, index) => rows.push([
      protocol.name || '',
      product.name || '',
      product.formulationCode || '',
      product.physicalState || '',
      index + 1,
      reportNumber(result.factor),
      reportNumber(result.dose),
      result.doseUnit || product.doseUnit || '',
      reportNumber(product.sprayVolume),
      reportNumber(result.q100),
      result.unit || product.unit || '',
      reportNumber(result.q2000),
      result.unit || product.unit || '',
    ]));
  }));
  await writeReportWorkbook(file, 'Curva dose-resposta', headers, rows, widths);
}

function convert(st, iaDose, concentration, basis = 'ia', unit = '') {
  const ia = parseNumber(iaDose);
  let conc = parseNumber(concentration);
  if (ia <= 0) throw new Error('Informe a dose do ingrediente ativo maior que zero.');
  if (conc <= 0) throw new Error('Informe uma concentração maior que zero.');
  if (st === L) {
    if (!['', 'g/L'].includes(unit)) throw new Error('Para produtos líquidos, informe a concentração em g/L.');
    return { amount: ia / conc, unit: 'L/ha' };
  }
  if (st === S) return { amount: ia / (unit === '% m/m' ? conc * 10 : conc) * 1000, unit: 'g/ha' };
  throw new Error('Selecione o estado físico do produto.');
}

function exportXlsx(calcs, file) {
  if (!calcs.length) throw new Error('Não há tratamentos para exportar.');
  const esc = xmlText;
  const list = (c, k) => c.products.map(p => `${p.name} — ${fmt(p[k])} ${p.unit}`).join('\n');
  const hasProtocol = calcs.some(c => str(c.protocolName));
  const rows = hasProtocol
    ? [['Protocolo', 'Tratamento', 'Dose para 100 mL', 'Dose para 2 L'], ...calcs.map(c => [c.protocolName || '', c.treatment, list(c, 'q100'), list(c, 'q2000')])]
    : [['Tratamento', 'Dose para 100 mL', 'Dose para 2 L'], ...calcs.map(c => [c.treatment, list(c, 'q100'), list(c, 'q2000')])];
  const columns = hasProtocol ? 'ABCD' : 'ABC';
  const xml = rows.map((r, i) => {
    const qtyIndex = hasProtocol ? 2 : 1;
    const height = i ? Math.min(100, Math.max(28, 18 * r[qtyIndex].split('\n').length)) : 25;
    return `<row r="${i + 1}" ht="${height}" customHeight="1">` + r.map((v, j) =>
      `<c r="${columns[j]}${i + 1}" t="inlineStr" s="${i ? 2 : 1}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join('') + '</row>';
  }).join('');
  const files = {};
  for (const n of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml'])
    files[n] = new Uint8Array(fs.readFileSync(path.join(__dirname, 'xlsx', n)));
  const cols = hasProtocol
    ? '<col min="1" max="1" width="30" customWidth="1"/><col min="2" max="2" width="18" customWidth="1"/><col min="3" max="4" width="42" customWidth="1"/>'
    : '<col min="1" max="1" width="22" customWidth="1"/><col min="2" max="3" width="42" customWidth="1"/>';
  const lastColumn = hasProtocol ? 'D' : 'C';
  files['xl/worksheets/sheet1.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${cols}</cols><sheetData>${xml}</sheetData><autoFilter ref="A1:${lastColumn}${rows.length}"/></worksheet>`);
  fs.writeFileSync(file, zipSync(files));
}

// Lê dados.json ou um backup, no mesmo formato da versão em Python.
function read(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!data || typeof data !== 'object' || Array.isArray(data) || ['products', 'calculations', 'sessionResults', 'protocols', 'curveProtocols'].some(k => k in data && !Array.isArray(data[k])))
    throw new Error('Arquivo de backup inválido.');
  const hadProtocols = Object.prototype.hasOwnProperty.call(data, 'protocols');
  const normalized = { products: [], calculations: [], sessionResults: [], protocols: [], curveProtocols: [], theme: 'light', ...data };
  // Migra registros antigos, que eram salvos individualmente, para protocolos com um tratamento.
  if (!hadProtocols && normalized.calculations.length) {
    normalized.protocols = normalized.calculations.map(record => ({
      id: makeId(),
      name: str(record.protocolName || record.treatment) || 'Protocolo anterior',
      createdAt: record.createdAt || now(),
      treatments: [JSON.parse(JSON.stringify(record))],
    }));
  }
  const normalizeRecords = records => (records || []).forEach(record => (record.products || []).forEach(product => {
    const code = str(product.formulationCode).toUpperCase();
    if (aliases[code] === 'WG') product.formulationCode = 'WG';
    const physical = state(product.formulationCode, product.physicalState || product.form);
    if (physical) { product.form = physical; product.physicalState = physical; }
  }));
  (normalized.products || []).forEach(product => {
    const code = str(product.formulationCode).toUpperCase();
    if (aliases[code] === 'WG') product.formulationCode = 'WG';
    const physical = state(product.formulationCode, product.physicalState || product.form);
    if (physical) { product.form = physical; product.physicalState = physical; }
  });
  normalizeRecords(normalized.calculations);
  normalizeRecords(normalized.sessionResults);
  (normalized.protocols || []).forEach(protocol => {
    if (!protocol.id) protocol.id = makeId();
    protocol.name = str(protocol.name) || 'Protocolo sem nome';
    if (!Array.isArray(protocol.treatments)) protocol.treatments = [];
    normalizeRecords(protocol.treatments);
  });
  (normalized.curveProtocols || []).forEach(protocol => {
    if (!protocol.id) protocol.id = makeId();
    protocol.name = str(protocol.name) || 'Protocolo de curva sem nome';
    if (!Array.isArray(protocol.curves)) protocol.curves = [];
  });
  return normalized;
}

module.exports = { formulations, aliases, makeId, now, parseNumber, fmt, state, validateProduct, treatment, createProtocol, createCurveProtocol, convert, exportXlsx, exportCurveXlsx, read };
