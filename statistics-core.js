'use strict';

const jstatModule = require('jstat');
const jStat = jstatModule.jStat || jstatModule;
const studentizedRange = require('@stdlib/stats-base-dists-studentized-range');

const EPS = 1e-12;
const isFiniteNumber = value => Number.isFinite(Number(value));

function number(value, label = 'valor') {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const raw = String(value ?? '').trim().replace(/\s/g, '');
  if (!raw) throw new Error('Informe ' + label + '.');
  const normalized = raw.includes(',') && raw.includes('.')
    ? (raw.lastIndexOf(',') > raw.lastIndexOf('.') ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(/,/g, ''))
    : raw.replace(',', '.');
  const result = Number(normalized);
  if (!Number.isFinite(result)) throw new Error('O campo ' + label + ' contém um valor inválido: ' + raw + '.');
  return result;
}

function parseDelimited(text, delimiter) {
  const source = String(text ?? '').replace(/^\uFEFF/, '');
  if (!source.trim()) throw new Error('O arquivo está vazio.');
  const candidates = delimiter ? [delimiter] : [',', ';', '\t'];
  const score = candidate => {
    let quoted = false, columns = 1, rows = 0, first = null, consistency = 0;
    for (let i = 0; i < source.length; i++) {
      const ch = source[i];
      if (ch === '"') {
        if (quoted && source[i + 1] === '"') i++;
        else quoted = !quoted;
      } else if (!quoted && ch === candidate) columns++;
      else if (!quoted && ch === '\n') {
        rows++;
        if (first === null) first = columns;
        if (columns === first) consistency++;
        columns = 1;
      }
    }
    if (columns > 1 || source.endsWith('\n') === false) rows++;
    return { delimiter: candidate, consistency, columns: first || columns, rows };
  };
  const selected = candidates.map(score).sort((a, b) =>
    (b.consistency * b.columns) - (a.consistency * a.columns) || b.columns - a.columns
  )[0].delimiter;
  const rows = [];
  let row = [], value = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"') {
      if (quoted && source[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && ch === selected) {
      row.push(value); value = '';
    } else if (!quoted && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      row.push(value); value = '';
      if (row.some(cell => String(cell).trim() !== '')) rows.push(row);
      row = [];
    } else value += ch;
  }
  row.push(value);
  if (row.some(cell => String(cell).trim() !== '')) rows.push(row);
  if (quoted) throw new Error('O arquivo contém aspas sem fechamento.');
  if (rows.length < 2) throw new Error('A planilha precisa ter cabeçalho e pelo menos uma linha de dados.');
  const headers = rows[0].map((header, index) => String(header).trim() || 'Coluna ' + (index + 1));
  const duplicates = headers.filter((header, index) => headers.indexOf(header) !== index);
  if (duplicates.length) throw new Error('Existem nomes de colunas duplicados: ' + [...new Set(duplicates)].join(', ') + '.');
  const data = rows.slice(1).map((cells, rowIndex) => {
    if (cells.length !== headers.length) {
      throw new Error('A linha ' + (rowIndex + 2) + ' possui ' + cells.length + ' colunas; eram esperadas ' + headers.length + '.');
    }
    return Object.fromEntries(headers.map((header, index) => [header, String(cells[index]).trim()]));
  });
  return { headers, rows: data, delimiter: selected };
}

function validateRows(rows, requiredColumns) {
  if (!Array.isArray(rows) || rows.length < 2) throw new Error('São necessárias pelo menos duas observações.');
  const columns = [...new Set(requiredColumns.filter(Boolean))];
  for (const col of columns) {
    if (rows.some(row => row[col] === undefined || String(row[col]).trim() === '')) {
      throw new Error('Há células vazias na coluna "' + col + '". Corrija os dados antes da análise.');
    }
  }
  return rows;
}

const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const sumSquares = values => {
  const center = mean(values);
  return values.reduce((sum, value) => sum + (value - center) ** 2, 0);
};
const variance = values => values.length > 1 ? sumSquares(values) / (values.length - 1) : NaN;
const clamp = value => Math.max(0, Math.min(1, value));

function anova(rows, options = {}) {
  const { treatmentColumn, responseColumn, design = 'DIC', blockColumn } = options;
  if (!treatmentColumn || !responseColumn) throw new Error('Selecione as colunas de tratamento e resposta.');
  const isBlock = String(design).toUpperCase() === 'DBC';
  if (!['DIC', 'DBC'].includes(String(design).toUpperCase())) throw new Error('Nesta etapa, selecione DIC ou DBC.');
  validateRows(rows, [treatmentColumn, responseColumn, ...(isBlock ? [blockColumn] : [])]);
  const groups = new Map(), blocks = new Map();
  const observations = rows.map((row, index) => {
    const treatment = String(row[treatmentColumn]).trim();
    const response = number(row[responseColumn], 'resposta na linha ' + (index + 2));
    const block = isBlock ? String(row[blockColumn]).trim() : null;
    if (!groups.has(treatment)) groups.set(treatment, []);
    groups.get(treatment).push(response);
    if (isBlock && !blocks.has(block)) blocks.set(block, []);
    if (isBlock) blocks.get(block).push({ treatment, response });
    return { treatment, response, block };
  });
  const names = [...groups.keys()];
  if (names.length < 2) throw new Error('A ANOVA exige pelo menos dois tratamentos.');
  if (names.some(name => groups.get(name).length < 2)) throw new Error('Cada tratamento precisa ter pelo menos duas repetições.');
  const all = observations.map(item => item.response);
  const grandMean = mean(all);
  const ssTotal = sumSquares(all);
  const ssTreatment = names.reduce((sum, name) =>
    sum + groups.get(name).length * (mean(groups.get(name)) - grandMean) ** 2, 0);
  let ssBlock = 0, dfBlock = 0;
  if (isBlock) {
    const blockNames = [...blocks.keys()];
    if (blockNames.length < 2) throw new Error('O DBC exige pelo menos dois blocos.');
    if (blockNames.some(name => blocks.get(name).length !== names.length)) {
      throw new Error('O DBC precisa ser balanceado: cada bloco deve conter todos os tratamentos uma única vez.');
    }
    for (const block of blocks.values()) {
      const seen = new Set(block.map(item => item.treatment));
      if (seen.size !== names.length || names.some(name => !seen.has(name))) {
        throw new Error('Há tratamento ausente ou duplicado em um bloco do DBC.');
      }
      const blockMean = mean(block.map(item => item.response));
      ssBlock += names.length * (blockMean - grandMean) ** 2;
    }
    dfBlock = blockNames.length - 1;
  }
  const dfTreatment = names.length - 1;
  const dfTotal = all.length - 1;
  const dfError = dfTotal - dfTreatment - dfBlock;
  if (dfError <= 0) throw new Error('Não há graus de liberdade residuais suficientes para estimar o erro experimental.');
  const ssError = Math.max(0, ssTotal - ssTreatment - ssBlock);
  const msTreatment = ssTreatment / dfTreatment;
  const msError = ssError / dfError;
  if (msError <= EPS) throw new Error('O quadrado médio do resíduo é zero; não é possível calcular a estatística F.');
  const fTreatment = msTreatment / msError;
  const pTreatment = clamp(1 - jStat.centralF.cdf(fTreatment, dfTreatment, dfError));
  const terms = [{
    source: 'Tratamentos', df: dfTreatment, ss: ssTreatment, ms: msTreatment,
    f: fTreatment, p: pTreatment,
  }];
  if (isBlock) {
    const msBlock = ssBlock / dfBlock;
    const fBlock = msBlock / msError;
    terms.push({
      source: 'Blocos', df: dfBlock, ss: ssBlock, ms: msBlock, f: fBlock,
      p: clamp(1 - jStat.centralF.cdf(fBlock, dfBlock, dfError)),
    });
  }
  terms.push({ source: 'Resíduo', df: dfError, ss: ssError, ms: msError, f: null, p: null });
  terms.push({ source: 'Total', df: dfTotal, ss: ssTotal, ms: null, f: null, p: null });
  const treatmentSummaries = names.map(name => ({
    treatment: name,
    n: groups.get(name).length,
    mean: mean(groups.get(name)),
    sd: Math.sqrt(variance(groups.get(name))),
    se: Math.sqrt(variance(groups.get(name)) / groups.get(name).length),
    values: groups.get(name).slice(),
  }));
  return {
    design: isBlock ? 'DBC' : 'DIC',
    treatmentColumn, responseColumn, blockColumn: isBlock ? blockColumn : null,
    n: all.length, grandMean, cv: Math.sqrt(msError) / Math.abs(grandMean) * 100,
    table: terms, treatments: treatmentSummaries,
    diagnostics: {
      balanced: treatmentSummaries.every(item => item.n === treatmentSummaries[0].n),
      residualDf: dfError,
      warning: isBlock ? null : 'A ANOVA foi calculada sem efeito de blocos. Confirme se o delineamento informado corresponde ao experimento.',
    },
    _internal: { msError, dfError, alphaDefault: 0.05 },
  };
}


function factorialAnova(rows, options = {}) {
  const { factorColumns, responseColumn, design = 'DIC', blockColumn } = options;
  const factors = [...new Set((factorColumns || []).filter(Boolean))];
  if (factors.length < 2 || factors.length > 4)
    throw new Error('A ANOVA fatorial exige de dois a quatro fatores.');
  if (factors.includes(responseColumn) || (String(design).toUpperCase() === 'DBC' && factors.includes(blockColumn)))
    throw new Error('As colunas dos fatores devem ser diferentes da resposta e do bloco.');
  const normalizedDesign = String(design).toUpperCase();
  const isBlock = normalizedDesign === 'DBC';
  if (!['DIC', 'DBC'].includes(normalizedDesign))
    throw new Error('Na ANOVA fatorial, selecione DIC ou DBC.');
  validateRows(rows, [...factors, responseColumn, ...(isBlock ? [blockColumn] : [])]);

  const observations = rows.map((row, index) => ({
    factorValues: factors.map(column => String(row[column]).trim()),
    response: number(row[responseColumn], 'resposta na linha ' + (index + 2)),
    block: isBlock ? String(row[blockColumn]).trim() : null,
  }));
  const levels = factors.map((column, index) => {
    const values = [...new Set(observations.map(item => item.factorValues[index]))];
    if (values.length < 2) throw new Error('O fator "' + column + '" precisa ter pelo menos dois níveis.');
    return values;
  });
  const cellCount = levels.reduce((product, values) => product * values.length, 1);
  if (cellCount > 240)
    throw new Error('O fatorial possui mais de 240 combinações. Divida o experimento ou reduza o número de níveis.');
  const cellKey = values => JSON.stringify(values);
  const cells = new Map();
  observations.forEach(item => {
    const key = cellKey(item.factorValues);
    if (!cells.has(key)) cells.set(key, { factorValues: item.factorValues, observations: [] });
    cells.get(key).observations.push(item);
  });
  if (cells.size !== cellCount)
    throw new Error('Existem combinações fatoriais ausentes. A ANOVA fatorial exige todas as combinações dos níveis selecionados.');

  const cellSizes = [...cells.values()].map(cell => cell.observations.length);
  const replicates = cellSizes[0];
  if (!Number.isInteger(replicates) || replicates < 2 || cellSizes.some(size => size !== replicates))
    throw new Error('A ANOVA fatorial exige o mesmo número de repetições em todas as combinações e pelo menos duas por combinação.');

  let blockNames = [];
  let ssBlock = 0, dfBlock = 0;
  if (isBlock) {
    blockNames = [...new Set(observations.map(item => item.block))];
    if (blockNames.length < 2 || replicates !== blockNames.length)
      throw new Error('No DBC fatorial, cada combinação deve ocorrer exatamente uma vez em cada bloco.');
    for (const block of blockNames) {
      const blockRows = observations.filter(item => item.block === block);
      const seen = new Set(blockRows.map(item => cellKey(item.factorValues)));
      if (blockRows.length !== cellCount || seen.size !== cellCount)
        throw new Error('O DBC fatorial precisa conter todas as combinações, uma única vez, em cada bloco.');
      const blockMean = mean(blockRows.map(item => item.response));
      ssBlock += cellCount * (blockMean - mean(observations.map(item => item.response))) ** 2;
    }
    dfBlock = blockNames.length - 1;
  }

  const allValues = observations.map(item => item.response);
  const grandMean = mean(allValues);
  const ssTotal = sumSquares(allValues);
  const meanCache = new Map();
  function marginalMean(indices, values) {
    if (!indices.length) return grandMean;
    const key = JSON.stringify([indices, values]);
    if (meanCache.has(key)) return meanCache.get(key);
    const matches = observations.filter(item =>
      indices.every((factorIndex, position) => item.factorValues[factorIndex] === values[position])
    );
    if (!matches.length) throw new Error('Não foi possível calcular uma média marginal do fatorial.');
    const value = mean(matches.map(item => item.response));
    meanCache.set(key, value);
    return value;
  }
  function cartesian(indexList) {
    return indexList.reduce((combinations, factorIndex) =>
      combinations.flatMap(prefix => levels[factorIndex].map(level => [...prefix, level])), [[]]);
  }

  const subsets = [];
  for (let mask = 1; mask < (1 << factors.length); mask++) {
    const indices = factors.map((_, index) => index).filter(index => mask & (1 << index));
    subsets.push(indices);
  }
  subsets.sort((a, b) => a.length - b.length || a[0] - b[0] || (a[1] ?? -1) - (b[1] ?? -1));
  const effectTerms = [];
  let ssEffects = 0;
  for (const indices of subsets) {
    const combinations = cartesian(indices);
    let componentSum = 0;
    for (const values of combinations) {
      let effect = 0;
      for (let subMask = 0; subMask < (1 << indices.length); subMask++) {
        const subIndices = indices.filter((_, bit) => subMask & (1 << bit));
        const subValues = indices.filter((_, bit) => subMask & (1 << bit)).map(index => values[indices.indexOf(index)]);
        const sign = (indices.length - subIndices.length) % 2 ? -1 : 1;
        effect += sign * marginalMean(subIndices, subValues);
      }
      componentSum += effect ** 2;
    }
    const complementaryLevels = factors.reduce((product, _, index) =>
      indices.includes(index) ? product : product * levels[index].length, 1);
    const ss = replicates * complementaryLevels * componentSum;
    const df = indices.reduce((product, index) => product * (levels[index].length - 1), 1);
    const ms = ss / df;
    const term = {
      source: indices.map(index => factors[index]).join(' × '),
      factors: indices.map(index => factors[index]),
      indices: indices.slice(),
      df, ss, ms,
    };
    effectTerms.push(term);
    ssEffects += ss;
  }

  const dfTotal = allValues.length - 1;
  const dfError = dfTotal - dfBlock - effectTerms.reduce((sum, term) => sum + term.df, 0);
  if (dfError <= 0)
    throw new Error('Não há graus de liberdade residuais suficientes. Aumente as repetições do fatorial.');
  const ssError = Math.max(0, ssTotal - ssBlock - ssEffects);
  const msError = ssError / dfError;
  if (msError <= EPS)
    throw new Error('O quadrado médio do resíduo é zero; não é possível calcular a estatística F.');
  effectTerms.forEach(term => {
    term.f = term.ms / msError;
    term.p = clamp(1 - jStat.centralF.cdf(term.f, term.df, dfError));
  });

  const terms = effectTerms.map(({ source, df, ss, ms, f, p }) => ({ source, df, ss, ms, f, p }));
  if (isBlock) {
    const blockRows = blockNames.map(name => observations.filter(item => item.block === name));
    const blockMeanSs = cellCount * blockRows.reduce((sum, group) =>
      sum + (mean(group.map(item => item.response)) - grandMean) ** 2, 0);
    const ms = blockMeanSs / dfBlock;
    terms.push({
      source: 'Blocos', df: dfBlock, ss: blockMeanSs, ms,
      f: ms / msError, p: clamp(1 - jStat.centralF.cdf(ms / msError, dfBlock, dfError)),
    });
  }
  terms.push({ source: 'Resíduo', df: dfError, ss: ssError, ms: msError, f: null, p: null });
  terms.push({ source: 'Total', df: dfTotal, ss: ssTotal, ms: null, f: null, p: null });

  const factorSummaries = {};
  factors.forEach((column, factorIndex) => {
    factorSummaries[column] = levels[factorIndex].map(level => {
      const values = observations.filter(item => item.factorValues[factorIndex] === level).map(item => item.response);
      const n = values.length;
      return {
        treatment: level, n, mean: mean(values),
        sd: n > 1 ? Math.sqrt(variance(values)) : NaN,
        se: Math.sqrt(msError / n), values,
      };
    });
  });
  const cellMeans = [...cells.values()].map(cell => {
    const values = cell.observations.map(item => item.response);
    const treatment = cell.factorValues.map((value, index) => factors[index] + ' = ' + value).join(' | ');
    return {
      treatment, factorValues: cell.factorValues.slice(), n: values.length,
      mean: mean(values), sd: values.length > 1 ? Math.sqrt(variance(values)) : NaN,
      se: Math.sqrt(msError / values.length), values,
    };
  });

  return {
    design: normalizedDesign, responseColumn, factorColumns: factors, factorLevels: levels,
    observations, factorSummaries, cellMeans, n: allValues.length, grandMean,
    cv: Math.sqrt(msError) / Math.abs(grandMean) * 100,
    table: terms, effectTerms,
    diagnostics: { balanced: true, residualDf: dfError, warning: null },
    _internal: { msError, dfError, replicates, dfBlock, ssBlock, alphaDefault: 0.05 },
  };
}

function tukey(anovaResult, alpha = 0.05) {
  const { msError, dfError } = anovaResult._internal || {};
  const treatments = anovaResult.treatments || [];
  if (!(msError >= 0) || !(dfError > 0) || treatments.length < 2) throw new Error('Execute uma ANOVA válida antes da comparação de médias.');
  const k = treatments.length;
  const critical = studentizedRange.quantile(1 - alpha, k, dfError, 1);
  const comparisons = [];
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
    const a = treatments[i], b = treatments[j];
    const se = Math.sqrt((msError / 2) * (1 / a.n + 1 / b.n));
    const statistic = Math.abs(a.mean - b.mean) / se;
    const qP = studentizedRange.cdf(statistic, k, dfError, 1);
    comparisons.push({
      first: a.treatment, second: b.treatment, difference: b.mean - a.mean,
      statistic, pAdjusted: clamp(1 - qP), lower: (b.mean - a.mean) - critical * se,
      upper: (b.mean - a.mean) + critical * se, significant: statistic > critical,
    });
  }
  return { method: 'Tukey HSD', alpha, criticalValue: critical, comparisons };
}

function duncan(anovaResult, alpha = 0.05) {
  const { msError, dfError } = anovaResult._internal || {};
  const treatments = (anovaResult.treatments || []).slice().sort((a, b) => a.mean - b.mean);
  if (!(msError >= 0) || !(dfError > 0) || treatments.length < 2) throw new Error('Execute uma ANOVA válida antes da comparação de médias.');
  const comparisons = [];
  for (let i = 0; i < treatments.length; i++) for (let j = i + 1; j < treatments.length; j++) {
    const a = treatments[i], b = treatments[j];
    const range = j - i + 1;
    const alphaRange = 1 - Math.pow(1 - alpha, range - 1);
    const critical = studentizedRange.quantile(1 - alphaRange, range, dfError, 1);
    const se = Math.sqrt((msError / 2) * (1 / a.n + 1 / b.n));
    const statistic = Math.abs(b.mean - a.mean) / se;
    comparisons.push({
      first: a.treatment, second: b.treatment, rankRange: range,
      difference: b.mean - a.mean, statistic,
      pAdjusted: clamp(1 - studentizedRange.cdf(statistic, range, dfError, 1)),
      significant: statistic > critical, criticalValue: critical,
    });
  }
  return { method: 'Duncan', alpha, comparisons };
}

function ranks(values) {
  const ordered = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const output = Array(values.length);
  for (let i = 0; i < ordered.length;) {
    let j = i + 1;
    while (j < ordered.length && ordered[j].value === ordered[i].value) j++;
    const rank = ((i + 1) + j) / 2;
    for (let k = i; k < j; k++) output[ordered[k].index] = rank;
    i = j;
  }
  return output;
}

function correlation(rows, options = {}) {
  const { xColumn, yColumn, method = 'Pearson' } = options;
  if (!xColumn || !yColumn) throw new Error('Selecione duas variáveis numéricas.');
  validateRows(rows, [xColumn, yColumn]);
  let x = rows.map((row, i) => number(row[xColumn], xColumn + ', linha ' + (i + 2)));
  let y = rows.map((row, i) => number(row[yColumn], yColumn + ', linha ' + (i + 2)));
  if (x.length < 3) throw new Error('A correlação exige pelo menos três observações completas.');
  if (String(method).toLowerCase() === 'spearman') { x = ranks(x); y = ranks(y); }
  const mx = mean(x), my = mean(y);
  const numerator = x.reduce((sum, value, i) => sum + (value - mx) * (y[i] - my), 0);
  const denominator = Math.sqrt(x.reduce((sum, value) => sum + (value - mx) ** 2, 0) *
    y.reduce((sum, value) => sum + (value - my) ** 2, 0));
  if (denominator <= EPS) throw new Error('Uma das variáveis não apresenta variação.');
  const r = numerator / denominator;
  const df = x.length - 2;
  const t = Math.abs(r) * Math.sqrt(df / Math.max(EPS, 1 - r * r));
  const p = clamp(2 * (1 - jStat.studentt.cdf(t, df)));
  return { method: String(method), xColumn, yColumn, n: x.length, coefficient: r, p, df };
}

function chiSquareIndependence(rows, options = {}) {
  const { rowColumn, columnColumn } = options;
  if (!rowColumn || !columnColumn) throw new Error('Selecione duas colunas categóricas.');
  validateRows(rows, [rowColumn, columnColumn]);
  const rowLevels = [...new Set(rows.map(row => String(row[rowColumn]).trim()))];
  const colLevels = [...new Set(rows.map(row => String(row[columnColumn]).trim()))];
  if (rowLevels.length < 2 || colLevels.length < 2) throw new Error('O teste exige pelo menos duas categorias em cada variável.');
  const observed = rowLevels.map(() => colLevels.map(() => 0));
  rows.forEach(row => observed[rowLevels.indexOf(String(row[rowColumn]).trim())][colLevels.indexOf(String(row[columnColumn]).trim())]++);
  const rowTotals = observed.map(row => row.reduce((sum, value) => sum + value, 0));
  const colTotals = colLevels.map((_, j) => observed.reduce((sum, row) => sum + row[j], 0));
  const total = rows.length;
  let statistic = 0, minExpected = Infinity, cellsBelowFive = 0;
  const expected = observed.map((row, i) => row.map((_, j) => {
    const value = rowTotals[i] * colTotals[j] / total;
    minExpected = Math.min(minExpected, value);
    if (value < 5) cellsBelowFive++;
    statistic += (observed[i][j] - value) ** 2 / value;
    return value;
  }));
  const df = (rowLevels.length - 1) * (colLevels.length - 1);
  const p = clamp(1 - jStat.chisquare.cdf(statistic, df));
  const warnings = [];
  if (cellsBelowFive) warnings.push(cellsBelowFive + ' célula(s) têm frequência esperada inferior a 5. Avalie a adequação do teste ou alternativas exatas.');
  return {
    test: 'Qui-quadrado de independência', rowColumn, columnColumn, observed, expected,
    rowLevels, colLevels, rowTotals, colTotals, total, df, statistic, p, minExpected, cellsBelowFive, warnings,
  };
}

function jacobiEigen(matrix, tolerance = 1e-12, maxIterations = 100 * matrix.length * matrix.length) {
  const n = matrix.length;
  const a = matrix.map(row => row.slice());
  const vectors = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => i === j ? 1 : 0));
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    let p = 0, q = 1, largest = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (Math.abs(a[i][j]) > largest) { largest = Math.abs(a[i][j]); p = i; q = j; }
    }
    if (largest < tolerance) break;
    const theta = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
    const c = Math.cos(theta), s = Math.sin(theta);
    const app = c * c * a[p][p] - 2 * s * c * a[p][q] + s * s * a[q][q];
    const aqq = s * s * a[p][p] + 2 * s * c * a[p][q] + c * c * a[q][q];
    for (let k = 0; k < n; k++) if (k !== p && k !== q) {
      const akp = a[k][p], akq = a[k][q];
      a[k][p] = a[p][k] = c * akp - s * akq;
      a[k][q] = a[q][k] = s * akp + c * akq;
    }
    a[p][p] = app; a[q][q] = aqq; a[p][q] = a[q][p] = 0;
    for (let k = 0; k < n; k++) {
      const vkp = vectors[k][p], vkq = vectors[k][q];
      vectors[k][p] = c * vkp - s * vkq;
      vectors[k][q] = s * vkp + c * vkq;
    }
  }
  return a.map((row, index) => ({ value: row[index], vector: vectors.map(v => v[index]) }))
    .sort((a, b) => b.value - a.value);
}

function pca(rows, options = {}) {
  const columns = options.columns || [];
  if (columns.length < 2) throw new Error('A PCA exige pelo menos duas variáveis numéricas.');
  validateRows(rows, columns);
  const matrix = rows.map((row, i) => columns.map(col => number(row[col], col + ', linha ' + (i + 2))));
  const means = columns.map((_, j) => mean(matrix.map(row => row[j])));
  const sds = columns.map((_, j) => Math.sqrt(variance(matrix.map(row => row[j]))));
  if (sds.some(sd => !Number.isFinite(sd) || sd <= EPS)) throw new Error('Remova variáveis constantes antes de executar a PCA.');
  const standardized = matrix.map(row => row.map((value, j) => options.scale === false ? value - means[j] : (value - means[j]) / sds[j]));
  const p = columns.length, n = matrix.length;
  const covariance = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) =>
    standardized.reduce((sum, row) => sum + row[i] * row[j], 0) / (n - 1)
  ));
  const eigen = jacobiEigen(covariance);
  const total = eigen.reduce((sum, item) => sum + Math.max(0, item.value), 0);
  const components = eigen.map((item, i) => ({
    component: 'PC' + (i + 1), eigenvalue: item.value,
    varianceExplained: item.value / total * 100,
    cumulativeVariance: eigen.slice(0, i + 1).reduce((sum, value) => sum + value.value, 0) / total * 100,
    loadings: Object.fromEntries(columns.map((column, j) => [column, item.vector[j] * Math.sqrt(Math.max(0, item.value))])),
  }));
  const scores = standardized.map((row, index) => ({
    observation: index + 1,
    scores: Object.fromEntries(eigen.map((item, j) => ['PC' + (j + 1), row.reduce((sum, value, k) => sum + value * item.vector[k], 0)])),
  }));
  return { method: options.scale === false ? 'PCA com centralização' : 'PCA com padronização (correlação)', columns, n, means, sds, components, scores };
}

function logistic4(x, params) {
  const [b, c, d, e] = params;
  if (x <= 0 || e <= 0) return NaN;
  return c + (d - c) / (1 + Math.exp(Math.max(-700, Math.min(700, b * (Math.log(x) - Math.log(e))))));
}

function solveLinear(matrix, vector) {
  const n = vector.length, a = matrix.map((row, i) => [...row, vector[i]]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(a[j][i]) > Math.abs(a[pivot][i])) pivot = j;
    if (Math.abs(a[pivot][i]) < EPS) return null;
    [a[i], a[pivot]] = [a[pivot], a[i]];
    const d = a[i][i];
    for (let k = i; k <= n; k++) a[i][k] /= d;
    for (let j = 0; j < n; j++) if (j !== i) {
      const factor = a[j][i];
      for (let k = i; k <= n; k++) a[j][k] -= factor * a[i][k];
    }
  }
  return a.map(row => row[n]);
}

function fitDoseResponse(rows, options = {}) {
  const { doseColumn, responseColumn, model = 'LL.4' } = options;
  if (!doseColumn || !responseColumn) throw new Error('Selecione as colunas de dose e resposta.');
  validateRows(rows, [doseColumn, responseColumn]);
  const data = rows.map((row, i) => ({
    x: number(row[doseColumn], doseColumn + ', linha ' + (i + 2)),
    y: number(row[responseColumn], responseColumn + ', linha ' + (i + 2)),
  })).filter(item => item.x > 0);
  if (data.length < 6) throw new Error('A curva dose-resposta exige pelo menos seis observações com dose positiva.');
  if (new Set(data.map(item => item.x)).size < 4) throw new Error('Informe pelo menos quatro doses positivas distintas.');
  const ys = data.map(item => item.y);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  if (maxY - minY <= EPS) throw new Error('A variável resposta não apresenta variação.');
  const medianDose = data.map(item => item.x).sort((a, b) => a - b)[Math.floor(data.length / 2)];
  const fixBottom = String(model).toUpperCase() === 'LL.3';
  const lowDoseMean = mean(data.filter(item => item.x <= medianDose).map(item => item.y));
  const highDoseMean = mean(data.filter(item => item.x > medianDose).map(item => item.y));
  const initialSlope = lowDoseMean >= highDoseMean ? 1 : -1;
  let params = fixBottom ? [initialSlope, maxY, medianDose] : [initialSlope, minY, maxY, medianDose];
  const predict = p => data.map(item => logistic4(item.x, fixBottom ? [p[0], 0, p[1], p[2]] : p));
  const sse = p => {
    const values = predict(p);
    return values.reduce((sum, value, i) => sum + (value - ys[i]) ** 2, 0);
  };
  let lambda = 1e-2, best = sse(params), converged = false;
  const dimension = params.length;
  for (let iteration = 0; iteration < 500; iteration++) {
    const fitted = predict(params);
    const jacobian = data.map(item => {
      const row = [];
      for (let j = 0; j < dimension; j++) {
        const step = 1e-5 * (Math.abs(params[j]) + 1);
        const plus = params.slice(), minus = params.slice();
        plus[j] += step; minus[j] -= step;
        const fp = logistic4(item.x, fixBottom ? [plus[0], 0, plus[1], plus[2]] : plus);
        const fm = logistic4(item.x, fixBottom ? [minus[0], 0, minus[1], minus[2]] : minus);
        row.push((fp - fm) / (2 * step));
      }
      return row;
    });
    const normal = Array.from({ length: dimension }, (_, i) =>
      Array.from({ length: dimension }, (_, j) =>
        jacobian.reduce((sum, row) => sum + row[i] * row[j], 0)
      )
    );
    const gradient = Array.from({ length: dimension }, (_, j) =>
      jacobian.reduce((sum, row, i) => sum + row[j] * (ys[i] - fitted[i]), 0)
    );
    for (let i = 0; i < dimension; i++) normal[i][i] += lambda * (normal[i][i] + 1);
    const delta = solveLinear(normal, gradient);
    if (!delta) { lambda *= 10; continue; }
    const candidate = params.map((value, i) => value + delta[i]);
    const invalidCandidate = fixBottom
      ? (Math.abs(candidate[0]) < 1e-5 || candidate[1] <= 0 || candidate[2] <= 0)
      : (Math.abs(candidate[0]) < 1e-5 || candidate[2] <= candidate[1] || candidate[3] <= 0);
    if (invalidCandidate) { lambda *= 10; continue; }
    const candidateSse = sse(candidate);
    if (candidateSse < best) {
      params = candidate; best = candidateSse; lambda = Math.max(1e-9, lambda / 3);
      if (Math.max(...delta.map(Math.abs)) < 1e-7) { converged = true; break; }
    } else lambda = Math.min(1e12, lambda * 10);
  }
  if (!Number.isFinite(best)) throw new Error('Não foi possível ajustar a curva. Confira os dados e o modelo.');
  const [slope, bottom, top, ed50] = fixBottom ? [params[0], 0, params[1], params[2]] : params;
  const residualDf = data.length - dimension;
  const mse = best / residualDf;
  const ed = percentage => {
    const proportion = percentage / 100;
    const odds = slope > 0 ? proportion / (1 - proportion) : (1 - proportion) / proportion;
    return ed50 * Math.pow(odds, 1 / slope);
  };
  const r2 = 1 - best / sumSquares(ys);
  const aic = data.length * Math.log(best / data.length) + 2 * dimension;
  const bic = data.length * Math.log(best / data.length) + Math.log(data.length) * dimension;
  const curve = Array.from({ length: 100 }, (_, i) => {
    const lo = Math.min(...data.map(item => item.x)), hi = Math.max(...data.map(item => item.x));
    const x = Math.exp(Math.log(lo) + i / 99 * (Math.log(hi) - Math.log(lo)));
    return { dose: x, response: logistic4(x, [slope, bottom, top, ed50]) };
  });
  return {
    model: fixBottom ? 'LL.3' : 'LL.4', parameters: { slope, bottom, top, ed50 },
    ed: { ED10: ed(10), ED50: ed(50), ED80: ed(80), ED90: ed(90) },
    fit: { sse: best, mse, residualDf, r2, aic, bic, converged },
    observations: data, curve,
    warnings: converged ? [] : ['O algoritmo atingiu o limite de iterações ou não confirmou convergência; confira o ajuste antes de interpretar os parâmetros.'],
    _internal: { dimension },
  };
}

const api = {
  number, parseDelimited, validateRows, anova, factorialAnova, tukey, duncan, correlation,
  chiSquareIndependence, pca, fitDoseResponse, logistic4,
};

if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof globalThis !== 'undefined') globalThis.WeedLabStatistics = api;
