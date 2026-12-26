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
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
