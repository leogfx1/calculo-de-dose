// Cálculos do WeedLab (porte fiel de calculo_dose_core.py).
const isNodeRuntime = typeof process !== 'undefined' && !!process.versions?.node;
const fs = isNodeRuntime ? require('fs') : null;
const nodeCrypto = isNodeRuntime ? require('crypto') : null;
const ExcelJS = isNodeRuntime ? require('exceljs-community') : globalThis.ExcelJS;
if (!ExcelJS) throw new Error('A biblioteca ExcelJS não foi carregada.');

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
const makeId = () => {
  if (nodeCrypto?.randomUUID) return nodeCrypto.randomUUID().replace(/-/g, '');
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID().replace(/-/g, '');
  return 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'.replace(/[x]/g, () => Math.floor(Math.random() * 16).toString(16));
};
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

async function writeWorkbook(workbook, destination) {
  if (fs && typeof destination === 'string') {
    await workbook.xlsx.writeFile(destination);
    return null;
  }
  const buffer = await workbook.xlsx.writeBuffer();
  if (typeof destination === 'function') {
    await destination(buffer);
    return null;
  }
  return buffer;
}


function state(code, manual = '') {
  const raw = str(code).toUpperCase();
  if (blocked[raw]) return '';
  const found = formulations.find(f => f[0] === (aliases[raw] || raw));
  return found ? found[2] : [L, S].includes(manual) ? manual : '';
}

function validateProduct(r, others) {
  const name = str(r.name), rawCode = str(r.formulationCode).toUpperCase(), code = aliases[rawCode] === 'WG' ? 'WG' : rawCode;
  if (!name) throw new Error('Informe o nome comercial do produto.');
  if (!code) throw new Error('Selecione a formulação.');
  if (blocked[code]) throw new Error(blocked[code]);
  const st = state(code, str(r.physicalState ?? r.form));
  if (!st) throw new Error('Não foi possível identificar o estado físico dessa formulação.');
  if (others.some(p => str(p.name).toLowerCase() === name.toLowerCase())) throw new Error('Este produto já está cadastrado.');

  // Cada ingrediente ativo pode ter sua própria concentração. O formato antigo
  // (activeIngredient/concentration) continua aceito para preservar cadastros e backups.
  const sourceIngredients = Array.isArray(r.activeIngredients) && r.activeIngredients.length
    ? r.activeIngredients
    : [{ name: r.activeIngredient, concentration: r.concentration, concentrationUnit: r.concentrationUnit }];
  const activeIngredients = sourceIngredients.map((item, index) => {
    const ingredientName = str(item?.name ?? item?.activeIngredient);
    const rawConcentration = item?.concentration ?? (index === 0 ? r.concentration : null);
    if (!ingredientName && str(rawConcentration) === '') return null;
    if (!ingredientName) throw new Error('Informe o nome de cada ingrediente ativo que possui concentração.');
    let concentration = null;
    if (str(rawConcentration) !== '') {
      concentration = parseNumber(rawConcentration);
      if (concentration <= 0) throw new Error('A concentração de cada ingrediente ativo deve ser maior que zero.');
    }
    const fallbackUnit = index === 0 ? r.concentrationUnit : (st === S ? 'g/kg' : 'g/L');
    return {
      name: ingredientName,
      concentration,
      concentrationUnit: str(item?.concentrationUnit || fallbackUnit),
    };
  }).filter(Boolean);
  if (!activeIngredients.length) throw new Error('Informe pelo menos um ingrediente ativo.');
  const activeIngredient = activeIngredients.map(item => item.name).join(' + ');
  const concentration = activeIngredients[0].concentration;
  const concentrationUnit = activeIngredients[0].concentrationUnit;
  return {
    id: r.id || makeId(), name, activeIngredient, activeIngredients,
    formulationCode: code, form: st, physicalState: st,
    concentration, concentrationUnit,
  };
}

function normalizeProductIngredients(product) {
  const saved = Array.isArray(product.activeIngredients) ? product.activeIngredients : [];
  const named = saved.filter(item => str(item?.name ?? item?.activeIngredient));
  const source = named.length ? named : (str(product.activeIngredient) ? [{
    name: product.activeIngredient,
    concentration: product.concentration,
    concentrationUnit: product.concentrationUnit,
  }] : []);
  product.activeIngredients = source.map((item, index) => ({
    name: str(item.name ?? item.activeIngredient),
    concentration: str(item.concentration ?? (index === 0 ? product.concentration : '')) === ''
      ? null : (item.concentration ?? product.concentration),
    concentrationUnit: str(item.concentrationUnit || (index === 0 ? product.concentrationUnit : '')),
  }));
  if (product.activeIngredients.length) {
    product.activeIngredient = product.activeIngredients.map(item => item.name).join(' + ');
    product.concentration = product.activeIngredients[0].concentration;
    product.concentrationUnit = product.activeIngredients[0].concentrationUnit;
  } else {
    product.activeIngredient = str(product.activeIngredient);
    product.concentration = product.concentration ?? null;
    product.concentrationUnit = str(product.concentrationUnit);
  }
}

function assertUniqueTreatmentName(label, treatments) {
  const name = str(label);
  if (!name) throw new Error('Informe a identificação do tratamento (ex.: T1).');
  const key = name.toLocaleLowerCase('pt-BR');
  const duplicate = (Array.isArray(treatments) ? treatments : []).some(item =>
    str(item?.treatment).toLocaleLowerCase('pt-BR') === key
  );
  if (duplicate) throw new Error(`O tratamento "${name}" já foi adicionado a este protocolo. Escolha outro nome.`);
  return true;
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
  const containers = [...new Set(cloned.map(t => t.container === '2000' ? '2000' : '100'))];
  if (containers.length > 1)
    throw new Error('Todos os tratamentos de um mesmo protocolo devem usar o mesmo recipiente.');
  const container = containers[0] || '100';
  cloned.forEach(t => { t.container = container; });
  return { id: makeId(), name: title, container, createdAt: now(), treatments: cloned };
}

function createCurveProtocol(name, curves) {
  const title = str(name);
  if (!title) throw new Error('Informe um nome para o protocolo de curva.');
  if (!Array.isArray(curves) || !curves.length) throw new Error('Calcule pelo menos uma curva antes de salvar o protocolo.');
  const cloned = JSON.parse(JSON.stringify(curves));
  const containers = [...new Set(cloned.map(curve => curve.container === '2000' ? '2000' : '100'))];
  if (containers.length > 1)
    throw new Error('Todas as curvas de um mesmo protocolo devem usar o mesmo recipiente.');
  const container = containers[0] || '100';
  cloned.forEach((curve, i) => {
    if (!curve || !curve.product || !str(curve.product.name) || !Array.isArray(curve.results) || !curve.results.length)
      throw new Error(`A curva ${i + 1} está incompleta.`);
    if (!str(curve.product.formulationCode) || !['Líquido','Sólido'].includes(curve.product.physicalState))
      throw new Error(`Confira a formulação de ${curve.product.name || `curva ${i + 1}`}.`);
    curve.container = container;
  });
  return { id: makeId(), name: title, container, createdAt: now(), curves: cloned };
}

function curveProtocolEvaluationTreatments(protocol) {
  if (!protocol || !Array.isArray(protocol.curves) || !protocol.curves.length)
    throw new Error('O protocolo de curva não possui curvas para importar.');
  const treatments = [];
  protocol.curves.forEach((curve, curveIndex) => {
    const product = curve?.product || {};
    const productName = str(product.name);
    if (!productName || !Array.isArray(curve.results) || !curve.results.length)
      throw new Error('A curva ' + (curveIndex + 1) + ' do protocolo está incompleta.');
    const code = str(product.formulationCode).toUpperCase();
    const formulationCode = aliases[code] === 'WG' ? 'WG' : code;
    const physicalState = state(formulationCode, product.physicalState);
    if (!formulationCode || !physicalState)
      throw new Error('Confira a formulação de ' + productName + ' no protocolo de curva.');
    curve.results.forEach((result, levelIndex) => {
      const factor = Number(result.factor), dose = Number(result.dose);
      const q100 = Number(result.q100), q2000 = Number(result.q2000);
      if (![factor, dose, q100, q2000].every(Number.isFinite) || factor < 0 || dose < 0 || q100 < 0 || q2000 < 0)
        throw new Error('Há um nível com valores inválidos na curva de ' + productName + '.');
      const level = factor === 0 ? '0× · testemunha' : fmt(factor) + '×';
      const unit = str(result.unit || product.unit) || (physicalState === S ? 'g' : 'mL');
      treatments.push({
        id: makeId(),
        treatment: productName + ' — ' + level,
        curveProductName: productName,
        curveFactor: factor,
        curveLevel: levelIndex + 1,
        products: [{
          name: productName,
          activeIngredient: str(product.activeIngredient),
          formulationCode,
          form: physicalState,
          physicalState,
          dose,
          doseUnit: str(result.doseUnit || product.doseUnit) || (physicalState === S ? 'g/ha' : 'L/ha'),
          q100,
          q2000,
          unit,
        }],
      });
      if (treatments.length > 100)
        throw new Error('O protocolo de curva gera mais de 100 tratamentos. Reduza o número de produtos ou níveis antes de criar a ficha.');
    });
  });
  return treatments;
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
  const raw = str(value);
  if (/[,.]$/.test(raw)) return null;
  try { return parseNumber(raw); } catch { return null; }
}

async function writeReportWorkbook(file, sheetName, headers, rows, widths, options = {}) {
  if (!rows.length) throw new Error('Não há dados para exportar.');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'WeedLab';
  workbook.lastModifiedBy = 'WeedLab';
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
  await writeWorkbook(workbook, file);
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
  workbook.creator = 'WeedLab';
  workbook.lastModifiedBy = 'WeedLab';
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
  await writeWorkbook(workbook, file);
}

const evaluationPercentageVariables = new Set(['control', 'germination', 'normalseedlings', 'abnormalseedlings']);

function validateEvaluationData(sheet) {
  const data = sheet?.data || {};
  for (const [variableId, periods] of Object.entries(data)) {
    for (const [periodId, treatments] of Object.entries(periods || {})) {
      for (const [treatmentId, values] of Object.entries(treatments || {})) {
        (values || []).forEach((rawValue, repetitionIndex) => {
          if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') return;
          const raw = str(rawValue);
          let value;
          try {
            if (/[,.]$/.test(raw)) throw new Error();
            value = parseNumber(raw);
          } catch {
            throw new Error('Valor inválido na variável ' + variableId + ', época ' + periodId +
              ', tratamento ' + treatmentId + ', repetição ' + (repetitionIndex + 1) +
              '. Informe um número completo, usando vírgula ou ponto decimal.');
          }
          if (value < 0)
            throw new Error('Valor negativo não permitido na variável ' + variableId +
              ', tratamento ' + treatmentId + ', repetição ' + (repetitionIndex + 1) + '.');
          if (evaluationPercentageVariables.has(variableId) && value > 100)
            throw new Error('A variável ' + variableId + ' aceita somente valores de 0 a 100. Tratamento ' +
              treatmentId + ', repetição ' + (repetitionIndex + 1) + '.');
        });
      }
    }
  }
  return true;
}

function buildEvaluationStatisticsDataset(sheet, variableId, periodId) {
  if (!sheet || !Array.isArray(sheet.treatments) || !sheet.treatments.length)
    throw new Error('Ficha de avaliação inválida ou sem tratamentos.');
  const variable = evaluationVariableMetadata[variableId];
  if (!variable) throw new Error('Selecione uma variável de avaliação válida.');
  const period = (sheet.periods || []).find(item => item.id === periodId);
  if (!period) throw new Error('A época de avaliação selecionada não existe nesta ficha.');
  const design = String(sheet.design || 'DIC').toUpperCase();
  if (!['DIC', 'DBC'].includes(design)) throw new Error('O delineamento da ficha deve ser DIC ou DBC.');
  const isDbc = design === 'DBC';
  const factors = Array.isArray(sheet.factorial?.factors) ? sheet.factorial.factors : [];
  const treatmentColumn = 'Tratamento';
  const responseColumn = 'Resposta';
  const blockColumn = 'Bloco';
  const factorColumns = factors.map((factor, index) => {
    const name = str(factor.name) || 'Fator ' + (index + 1);
    return 'Fator ' + (index + 1) + ' · ' + name;
  });
  const headers = [treatmentColumn, ...factorColumns];
  if (isDbc) headers.push(blockColumn);
  headers.push(responseColumn);
  const rows = [];
  const treatmentMap = sheet.data?.[variableId]?.[periodId] || {};
  const reps = Number(sheet.repetitions);
  if (!Number.isInteger(reps) || reps < 1)
    throw new Error('Número de repetições inválido na ficha de avaliação.');
  for (let treatmentIndex = 0; treatmentIndex < sheet.treatments.length; treatmentIndex++) {
    const treatment = sheet.treatments[treatmentIndex];
    const treatmentLabel = str(treatment.treatment) || 'T' + (treatmentIndex + 1);
    const factorValues = factors.map((factor, index) => {
      const value = treatment.factorLevels?.['fator_' + (index + 1)];
      if (value === null || value === undefined || str(value) === '')
        throw new Error('O tratamento "' + treatmentLabel + '" não possui nível atribuído ao fator "' + str(factor.name) + '".');
      return String(value);
    });
    const values = treatmentMap[treatment.id] || [];
    for (let repetitionIndex = 0; repetitionIndex < reps; repetitionIndex++) {
      const raw = values[repetitionIndex];
      if (raw === null || raw === undefined || str(raw) === '')
        throw new Error('Dados incompletos em ' + variable.name + ' (' + String(period.day) + ' ' +
          String(period.reference || sheet.reference || '') + '), tratamento ' + treatmentLabel +
          ', repetição ' + (repetitionIndex + 1) + '.');
      if (/[,.]$/.test(str(raw)))
        throw new Error('Valor incompleto em ' + variable.name + ', tratamento ' + treatmentLabel +
          ', repetição ' + (repetitionIndex + 1) + '. Termine o número antes de analisar.');
      const value = parseNumber(raw);
      if (value < 0)
        throw new Error('Valor negativo em ' + variable.name + ', tratamento ' + treatmentLabel +
          ', repetição ' + (repetitionIndex + 1) + '.');
      if (evaluationPercentageVariables.has(variableId) && value > 100)
        throw new Error(variable.name + ' aceita valores entre 0 e 100. Verifique o tratamento ' + treatmentLabel + '.');
      const row = {
        [treatmentColumn]: treatmentLabel,
        [responseColumn]: value,
      };
      factorColumns.forEach((column, index) => { row[column] = factorValues[index]; });
      if (isDbc) row[blockColumn] = String(repetitionIndex + 1);
      rows.push(row);
    }
  }
  const reference = String(period.reference || sheet.reference || 'DAA');
  const periodLabel = String(period.day) + ' ' + (reference === 'Outro' ? 'dias' : reference);
  const factorialWarning = factors.length
    ? 'Esta ficha é fatorial. A análise de uma via agrupa as combinações como tratamentos; os fatores foram preservados na planilha, mas os efeitos principais e as interações exigem ANOVA fatorial, ainda não disponível nesta etapa.'
    : '';
  return {
    headers,
    rows,
    delimiter: 'internal',
    name: sheet.title || 'Ficha de avaliação',
    analysisHints: {
      treatmentColumn,
      responseColumn,
      blockColumn: isDbc ? blockColumn : '',
      design: isDbc ? 'DBC' : 'DIC',
      posthoc: 'Tukey',
      alpha: 0.05,
    },
    meta: {
      source: 'evaluation-sheet',
      sheetId: String(sheet.id || ''),
      sheetTitle: String(sheet.title || 'Ficha de avaliação'),
      species: String(sheet.species || ''),
      crop: String(sheet.crop || ''),
      design: isDbc ? 'DBC' : 'DIC',
      variableId,
      variableName: variable.name,
      unit: variable.unit,
      periodId: period.id,
      periodLabel,
      repetitions: reps,
      treatmentCount: sheet.treatments.length,
      factorial: factors.length > 0,
      factors: factors.map((factor, index) => ({ name: str(factor.name), column: factorColumns[index] })),
      factorialWarning,
    },
  };
}


function buildEvaluationStatisticsDatasets(sheet, variableId) {
  if (!sheet || !Array.isArray(sheet.periods) || !sheet.periods.length)
    throw new Error('A ficha não possui épocas de avaliação.');
  const datasets = [];
  const skipped = [];

  for (const period of sheet.periods) {
    const reference = String(period.reference || sheet.reference || 'DAA');
    const periodLabel = String(period.day) + ' ' + (reference === 'Outro' ? 'dias' : reference);
    try {
      const dataset = buildEvaluationStatisticsDataset(sheet, variableId, period.id);
      datasets.push({
        periodId: String(period.id),
        periodLabel: dataset.meta.periodLabel || periodLabel,
        dataset,
      });
    } catch (error) {
      skipped.push({
        periodId: String(period.id),
        periodLabel,
        reason: String(error?.message || 'Dados incompletos.'),
      });
    }
  }

  if (!datasets.length) {
    const details = skipped.map(item => item.periodLabel + ': ' + item.reason).join(' | ');
    throw new Error('Nenhuma época possui dados completos para análise.' + (details ? ' ' + details : ''));
  }

  return {
    datasets,
    skipped,
    sheetTitle: String(sheet.title || 'Ficha de avaliação'),
    variableId: String(variableId || ''),
    variableName: String(evaluationVariableMetadata[variableId]?.name || ''),
    totalPeriods: sheet.periods.length,
  };
}

async function exportEvaluationR(sheet, file) {
  if (!sheet || !Array.isArray(sheet.treatments) || !sheet.treatments.length)
    throw new Error('Ficha de avaliação inválida ou sem tratamentos.');

  const factors = sheet.factorial?.factors || [];
  if (factors.length === 1 || factors.length > 3)
    throw new Error('O AgroR Shiny App aceita experimentos fatoriais com dois ou três fatores. Revise a configuração da ficha.');
  if (!Number.isInteger(Number(sheet.repetitions)) || Number(sheet.repetitions) < 1)
    throw new Error('Número de repetições inválido.');
  const isDbc = String(sheet.design || '').toUpperCase() === 'DBC';
  const periods = Array.isArray(sheet.periods) ? sheet.periods : [];
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'WeedLab';
  workbook.lastModifiedBy = 'WeedLab';
  workbook.created = new Date();
  workbook.modified = new Date();

  const usedNames = new Set();
  const makeSheetName = (variableId, period) => {
    const reference = String(period.reference || sheet.reference || '').replace(/[^a-zA-Z0-9]/g, '');
    const base = (String(variableId || 'variavel') + '_' + String(period.day ?? 'epoca') + reference)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_]/g, '_')
      .replace(/_+/g, '_').replace(/^_|_$/g, '')
      .slice(0, 31) || 'Dados';
    let name = base, suffix = 2;
    while (usedNames.has(name.toLowerCase())) {
      const tail = '_' + suffix++;
      name = base.slice(0, 31 - tail.length) + tail;
    }
    usedNames.add(name.toLowerCase());
    return name;
  };

  let exportedSheets = 0;
  const variableIds = Object.keys(sheet.data || {});
  for (const variableId of variableIds) {
    const meta = evaluationVariableMetadata[variableId] || { name: variableId, unit: '' };
    const periodMap = sheet.data[variableId] || {};
    for (const period of periods) {
      const treatmentMap = periodMap[period.id] || {};
      const hasAnyValue = (sheet.treatments || []).some(treatment =>
        (treatmentMap[treatment.id] || []).some(value =>
          value !== null && value !== undefined && String(value).trim() !== ''
        )
      );
      if (!hasAnyValue) continue;

      const factorHeaders = factors.map((_, index) => 'f' + (index + 1));
      const headers = factors.length ? [...factorHeaders] : ['trat'];
      if (isDbc) headers.push('bloco');
      headers.push('resp');
      const rows = [];

      (sheet.treatments || []).forEach((treatment, treatmentIndex) => {
        const values = treatmentMap[treatment.id] || [];
        const treatmentLabel = String(treatment.treatment || ('T' + (treatmentIndex + 1)));
        const factorValues = factors.map((_, index) =>
          treatment.factorLevels?.['fator_' + (index + 1)] ?? ''
        );
        if (factors.length && factorValues.some(value => value === null || value === undefined || String(value).trim() === ''))
          throw new Error('Há tratamento sem nível de fator atribuído: ' + treatmentLabel + '.');

        for (let repetitionIndex = 0; repetitionIndex < Number(sheet.repetitions); repetitionIndex++) {
          const rawValue = values[repetitionIndex];
          if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '')
            throw new Error('Não é possível exportar dados incompletos. Preencha ' + meta.name + ' (' +
              String(period.day) + ' ' + String(period.reference || sheet.reference || '') + '), tratamento ' +
              treatmentLabel + ', repetição ' + (repetitionIndex + 1) + '.');
          const value = reportNumber(rawValue);
          if (value === null)
            throw new Error('Valor inválido em ' + meta.name + ', tratamento ' + treatmentLabel +
              ', repetição ' + (repetitionIndex + 1) + '. Informe um número completo, sem letras ou separador decimal no final.');
          if (value < 0)
            throw new Error('Valor negativo em ' + meta.name + ', tratamento ' + treatmentLabel +
              ', repetição ' + (repetitionIndex + 1) + '. Informe um valor maior ou igual a zero.');
          if (evaluationPercentageVariables.has(variableId) && value > 100)
            throw new Error(meta.name + ' aceita valores entre 0 e 100. Verifique o tratamento ' + treatmentLabel +
              ', repetição ' + (repetitionIndex + 1) + '.');
          const row = factors.length ? [...factorValues] : [treatmentLabel];
          if (isDbc) row.push(repetitionIndex + 1);
          row.push(value);
          rows.push(row);
        }
      });

      if (!rows.length) continue;
      const dataSheet = workbook.addWorksheet(makeSheetName(variableId, period));
      dataSheet.columns = headers.map((header, index) => ({
        header,
        key: 'column' + (index + 1),
        width: header === 'resp' ? 16 : Math.max(14, Math.min(26, String(header).length + 8)),
      }));
      rows.forEach(row => dataSheet.addRow(row.map(value =>
        typeof value === 'string' ? safeReportText(value) : value
      )));
      dataSheet.views = [{ state: 'frozen', ySplit: 1 }];
      dataSheet.getRow(1).font = { bold: true };
      dataSheet.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };
      dataSheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: headers.length },
      };
      // Não aplicar formato numérico personalizado em resp: o Excel usa Geral por padrão,
      // respeita a localidade e não exibe separador decimal em valores inteiros.
      // Os valores continuam armazenados como números reais para o AgroR.
      exportedSheets++;
    }
  }

  if (!exportedSheets)
    throw new Error('A ficha ainda não possui observações preenchidas para exportar.');
  await writeWorkbook(workbook, file);
}

function convert(st, doseValue, concentration, basis = 'ia', unit = '', direction = 'ia-to-pc') {
  const dose = parseNumber(doseValue);
  const conc = parseNumber(concentration);
  const toCommercial = direction === 'ia-to-pc';
  if (!toCommercial && direction !== 'pc-to-ia')
    throw new Error('Selecione a direção da conversão.');
  if (dose <= 0) throw new Error(toCommercial
    ? 'Informe a dose do ingrediente ativo maior que zero.'
    : 'Informe a dose do produto comercial maior que zero.');
  if (conc <= 0) throw new Error('Informe uma concentração maior que zero.');

  if (st === L) {
    if (!['', 'g/L'].includes(unit))
      throw new Error('Para produtos líquidos, informe a concentração em g/L.');
    return {
      amount: toCommercial ? dose / conc : dose * conc,
      unit: toCommercial ? 'L/ha' : 'g/ha',
    };
  }
  if (st === S) {
    if (!['', 'g/kg', '% m/m'].includes(unit))
      throw new Error('Para produtos sólidos, informe a concentração em g/kg ou % m/m.');
    const concentrationGPerKg = unit === '% m/m' ? conc * 10 : conc;
    return {
      amount: toCommercial
        ? dose / concentrationGPerKg * 1000
        : dose * concentrationGPerKg / 1000,
      unit: 'g/ha',
    };
  }
  throw new Error('Selecione o estado físico do produto.');
}

// Lê dados.json ou um backup, no mesmo formato da versão em Python.
function read(file) {
  const isJsonText = typeof file === 'string' && /^[\\s]*[\\[{]/.test(file);
  const source = fs && typeof file === 'string' && !isJsonText
    ? fs.readFileSync(file, 'utf8')
    : typeof file === 'string' ? file : JSON.stringify(file);
  const data = JSON.parse(source);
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
    normalizeProductIngredients(product);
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

const WeedLabCore = { formulations, aliases, makeId, now, parseNumber, fmt, state, validateEvaluationData, buildEvaluationStatisticsDataset, buildEvaluationStatisticsDatasets, validateProduct, assertUniqueTreatmentName, treatment, createProtocol, createCurveProtocol, curveProtocolEvaluationTreatments, convert, exportXlsx, exportCurveXlsx, exportEvaluationR, read };
if (typeof module !== 'undefined' && module.exports) module.exports = WeedLabCore;
if (typeof window !== 'undefined') window.WeedLabCore = WeedLabCore;
