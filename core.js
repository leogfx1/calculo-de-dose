// Cálculos do Cálculo de Dose (porte fiel de calculo_dose_core.py).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { zipSync, strToU8 } = require('fflate');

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
  const name = str(r.name), activeIngredient = str(r.activeIngredient), code = str(r.formulationCode).toUpperCase();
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
    const name = str(i.name), code = str(i.formulationCode).toUpperCase();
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
  const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '&#10;');
  const list = (c, k) => c.products.map(p => `${p.name} — ${fmt(p[k])} ${p.unit}`).join('\n');
  const rows = [['Tratamento', 'Dose para 100 mL', 'Dose para 2 L'], ...calcs.map(c => [c.treatment, list(c, 'q100'), list(c, 'q2000')])];
  const xml = rows.map((r, i) => {
    const height = i ? Math.min(100, Math.max(28, 18 * r[1].split('\n').length)) : 25;
    return `<row r="${i + 1}" ht="${height}" customHeight="1">` + r.map((v, j) =>
      `<c r="${'ABC'[j]}${i + 1}" t="inlineStr" s="${i ? 2 : 1}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join('') + '</row>';
  }).join('');
  const files = {};
  for (const n of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml'])
    files[n] = new Uint8Array(fs.readFileSync(path.join(__dirname, 'xlsx', n)));
  files['xl/worksheets/sheet1.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols><col min="1" max="1" width="22" customWidth="1"/><col min="2" max="3" width="42" customWidth="1"/></cols><sheetData>${xml}</sheetData><autoFilter ref="A1:C${rows.length}"/></worksheet>`);
  fs.writeFileSync(file, zipSync(files));
}

// Lê dados.json ou um backup, no mesmo formato da versão em Python.
function read(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!data || typeof data !== 'object' || Array.isArray(data) || ['products', 'calculations', 'sessionResults'].some(k => k in data && !Array.isArray(data[k])))
    throw new Error('Arquivo de backup inválido.');
  return { products: [], calculations: [], sessionResults: [], theme: 'light', ...data };
}

module.exports = { formulations, aliases, makeId, now, parseNumber, fmt, state, validateProduct, treatment, convert, exportXlsx, read };
