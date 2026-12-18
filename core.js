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

async function writeReportWorkbook(file, sheetName, headers, rows, widths, options = {}) {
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
  header.height = options.simple ? 20 : 32;
  header.eachCell(cell => {
    cell.font = options.simple
      ? { name: 'Aptos', size: 11, bold: true }
      : { name: 'Aptos', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: options.simple ? 'left' : 'center', wrapText: true };
    if (!options.simple) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF244B70' } };
      cell.border = { bottom: { style: 'medium', color: { argb: 'FF183B5B' } } };
    }
  });

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    if (!options.simple) {
      row.height = 23;
      row.eachCell(cell => {
        cell.alignment = { vertical: 'middle', wrapText: true };
        cell.border = { bottom: { style: 'hair', color: { argb: 'FFDCE4EE' } } };
        if (typeof cell.value === 'number' && Number.isFinite(cell.value)) {
          cell.numFmt = '0.########';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else if (typeof cell.value === 'string' && /^[=+\-@\t\r]/.test(cell.value)) {
          cell.quotePrefix = true;
        }
      });
      if (rowNumber % 2 === 0) {
        row.eachCell(cell => {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F8FC' } };
        });
      }
    } else {
      row.eachCell(cell => {
        if (typeof cell.value === 'number' && Number.isFinite(cell.value)) {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        }
        if (typeof cell.value === 'string' && /^[=+\-@\t\r]/.test(cell.value)) cell.quotePrefix = true;
      });
    }
  });

  if (Array.isArray(options.numberFormats)) {
    options.numberFormats.forEach((format, index) => {
      if (format) sheet.getCell(index + 2, 3).numFmt = format;
    });
  }
  await workbook.xlsx.writeFile(file);
}

async function exportXlsx(calcs, file, recipient = '100') {
  if (!Array.isArray(calcs) || !calcs.length) throw new Error('Não há tratamentos para exportar.');
  const selected = String(recipient) === '2000' ? '2000' : '100';
  const quantityKey = selected === '2000' ? 'q2000' : 'q100';
  const unitLabel = selected === '2000' ? '2 L' : '100 mL';
  const rows = [];
  const numberFormats = [];
  calcs.forEach(calculation => (calculation.products || []).forEach(product => {
    rows.push([
      calculation.treatment || '',
      product.name || '',
      reportNumber(product[quantityKey]),
    ]);
    const unit = product.unit === 'g' ? 'g' : 'mL';
    numberFormats.push('0.########" ' + unit + '"');
  }));
  await writeReportWorkbook(
    file,
    'Doses ' + unitLabel,
    ['Tratamento', 'Produto', 'Dose para o recipiente'],
    rows,
    [20, 34, 26],
    { simple: true, numberFormats }
  );
}

async function exportCurveXlsx(protocols, file) {
  if (!Array.isArray(protocols) || !protocols.length || !protocols.some(p => (p.curves || []).length))
    throw new Error('Não há curvas para exportar.');
  const headers = [
    'Protocolo de curva', 'Produto comercial', 'Formulação', 'Estado físico',
    'Nível', 'Fator', 'Dose comercial', 'Unidade da dose', 'Volume de calda (L/ha)',
    'Quantidade para 100 mL', 'Unidade', 'Quantidade para 2 L', 'Unidade',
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


const evaluationVariableMetadata = {
  control: { name: 'Controle de plantas daninhas', unit: '%' },
  height: { name: 'Altura de plantas', unit: 'cm' },
  leaves: { name: 'Número de folhas', unit: 'un.' },
  tillers: { name: 'Número de perfilhos', unit: 'un.' },
  stem: { name: 'Diâmetro do caule', unit: 'mm' },
  leafarea: { name: 'Área foliar', unit: 'cm²' },
  shootfresh: { name: 'Massa fresca da parte aérea', unit: 'g' },
  shootdry: { name: 'Massa seca da parte aérea', unit: 'g' },
  rootfresh: { name: 'Massa fresca das raízes', unit: 'g' },
  rootdry: { name: 'Massa seca das raízes', unit: 'g' },
  germination: { name: 'Germinação', unit: '%' },
  ivg: { name: 'Índice de velocidade de germinação (IVG)', unit: 'índice' },
  rootlength: { name: 'Comprimento de raiz', unit: 'cm' },
  shootlength: { name: 'Comprimento de parte aérea', unit: 'cm' },
  normalseedlings: { name: 'Plântulas normais', unit: '%' },
  abnormalseedlings: { name: 'Plântulas anormais', unit: '%' },
};

async function writeRawWorkbook(file, dataHeaders, dataRows, metadataRows) {
  if (!dataRows.length) throw new Error('A ficha ainda não possui observações preenchidas para exportar.');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Cálculo de Dose';
  workbook.lastModifiedBy = 'Cálculo de Dose';
  const dataSheet = workbook.addWorksheet('Dados_R');
  dataSheet.columns = dataHeaders.map((header, index) => ({
    header,
    key: 'column' + (index + 1),
    width: Math.max(12, Math.min(28, String(header).length + (index === dataHeaders.length - 1 ? 5 : 3))),
  }));
  dataRows.forEach(row => dataSheet.addRow(row.map(value =>
    typeof value === 'string' ? safeReportText(value) : value
  )));
  dataSheet.views = [{ state: 'frozen', ySplit: 1 }];
  const metaSheet = workbook.addWorksheet('Metadados');
  metaSheet.columns = [{ header: 'Campo', width: 28 }, { header: 'Informação', width: 72 }];
  metadataRows.forEach(row => metaSheet.addRow(row.map(value =>
    typeof value === 'string' ? safeReportText(value) : value
  )));
  await workbook.xlsx.writeFile(file);
}

function exportEvaluationR(sheet, file) {
  if (!sheet || !Array.isArray(sheet.treatments) || !sheet.treatments.length)
    throw new Error('Ficha de avaliação inválida ou sem tratamentos.');
  const factors = sheet.factorial?.factors || [];
  const factorHeaders = factors.map((_, index) => 'fator_' + (index + 1));
  const isDbc = String(sheet.design || '').toUpperCase() === 'DBC';
  const headers = [
    'unidade_experimental',
    ...(isDbc ? ['bloco'] : []),
    'repeticao',
    'tratamento',
    'produto_dose',
    ...factorHeaders,
    'variavel',
    'unidade',
    'referencia',
    'epoca',
    'dias',
    'data_avaliacao',
    'valor',
  ];
  const rows = [];
  const variableIds = Object.keys(sheet.data || {});
  variableIds.forEach(variableId => {
    const meta = evaluationVariableMetadata[variableId] || { name: variableId, unit: '' };
    const periodMap = sheet.data[variableId] || {};
    Object.entries(periodMap).forEach(([periodId, treatmentMap]) => {
      const period = (sheet.periods || []).find(item => item.id === periodId);
      if (!period) return;
      (sheet.treatments || []).forEach((treatment, treatmentIndex) => {
        const values = treatmentMap?.[treatment.id] || [];
        values.forEach((rawValue, repetitionIndex) => {
          if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') return;
          const value = reportNumber(rawValue);
          if (value === null) throw new Error('Valor inválido na ficha: ' + (treatment.treatment || ('T' + (treatmentIndex + 1))) + ', repetição ' + (repetitionIndex + 1) + '.');
          const repetition = repetitionIndex + 1;
          const treatmentLabel = String(treatment.treatment || ('T' + (treatmentIndex + 1)));
          const experimentalUnit = 'UE_T' + (treatmentIndex + 1) + '_R' + repetition;
          const productDose = (treatment.products || []).map(product => {
            const dose = product.dose === null || product.dose === undefined || product.dose === ''
              ? ''
              : String(product.dose) + ' ' + String(product.doseUnit || '');
            return String(product.name || 'Produto') + (dose ? ' (' + dose + ')' : '');
          }).join(' + ');
          const factorValues = factors.map((_, index) =>
            treatment.factorLevels?.['fator_' + (index + 1)] ?? null
          );
          if (sheet.factorial && factorValues.some(level => level === null || level === undefined || level === ''))
            throw new Error('Há tratamento sem nível de fator atribuído: ' + treatmentLabel + '.');
          const row = [
            experimentalUnit,
            ...(isDbc ? [repetition] : []),
            repetition,
            treatmentLabel,
            productDose,
            ...factorValues,
            meta.name,
            meta.unit,
            String(sheet.reference || period.reference || ''),
            String(period.day) + ' ' + String(sheet.reference || period.reference || ''),
            Number(period.day),
            period.date ? new Date(period.date + 'T00:00:00') : null,
            value,
          ];
          rows.push(row);
        });
      });
    });
  });
  const factorialDescription = factors.length
    ? factors.map(factor => factor.levels.length).join(' × ')
    : 'Tratamentos individuais';
  const metadata = [
    ['Experimento', sheet.title || ''],
    ['Espécie', sheet.species || ''],
    ['Cultura', sheet.crop || ''],
    ['Delineamento', sheet.design || ''],
    ['Estrutura experimental', sheet.factorial ? 'Fatorial ' + factorialDescription : 'Tratamentos individuais'],
    ['Protocolo de origem', sheet.protocolName || 'Sem protocolo vinculado'],
    ['Número de tratamentos', (sheet.treatments || []).length],
    ['Número de repetições', sheet.repetitions || ''],
    ['Número de observações exportadas', rows.length],
    ['Unidade experimental', 'Cada unidade é identificada por tratamento e repetição; períodos e variáveis repetem o mesmo identificador.'],
    ['Formato', 'Dados longos (uma linha por repetição, variável e época); valores da coluna valor são numéricos.'],
    ['Importação no R', 'dados <- readxl::read_excel(\'arquivo.xlsx\', sheet = \'Dados_R\')'],
  ];
  factors.forEach((factor, index) => {
    metadata.push(['Fator ' + (index + 1), factor.name]);
    metadata.push(['Níveis do fator ' + (index + 1), (factor.levels || []).join('; ')]);
  });
  if (rows.length) {
    const variableIndex = (isDbc ? 5 : 4) + factors.length;
    const sampleVariable = String(rows[0][variableIndex] || '');
    const samplePeriod = String(rows[0][variableIndex + 3] || '');
    const quoteR = value => '"' + String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
    metadata.push(['Filtro de exemplo', 'dados_sub <- subset(dados, variavel == ' + quoteR(sampleVariable) + ' & epoca == ' + quoteR(samplePeriod) + ')']);
  }
  metadata.push(['Observação sobre épocas', 'Para análise conjunta de épocas repetidas na mesma parcela, use uma abordagem de medidas repetidas/modelo misto; unidade_experimental identifica a parcela.']);
  if (factors.length) {
    const terms = factorHeaders.join(' * ');
    metadata.push(['Fórmula R sugerida', isDbc
      ? 'aov(valor ~ ' + terms + ' + bloco, data = dados_sub)'
      : 'aov(valor ~ ' + terms + ', data = dados_sub)']);
  } else {
    metadata.push(['Fórmula R sugerida', isDbc
      ? 'aov(valor ~ tratamento + bloco, data = dados_sub)'
      : 'aov(valor ~ tratamento, data = dados_sub)']);
  }
  return writeRawWorkbook(file, headers, rows, metadata);
}

function convert(st, iaDose, concentration, basis = 'ia', unit = '') {
  const ia = parseNumber(iaDose);
  const conc = parseNumber(concentration);
  if (ia <= 0) throw new Error('Informe a dose do ingrediente ativo maior que zero.');
  if (conc <= 0) throw new Error('Informe uma concentração maior que zero.');
  if (st === L) {
    if (!['', 'g/L'].includes(unit)) throw new Error('Para produtos líquidos, informe a concentração em g/L.');
    return { amount: ia / conc, unit: 'L/ha' };
  }
  if (st === S) return { amount: ia / (unit === '% m/m' ? conc * 10 : conc) * 1000, unit: 'g/ha' };
  throw new Error('Selecione o estado físico do produto.');
}

// Lê dados.json ou um backup, no mesmo formato da versão em Python.
function read(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!data || typeof data !== 'object' || Array.isArray(data) || ['products', 'calculations', 'sessionResults', 'protocols', 'curveProtocols', 'evaluationSheets'].some(k => k in data && !Array.isArray(data[k])))
    throw new Error('Arquivo de backup inválido.');
  const hadProtocols = Object.prototype.hasOwnProperty.call(data, 'protocols');
  const normalized = { products: [], calculations: [], sessionResults: [], protocols: [], curveProtocols: [], evaluationSheets: [], theme: 'light', ...data };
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

module.exports = { formulations, aliases, makeId, now, parseNumber, fmt, state, validateProduct, treatment, createProtocol, createCurveProtocol, convert, exportXlsx, exportCurveXlsx, exportEvaluationR, read };
