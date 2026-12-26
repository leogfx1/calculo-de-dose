'use strict';

const esbuild = require('esbuild');

esbuild.build({
  entryPoints: ['statistics-core.js'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  globalName: 'WeedLabStatistics',
  target: ['es2020'],
  legalComments: 'none',
  outfile: 'statistics.bundle.js',
}).then(() => esbuild.build({
  stdin: { contents: "const ExcelJS = require('exceljs-community'); const JSZip = require('jszip'); if (typeof window !== 'undefined') { window.ExcelJS = ExcelJS; window.JSZip = JSZip; }", resolveDir: process.cwd(), sourcefile: 'exceljs-browser-entry.js' },
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: ['es2020'],
  legalComments: 'none',
  outfile: 'exceljs.bundle.js',
})).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
