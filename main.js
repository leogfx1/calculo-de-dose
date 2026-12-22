const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const { createWindowsUpdater } = require('./windows-updater');
app.setName('WeedLab');
app.setAppUserModelId('br.weedlab.app');
const fs = require('fs'), path = require('path'), core = require('./core');

let win, db, file, lastUndoSnapshot=null;
const windowsUpdater = createWindowsUpdater({ app });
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
    const container = d.container === '2000' ? '2000' : '100';
    if (db.sessionResults.length) {
      const currentContainer = db.sessionResults[0].container === '2000' ? '2000' : '100';
      if (currentContainer !== container)
        throw new Error('O recipiente já foi definido neste protocolo. Salve ou limpe a lista para começar outro protocolo com um recipiente diferente.');
    }
    const treatment = core.treatment(d.treatment, d.volume, d.products);
    try {
      core.assertUniqueTreatmentName(treatment.treatment, db.sessionResults);
    } catch (error) {
      error.code = 'DUPLICATE_TREATMENT';
      throw error;
    }
    treatment.container = container;
    db.sessionResults.push(treatment);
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
  updateProtocolConditions(d) {
    const protocol = db.protocols.find(item => String(item.id) === String(d.id));
    if (!protocol) throw new Error('O protocolo selecionado não foi encontrado.');
    protocol.applicationConditions = core.normalizeApplicationConditions(d.applicationConditions);
    protocol.updatedAt = core.now();
    return 'Condições de aplicação atualizadas.';
  },
  saveCurveProtocol(d) {
    const protocol = core.createCurveProtocol(d.name, d.curves);
    db.curveProtocols.unshift(protocol);
    return `Protocolo de curva "${protocol.name}" salvo com ${protocol.curves.length} curva(s).`;
  },
  createEvaluation(d, out) {
    const title = String(d.title || '').trim();
    if (!title) throw new Error('Informe um nome para a ficha de avaliação.');
    const repetitions = Number(d.repetitions);
    if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > 30)
      throw new Error('O número de repetições deve estar entre 1 e 30.');
    const protocolType = d.protocolType === 'curve' ? 'curve' : 'application';
    const protocol = protocolType === 'curve'
      ? (d.curveProtocolId ? db.curveProtocols.find(p => p.id === d.curveProtocolId) : null)
      : (d.protocolId ? db.protocols.find(p => p.id === d.protocolId) : null);
    if (protocolType === 'curve' && d.curveProtocolId && !protocol)
      throw new Error('O protocolo de curva selecionado não foi encontrado.');
    if (protocolType === 'application' && d.protocolId && !protocol)
      throw new Error('O protocolo de aplicação selecionado não foi encontrado.');
    let treatments;
    if (protocol && protocolType === 'curve') {
      treatments = core.curveProtocolEvaluationTreatments(protocol).map(t => ({
        ...t,
        id: core.makeId(),
        products: copy(t.products || []),
      }));
    } else if (protocol) {
      treatments = copy(protocol.treatments || []).map((t, i) => ({
        ...t,
        id: core.makeId(),
        treatment: String(t.treatment || `T${i + 1}`),
        products: copy(t.products || []),
      }));
    } else {
      const count = Number(d.treatmentCount || 7);
      if (!Number.isInteger(count) || count < 1 || count > 100)
        throw new Error('O número de tratamentos deve estar entre 1 e 100.');
      const includeWitness = d.includeWitness === true && d.structure !== 'factorial';
      treatments = Array.from({ length: count }, (_, i) => ({
        id: core.makeId(),
        treatment: includeWitness && i === 0 ? 'Testemunha' : `T${includeWitness ? i : i + 1}`,
        products: [],
        manual: true,
        ...(includeWitness && i === 0 ? { witness: true } : {}),
      }));
    }
    if (!treatments.length) throw new Error('O protocolo não possui tratamentos para importar.');
    let factorial = null;
    if (d.structure === 'factorial') {
      if (!Array.isArray(d.factors) || d.factors.length < 2 || d.factors.length > 5)
        throw new Error('Um experimento fatorial deve ter de 2 a 5 fatores.');
      const names = new Set();
      factorial = { factors: d.factors.map((factor, index) => {
        const name = String(factor.name || '').trim();
        const levels = Array.isArray(factor.levels) ? factor.levels.map(level => String(level).trim()).filter(Boolean) : [];
        const key = name.toLocaleLowerCase('pt-BR');
        if (!name || names.has(key)) throw new Error('Informe nomes únicos para todos os fatores.');
        names.add(key);
        if (levels.length < 2 || new Set(levels.map(level => level.toLocaleLowerCase('pt-BR'))).size !== levels.length)
          throw new Error('O fator "' + name + '" deve possuir pelo menos dois níveis diferentes.');
        return { name, levels };
      }) };
      if (!Array.isArray(d.factorAssignments) || d.factorAssignments.length !== treatments.length)
        throw new Error('Associe os níveis dos fatores a todos os tratamentos.');
      treatments.forEach((treatment, treatmentIndex) => {
        const assignment = d.factorAssignments[treatmentIndex] || {};
        treatment.factorLevels = {};
        factorial.factors.forEach((factor, factorIndex) => {
          const level = String(assignment['fator_' + (factorIndex + 1)] || '');
          if (!factor.levels.includes(level))
            throw new Error('Associe um nível do fator "' + factor.name + '" ao tratamento ' + treatment.treatment + '.');
          treatment.factorLevels['fator_' + (factorIndex + 1)] = level;
        });
      });
      const expectedCombinations = factorial.factors.reduce((combinations, factor) =>
        combinations.flatMap(existing => factor.levels.map(level => [...existing, level])), [[]]);
      if (expectedCombinations.length > 100)
        throw new Error('O fatorial ultrapassa o limite de 100 tratamentos. Reduza o número de níveis.');
      if (expectedCombinations.length !== treatments.length)
        throw new Error('O fatorial gera ' + expectedCombinations.length + ' combinações, mas foram informados ' + treatments.length + ' tratamentos.');
      const expectedKeys = new Set(expectedCombinations.map(combo => JSON.stringify(combo)));
      const assignedKeys = new Set(treatments.map(treatment => JSON.stringify(factorial.factors.map((_, index) => treatment.factorLevels['fator_' + (index + 1)]))));
      if (assignedKeys.size !== expectedKeys.size || [...expectedKeys].some(key => !assignedKeys.has(key)))
        throw new Error('As combinações fatoriais devem estar todas presentes uma única vez.');
    }
    const linkedAt = core.now();
    const sheet = {
      id: core.makeId(),
      title,
      species: String(d.species || '').trim(),
      crop: String(d.crop || '').trim(),
      design: String(d.design || 'DBC'),
      structure: factorial ? 'factorial' : 'individual',
      factorial,
      repetitions,
      protocolId: protocol && protocolType === 'application' ? protocol.id : null,
      curveProtocolId: protocol && protocolType === 'curve' ? protocol.id : null,
      protocolType: protocol ? protocolType : null,
      protocolName: protocol ? protocol.name : '',
      protocolLinkedAt: protocol ? linkedAt : null,
      treatments,
      periods: [7, 14, 21, 28, 35].map(day => ({
        id: `p${day}`, day, date: '', reference: 'DAA',
      })),
      activeVariable: 'control',
      reference: 'DAA',
      referenceOther: '',
      data: {},
      createdAt: linkedAt,
      updatedAt: linkedAt,
    };
    db.evaluationSheets.unshift(sheet);
    out.evaluationSheet = sheet;
    return protocol
      ? (protocolType === 'curve'
        ? `Ficha criada e vinculada ao protocolo de curva "${protocol.name}".`
        : `Ficha criada e vinculada ao protocolo "${protocol.name}".`)
      : 'Ficha de avaliação criada.';
  },
  saveEvaluation(d) {
    const sheet = db.evaluationSheets.find(item => item.id === d.id);
    if (!sheet) throw new Error('Ficha de avaliação não encontrada.');
    if (!Array.isArray(d.periods) || !d.periods.length) throw new Error('Adicione pelo menos uma época de avaliação.');
    if (d.periods.some(period => !Number.isInteger(Number(period.day)) || Number(period.day) < 0 || Number(period.day) > 999))
      throw new Error('Confira os dias das épocas de avaliação.');
    core.validateEvaluationData({ ...sheet, data: d.data || {} });
    sheet.periods = copy(d.periods);
    sheet.data = copy(d.data || {});
    (d.manualTreatments || []).forEach(item => {
      const treatment = (sheet.treatments || []).find(t => t.id === item.id && t.manual);
      if (treatment) treatment.treatment = String(item.treatment || '').trim() || treatment.treatment;
    });
    sheet.activeVariable = String(d.activeVariable || sheet.activeVariable || 'control');
    sheet.reference = String(d.reference || sheet.reference || 'DAA');
    sheet.referenceOther = String(d.referenceOther || '');
    sheet.updatedAt = core.now();
    return 'Avaliação salva.';
  },
  deleteEvaluation(d) {
    db.evaluationSheets = db.evaluationSheets.filter(item => item.id !== d.id);
    return 'Ficha de avaliação excluída.';
  },
  async exportEvaluationR(d) {
    const sheet = db.evaluationSheets.find(item => item.id === d.id);
    if (!sheet) throw new Error('Ficha de avaliação não encontrada.');
    const base = String(sheet.title || 'Ficha_de_avaliacao').replace(/[\\/:*?"<>|]/g, '_');
    const target = askSave(base + '_AgroR.xlsx', xlsx);
    if (target) {
      await core.exportEvaluationR(sheet, target);
      return 'Planilha compatível com o AgroR Shiny App salva. Escolha a aba da variável e época que deseja analisar.';
    }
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
    const r = core.convert(d.state, d.ia, d.conc, d.basis, d.unit, d.direction || 'ia-to-pc');
    out.result = { text: core.fmt(r.amount), unit: r.unit };
  },
  async export(d) {
    let rows, exportContainer = d.container || '100';
    if (d.source === 'protocols') {
      const selected = db.protocols.filter(p => !d.id || p.id === d.id);
      rows = selected.flatMap(p => (p.treatments || []).map(t => ({ ...copy(t), protocolName: p.name })));
      if (d.id && selected[0]?.container) exportContainer = selected[0].container;
    } else {
      rows = (db[d.source] || []).filter(r => !d.id || r.id === d.id);
      if (d.source === 'sessionResults' && rows[0]?.container) exportContainer = rows[0].container;
    }
    if (!rows.length) throw new Error('Não há tratamentos para exportar.');
    const base = d.source === 'protocols' && d.id
      ? (db.protocols.find(p => p.id === d.id)?.name || 'Protocolo')
      : d.source === 'protocols' ? 'Protocolos_Salvos' : 'Relatorio_de_Doses';
    const target = askSave(`${base.replace(/[\\\\/:*?"<>|]/g, '_')}.xlsx`, xlsx);
    if (target) { await core.exportXlsx(rows, target, exportContainer); return 'Relatório Excel salvo.'; }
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
    const target = askSave('Backup_WeedLab.json', json);
    if (target) { fs.writeFileSync(target, JSON.stringify(db, null, 2)); return 'Backup salvo.'; }
  },
  restore() {
    const source = dialog.showOpenDialogSync(win, { filters: json, properties: ['openFile'] });
    if (source) { db = core.read(source[0]); applyWindowTheme(); return 'Backup restaurado.'; }
  },
};

ipcMain.handle('run', async (_e, action, data = {}) => {
  const before = copy(db);
  const previousUndo = lastUndoSnapshot;
  try {
    const out = {};
    if (action === 'undo') {
      if (!lastUndoSnapshot) throw new Error('Não há uma exclusão recente para desfazer.');
      db = copy(lastUndoSnapshot);
      lastUndoSnapshot = null;
      applyWindowTheme();
      out.msg = 'Última exclusão desfeita.';
    } else {
      out.msg = await actions[action](data, out);
      const changed = JSON.stringify(before) !== JSON.stringify(db);
      const undoable = ['remove', 'delete', 'deleteEvaluation'].includes(action);
      if (undoable && changed) lastUndoSnapshot = before;
      else if (changed) lastUndoSnapshot = null;
    }
    fs.writeFileSync(file + '.tmp', JSON.stringify(db, null, 2));
    fs.renameSync(file + '.tmp', file);
    return { ...out, undoAvailable: Boolean(lastUndoSnapshot), db, formulations: core.formulations, aliases: core.aliases };
  } catch (e) {
    db = before;
    lastUndoSnapshot = previousUndo;
    applyWindowTheme();
    if (e.code === 'DUPLICATE_TREATMENT') {
      dialog.showMessageBoxSync(win, {
        type: 'warning',
        title: 'Tratamento duplicado',
        message: e.message,
        buttons: ['OK'],
        defaultId: 0,
      });
      return { cancelled: true, undoAvailable: Boolean(lastUndoSnapshot), db, formulations: core.formulations, aliases: core.aliases };
    }
    return { error: e.message, undoAvailable: Boolean(lastUndoSnapshot) };
  }
});
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('updates:check', async () => {
  try { return await windowsUpdater.check(); }
  catch (error) { return { error: error.message || 'Não foi possível verificar atualizações.' }; }
});
ipcMain.handle('updates:download', async () => {
  try {
    return await windowsUpdater.download(progress => {
      if (win && !win.isDestroyed()) win.webContents.send('updates:progress', progress);
    });
  } catch (error) { return { error: error.message || 'Não foi possível baixar a atualização.' }; }
});
ipcMain.handle('updates:install', async () => {
  try { return await windowsUpdater.install(); }
  catch (error) { return { error: error.message || 'Não foi possível instalar a atualização.' }; }
});

ipcMain.on('preview', (e, f) => {
  try { e.returnValue = core.treatment(f.treatment || 'prévia', f.volume, f.products); } catch { e.returnValue = null; }
});
ipcMain.on('confirm', (e, message) => {
  e.returnValue = dialog.showMessageBoxSync(win, { type: 'question', message, buttons: ['Cancelar', 'Confirmar'], defaultId: 1, cancelId: 0 }) === 1;
});

app.whenReady().then(() => {
  // Mantém a pasta de dados utilizada pelas versões anteriores.
  // Mantém a pasta histórica para preservar protocolos, produtos e fichas de versões anteriores.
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
  if (!Array.isArray(db.evaluationSheets)) db.evaluationSheets = [];
  win = new BrowserWindow({ title: 'WeedLab', width: 1280, height: 860, minWidth: 640, minHeight: 480, resizable: true, backgroundColor: '#f5f7fb',
    autoHideMenuBar: true, titleBarStyle: 'hidden', titleBarOverlay: { color: '#ffffff', symbolColor: '#64748b', height: 36 }, webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  win.removeMenu();
  applyWindowTheme();
  win.loadFile('index.html');
});
app.on('window-all-closed', () => app.quit());
