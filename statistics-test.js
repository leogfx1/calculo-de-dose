'use strict';

const assert = require('node:assert/strict');
const stats = require('./statistics-core');

const imported = stats.parseDelimited(
  'Tratamento;Bloco;Resposta;Espécie\r\nT1;1;10,5;A\r\nT2;1;15,0;B\r\nT1;2;11,5;A',
);
assert.deepEqual(imported.headers, ['Tratamento', 'Bloco', 'Resposta', 'Espécie']);
assert.equal(imported.rows[0].Resposta, '10,5');
assert.equal(imported.delimiter, ';');

const dicRows = [
  ['T1', 10], ['T1', 12], ['T1', 11],
  ['T2', 15], ['T2', 16], ['T2', 14],
  ['T3', 20], ['T3', 21], ['T3', 19],
].map(([Tratamento, Resposta]) => ({ Tratamento, Resposta }));

const dic = stats.anova(dicRows, {
  treatmentColumn: 'Tratamento',
  responseColumn: 'Resposta',
  design: 'DIC',
});
assert.equal(dic.table[0].df, 2);
assert.equal(dic.table[1].source, 'Resíduo');
assert.equal(dic.treatments.length, 3);
assert.deepEqual(dic.treatments.map(item => item.treatment), ['T1', 'T2', 'T3']);
assert.ok(dic.table[0].p < 0.001);
assert.ok(dic.cv > 0);

const tukey = stats.tukey(dic, 0.05);
assert.equal(tukey.comparisons.length, 3);
assert.ok(tukey.comparisons.some(item => item.significant));
const duncan = stats.duncan(dic, 0.05);
assert.equal(duncan.comparisons.length, 3);

const dbcRows = [];
const values = {
  B1: { T1: 10, T2: 14, T3: 18 },
  B2: { T1: 11, T2: 15, T3: 20 },
  B3: { T1: 9, T2: 13, T3: 19 },
};
for (const [Bloco, treatmentValues] of Object.entries(values)) {
  for (const [Tratamento, Resposta] of Object.entries(treatmentValues)) {
    dbcRows.push({ Bloco, Tratamento, Resposta });
  }
}
const dbc = stats.anova(dbcRows, {
  treatmentColumn: 'Tratamento',
  responseColumn: 'Resposta',
  design: 'DBC',
  blockColumn: 'Bloco',
});
assert.equal(dbc.table.length, 4);
assert.equal(dbc.table[1].source, 'Blocos');
assert.equal(dbc.table[2].source, 'Resíduo');
assert.ok(dbc.table[0].p < 0.05);

const factorialDicRows = [];
const factorialMeans = {
  A1: { B1: 10, B2: 14, B3: 18 },
  A2: { B1: 16, B2: 24, B3: 34 },
};
const residualPattern = [-1.5, -0.5, 0.5, 1.5];
for (const [A, levelsB] of Object.entries(factorialMeans)) {
  for (const [B, cellMean] of Object.entries(levelsB)) {
    residualPattern.forEach((residual, replicate) => {
      factorialDicRows.push({ A, B, Rep: String(replicate + 1), Resposta: cellMean + residual });
    });
  }
}
const factorialDic = stats.factorialAnova(factorialDicRows, {
  factorColumns: ['A', 'B'], responseColumn: 'Resposta', design: 'DIC',
});
assert.deepEqual(factorialDic.table.slice(0, 3).map(term => term.source), ['A', 'B', 'A × B']);
assert.deepEqual(factorialDic.table.slice(0, 3).map(term => term.df), [1, 2, 2]);
assert.equal(factorialDic.table.find(term => term.source === 'Resíduo').df, 18);
assert.equal(factorialDic.factorSummaries.A.length, 2);
assert.equal(factorialDic.factorSummaries.B.length, 3);
assert.equal(factorialDic.cellMeans.length, 6);
assert.ok(factorialDic.table.slice(0, 3).some(term => term.p < 0.05));
const tukeyFactorA = stats.tukey({
  _internal: factorialDic._internal,
  treatments: factorialDic.factorSummaries.A,
}, 0.05);
assert.equal(tukeyFactorA.comparisons.length, 1);

const factorialDbcRows = [];
const blockEffects = [0, 2, -1, 1];
const factorialCellMeans = {
  A1: { B1: 12, B2: 16 },
  A2: { B1: 20, B2: 29 },
};
for (const [A, levelsB] of Object.entries(factorialCellMeans)) {
  for (const [B, cellMean] of Object.entries(levelsB)) {
    blockEffects.forEach((blockEffect, index) => {
      const residual = [[-1, 1, -0.5, 0.5], [0.5, -0.5, 1, -1]][(A === 'A1' ? 0 : 1)];
      factorialDbcRows.push({
        A, B, Bloco: 'B' + (index + 1),
        Resposta: cellMean + blockEffect + residual[(index + (B === 'B1' ? 0 : 1)) % 4],
      });
    });
  }
}
const factorialDbc = stats.factorialAnova(factorialDbcRows, {
  factorColumns: ['A', 'B'], responseColumn: 'Resposta', design: 'DBC', blockColumn: 'Bloco',
});
assert.equal(factorialDbc.design, 'DBC');
assert.equal(factorialDbc.table.find(term => term.source === 'Blocos').df, 3);
assert.equal(factorialDbc.table.find(term => term.source === 'Resíduo').df, 9);
assert.equal(factorialDbc.cellMeans.length, 4);
assert.throws(() => stats.factorialAnova(factorialDicRows.slice(1), {
  factorColumns: ['A', 'B'], responseColumn: 'Resposta', design: 'DIC',
}), /combinações.*ausentes|repetições/);
assert.throws(() => stats.factorialAnova(
  factorialDicRows.map((row, index) => index === 0 ? { ...row, A: 'A3' } : row),
  { factorColumns: ['A', 'B'], responseColumn: 'Resposta', design: 'DIC' },
), /combinações.*ausentes|repetições/);


assert.throws(() => stats.anova(dbcRows.slice(1), {
  treatmentColumn: 'Tratamento',
  responseColumn: 'Resposta',
  design: 'DBC',
  blockColumn: 'Bloco',
}), /balanceado|ausente|duplicado/i);

const corrRows = [
  { X: '1', Y: '2' },
  { X: '2', Y: '4' },
  { X: '3', Y: '6' },
  { X: '4', Y: '8' },
];
const pearson = stats.correlation(corrRows, { xColumn: 'X', yColumn: 'Y', method: 'Pearson' });
assert.ok(Math.abs(pearson.coefficient - 1) < 1e-12);
assert.ok(pearson.p < 1e-8);
const spearman = stats.correlation(corrRows, { xColumn: 'X', yColumn: 'Y', method: 'Spearman' });
assert.ok(Math.abs(spearman.coefficient - 1) < 1e-12);

const chiRows = [
  { Grupo: 'A', Resposta: 'Sim' },
  { Grupo: 'A', Resposta: 'Sim' },
  { Grupo: 'A', Resposta: 'Não' },
  { Grupo: 'B', Resposta: 'Sim' },
  { Grupo: 'B', Resposta: 'Não' },
  { Grupo: 'B', Resposta: 'Não' },
];
const chi = stats.chiSquareIndependence(chiRows, { rowColumn: 'Grupo', columnColumn: 'Resposta' });
assert.equal(chi.df, 1);
assert.ok(chi.statistic > 0);
assert.ok(chi.p >= 0 && chi.p <= 1);

const pcaRows = [
  { X: 1, Y: 2, Z: 3 },
  { X: 2, Y: 1, Z: 2 },
  { X: 3, Y: 4, Z: 5 },
  { X: 4, Y: 3, Z: 4 },
  { X: 5, Y: 6, Z: 6 },
];
const pca = stats.pca(pcaRows, { columns: ['X', 'Y', 'Z'] });
assert.equal(pca.components.length, 3);
assert.equal(pca.scores.length, 5);
assert.ok(Math.abs(pca.components.reduce((sum, component) => sum + component.varianceExplained, 0) - 100) < 1e-8);

const doseRows = [0.1, 0.3, 1, 3, 10, 30, 100, 300].map(dose => ({
  Dose: dose,
  Resposta: stats.logistic4(dose, [1.4, 0, 100, 10]),
}));
const ll4 = stats.fitDoseResponse(doseRows, { doseColumn: 'Dose', responseColumn: 'Resposta', model: 'LL.4' });
assert.ok(Math.abs(ll4.parameters.ed50 - 10) < 0.5);
assert.ok(Math.abs(ll4.parameters.slope - 1.4) < 0.2);
assert.equal(ll4.curve.length, 100);

console.log('Testes do núcleo estatístico concluídos com sucesso.');
