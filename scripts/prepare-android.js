const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const webDir = path.join(root, 'www');
const copyFile = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(root, from), to);
};

async function main() {
  fs.rmSync(webDir, { recursive: true, force: true });
  fs.mkdirSync(webDir, { recursive: true });
  copyFile('index.html', path.join(webDir, 'index.html'));
  copyFile('core.js', path.join(webDir, 'core.js'));
  fs.cpSync(path.join(root, 'assets'), path.join(webDir, 'assets'), { recursive: true });

  const excelBundle = path.join(root, 'node_modules', 'exceljs-community', 'dist', 'exceljs.min.js');
  if (!fs.existsSync(excelBundle)) throw new Error('Bundle de ExcelJS para navegador não encontrado.');
  fs.copyFileSync(excelBundle, path.join(webDir, 'exceljs.min.js'));

  await esbuild.build({
    entryPoints: [path.join(root, 'mobile-runtime-entry.js')],
    outfile: path.join(webDir, 'mobile-runtime.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: ['es2022'],
    minify: true,
  });

  let html = fs.readFileSync(path.join(webDir, 'index.html'), 'utf8');
  const appScript = '<script>\nconst $=id=>document.getElementById(id);';
  const bridgeScripts = '<script src="./exceljs.min.js"></script>\n<script src="./core.js"></script>\n<script src="./mobile-runtime.js"></script>\n<script>\nconst $=id=>document.getElementById(id);';
  if (!html.includes(appScript)) throw new Error('Ponto de inserção dos scripts Android não encontrado.');
  html = html.replace(appScript, bridgeScripts);

  const viewportOld = '<meta name="viewport" content="width=device-width, initial-scale=1">';
  const viewportNew = '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">';
  html = html.replace(viewportOld, viewportNew);
  const androidCss = `
/* Ajustes exclusivos do tablet Android/Capacitor */
.windowbar{display:none!important}
.app{height:100%!important}
body{padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}
.maincontent{overscroll-behavior:contain}
aside{width:216px}
.topbar{padding-left:22px;padding-right:22px}
.maincontent{padding:22px 22px 28px}
button,input,select{touch-action:manipulation}
@media(max-width:820px){
  aside{width:190px;padding:18px 10px 14px}
  .brand{padding-left:8px;padding-right:8px;gap:8px}
  .brandname{font-size:14px}
  .brandtag{font-size:9px}
  .maincontent{padding:18px 16px 24px}
  .topbar{height:58px;padding:0 16px}
}
@media(max-width:680px){
  aside{width:68px;padding:12px 7px}
  .brand{justify-content:center;padding:0 0 18px}
  .brand>div,.navlabel{display:none}
  .brandmark{width:34px;height:34px}
  .nav button{justify-content:center;padding:0 6px}
  .nav button span{display:none}
  .nav button svg{width:19px;height:19px}
  .sidebar-footer{padding:8px 0 0}
  .theme-toggle{justify-content:center;padding:0}
  .theme-toggle span{display:none}
  .maincontent{padding:14px 12px 20px}
  .topbar{padding:0 12px}
}
`;
  html = html.replace('</style>', androidCss + '\\n</style>');
  fs.writeFileSync(path.join(webDir, 'index.html'), html, 'utf8');
  console.log('Preparação Android concluída: www/ criado e runtime móvel compilado.');
}
main().catch(error => {
  console.error(error);
  process.exit(1);
});
