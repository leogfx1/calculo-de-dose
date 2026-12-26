'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

const files = [
  'index.html',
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

// No Electron, core.js é carregado como módulo CommonJS. Na Web, ele precisa
// ficar isolado para que suas constantes não colidam com as variáveis do index.
const coreSource = fs.readFileSync(path.join(root, 'core.js'), 'utf8');
fs.writeFileSync(
  path.join(output, 'core-web.js'),
  '(function WeedLabCoreScope(){\n' + coreSource + '\n})();\n',
  'utf8'
);

console.log('Build Web completo do WeedLab concluído em ./dist');
console.log('Incluídos: aplicativo principal, armazenamento local no navegador e ferramenta de análise estatística.');
