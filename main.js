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
  theme(d) {
    if (!['light', 'dark'].includes(d.theme)) throw new Error('Tema inválido.');
    db.theme = d.theme;
    applyWindowTheme();
    return 'Tema atualizado.';
  },
  add(d) {
    db.sessionResults.push(core.treatment(d.treatment, d.volume, d.products));
    return 'Tratamento adicionado à lista.';
  },
  remove(d) {
    db.sessionResults = d.id ? db.sessionResults.filter(r => r.id !== d.id) : [];
    return d.id ? 'Tratamento removido.' : 'Lista limpa.';
  },
  save(d) {
    const protocol = core.createProtocol(d.name, db.sessionResults);
    db.protocols.unshift(protocol);
    // Depois de salvar, a calculadora fica pronta para montar o próximo protocolo.
    db.sessionResults = [];
    return `Protocolo "${protocol.name}" salvo com ${protocol.treatments.length} tratamento(s).`;
  },
  saveCurveProtocol(d) {
    const protocol = core.createCurveProtocol(d.name, d.curves);
    db.curveProtocols.unshift(protocol);
    return `Protocolo de curva "${protocol.name}" salvo com ${protocol.curves.length} curva(s).`;
  },
  reuse(d) {
    const fromLegacy = db.calculations.find(c => c.id === d.id);
    const fromProtocol = db.protocols.flatMap(p => p.treatments || []).find(c => c.id === d.id);
    const record = fromLegacy || fromProtocol;
    if (!record) throw new Error('Tratamento não encontrado.');
    db.sessionResults.push({ ...copy(record), id: core.makeId(), saved: false });
    return 'Tratamento copiado para a calculadora.';
  },
  delete(d) {
    if (d.kind === 'protocols') db.protocols = db.protocols.filter(p => p.id !== d.id);
    if (d.kind === 'curveProtocols') db.curveProtocols = db.curveProtocols.filter(p => p.id !== d.id);
    if (d.kind === 'calculations') db.calculations = db.calculations.filter(c => c.id !== d.id);
    if (d.kind === 'products') db.products = db.products.filter(p => p.id !== d.id);
    return ['protocols','curveProtocols'].includes(d.kind) ? 'Protocolo excluído.' : 'Registro excluído.';
  },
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
  async export(d) {
    let rows;
    if (d.source === 'protocols') {
      const selected = db.protocols.filter(p => !d.id || p.id === d.id);
      rows = selected.flatMap(p => (p.treatments || []).map(t => ({ ...copy(t), protocolName: p.name })));
    } else {
      rows = (db[d.source] || []).filter(r => !d.id || r.id === d.id);
    }
    if (!rows.length) throw new Error('Não há tratamentos para exportar.');
    const base = d.source === 'protocols' && d.id
      ? (db.protocols.find(p => p.id === d.id)?.name || 'Protocolo')
      : d.source === 'protocols' ? 'Protocolos_Salvos' : 'Relatorio_de_Doses';
    const target = askSave(`${base.replace(/[\\/:*?"<>|]/g, '_')}.xlsx`, xlsx);
    if (target) { await core.exportXlsx(rows, target, d.container || '100'); return 'Relatório Excel salvo.'; }
  },
  async exportCurveProtocol(d) {
    const protocols = d.id
      ? db.curveProtocols.filter(p => p.id === d.id)
      : d.curves ? [{ name: d.name || 'Curvas calculadas', curves: d.curves }] : db.curveProtocols;
    if (!protocols.length || !protocols.some(p => (p.curves || []).length)) throw new Error('Não há curvas para exportar.');
    const base = d.id ? (protocols[0].name || 'Protocolo_de_curva') : d.curves ? 'Curvas_calculadas' : 'Protocolos_de_curva';
    const target = askSave(`${base.replace(/[\\/:*?"<>|]/g, '_')}.xlsx`, xlsx);
    if (target) { await core.exportCurveXlsx(protocols, target); return 'Planilha de curvas salva.'; }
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

ipcMain.handle('run', async (_e, action, data = {}) => {
  try {
    const out = {};
    out.msg = await actions[action](data, out);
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
  // Mantém a pasta de dados utilizada pelas versões anteriores.
  const dir = path.join(app.getPath('appData'), 'Calculo de Dose');
  fs.mkdirSync(dir, { recursive: true });
  file = path.join(dir, 'dados.json');
  try {
    db = core.read(file);
  } catch (e) {
    if (fs.existsSync(file)) fs.copyFileSync(file, file + '.corrompido');
    db = { products: [], calculations: [], protocols: [], sessionResults: [], theme: 'light' };
  }
  if (!Array.isArray(db.protocols)) db.protocols = [];
  if (!Array.isArray(db.curveProtocols)) db.curveProtocols = [];
  win = new BrowserWindow({ width: 1280, height: 860, minWidth: 640, minHeight: 480, resizable: true, backgroundColor: '#f5f7fb',
    autoHideMenuBar: true, titleBarStyle: 'hidden', titleBarOverlay: { color: '#ffffff', symbolColor: '#64748b', height: 36 }, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.removeMenu();
  applyWindowTheme();
  win.loadFile('index.html');
});
app.on('window-all-closed', () => app.quit());
