const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), c = require('./core');
const { unzipSync } = require('fflate');
const near = (a, b) => assert(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const one = (code, dose) => c.treatment('T', '200', [{ name: 'p', formulationCode: code, dose }]).products[0];

// Cálculos individuais: líquido e sólido.
near(one('CS', '0,6').q100, 0.3); near(one('CS', '0,6').q2000, 6);
near(one('WG', '50').q100, 0.025); near(one('WG', '50').q2000, 0.5);
assert.strictEqual(one('WDG', '50').formulationCode, 'WG');
assert.strictEqual(one('DF', '50').formulationCode, 'WG');

// Um único protocolo pode conter tratamentos simples, duplos e triplos.
const t1 = c.treatment('T1', '200', [{ name: 'Produto líquido', formulationCode: 'SC', dose: '0,6' }]);
const t2 = c.treatment('T2', '200', [
  { name: 'Produto líquido', formulationCode: 'SC', dose: '0,6' },
  { name: 'Produto WG', formulationCode: 'WG', dose: '50' },
]);
const t3 = c.treatment('T3', '150', [
  { name: 'Produto líquido A', formulationCode: 'EC', dose: '0,6' },
  { name: 'Produto sólido B', formulationCode: 'WG', dose: '50' },
  { name: 'Produto líquido C', formulationCode: 'CS', dose: '0,3' },
]);
assert.deepStrictEqual([t1.products.length, t2.products.length, t3.products.length], [1, 2, 3]);
near(t2.products[0].q100, 0.3); near(t2.products[1].q100, 0.025);
near(t3.products[1].q100, 0.0333333333333);

// Conversão e leitura numérica com vírgula decimal.
near(c.convert('Líquido', 400, 200).amount, 2);
near(c.convert('Sólido', 35, 840).amount, 41.6666666667);
near(c.convert('Sólido', 35, 84, 'ia', '% m/m').amount, 41.6666666667);
assert.strictEqual(c.fmt(100), '100'); assert.strictEqual(c.parseNumber('1.234,5'), 1234.5);
assert.throws(() => one('GA', '1')); assert.throws(() => one('CS', 'abc'));

// Protocolos agrupam tratamentos independentes e têm nome próprio.
const protocol = c.createProtocol('Manejo de buva — área 1', [t1, t2, t3]);
assert.strictEqual(protocol.name, 'Manejo de buva — área 1');
assert.strictEqual(protocol.treatments.length, 3);
assert.throws(() => c.createProtocol('', [t1]));
assert.throws(() => c.createProtocol('Protocolo vazio', []));

// Backups e registros antigos com WDG/DF são abertos usando WG e migram para protocolos.
const backup = path.join(os.tmpdir(), 'cdd-test-backup.json');
fs.writeFileSync(backup, JSON.stringify({
  products: [{ id: 'p1', name: 'Antigo WDG', activeIngredient: 'IA', formulationCode: 'WDG', form: 'Sólido' }],
  calculations: [{ id: 'c1', treatment: 'Antigo', sprayVolume: 200, products: [{ name: 'Antigo WDG', formulationCode: 'DF', form: 'Sólido' }] }],
  sessionResults: [], theme: 'light'
}));
const restored = c.read(backup);
assert.strictEqual(restored.products[0].formulationCode, 'WG');
assert.strictEqual(restored.calculations[0].products[0].formulationCode, 'WG');
assert.strictEqual(restored.protocols.length, 1);
assert.strictEqual(restored.protocols[0].name, 'Antigo');
assert.strictEqual(restored.protocols[0].treatments[0].id, 'c1');

// Backups novos preservam múltiplos protocolos e não duplicam a migração do legado.
const backupModern = path.join(os.tmpdir(), 'cdd-test-backup-protocolos.json');
fs.writeFileSync(backupModern, JSON.stringify({
  products: [], calculations: [{ id: 'legacy', treatment: 'Legado', products: [] }], sessionResults: [],
  protocols: [{ id: 'pr1', name: 'Protocolo A', treatments: [t1, t2] }], theme: 'light'
}));
const modern = c.read(backupModern);
assert.strictEqual(modern.protocols.length, 1);
assert.strictEqual(modern.protocols[0].treatments.length, 2);

// Exportação inclui, na mesma planilha, os tratamentos de uma, duas e três formulações.
const out = path.join(os.tmpdir(), 'cdd-protocolo-misto.xlsx');
c.exportXlsx([t1, t2, t3], out);
assert(fs.existsSync(out) && fs.statSync(out).size > 1000);
const outProtocol = path.join(os.tmpdir(), 'cdd-export-protocol.xlsx');
c.exportXlsx(protocol.treatments.map(t => ({ ...t, protocolName: protocol.name })), outProtocol);
assert(fs.existsSync(outProtocol) && fs.statSync(outProtocol).size > 1000);
assert.strictEqual(fs.readFileSync(outProtocol).readUInt32LE(0), 0x04034b50, 'O XLSX deve ser um arquivo ZIP válido.');
// Protocolos de curvas podem reunir curvas de vários herbicidas e preservar todos os níveis.
const curveA = {
  id: 'curve-a',
  product: { name: 'Herbicida A', formulationCode: 'SC', physicalState: 'Líquido', referenceDose: 0.6, sprayVolume: 200, doseUnit: 'L/ha', unit: 'mL' },
  factors: [0, 0.25, 0.5, 1, 2, 4, 8],
  results: [0, 0.25, 0.5, 1, 2, 4, 8].map(factor => ({ factor, dose: 0.6 * factor, q100: 0.3 * factor, q2000: 6 * factor, unit: 'mL', doseUnit: 'L/ha', control: factor === 0 }))
};
const curveB = {
  id: 'curve-b',
  product: { name: 'Herbicida B', formulationCode: 'WG', physicalState: 'Sólido', referenceDose: 50, sprayVolume: 200, doseUnit: 'g/ha', unit: 'g' },
  factors: [0, 0.25, 0.5, 1, 2, 4, 8],
  results: [0, 0.25, 0.5, 1, 2, 4, 8].map(factor => ({ factor, dose: 50 * factor, q100: 0.025 * factor, q2000: 0.5 * factor, unit: 'g', doseUnit: 'g/ha', control: factor === 0 }))
};
const curveProtocol = c.createCurveProtocol('Curvas de sensibilidade — área 3', [curveA, curveB]);
assert.strictEqual(curveProtocol.curves.length, 2);
assert.strictEqual(curveProtocol.curves[0].product.name, 'Herbicida A');
assert.strictEqual(curveProtocol.curves[1].product.physicalState, 'Sólido');
assert.throws(() => c.createCurveProtocol('', [curveA]));
assert.throws(() => c.createCurveProtocol('Protocolo vazio', []));
const curveBackup = path.join(os.tmpdir(), 'cdd-test-backup-curvas.json');
fs.writeFileSync(curveBackup, JSON.stringify({ products: [], calculations: [], sessionResults: [], protocols: [], curveProtocols: [curveProtocol], theme: 'light' }));
const restoredCurves = c.read(curveBackup);
assert.strictEqual(restoredCurves.curveProtocols.length, 1);
assert.strictEqual(restoredCurves.curveProtocols[0].curves.length, 2);
const curveXlsx = path.join(os.tmpdir(), 'cdd-export-curvas.xlsx');
c.exportCurveXlsx([curveProtocol], curveXlsx);
assert(fs.existsSync(curveXlsx) && fs.statSync(curveXlsx).size > 1000);
assert.strictEqual(fs.readFileSync(curveXlsx).readUInt32LE(0), 0x04034b50, 'A exportação de curvas deve gerar XLSX válido.');

// Valida os arquivos internos do XLSX e as quebras de linha em misturas.
const specialTreatment = c.treatment('T&<1>', '200', [
  { name: 'Produto & A', formulationCode: 'SC', dose: '0,6' },
  { name: 'Produto <B>', formulationCode: 'WG', dose: '50' },
]);
const mixedXlsx = path.join(os.tmpdir(), 'cdd-export-mistura-especiais.xlsx');
c.exportXlsx([{ ...specialTreatment, protocolName: 'Área & ensaio' }], mixedXlsx);
const mixedZip = unzipSync(new Uint8Array(fs.readFileSync(mixedXlsx)));
assert(mixedZip['[Content_Types].xml'] && mixedZip['xl/workbook.xml'] && mixedZip['xl/worksheets/sheet1.xml']);
const mixedSheetXml = new TextDecoder().decode(mixedZip['xl/worksheets/sheet1.xml']);
assert(mixedSheetXml.includes('Área &amp; ensaio'));
assert(mixedSheetXml.includes('Produto &amp; A'));
assert(mixedSheetXml.includes('Produto &lt;B&gt;'));
assert(mixedSheetXml.includes('&#10;'), 'Quebras de linha entre produtos devem ser codificadas no XML.');
assert(!mixedSheetXml.includes('T&<1>'), 'Caracteres especiais não podem ser inseridos sem escape.');

// Exportações preservam acentos e tratam caracteres XML inválidos em nomes.
const specialCurve = JSON.parse(JSON.stringify(curveProtocol));
specialCurve.name = 'Curva & teste <área>\u0001';
specialCurve.curves[0].product.name = 'Herbicida "A" & B';
const specialXlsx = path.join(os.tmpdir(), 'cdd-export-caracteres-especiais.xlsx');
c.exportCurveXlsx([specialCurve], specialXlsx);
assert(fs.existsSync(specialXlsx) && fs.statSync(specialXlsx).size > 1000);
assert.strictEqual(fs.readFileSync(specialXlsx).readUInt32LE(0), 0x04034b50);
const specialZip = unzipSync(new Uint8Array(fs.readFileSync(specialXlsx)));
const specialSheetXml = new TextDecoder().decode(specialZip['xl/worksheets/sheet1.xml']);
assert(specialSheetXml.includes('Curva &amp; teste &lt;área&gt;'));
assert(specialSheetXml.includes('Herbicida "A" &amp; B'));
assert(!specialSheetXml.includes('\u0001'), 'Controles inválidos para XML devem ser removidos.');

console.log('Todos os testes passaram: misturas, protocolos de aplicação e de curva, migração de histórico, conversões e XLSX.');
