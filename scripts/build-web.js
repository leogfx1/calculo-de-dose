'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

const files = [
  'index.html',
  'core.js',
  'web-api.js',
  'herbicide-database.js',
  'statistics.html',
  'statistics-app.js',
  'statistics.bundle.js',
  'exceljs.bundle.js',
  'assets/weedlab.svg',
  'assets/weedlab.ico',
  'assets/vassourinha-dashboard.webp',
];

for (const relative of files) {
  const source = path.join(root, relative);
  if (!fs.existsSync(source)) {
    throw new Error('Arquivo necessário para o build web não encontrado: ' + relative);
  }
  const target = path.join(output, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}

console.log('Build Web completo do WeedLab concluído em ./dist');
console.log('Incluídos: aplicativo principal, armazenamento local no navegador e ferramenta de análise estatística.');
