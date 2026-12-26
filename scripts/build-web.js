'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

const files = [
  ['statistics.html', 'index.html'],
  ['statistics-app.js', 'statistics-app.js'],
  ['statistics.bundle.js', 'statistics.bundle.js'],
  ['exceljs.bundle.js', 'exceljs.bundle.js'],
];

for (const [source, target] of files) {
  const sourcePath = path.join(root, source);
  if (!fs.existsSync(sourcePath)) {
    throw new Error('Arquivo necessário para o build web não encontrado: ' + source);
  }
  fs.copyFileSync(sourcePath, path.join(output, target));
}

console.log('Build web do módulo estatístico concluído em ./dist');
