const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('fs'), path = require('path'), core = require('./core');

let win, db, file;
const copy = x => JSON.parse(JSON.stringify(x));
const xlsx = [{ name: 'Excel', extensions: ['xlsx'] }], json = [{ name: 'Backup', extensions: ['json'] }];
const askSave = (defaultPath, filters) => dialog.showSaveDialogSync(win, { defaultPath, filters });
const applyWindowTheme = () => {
  if (!win || !win.setTitleBarOverlay) return;
  const dark = db?.theme === 'dark';
  win.setTitleBarOverlay({ color: dark ? '#121722' : '#ffffff', symbolColor: dark ? '#8b98ad' : '#64748b', height: 36 });
};

const actions = {
  load() {},
  theme(d) { if (!['light', 'dark'].includes(d.theme)) throw new Error('Tema inválido.'); db.theme = d.theme; applyWindowTheme(); return 'Tema atualizado.'; },
  add(d) { db.sessionResults.push(core.treatment(d.treatment, d.volume, d.products)); return 'Tratamento adicionado à lista.'; },
  remove(d) { db.sessionResults = d.id ? db.sessionResults.filter(r => r.id !== d.id) : []; },
  save() {
    const pending = db.sessionResults.filter(r => !r.saved), createdAt = core.now();
    for (const r of pending) { r.saved = true; db.calculations.unshift({ ...copy(r), createdAt }); }
    return \`${pending.length} tratamento(s) salvo(s) no histórico.\`;
  },
  reuse(d) {
    db.sessionResults.push({ ...copy(db.calculations.find(c => c.id === d.id)), id: core.makeId(), saved: false });
    return 'Tratamento copiado para a lista.';
  },
  delete(d) { if (['calculations', 'products'].includes(d.kind)) db[d.kind] = db[d.kind].filter(x => x.id !== d.id); },
  product(d) {
    const rec = core.validateProduct(d, db.products.filter(p => p.id !== d.id));
    const i = db.products.findIndex(p => p.id === rec.id);
    if (i < 0) db.products.push(rec); else db.products[i] = rec;
    return 'Produto salvo.';
  },
  convert(d, out) {
    const r = core.convert(d.state, d.ia, d.conc, d.basis, d.unit);
    out.result = { text: core.fmt(r.amount), unit: r.unit };
  },
  export(d) {
    const rows = db[d.source].filter(r => !d.id || r.id === d.id);
    if (!rows.length) throw new Error('Não há tratamentos para exportar.');
    const target = askSave('Relatorio_de_Doses.xlsx', xlsx);
    if (target) { core.exportXlsx(rows, target); return 'Relatório Excel salvo.'; }
  },
  backup() {
    const target = askSave('Backup_Calculo_de_Dose.json', json);
    if (target) { fs.writeFileSync(target, JSON.stringify(db, null, 2)); return 'Backup salvo.'; }
  },
  restore() {
    const source = dialog.showOpenDialogSync(win, { filters: json, properties: ['openFile'] });
    if (source) { db = core.read(source[0]); applyWindowTheme(); return 'Backup restaurado.'; }
  },
};

ipcMain.handle('run', (_e, action, data = {}) => {
  try {
    const out = {};
    out.msg = actions[action](data, out);
    fs.writeFileSync(file + '.tmp', JSON.stringify(db, null, 2));
    fs.renameSync(file + '.tmp', file);
    return { ...out, db, formulations: core.formulations, aliases: core.aliases };
  } catch (e) {
    return { error: e.message };
  }
});
ipcMain.on('preview', (e, f) => {
  try { e.returnValue = core.treatment(f.treatment || 'prévia', f.volume, f.products); } catch { e.returnValue = null; }
});
ipcMain.on('confirm', (e, message) => {
  e.returnValue = dialog.showMessageBoxSync(win, { type: 'question', message, buttons: ['Cancelar', 'Confirmar'], defaultId: 1, cancelId: 0 }) === 1;
});

app.whenReady().then(() => {
  // Mesma pasta de dados da versão anterior.
  const dir = path.join(app.getPath('appData'), 'Calculo de Dose');
  fs.mkdirSync(dir, { recursive: true });
  file = path.join(dir, 'dados.json');
  try {
    db = core.read(file);
  } catch (e) {
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.corrompido'); // preserva o original
    db = { products: [], calculations: [], sessionResults: [], theme: 'light' };
  }
  win = new BrowserWindow({ width: 1280, height: 860, minWidth: 1140, minHeight: 700, backgroundColor: '#f5f7fb',
    autoHideMenuBar: true, titleBarStyle: 'hidden', titleBarOverlay: { color: '#ffffff', symbolColor: '#64748b', height: 36 }, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.removeMenu();
  applyWindowTheme();
  win.loadFile('index.html');
});
app.on('window-all-closed', () => app.quit());
