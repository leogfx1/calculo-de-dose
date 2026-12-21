const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm'), c = require('./core');
const { spawnSync } = require('child_process');
const { EventEmitter } = require('events');
const { waitForNativeHelper } = require('./windows-updater');
const ExcelJS = require('exceljs-community');

const updateUtils = require('./update-utils');
const nativeUpdaterSource = fs.readFileSync(path.join(__dirname, 'updater-helper', 'Program.cs'), 'utf8');
const nativeUpdaterProject = fs.readFileSync(path.join(__dirname, 'updater-helper', 'WeedLabUpdater.csproj'), 'utf8');
const windowsUpdaterImplementation = fs.readFileSync(path.join(__dirname, 'windows-updater.js'), 'utf8');
assert(nativeUpdaterSource.includes('WaitForParentExit') && nativeUpdaterSource.includes('ReplaceFileWithBackup'), 'O auxiliar nativo deve esperar o encerramento do app e trocar o EXE a partir de uma cópia validada.');
assert(nativeUpdaterSource.includes('SHA256.HashData') && nativeUpdaterSource.includes('File.Move(stagingPath, targetPath)'), 'O auxiliar deve verificar o SHA-256 e trocar o executável por rename no mesmo diretório.');
assert(nativeUpdaterSource.includes('RestoreBackup') && nativeUpdaterSource.includes('--self-test'), 'O auxiliar deve permitir rollback e autoteste de substituição.');
assert(nativeUpdaterProject.includes('net10.0-windows') && nativeUpdaterProject.includes('PublishSingleFile'), 'O auxiliar deve ser publicado como executável Windows autônomo.');
assert(!windowsUpdaterImplementation.toLowerCase().includes('powershell') && !windowsUpdaterImplementation.includes('.ps1'), 'O atualizador Electron não deve depender de PowerShell.');
assert(windowsUpdaterImplementation.includes('process.resourcesPath') && windowsUpdaterImplementation.includes('WeedLabUpdater.exe') && windowsUpdaterImplementation.includes('waitForNativeHelper'), 'O Electron deve localizar e confirmar o auxiliar nativo empacotado.');
if (process.platform === 'win32') {
  const helperPath = path.join(__dirname, 'updater-helper', 'publish', 'WeedLabUpdater.exe');
  assert(fs.existsSync(helperPath), 'O build Windows deve compilar o auxiliar nativo antes dos testes.');
  const helperTest = spawnSync(helperPath, ['--self-test'], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.strictEqual(helperTest.status, 0, 'O autoteste do auxiliar nativo precisa passar: ' + (helperTest.stderr || helperTest.stdout || helperTest.error?.message || 'sem detalhes'));
  assert(String(helperTest.stdout || '').includes('WEEDLAB_UPDATER_SELF_TEST_OK'), 'O auxiliar precisa confirmar explicitamente o sucesso do autoteste.');
}

assert.strictEqual(c.assertUniqueTreatmentName('T2', [{ treatment: 'T1' }]), true, 'A identificação de um novo tratamento deve ser aceita.');

const coreSource = fs.readFileSync(path.join(__dirname, 'core.js'), 'utf8');
assert(coreSource.includes('function writeWorkbook(workbook, destination)') && coreSource.includes('workbook.xlsx.writeBuffer()'), 'O núcleo compartilhado deve permitir gerar XLSX em memória para o Android.');
assert(coreSource.includes("typeof window !== 'undefined') window.WeedLabCore = WeedLabCore"), 'O núcleo de cálculos deve ficar disponível no navegador móvel.');
const mobileDb = c.read(JSON.stringify({ products: [], calculations: [], protocols: [], curveProtocols: [], sessionResults: [], evaluationSheets: [], theme: 'dark' }));
assert.strictEqual(mobileDb.theme, 'dark', 'O núcleo deve ler dados locais em JSON no Android.');
const multiIngredientProduct = c.validateProduct({
  name: 'Mistura com quatro ativos',
  formulationCode: 'SC',
  activeIngredients: [
    { name: 'Ingrediente A', concentration: '240', concentrationUnit: 'g/L' },
    { name: 'Ingrediente B', concentration: '120', concentrationUnit: 'g/L' },
    { name: 'Ingrediente C', concentration: '60', concentrationUnit: 'g/L' },
    { name: 'Ingrediente D', concentration: '30', concentrationUnit: 'g/L' },
  ],
}, []);
assert.strictEqual(multiIngredientProduct.activeIngredients.length, 4, 'O cadastro deve aceitar mais de dois ingredientes ativos.');
assert.strictEqual(multiIngredientProduct.activeIngredient, 'Ingrediente A + Ingrediente B + Ingrediente C + Ingrediente D', 'O campo legado deve manter todos os ingredientes ativos para telas e protocolos anteriores.');
assert.deepStrictEqual(multiIngredientProduct.activeIngredients.map(item => item.concentration), [240, 120, 60, 30], 'Cada ingrediente ativo deve salvar sua própria concentração.');
assert.deepStrictEqual(multiIngredientProduct.activeIngredients.map(item => item.concentrationUnit), ['g/L', 'g/L', 'g/L', 'g/L'], 'Cada ingrediente ativo deve salvar sua própria unidade.');

const legacyProductDb = c.read(JSON.stringify({
  products: [{ id: 'legacy-product', name: 'Produto antigo', activeIngredient: 'Ingrediente legado', formulationCode: 'SL', concentration: 480, concentrationUnit: 'g/L' }],
}));
assert.strictEqual(legacyProductDb.products[0].activeIngredients.length, 1, 'Produtos antigos devem ser migrados para o novo formato.');
assert.strictEqual(legacyProductDb.products[0].activeIngredients[0].concentration, 480, 'A migração deve preservar a concentração dos produtos antigos.');



assert.throws(() => c.treatment('T1', '200L/ha', [{ name: 'Produto', formulationCode: 'SC', dose: '0,6' }]), /Valor numérico inválido/, 'O cálculo deve rejeitar letras no volume de calda.');
assert.throws(() => c.treatment('T1', '200', [{ name: 'Produto', formulationCode: 'SC', dose: '0,6abc' }]), /Valor numérico inválido/, 'O cálculo deve rejeitar letras na dose comercial.');

assert.throws(() => c.assertUniqueTreatmentName('T1', [{ treatment: 'T1' }]), /já foi adicionado/, 'Não deve permitir repetir uma identificação de tratamento.');
assert.throws(() => c.assertUniqueTreatmentName(' t1 ', [{ treatment: 'T1' }]), /já foi adicionado/, 'A comparação de identificações deve ignorar espaços e maiúsculas/minúsculas.');

async function main() {
const handshakeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'weedlab-native-updater-test-'));
try {
  const readyPath = path.join(handshakeDir, 'helper.ready');
  const logPath = path.join(handshakeDir, 'helper.log');
  const stderrPath = path.join(handshakeDir, 'helper.stderr');
  fs.writeFileSync(readyPath, 'WEEDLAB_UPDATER_READY', 'utf8');
  const readyChild = new EventEmitter();
  readyChild.exitCode = null;
  await waitForNativeHelper(readyChild, readyPath, logPath, stderrPath, 500);

  fs.rmSync(readyPath, { force: true });
  fs.writeFileSync(logPath, 'O auxiliar encerrou sem criar o sinal de pronto.', 'utf8');
  const exitedChild = new EventEmitter();
  exitedChild.exitCode = 0;
  await assert.rejects(
    waitForNativeHelper(exitedChild, readyPath, logPath, stderrPath, 500),
    /encerrou antes de confirmar.*código 0/,
    'O código de saída 0 sem arquivo-sinal precisa ser tratado como falha, não como inicialização bem-sucedida.'
  );
} finally {
  fs.rmSync(handshakeDir, { recursive: true, force: true });
}
let mobileXlsxBuffer = null;
const mobileTestTreatment = c.treatment('T1', '200', [{ name: 'Produto teste', formulationCode: 'SC', dose: '0,6' }]);
await c.exportXlsx([mobileTestTreatment], async buffer => { mobileXlsxBuffer = buffer; }, '100');
assert(mobileXlsxBuffer && (Buffer.isBuffer(mobileXlsxBuffer) || mobileXlsxBuffer instanceof Uint8Array), 'A exportação móvel deve entregar o XLSX em memória ao adaptador Android.');


const windowsUpdaterSource = fs.readFileSync(path.join(__dirname, 'windows-updater.js'), 'utf8');
const preloadSource = fs.readFileSync(path.join(__dirname, 'preload.js'), 'utf8');
const updaterMainSource = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
const updateWorkflow = fs.readFileSync(path.join(__dirname, '.github', 'workflows', 'publish-windows-update.yml'), 'utf8');
assert(windowsUpdaterSource.includes('PORTABLE_EXECUTABLE_FILE') && windowsUpdaterSource.includes('WeedLab-update.log'), 'O atualizador deve localizar o executável portátil e registrar falhas do auxiliar.');
assert(windowsUpdaterSource.includes('waitForNativeHelper') && windowsUpdaterSource.includes('spawn(helperPath'), 'O atualizador deve iniciar um executável auxiliar separado e aguardar sua confirmação.');
assert(windowsUpdaterSource.includes('process.resourcesPath') && windowsUpdaterSource.includes('WeedLabUpdater.exe'), 'O auxiliar nativo deve ser localizado nos recursos empacotados do Electron.');
assert(!windowsUpdaterSource.toLowerCase().includes('powershell') && !windowsUpdaterSource.includes('.ps1'), 'Nenhuma etapa da atualização deve chamar PowerShell.');
assert(windowsUpdaterSource.includes("crypto.createHash('sha256')") && windowsUpdaterSource.includes('availableManifest.sha256'), 'O download deve continuar sendo validado por SHA-256 antes da instalação.');
assert(windowsUpdaterSource.includes('stderrPath') && windowsUpdaterSource.includes('FALHA NA INICIALIZAÇÃO DO AUXILIAR NATIVO'), 'Falhas do auxiliar nativo devem preservar diagnóstico em log e stderr.');
assert(preloadSource.includes("ipcRenderer.invoke('updates:check')") && preloadSource.includes("ipcRenderer.invoke('updates:download')") && preloadSource.includes("ipcRenderer.invoke('updates:install')") && !preloadSource.includes("ipcRenderer.invoke('updates:test')"), 'O preload deve expor somente as etapas normais de atualização.');
assert(updaterMainSource.includes("ipcMain.handle('updates:check'") && updaterMainSource.includes("ipcMain.handle('updates:download'") && updaterMainSource.includes("ipcMain.handle('updates:install'") && !updaterMainSource.includes("ipcMain.handle('updates:test'"), 'O processo principal deve atender somente às etapas normais de atualização.');
assert(updateWorkflow.includes('WEEDLAB_RELEASE_TOKEN') && updateWorkflow.includes('latest.json') && updateWorkflow.includes('weedlab-updates'), 'A workflow deve publicar executável e manifesto no canal público.');
const packageConfig = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
assert(/^\d+\.\d+\.\d+$/.test(packageConfig.version), 'A versão do aplicativo deve seguir o formato semântico X.Y.Z.');
assert(packageConfig.build.files.includes('windows-updater.js') && packageConfig.build.files.includes('update-utils.js'), 'O empacotamento do Windows deve incluir os dois módulos importados pelo atualizador.');
assert(packageConfig.build.extraResources.some(item => item.from === 'updater-helper/publish/WeedLabUpdater.exe' && item.to === 'WeedLabUpdater.exe'), 'O executável auxiliar nativo deve ser copiado para resources no pacote portátil.');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const mainProcessSource = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
const herbicideDatabase = require('./herbicide-database');
assert(html.includes('home-primary-tools') && html.includes('Ferramentas principais'), 'A tela inicial deve destacar as três ferramentas centrais.');
assert(html.includes('home-support-list') && html.includes('Conversor de dose') && html.includes('Produtos cadastrados'), 'A tela inicial deve separar ferramentas de apoio das ferramentas principais.');
assert(html.includes('function homeRecentItems()') && html.includes('function openHomeRecent(type,id)'), 'A tela inicial deve listar e abrir trabalhos recentes salvos.');
assert(html.includes('home-recent-item') && html.includes('Trabalhos recentes'), 'A tela inicial deve apresentar os trabalhos recentes com acesso direto.');
assert(html.includes('onclick=\"openHomeRecent(&quot;') && html.includes('onclick=\"setPage(&quot;calc&quot;)\"'), 'Os cartões recentes devem usar parâmetros HTML seguros nos eventos inline.');
assert(html.includes('home-tip') && html.includes('Ctrl + Enter') && html.includes('Ver atalhos'), 'A tela inicial deve mostrar dicas de uso e acesso à central de atalhos.');

assert(herbicideDatabase.ingredients.length === 64, 'A base deve conter 60 ingredientes anteriores e mais quatro inibidores de PPO de nova geração.');
assert(herbicideDatabase.find('Halauxifen')?.id === 'halauxifen', 'Halauxifen deve ser reconhecido como forma abreviada de halauxifeno-metílico.');
assert(herbicideDatabase.find('Halauxifeno')?.id === 'halauxifen', 'A variação em português Halauxifeno deve ser reconhecida.');
assert(herbicideDatabase.find('Halauxifeno-metílico')?.id === 'halauxifen', 'A forma portuguesa completa deve ser reconhecida.');
assert(herbicideDatabase.find('Halauxifen-methyl')?.id === 'halauxifen', 'A grafia internacional halauxifen-methyl deve ser reconhecida.');
assert(herbicideDatabase.find('Arylex')?.id === 'halauxifen', 'O nome associado Arylex deve localizar o ingrediente ativo.');
assert(herbicideDatabase.ingredients.filter(item => item.id === 'haloxyfop').length === 1, 'Haloxifop deve manter um único registro, sem duplicação.');
assert(herbicideDatabase.find('Haloxifop')?.id === 'haloxyfop', 'A grafia Haloxifop deve ser reconhecida.');
assert(herbicideDatabase.find('Haloxifope')?.id === 'haloxyfop', 'A grafia Haloxifope deve ser reconhecida.');
assert(herbicideDatabase.find('Haloxyfop-P-methyl')?.id === 'haloxyfop', 'A variação internacional Haloxyfop-P-methyl deve ser reconhecida.');
assert(herbicideDatabase.find('Haloxifope-P-metílico 124,7 g/L')?.id === 'haloxyfop', 'A forma portuguesa com hífen, acento e concentração deve ser reconhecida.');
assert(herbicideDatabase.find('GLYPHOSATE-ISOPROPYLAMINE')?.id === 'glyphosate', 'O reconhecimento deve aceitar sinônimos internacionais e sais de glifosato.');
assert(herbicideDatabase.find('Cletodim')?.id === 'clethodim', 'O reconhecimento deve aceitar o nome em português e a forma internacional.');
assert(herbicideDatabase.find('Imazetapir')?.id === 'imazethapyr', 'O reconhecimento deve localizar imazetapir.');
const additionalHerbicides = [
  ['acetochlor','Acetocloro','Acetochlor','15'],
  ['alachlor','Alacloro','Alachlor','15'],
  ['acifluorfen','Acifluorfem-sódico','Acifluorfen sodium','14'],
  ['bentazon','Bentazona','Bentazon','6'],
  ['carfentrazone','Carfentrazona-etílica','Carfentrazone-ethyl','14'],
  ['flumetsulam','Flumetsulam','Flumetsulam','2'],
  ['imazaquin','Imazaquim','Imazaquin','2'],
  ['imazapic','Imazapique','Imazapic','2'],
  ['lactofen','Lactofem','Lactofen','14'],
  ['pendimethalin','Pendimetalina','Pendimethalin','3'],
  ['trifluralin','Trifluralina','Trifluralin','3'],
  ['propaquizafop','Propaquizafope','Propaquizafop','1'],
  ['sethoxydim','Setoxidim','Sethoxydim','1'],
  ['penoxsulam','Penoxsulam','Penoxsulam','2'],
  ['cyhalofop','Cialofope-butílico','Cyhalofop-butyl','1'],
  ['bispyribac','Bispiribaque-sódico','Bispyribac-sodium','2'],
  ['quinclorac','Quincloraque','Quinclorac','4'],
  ['propanil','Propanil','Propanil','5'],
  ['ethoxysulfuron','Etoxissulfurom','Ethoxysulfuron','2'],
  ['oxyfluorfen','Oxifluorfem','Oxyfluorfen','14'],
  ['pyrithiobac','Piritiobaque-sódico','Pyrithiobac-sodium','2'],
  ['trifloxysulfuron','Trifloxissulfurom-sódico','Trifloxysulfuron-sodium','2'],
  ['foramsulfuron','Foramsulfurom','Foramsulfuron','2'],
  ['iodosulfuron','Iodosulfurom-metílico-sódico','Iodosulfuron-methyl-sodium','2'],
  ['tiafenacil','Tiafenacil','ConfianteBR','14'],
  ['epyrifenacil','Epyrifenacil','Rapidicil','14'],
  ['trifludimoxazin','Trifludimoxazin','Tirexor','14'],
  ['fendioxypyracil','Fendioxypyracil','Replexor','14'],
];
for (const [id, name, alias, hrac] of additionalHerbicides) {
  const item = herbicideDatabase.find(alias);
  assert(item?.id === id, name + ' deve ser reconhecido pelo nome internacional e pelo alias.');
  assert(item.hrac === hrac, name + ' deve manter o grupo HRAC correspondente.');
  assert(item.mechanismLabel && item.mechanismLabel !== 'Mecanismo não cadastrado', name + ' deve apresentar o rótulo de mecanismo.');
}
assert(herbicideDatabase.find('Terrador')?.id === 'tiafenacil', 'A marca Terrador deve localizar tiafenacil.');
assert(herbicideDatabase.find('Empera')?.id === 'epyrifenacil', 'A marca Empera deve localizar epyrifenacil.');
assert(herbicideDatabase.find('Tirexor')?.id === 'trifludimoxazin', 'A marca Tirexor deve localizar trifludimoxazin.');
assert(herbicideDatabase.find('Replexor')?.id === 'fendioxypyracil', 'A marca Replexor deve localizar fendioxypyracil.');
assert(['tiafenacil','epyrifenacil','trifludimoxazin','fendioxypyracil'].every(id => herbicideDatabase.find(id)?.regulatoryNote), 'Os quatro novos PPOs devem mostrar uma nota clara sobre a situação regulatória brasileira.');
assert(html.includes('STATUS REGULATÓRIO NO BRASIL') && html.includes('info.regulatoryNote'), 'A ficha técnica deve exibir o status regulatório dos ingredientes que possuem essa informação.');
assert(herbicideDatabase.find('Pendimentalina')?.id === 'pendimethalin', 'A grafia alternativa Pendimentalina deve localizar pendimetalina.');
assert(herbicideDatabase.find('Bispiribaque sódico')?.id === 'bispyribac', 'A grafia portuguesa sem hífen deve localizar bispiribaque-sódico.');
assert(herbicideDatabase.find('Iodosulfuron methyl sodium')?.id === 'iodosulfuron', 'A grafia internacional do iodosulfurom deve ser reconhecida.');
assert(herbicideDatabase.find('Setoxidim')?.mechanismLabel === 'Inibidor da ACCase', 'Setoxidim deve ser classificado como inibidor da ACCase.');
assert(herbicideDatabase.find('Pendimetalina')?.mechanismLabel === 'Inibidor da formação de microtúbulos', 'Pendimetalina deve apresentar o mecanismo de inibição de microtúbulos.');
assert(herbicideDatabase.find('Piroxasulfona')?.hrac === '15', 'A piroxasulfona deve estar na base com o grupo HRAC atual.');
assert(herbicideDatabase.ingredients.every(item => item.hrac && item.mechanism && item.target && item.chemicalGroup && item.weedStages?.length && item.spectrum?.length), 'Cada ingrediente cadastrado deve ter HRAC, mecanismo, alvo, grupo químico, época e espectro.');
const physicochemicalAdded = ["propaquizafop","sethoxydim","cyhalofop","flumetsulam","imazaquin","imazapic","penoxsulam","bispyribac","ethoxysulfuron","pyrithiobac","trifloxysulfuron","foramsulfuron","iodosulfuron","pendimethalin","trifluralin","quinclorac","propanil","bentazon","acifluorfen","carfentrazone","lactofen","oxyfluorfen","acetochlor","alachlor","tiafenacil","epyrifenacil","trifludimoxazin"];
assert(physicochemicalAdded.length === 27, 'Todos os 27 novos ativos com dados disponíveis devem ter ficha físico-química.');
for (const id of physicochemicalAdded) {
  const info = herbicideDatabase.find(id);
  assert(info?.physicochemicalSource, id + ' deve registrar a fonte físico-química.');
  assert(info?.physicochemical && Object.values(info.physicochemical).some(value => value?.value), id + ' deve ter ao menos uma propriedade físico-química documentada.');
}
assert(herbicideDatabase.find('Fendioxypyracil')?.physicochemical == null, 'Não se deve inventar propriedades físico-químicas de fendioxypyracil sem fonte verificável.');
assert(herbicideDatabase.find('Cyhalofop-butyl')?.physicochemical?.koc?.value === '5.247', 'Cyhalofop deve conter Koc e não Kfoc.');
assert(herbicideDatabase.find('Penoxsulam')?.physicochemical?.koc?.value === '76,8', 'Penoxsulam deve conter Koc documentado.');
assert(herbicideDatabase.find('Flumetsulam')?.physicochemical?.koc?.value === '28', 'Flumetsulam deve conter Koc documentado.');
assert(herbicideDatabase.find('Trifluralina')?.physicochemical?.koc?.value === '6.457–13.490', 'Trifluralina deve converter a faixa log Koc em Koc com unidade explícita.');
assert(html.includes('physicochemicalAdditionalSources') && html.includes('physicochemicalSourceLabel'), 'A ficha deve mostrar a fonte principal e as fontes complementares.');
assert(herbicideDatabase.ingredients.some(item => item.id === 'clomazone' && item.applicationNote?.includes('microencapsulada')), 'A ficha da clomazona deve diferenciar o uso pós-inicial de formulações CS específicas.');

const curveSorterStart = html.indexOf('function sortCurveRuns(records){');
const curveSorterEnd = html.indexOf('function curveResultsPanel(){', curveSorterStart);
assert(curveSorterStart >= 0 && curveSorterEnd > curveSorterStart, 'A ordenação das curvas deve ter uma função própria testável.');
const curveSorterContext = {};
vm.runInNewContext(html.slice(curveSorterStart, curveSorterEnd) + ';this.sortCurveRuns=sortCurveRuns;', curveSorterContext);
const orderedCurveRuns = curveSorterContext.sortCurveRuns([
  {id:'t2',treatment:'T2'},
  {id:'t10',treatment:'T10'},
  {id:'t1a',treatment:'T1'},
  {id:'t1b',treatment:'T1'}
]);
assert.deepStrictEqual(Array.from(orderedCurveRuns, item => item.id), ['t1a','t1b','t2','t10'], 'As curvas devem ficar em ordem natural T1, T2, T10, preservando a ordem entre produtos do mesmo tratamento.');
assert(html.includes("curveRuns=sortCurveRuns([...curveRuns,...records]);") && html.includes("sortCurveRuns(curveRuns).map"), 'Novas curvas e a lista atual devem ser exibidas em ordem crescente de tratamento.');
assert(html.includes("const curves=sortCurveRuns(protocol.curves||[]);"), 'Protocolos de curva salvos também devem exibir os tratamentos em ordem crescente.');


assert(html.includes('id="sidebar-update-button"') && html.includes('id="sidebar-update-label"') && html.includes('openUpdatesFromSidebar()'), 'O acesso manual às atualizações deve ficar discreto no rodapé da barra lateral.');
assert(!html.includes('sidebar-update-test-button') && !html.includes('testUpdaterFromSidebar') && !html.includes('updateTesting'), 'A interface não deve exibir nem executar um botão de teste do atualizador.');
assert(!html.includes('homeUpdatePanel()') && !html.includes('home-update-button'), 'A tela Início não deve exibir o painel de atualização.');
assert(!html.includes('id="updates-button"'), 'O acesso às atualizações não deve ficar na barra superior.');
assert(html.includes('function updateModalView()') && html.includes('Agora não') && html.includes('Atualizar agora') && html.includes('Instalar e reiniciar'), 'A janela deve pedir confirmação e apresentar as etapas de atualização.');
assert(html.includes('checkForAppUpdates(true,false)'), 'O aplicativo deve abrir a confirmação automaticamente na inicialização quando houver atualização.');


assert(mainProcessSource.includes("action === 'undo'") && mainProcessSource.includes('undoAvailable') && mainProcessSource.includes('lastUndoSnapshot'), 'O processo principal deve permitir desfazer a última exclusão e informar quando a ação pode ser recuperada.');
assert(mainProcessSource.includes("['remove', 'delete', 'deleteEvaluation'].includes(action)"), 'Remoção de tratamentos, exclusão de registros e exclusão de fichas devem oferecer recuperação imediata.');
assert(html.includes("function helpPage()") && html.includes("help:'Ajuda e atalhos'"), 'A interface deve oferecer uma central de ajuda acessível pelo menu lateral.');
assert(html.includes('function handleKeyboardShortcuts(event)') && html.includes("event.key.toLowerCase()==='enter'") && html.includes("event.key==='F1'"), 'Os atalhos de teclado devem permitir executar ações frequentes e abrir a ajuda.');
assert(html.includes('function showActionError(message)') && html.includes('field-error') && html.includes('aria-invalid'), 'Erros de validação devem orientar o usuário e destacar o campo correspondente.');
assert(html.includes('toast-undo') && html.includes('Desfazer'), 'A confirmação de uma exclusão deve disponibilizar a ação Desfazer.');

const conversionStart = html.indexOf('function conversionPage(){');
const conversionEnd = html.indexOf('\nfunction productModal(){', conversionStart);
assert(conversionStart >= 0 && conversionEnd > conversionStart, 'A tela do conversor deve estar presente.');
const conversionMarkup = html.slice(conversionStart, conversionEnd);
assert(conversionMarkup.includes("setConversionDirection('ia-to-pc')") && conversionMarkup.includes("setConversionDirection('pc-to-ia')"), 'As duas direções devem estar disponíveis na tela do conversor.');
assert(conversionMarkup.includes("Dose do produto comercial"), 'No sentido inverso, o campo de entrada deve pedir a dose do produto comercial.');
assert(conversionMarkup.includes("RESULTADO · ${resultLabel}"), 'O resultado deve identificar qual grandeza está sendo exibida.');
assert(conversionMarkup.includes("openCalculationHelp('conversion')") && conversionMarkup.includes('calc-help-fab'), 'O conversor deve exibir o botão de ajuda com ponto de interrogação.');

const productPageStart = html.indexOf('function productPage(){');
const productPageEnd = html.indexOf('\nfunction parseCurveNumber(', productPageStart);
assert(productPageStart >= 0 && productPageEnd > productPageStart, 'A página de produtos deve estar presente.');
const productPageMarkup = html.slice(productPageStart, productPageEnd);
assert(productPageMarkup.includes('<th>PRODUTO COMERCIAL</th>'), 'O cabeçalho da coluna de produto comercial deve permanecer.');
assert(!productPageMarkup.includes('<span class="subcell">Produto comercial</span>'), 'O texto redundante abaixo do nome do produto deve ser removido.');
assert(productPageMarkup.includes("return '<tr><td><strong>'+esc(p.name)+'</strong></td><td>'"), 'A célula deve exibir apenas o nome comercial, sem uma segunda linha.');
assert(productPageMarkup.includes('productIngredientSummary(item)'), 'Cada ingrediente ativo deve exibir seu resumo individual e o acesso à ficha técnica.');
assert(html.includes("ingredients.length>1?esc(item.name)+': ':'"), 'A coluna deve exibir o nome do ingrediente somente quando houver mistura.');
assert(html.includes("const mechanismLabel=String(info.mechanismLabel||'Mecanismo não cadastrado');") && html.includes("esc(mechanismLabel)") && !html.includes("esc(mechanism)</div></div>"), 'A lista de ingredientes deve exibir somente o nome curto da classe de mecanismo.');
assert(herbicideDatabase.find('Saflufenacil')?.mechanismLabel === 'Inibidor da PPO', 'Saflufenacil deve aparecer como inibidor da PPO.');
assert(herbicideDatabase.find('Glufosinato')?.mechanismLabel === 'Inibidor da GS', 'Glufosinato deve aparecer como inibidor da GS.');
assert(herbicideDatabase.find('Haloxifop')?.mechanismLabel === 'Inibidor da ACCase', 'Haloxifop deve aparecer como inibidor da ACCase.');
assert(herbicideDatabase.find('Glifosato')?.mechanismLabel === 'Inibidor da EPSPS', 'Glifosato deve aparecer como inibidor da EPSPS.');
assert(herbicideDatabase.ingredients.every(item => item.mechanismLabel && item.mechanismLabel !== 'Mecanismo não cadastrado'), 'Todos os ingredientes devem ter uma classificação curta de mecanismo.');
assert(html.includes('ingredient-info-physchem-hint') && html.includes('Solubilidade, pressão de vapor, Log Kow, pKa e Koc.') && html.includes('Ver propriedades') && html.includes('Ocultar propriedades') && html.includes('ingredient-info-physchem-chevron'), 'A seção físico-química deve mostrar claramente o que pode ser consultado e oferecer ações explícitas para abrir e fechar.');
assert(html.includes('ingredient-property-interpretation') && html.includes("'<span class=\"ingredient-property-interpretation\"> - '") && !html.includes('Interpretação:</b>') && !html.includes('Consequência:</b>'), 'A interpretação deve aparecer ao lado do valor e os rótulos Interpretação e Consequência não devem ser exibidos.');
assert(html.includes("'<p>'+esc(property.consequence)+'</p>'"), 'A explicação complementar da propriedade deve permanecer como texto simples, sem o rótulo Consequência.');
assert(!html.includes('Classificação HRAC:</b>') && !html.includes('Classificação HRAC atual'), 'A ficha não deve exibir a linha de classificação HRAC.');
assert(html.includes('.ingredient-info-fact{display:flex;flex-direction:column;') && html.includes('ingredient-info-fact-value') && html.includes('class="ingredient-info-mechanism"') && !html.includes('ingredient-info-mechanism-pill'), 'Alvo bioquímico e explicação do mecanismo devem ficar em blocos verticais, sem pílula ou alinhamento em lados opostos.');
assert(html.includes('.ingredient-info-line{display:flex;flex-direction:column;align-items:flex-start;'), 'Os campos da ficha devem ficar alinhados verticalmente, sem valores nos cantos opostos.');
assert(html.includes('function activeIngredientInfoModal()') && html.includes('<details class="ingredient-info-physchem">'), 'A ficha individual deve ser acessível e manter propriedades físico-químicas recolhidas.');
assert(productPageMarkup.includes('productIngredientSummary(item)'), 'Cada ingrediente ativo deve exibir seu resumo individual e o acesso à ficha técnica.');
assert(html.includes('function activeIngredientInfoModal()') && html.includes('openActiveIngredientInfo(') && html.includes('<details class="ingredient-info-physchem">'), 'A ficha individual deve ser acessível por ingrediente e manter propriedades físico-químicas recolhidas.');

assert(html.includes("if(!['calc','curve','conversion'].includes(type))return;"), 'A ajuda deve aceitar a tela de conversão.');
assert(html.includes('Como o conversor de dose funciona'), 'A ajuda deve explicar o conversor.');
assert(html.includes('Dose de p.c. (L/ha) = dose de i.a. (g/ha) ÷ concentração (g/L)'), 'A ajuda deve apresentar a fórmula de conversão líquida.');
assert(html.includes('Dose de p.c. (g/ha) = dose de i.a. (g/ha) ÷ concentração (g/kg) × 1.000'), 'A ajuda deve apresentar a fórmula de conversão sólida.');
assert(html.includes('Cada 1% m/m equivale a 10 g/kg.'), 'A ajuda deve explicar a conversão de porcentagem para g/kg.');
assert(html.includes('não transforma automaticamente a concentração de sal em equivalente ácido'), 'A ajuda deve esclarecer a necessidade de selecionar a base de concentração correta.');
const inlineScripts = [...html.matchAll(new RegExp('<script>([\\s\\S]*?)<\\/script>', 'g'))];
assert(inlineScripts.length > 0, 'A interface deve conter seu script principal.');
inlineScripts.forEach((match, i) => new vm.Script(match[1], { filename: `index.html inline script ${i + 1}` }));
const calcPageStart = html.indexOf('function calcPage()');
const calcPageEnd = html.indexOf('function savedCurveProtocolMarkup', calcPageStart);
assert(calcPageStart >= 0 && calcPageEnd > calcPageStart, 'A tela da calculadora deve estar presente.');
const calcPageMarkup = html.slice(calcPageStart, calcPageEnd);
assert(calcPageMarkup.includes('<h2>Dados do tratamento</h2>') && calcPageMarkup.includes('<h2>Produtos do tratamento</h2>'), 'A calculadora deve apresentar as duas etapas na ordem do fluxo.');
assert(calcPageMarkup.indexOf("${recipientSelector('calc')}") < calcPageMarkup.indexOf('<h2>Produtos do tratamento</h2>'), 'O recipiente deve estar junto ao volume e à identificação do tratamento.');
assert(calcPageMarkup.includes('id="treatment"') && calcPageMarkup.includes('id="volume"') && html.includes('class="recipient-control workflow-recipient"'), 'A primeira etapa deve reunir identificação, volume e recipiente.');
assert(!calcPageMarkup.slice(calcPageMarkup.indexOf('class="unified-form-footer"')).includes("${recipientSelector('calc')}"), 'O seletor de recipiente não deve ficar isolado no rodapé da calculadora.');
assert(calcPageMarkup.includes('onclick="addTreatment()"') && calcPageMarkup.includes('Tratamentos adicionados'), 'A ação atual de adicionar tratamento e a lista do protocolo devem continuar funcionando.');

assert(html.includes('.workflow-action-row{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;'), 'A ação principal da calculadora e da curva deve ficar centralizada logo abaixo dos campos.');
assert(html.includes('.workflow-action-row .unified-hint{text-align:center}'), 'O texto auxiliar da ação deve ficar centralizado com o botão.');
assert(html.includes('.workflow-action-row{align-items:center;justify-content:center;flex-direction:column;gap:8px}'), 'A centralização dos botões deve ser mantida também em telas estreitas.');
assert(html.includes('.workflow-action-row .unified-submit{width:auto;min-width:210px;max-width:100%}'), 'Os botões centrais devem manter largura natural em telas estreitas.');

const calcSecondStepEnd=calcPageMarkup.indexOf('</section>',calcPageMarkup.indexOf('<h2>Produtos do tratamento</h2>'));
const calcActionStart=calcPageMarkup.indexOf('class="workflow-action-row"',calcSecondStepEnd);
assert(calcSecondStepEnd>=0&&calcActionStart>calcSecondStepEnd, 'O botão da calculadora deve ficar em uma linha separada, imediatamente abaixo da caixa 2.');
assert(calcPageMarkup.indexOf('onclick="addTreatment()"') < calcPageMarkup.indexOf('O tratamento será incluído na lista abaixo.'), 'O texto auxiliar da calculadora deve aparecer abaixo do botão.');
assert((calcPageMarkup.match(/class="workflow-step-number"/g)||[]).length===2, 'A calculadora deve ter duas etapas numeradas.');


assert(html.includes("let F={treatment:'',volume:''"), 'O volume da calculadora deve iniciar vazio.');
assert(html.includes("volume:'',factors:'0; 0,25; 0,5; 1; 2; 4; 8'"), 'O volume da curva deve iniciar vazio.');
assert(calcPageMarkup.includes('id="volume" inputmode="decimal" value="${esc(F.volume)}" placeholder="Ex.: 200"'), 'O campo de volume da calculadora deve mostrar exemplo no placeholder, não um valor pré-preenchido.');

assert(html.includes('function sanitizeNumericInput(input){'), 'A interface deve sanitizar campos numéricos durante a digitação e colagem.');
assert(calcPageMarkup.includes('F.volume=sanitizeNumericInput(this)') && calcPageMarkup.includes('sanitizeNumericInput(this);refreshLive()'), 'Volume de calda e doses dos produtos devem bloquear letras na calculadora.');
assert(html.includes("setCurveField('volume',sanitizeNumericInput(this))") && html.includes('setCurveProductDose(') && html.includes('setCurveProductDose(${index},sanitizeNumericInput(this))'), 'Volume e dose de referência da curva também devem bloquear letras.');
assert(html.includes('conv.ia=sanitizeNumericInput(this)') && html.includes('conv.conc=sanitizeNumericInput(this)'), 'Os valores do conversor devem bloquear letras.');
assert(html.includes('function setConversionDirection(direction)') && html.includes("setConversionDirection('ia-to-pc')") && html.includes("setConversionDirection('pc-to-ia')"), 'O conversor deve permitir escolher as duas direções.');
assert(html.includes("setProductIngredient('+index+',1,sanitizeNumericInput(this))"), 'A concentração individual de cada ingrediente deve bloquear letras.');
assert(html.includes('function addProductIngredient()') && html.includes('function removeProductIngredient(index)'), 'O cadastro deve permitir adicionar e remover linhas de ingredientes ativos.');
assert(html.includes('Cada ingrediente tem sua própria concentração.'), 'A interface deve explicar que cada ingrediente possui concentração própria.');
const sanitizerStart = html.indexOf('function sanitizeNumericInput(input){');
const sanitizerEnd = html.indexOf('\n}', sanitizerStart) + 2;
const sanitizerContext = {};
vm.runInNewContext(html.slice(sanitizerStart, sanitizerEnd) + '\nthis.sanitizeNumericInput=sanitizeNumericInput;', sanitizerContext);
const makeNumericField = value => ({value});
assert.strictEqual(sanitizerContext.sanitizeNumericInput(makeNumericField('12abc,5')), '12,5', 'Letras digitadas junto aos números devem ser removidas.');
assert.strictEqual(sanitizerContext.sanitizeNumericInput(makeNumericField('1.234,5')), '1234,5', 'O último separador deve ser preservado como decimal.');
assert.strictEqual(sanitizerContext.sanitizeNumericInput(makeNumericField('0,6')), '0,6', 'A vírgula decimal deve continuar funcionando.');
assert.strictEqual(sanitizerContext.sanitizeNumericInput(makeNumericField('50 g/ha')), '50', 'Letras e unidades coladas no campo devem ser removidas.');

assert(html.includes("recipientSelector('calc')") && html.includes("recipientSelector('curve')"), 'Calculadora e curva devem ter seletores de recipiente independentes.');
assert(html.includes("const locked=isCurve?(curveRuns.length>0):(S?.db?.sessionResults||[]).length>0;") && html.includes('recipient-locked'), 'O recipiente deve ficar fixo depois que o primeiro item do protocolo for adicionado.');
assert(html.includes('class="recipient-select"') && html.includes('.recipient-select{height:29px'), 'O seletor de recipiente deve ser compacto.');
assert(calcPageMarkup.includes('Adicionar tratamento à lista'), 'O botão da calculadora deve explicar que adiciona o tratamento à lista.');
assert(html.includes('＋ Adicionar tratamento à lista'), 'O botão da DRC deve usar o mesmo texto da calculadora de dose.');
assert(html.includes('.workflow-step .workflow-step-number{width:25px;height:25px;border-radius:7px;font-size:10px}') && !html.includes('.workflow-step:not(.workflow-step-parameters) .workflow-step-number'), 'Os marcadores de todas as etapas, incluindo 03, devem ter exatamente as mesmas dimensões.');
assert(html.includes('.workflow-step-copy h2{font-size:14px;line-height:1.25;margin:1px 0 4px;font-weight:760}') && html.includes('.workflow-step-copy p{font-size:10px;line-height:1.45;color:var(--muted);margin:0}'), 'Os títulos e descrições das etapas devem manter a tipografia original.');
assert(html.includes('.workflow-step .unified-submit{height:39px;padding:0 14px;font-size:12px}') && html.includes('.unified-hint{font-size:11px;color:var(--muted2)}'), 'O botão e o texto auxiliar devem manter tamanho legível.');
assert(html.includes('.unified-list{flex:1 1 auto;min-height:300px') && html.includes('.unified-treatment{min-height:36px'), 'A lista de tratamentos deve ter prioridade visual e linhas mais legíveis.');
assert(html.includes('.workflow-step-parameters .workflow-curve-parameters{margin:0;padding:0;border:0;display:grid'), 'A seção de parâmetros da curva deve ocupar menos espaço.');

const dashboardHomeStart = html.indexOf('function home(){');
const dashboardHomeEnd = html.indexOf('function liveResults()', dashboardHomeStart);
assert(dashboardHomeStart >= 0 && dashboardHomeEnd > dashboardHomeStart, 'A tela inicial do WeedLab deve estar presente.');
const dashboardHomeMarkup = html.slice(dashboardHomeStart, dashboardHomeEnd);
assert(dashboardHomeMarkup.includes('class="home-hero"') && dashboardHomeMarkup.includes('Pesquisa e experimentação'), 'A tela inicial deve manter o cabeçalho do dashboard reorganizado.');
assert(html.includes('assets/vassourinha-dashboard.webp'), 'O cabeçalho deve usar a imagem botânica de vassourinha-de-botão.');
const dashboardHomeTileCount = (dashboardHomeMarkup.match(/tile\\('i-/g) || []).length;
assert(dashboardHomeTileCount === 3, 'O dashboard deve destacar três ferramentas principais.');
const dashboardHomeTileOrder = ['Cálculo de doses', 'Curva dose-resposta', 'Ficha de avaliação'].map(label => dashboardHomeMarkup.indexOf(label));
assert(dashboardHomeTileOrder.every((pos, i) => pos >= 0 && (i === 0 || pos > dashboardHomeTileOrder[i - 1])), 'As três ferramentas principais devem aparecer na ordem definida.');
assert(dashboardHomeMarkup.includes('Ferramentas de apoio') && dashboardHomeMarkup.includes('Conversor de dose') && dashboardHomeMarkup.includes('Produtos cadastrados'), 'O conversor e os produtos devem aparecer separados como ferramentas de apoio.');
assert(dashboardHomeMarkup.includes('function homeRecentItems()') && dashboardHomeMarkup.includes('Trabalhos recentes') && dashboardHomeMarkup.includes('function openHomeRecent(type,id)'), 'O dashboard deve listar e permitir abrir os trabalhos recentes.');
assert(dashboardHomeMarkup.includes('home-recent-item') && dashboardHomeMarkup.includes('home-tip') && dashboardHomeMarkup.includes('Ver atalhos'), 'O dashboard deve exibir itens recentes clicáveis e dicas de uso.');
assert(html.includes("k==='products'?") && html.includes('class="nav-divider"') && html.includes('aria-hidden="true"'), 'O menu lateral deve separar as ferramentas dos acessos de gestão.');
assert(html.includes('.nav-divider{height:1px') && html.includes('.home-primary-tools{grid-template-columns:repeat(3,minmax(0,1fr))'), 'O dashboard deve manter a divisória lateral e a grade de três ferramentas principais.');
const curvePageStart = html.indexOf('function curvePage()');
const curvePageEnd = html.indexOf('\nconst evaluationVariables', curvePageStart);
assert(curvePageStart >= 0 && curvePageEnd > curvePageStart, 'A tela da curva dose-resposta deve estar presente.');
const curvePageMarkup = html.slice(curvePageStart, curvePageEnd);
assert(curvePageMarkup.includes('<h2>Dados do tratamento</h2>'), 'A curva deve começar pela identificação e pelas condições do tratamento.');
assert(curvePageMarkup.includes('<h2>Produtos do tratamento</h2>') && curvePageMarkup.includes('<strong>Produtos deste tratamento</strong>'), 'A segunda etapa deve reunir os produtos do tratamento.');
assert(curvePageMarkup.includes('class="unified-fields workflow-fields"') && curvePageMarkup.includes('id="curve-treatment"') && curvePageMarkup.includes('id="curve-volume"'), 'A identificação do tratamento e o volume devem ficar no primeiro bloco.');
assert(curvePageMarkup.indexOf("${recipientSelector('curve')}") < curvePageMarkup.indexOf('<h2>Produtos do tratamento</h2>'), 'O recipiente deve ficar junto aos dados do tratamento, antes dos produtos.');
assert(curvePageMarkup.includes('class="unified-product-row"'), 'Os produtos da curva devem usar o mesmo padrão de linhas da calculadora.');
assert(curvePageMarkup.includes('class="unified-formula"') && curvePageMarkup.includes('class="unified-dose"'), 'As linhas da curva devem manter os campos de formulação e dose no padrão da calculadora.');
assert(curvePageMarkup.indexOf('id="curve-product-rows"') < curvePageMarkup.indexOf('class="curve-shared-area workflow-curve-parameters"'), 'Os parâmetros da curva devem aparecer abaixo do bloco de produtos.');
const curveParametersMarkup = curvePageMarkup.slice(curvePageMarkup.indexOf('class="curve-shared-area workflow-curve-parameters"'), curvePageMarkup.indexOf('class="workflow-submit-row"'));
assert(curveParametersMarkup.includes('id="curve-factor-picker"') && !curveParametersMarkup.includes('id="curve-factors"') && !curveParametersMarkup.includes('id="curve-volume"'), 'A terceira etapa deve exibir o seletor visual de fatores, sem campo de texto separado por ponto e vírgula.');
const curveThirdStepEnd=curvePageMarkup.indexOf('</section>',curvePageMarkup.indexOf('class="workflow-step-parameters"'));
const curveActionStart=curvePageMarkup.indexOf('class="workflow-action-row"',curveThirdStepEnd);
assert(curveThirdStepEnd>=0&&curveActionStart>curveThirdStepEnd, 'O botão da DRC deve ficar em uma linha separada, imediatamente abaixo da caixa 3.');
assert(curvePageMarkup.indexOf('onclick="calculateDoseCurve()"') < curvePageMarkup.indexOf('Os resultados aparecerão em “Curvas calculadas” abaixo.'), 'O texto auxiliar da curva deve aparecer abaixo do botão.');
assert(curvePageMarkup.includes('onclick="calculateDoseCurve()"') && curvePageMarkup.includes('＋ Adicionar tratamento à lista'), 'O botão da DRC deve ter o mesmo texto da calculadora de dose.');

assert(html.includes('const curvePresetFactors=[') && ['0× Testemunha','0,25×','0,5×','1× Referência','2×','4×','8×'].every(label=>html.includes(label)), 'A seleção deve exibir os sete fatores predefinidos com identificações claras para testemunha e referência.');
assert(html.includes('function toggleCurveFactor(value){') && html.includes("aria-pressed=\"'+(isSelected?'true':'false')+'\""), 'Os fatores devem poder ser ativados e desativados individualmente com estado acessível.');
assert(html.includes('function openCustomCurveFactor(){') && html.includes('function addCustomCurveFactor(){') && html.includes('placeholder="Ex.: 1,5"'), 'O usuário deve poder adicionar um fator personalizado sem digitar uma sequência com ponto e vírgula.');
assert(html.includes('function serializeCurveFactors(values){') && html.includes("join('; ')") && html.includes("String(curve.factors||'').split(';')"), 'Os fatores selecionados devem continuar compatíveis com o formato interno usado pelos cálculos.');
assert(html.includes('function resetCurveFactors(){'), 'Deve existir uma ação para restaurar os fatores predefinidos.');

assert(curvePageMarkup.includes('<div id="curve-output-root">${curveResultsPanel()}</div>'), 'A seção de curvas calculadas deve continuar presente abaixo do formulário.');
assert(html.includes("const treatment=String(curve.treatment||'').trim();") && html.includes('return {id:makeCurveId(),treatment,product'), 'A identificação preenchida deve acompanhar os resultados calculados.');
assert(html.includes('class="curve-result-treatment-tag"') && html.includes('${esc(record.treatment||\'—\')}'), 'Os resultados devem identificar o tratamento informado no marcador azul do tratamento.');
assert(html.includes('function registerProductForCurve()'), 'O cadastro de produto pela tela da curva deve continuar disponível.');
assert((html.match(/class="calc-help-fab"/g) || []).length === 3, 'A calculadora, a curva e o conversor devem ter um botão de ajuda discreto cada.');
assert(html.includes(`onclick="openCalculationHelp('calc')"`) && html.includes(`onclick="openCalculationHelp('curve')"`), 'Cada botão deve abrir a explicação correspondente à sua tela.');
assert(html.includes(`onclick="openCalculationHelp('conversion')"`), 'O conversor deve abrir sua própria explicação.');

assert(html.includes('.unified-calc{position:relative}') && html.includes('.unified-calc .calc-help-fab{position:absolute;top:0;right:0;bottom:auto;z-index:5;width:34px;height:34px}'), 'O botão de ajuda da calculadora normal deve permanecer no topo direito do formulário.');
assert(html.includes('.curve-page{position:relative;display:flex;flex-direction:column;gap:12px}') && html.includes('.curve-page .calc-help-fab{position:absolute;top:0;right:0;bottom:auto;z-index:5;width:34px;height:34px}'), 'O botão de ajuda da curva deve ocupar a mesma posição superior da calculadora normal.');

assert(html.includes('function calculationHelpView()') && html.includes('aria-modal="true"'), 'A ajuda deve abrir em uma janela acessível.');
assert(html.includes('class="evaluation-card-main"') && html.includes('onclick="openEvaluation(${js(sheet.id)})"'), 'O conteúdo principal do cartão deve abrir a ficha ao ser clicado.');
assert(!html.includes('>Abrir avaliação</button>'), 'O botão separado Abrir avaliação deve ser removido dos cartões.');
assert(html.includes('onclick="openEvaluationExportPreview(${js(sheet.id)})">Exportar para o Excel</button>') && html.includes('onclick="deleteEvaluationSheet(${js(sheet.id)})">Excluir</button>'), 'As ações de exportação e exclusão devem permanecer separadas do clique para abrir a ficha.');
assert(html.includes('.evaluation-card-main:focus-visible{outline:2px solid var(--blue)'), 'A área clicável da ficha deve continuar acessível pelo teclado.');

const evaluationExpandedStart = html.indexOf('function evaluationExpandedPage(sheet)');
const evaluationExpandedEnd = html.indexOf('function conversionPage()', evaluationExpandedStart);
assert(evaluationExpandedStart >= 0 && evaluationExpandedEnd > evaluationExpandedStart, 'A tela expandida da ficha de avaliação deve estar presente.');
const evaluationExpandedMarkup = html.slice(evaluationExpandedStart, evaluationExpandedEnd);
assert(evaluationExpandedMarkup.includes('onclick="closeEvaluationView()">Voltar à ficha</button>') && evaluationExpandedMarkup.includes('onclick="openEvaluationExportPreview(${js(sheet.id)})">Exportar para o Excel</button>') && evaluationExpandedMarkup.includes('onclick="saveCurrentEvaluation()">Salvar</button>'), 'O cabeçalho deve manter somente Voltar à ficha, Exportar para o Excel e Salvar.');

const exportPreviewStart = html.indexOf('function evaluationExportPreviewView()');
const exportPreviewEnd = html.indexOf('function confirmEvaluationExport()', exportPreviewStart);
assert(exportPreviewStart >= 0 && exportPreviewEnd > exportPreviewStart, 'A janela de conferência da exportação deve estar presente.');
const exportPreviewMarkup = html.slice(exportPreviewStart, exportPreviewEnd);
assert(exportPreviewMarkup.includes('<h3>Conferir exportação para o Excel</h3>'), 'O título da janela deve ser Conferir exportação para o Excel.');
assert(exportPreviewMarkup.includes('class="overlay eval-export-overlay"') && exportPreviewMarkup.includes('class="eval-export-table"'), 'A conferência deve aparecer como janela sobreposta e apresentar variáveis e épocas.');

assert(exportPreviewMarkup.includes('class="overlay eval-export-overlay"'), 'A janela de exportação deve usar uma camada própria sobre a ficha.');
assert(html.includes('.eval-fullscreen{position:fixed;inset:34px 0 0;z-index:30') && html.includes('.eval-export-overlay{z-index:40;padding:20px;box-sizing:border-box}'), 'A janela de exportação deve ficar acima da ficha e usar margens simétricas para centralizar no aplicativo inteiro.');

const openExportStart = html.indexOf('function openEvaluationExportPreview(id)');
const openExportEnd = html.indexOf('function evaluationExportGroups(sheet)', openExportStart);
const openExportMarkup = html.slice(openExportStart, openExportEnd);
assert(openExportMarkup.includes("$('modal-root').innerHTML=evaluationExportPreviewView()") && !openExportMarkup.includes('draw()'), 'A janela deve abrir sobre a ficha atual sem reconstruir ou sair da tela.');
assert(openExportMarkup.includes("$('modal-root').innerHTML=''"), 'Fechar a janela deve revelar novamente a ficha que estava aberta.');
assert(/evaluationExportPreviewId=null;\s*\$\('modal-root'\)\.innerHTML='';\s*exportEvaluationR\(id\);/.test(html), 'Ao gerar o Excel, a janela deve fechar antes de iniciar a exportação.');

assert(evaluationExpandedMarkup.includes('<div class="eval-foot-actions"><button class="secondary" onclick="draw()">Calcular</button><button class="secondary" onclick="clearEvaluationPeriod()">Limpar dados</button></div>'), 'O rodapé da ficha deve conter apenas Calcular e Limpar dados.');
assert(!evaluationExpandedMarkup.includes('Salvar avaliação'), 'O botão Salvar avaliação duplicado deve ser removido do rodapé.');
assert((evaluationExpandedMarkup.match(/onclick="saveCurrentEvaluation\(\)"/g) || []).length === 1, 'Deve existir apenas um botão manual para salvar a ficha.');

assert(!html.includes('<button class="topbtn" onclick="toggleTheme()">'), 'O controle de tema não deve permanecer no cabeçalho das páginas.');
assert(html.includes('<div class="sidebar-footer">') && html.includes('class="theme-toggle"') && html.includes('onclick="toggleTheme()"'), 'O controle de tema deve existir apenas no rodapé do menu lateral.');
assert(html.includes('.sidebar-footer{margin-top:auto;') && html.includes('id="theme-label"'), 'O controle de tema deve ficar ancorado à parte inferior da barra lateral e manter a atualização do rótulo.');
assert(html.includes('<img class="brandmark" src="assets/weedlab.svg" alt="" aria-hidden="true">'), 'A marca lateral deve reutilizar o mesmo arquivo SVG do ícone oficial do WeedLab.');
assert(html.includes('.brandmark{width:36px;height:36px;display:block;object-fit:contain;flex:none}'), 'O ícone oficial deve ocupar seu próprio bloco e permanecer centralizado, sem alinhamento de texto deslocá-lo.');
assert(html.includes('.windowbar{height:34px;flex:none;background:var(--surface);border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:flex-start;') && html.includes('<img class="titlebar-icon" src="assets/weedlab.svg" alt="" aria-hidden="true">') && html.includes('.titlebar-icon{width:16px;height:16px;display:block;object-fit:contain;flex:none}'), 'A barra superior deve reutilizar o ícone oficial do desktop e manter ícone e nome alinhados à esquerda.');
assert(html.includes('Quantidade (mL) = dose (L/ha) × recipiente (mL) ÷ volume de calda (L/ha)'), 'A ajuda da calculadora deve explicar o cálculo para produtos líquidos.');
assert(html.includes('Quantidade (g) = dose (g/ha) × recipiente (L) ÷ volume de calda (L/ha)'), 'A ajuda da calculadora deve explicar o cálculo para produtos sólidos.');
assert(html.includes('Dose calculada = dose de referência × fator'), 'A ajuda da curva deve explicar como os fatores geram cada dose.');
assert(html.includes('0,6 L/ha') && html.includes('4,80 L/ha'), 'A ajuda da curva deve apresentar um exemplo numérico de níveis de dose.');
assert(html.includes('não ajusta automaticamente modelos estatísticos'), 'A ajuda deve esclarecer que a tela não estima GR50 ou ED50 automaticamente.');


const protocolWorkflowMainSource = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
new vm.Script(protocolWorkflowMainSource, { filename: 'main.js' });
assert(protocolWorkflowMainSource.includes('O recipiente já foi definido neste protocolo.'), 'O processo principal deve impedir recipientes diferentes no mesmo protocolo.');
assert(protocolWorkflowMainSource.includes('treatment.container = container;'), 'O protocolo deve salvar o recipiente escolhido.');
const uiFactorStart = html.indexOf('function evaluationCurveTreatments(protocol)');
const uiFactorEnd = html.indexOf('\nfunction evaluationCreateView()', uiFactorStart);
assert(uiFactorStart >= 0 && uiFactorEnd > uiFactorStart, 'As funções de configuração fatorial devem estar presentes.');
let factorDrawCount = 0, factorToast = '';
const factorElements = {
  'eval-factor-auto-btn': { disabled: true, textContent: '' },
  'eval-factor-summary': { textContent: '' },
  'eval-factor-treatment-count': { textContent: '—' },
};
const factorUi = {
  evaluationCreate: {
    title: '', species: '', crop: '', design: 'DBC', repetitions: 4,
    treatmentCount: 7, protocolId: '', structure: 'factorial',
    factors: [{ name: 'Fator A', levelsText: '' }, { name: 'Fator B', levelsText: '' }],
    factorAssignments: [],
  },
  S: { db: { protocols: [], curveProtocols: [] } },
  fmt: value => Number(value).toLocaleString('pt-BR',{maximumFractionDigits:8}),
  $: id => factorElements[id] || null,
  draw: () => { factorDrawCount++; },
  toast: message => { factorToast = message; },
};
vm.runInNewContext(html.slice(uiFactorStart, uiFactorEnd), factorUi, { filename: 'WeedLab factorial UI helpers' });
factorUi.setEvaluationFactorName(0, 'Herbicida');
factorUi.setEvaluationFactorLevels(0, 'Glyphosate; Glufosinate');
factorUi.setEvaluationFactorName(1, 'Dose');
factorUi.setEvaluationFactorLevels(1, '0,5x; 1,0x; 1,5x');
assert.strictEqual(factorUi.evaluationFactorCombinationCount(), 6, 'O fatorial 2 × 3 deve gerar seis combinações.');
assert.strictEqual(factorUi.evaluationDraftTreatments().length, 6, 'Sem protocolo, os seis tratamentos devem ser gerados pelo fatorial.');
assert.strictEqual(factorElements['eval-factor-auto-btn'].disabled, false, 'O botão deve habilitar assim que os níveis estiverem válidos.');
assert.strictEqual(factorElements['eval-factor-treatment-count'].textContent, 6, 'A contagem exibida deve acompanhar o fatorial.');
assert.strictEqual(factorDrawCount, 0, 'Editar nomes e níveis não deve redesenhar e remover o botão antes do clique.');
factorUi.assignEvaluationFactorCombinations();
assert.strictEqual(factorUi.evaluationCreate.factorAssignments.length, 6, 'O botão automático deve atribuir as seis combinações.');
assert.strictEqual(factorUi.getEvaluationFactorAssignment(0, factorUi.evaluationDraftFactors(), 6).fator_1, 'Glyphosate');
assert.strictEqual(factorUi.getEvaluationFactorAssignment(0, factorUi.evaluationDraftFactors(), 6).fator_2, '0,5x');
assert.strictEqual(factorUi.getEvaluationFactorAssignment(5, factorUi.evaluationDraftFactors(), 6).fator_1, 'Glufosinate');
assert.strictEqual(factorUi.getEvaluationFactorAssignment(5, factorUi.evaluationDraftFactors(), 6).fator_2, '1,5x');
assert(factorToast.includes('6 tratamentos'), 'A geração automática deve confirmar a quantidade criada.');
const linkedProtocol = { id: 'p1', name: 'Protocolo herbicidas', treatments: Array.from({length:6},(_,i)=>({treatment:'T'+(i+1)})) };
factorUi.S.db.protocols = [linkedProtocol];
factorUi.openEvaluationCreate();
factorUi.setEvaluationProtocol('p1');
assert.strictEqual(factorUi.evaluationCreate.title, 'Protocolo herbicidas', 'Ao selecionar protocolo, o nome deve preencher o campo do experimento.');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'application', 'A origem deve identificar claramente o protocolo de aplicação.');
factorUi.setEvaluationProtocolType('curve');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'curve', 'A origem deve poder ser alternada para protocolo de curva dose-resposta.');
assert.strictEqual(factorUi.evaluationCreate.protocolId, '');
assert.strictEqual(factorUi.evaluationCreate.curveProtocolId, '');
factorUi.setEvaluationProtocolType('none');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'none', 'A origem manual deve ficar separada dos dois tipos de protocolo.');
assert(html.includes('Vincular protocolo (opcional)') && html.includes('for="eval-application-protocol"') && html.includes('for="eval-curve-protocol"'), 'Os protocolos devem ficar em seletores separados com seus rótulos acima, como na calculadora.');
assert(html.includes("setEvaluationProtocolChoice(\\'application\\',this.value)") && html.includes("setEvaluationProtocolChoice(\\'curve\\',this.value)"), 'Cada seletor deve atualizar o vínculo de protocolo correspondente.');
assert(!html.includes('eval-source-type') && !html.includes('Origem dos tratamentos'), 'Não deve existir um seletor extra de origem antes dos dois protocolos.');
factorUi.openEvaluationCreate('p1');
assert.strictEqual(factorUi.evaluationCreate.title, 'Protocolo herbicidas', 'Ao iniciar a ficha diretamente de um protocolo, o nome também deve ser preenchido.');
const linkedCurveProtocolFixture = {
  id: 'curve-pr1',
  name: 'Curvas de herbicidas',
  curves: [{
    id: 'curve-a',
    product: { name: 'Herbicida A', formulationCode: 'SC', physicalState: 'Líquido', doseUnit: 'L/ha', unit: 'mL' },
    results: [
      { factor: 0, dose: 0, q100: 0, q2000: 0, unit: 'mL', doseUnit: 'L/ha' },
      { factor: 1, dose: 0.6, q100: 0.3, q2000: 6, unit: 'mL', doseUnit: 'L/ha' }
    ]
  }]
};
factorUi.S.db.curveProtocols = [linkedCurveProtocolFixture];
factorUi.openEvaluationCreate('curve-pr1', 'curve');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'curve', 'A ficha deve aceitar protocolo de curva como origem.');
assert.strictEqual(factorUi.evaluationCreate.curveProtocolId, 'curve-pr1');
assert.strictEqual(factorUi.evaluationCreate.title, 'Curvas de herbicidas');
assert.strictEqual(factorUi.evaluationDraftTreatments().length, 2, 'Cada nível da curva deve virar um tratamento da ficha.');
assert.strictEqual(factorUi.evaluationDraftTreatments()[0].curveFactor, 0);
assert.strictEqual(factorUi.evaluationDraftTreatments()[1].products[0].dose, 0.6);
factorUi.setEvaluationProtocolChoice('application','p1');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'application', 'O seletor de aplicação deve vincular o protocolo escolhido.');
assert.strictEqual(factorUi.evaluationCreate.protocolId, 'p1');
assert.strictEqual(factorUi.evaluationCreate.curveProtocolId, '', 'Somente um dos dois protocolos pode permanecer vinculado.');
factorUi.setEvaluationProtocolChoice('curve','curve-pr1');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'curve', 'O seletor de curva deve substituir o protocolo de aplicação.');
assert.strictEqual(factorUi.evaluationCreate.curveProtocolId, 'curve-pr1');
assert.strictEqual(factorUi.evaluationCreate.protocolId, '');
factorUi.setEvaluationProtocolChoice('curve','');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'none', 'Limpar o seletor deve deixar a ficha sem protocolo vinculado.');
assert.strictEqual(factorUi.evaluationCreate.curveProtocolId, '');
const mainSource = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
assert(mainSource.includes('As combinações fatoriais devem estar todas presentes uma única vez.'), 'O backend deve rejeitar combinações fatoriais repetidas ou incompletas.');
assert(mainSource.includes('core.curveProtocolEvaluationTreatments(protocol)'), 'O backend deve importar os níveis de protocolos de curva como tratamentos.');
assert(mainSource.includes("const includeWitness = d.includeWitness === true && d.structure !== 'factorial';"), 'A testemunha automática deve ser aplicada apenas a fichas individuais sem protocolo.');
assert(mainSource.includes("treatment: includeWitness && i === 0 ? 'Testemunha'"), 'A testemunha deve ocupar uma das posições de tratamento sem aumentar a contagem configurada.');
assert(html.includes("Nenhum protocolo de aplicação está vinculado e não foi definida uma testemunha."), 'A ficha individual sem protocolo deve perguntar se o usuário deseja incluir uma testemunha.');
assert(html.includes("payload.includeWitness=api.confirm("), 'A decisão do usuário deve ser enviada ao backend na criação da ficha.');
assert(html.includes("evaluationCreate.protocolType!=='curve'"), 'O aviso de testemunha não deve aparecer para fluxos de curva dose-resposta.');
assert(html.includes("else if(!protocol&&evaluationCreate.protocolType!=='curve')"), 'O aviso deve ocorrer somente sem protocolo de aplicação vinculado e fora do fatorial.');

assert(html.includes('function evaluationExpandedPage(sheet)'), 'A ficha deve oferecer modo expandido.');
assert(html.includes('openEvaluationCreate(${id})'), 'Protocolos de aplicação salvos devem permitir criar uma ficha vinculada.');
assert(html.includes("openEvaluationCreate(${id},'curve')"), 'Protocolos de curva salvos também devem oferecer criação de ficha.');
assert(html.includes('function addCurveProductRow()'), 'A curva deve permitir adicionar outros produtos.');

const curveCardStart = html.indexOf("function curveResultCard(record,expanded,mode='current')");
const curveCardEnd = html.indexOf("function curveResultsPanel()", curveCardStart);
assert(curveCardStart >= 0 && curveCardEnd > curveCardStart, 'O componente compartilhado dos cartões de curva deve existir.');
const curveCardMarkup = html.slice(curveCardStart, curveCardEnd);
assert(curveCardMarkup.includes('class="curve-result-treatment-tag"') && curveCardMarkup.includes('${esc(record.treatment||\'—\')}'), 'O marcador do cartão de curva deve mostrar a identificação do tratamento, como T1.');
assert(!curveCardMarkup.includes('curve-result-product-icon') && !curveCardMarkup.includes('M8 3h8M10 3v6'), 'O ícone de frasco deve ser removido dos cartões de curva.');
assert(curveCardMarkup.includes("${esc(product.formulationCode||'')}") && curveCardMarkup.includes("${(record.results||[]).length} níveis"), 'A linha secundária deve manter formulação, estado físico e número de níveis.');
assert(!curveCardMarkup.includes("record.treatment?esc(record.treatment)"), 'A identificação do tratamento não deve aparecer novamente na linha secundária.');
assert(html.includes("curveResultCard({...c,container:c.container||protocol.container||'100'},expandedSavedCurveId===c.id,'saved')"), 'Os cartões de curvas dos protocolos salvos devem reutilizar o mesmo componente visual.');
assert(html.includes('.curve-result-treatment-tag{width:34px;height:34px;') && !html.includes('.curve-result-product-icon{width:34px;'), 'O marcador da identificação deve manter o tamanho e alinhamento do antigo ícone.');

assert(html.includes('<h2>Parâmetros da curva</h2>') && html.includes('id="curve-factor-picker"'), 'O seletor visual de fatores deve permanecer na terceira etapa da curva.');
assert(html.includes('onclick="registerProductForCurve()">＋ Cadastrar produto</button>') && html.includes('function registerProductForCurve()'), 'A tela da curva deve oferecer cadastro direto de produto.');
assert(html.includes('function openCurveProductModal(index)'), 'O cadastro pela curva deve reaproveitar a janela de cadastro de produtos.');
assert(html.includes('curve.products[curveTarget]={...curve.products[curveTarget],id:saved.id'), 'Ao salvar pela curva, o produto recém-cadastrado deve ser selecionado no bloco correspondente.');
const catalogStart = html.indexOf('function productIngredientUnitDefault()');
const catalogEnd = html.indexOf('\nasync function addTreatment()', catalogStart);
assert(catalogStart >= 0 && catalogEnd > catalogStart, 'O fluxo compartilhado de cadastro de produtos deve existir.');
const catalogUi = {
  modalTargetIndex: null, curveModalTargetIndex: null, detailId: null, edit: {},
  S: { db: { products: [] } },
  F: { products: [{ name: '', formulationCode: '' }] },
  curve: { products: [{ name: 'Produto digitado', formulationCode: '', referenceDose: '0,6' }] },
  isSolid: code => code === 'WG' || code === 'WP' || code === 'GR',
  draw: () => {}, toast: () => {}, renderCurveSummary: () => {}, syncTheme: () => {}, syncUndoState: () => {},
  api: { run: async (action, record) => {
    assert.strictEqual(action, 'product');
    catalogUi.lastSavedProduct = record;
    catalogUi.S.db.products = [{ ...record, id: 'new-product-id' }];
    return { db: catalogUi.S.db, msg: 'Produto salvo.' };
  }},
};
vm.runInNewContext(html.slice(catalogStart, catalogEnd), catalogUi, { filename: 'WeedLab product catalog UI helpers' });
catalogUi.openCurveProductModal(0);
assert.strictEqual(catalogUi.curveModalTargetIndex, 0, 'O cadastro precisa reter o índice do bloco de produto da curva.');
assert.strictEqual(catalogUi.edit.name, 'Produto digitado', 'O nome digitado no bloco deve ser preservado ao abrir o cadastro.');
catalogUi.edit.formulationCode = 'SC';
catalogUi.setProductIngredient(0, 0, 'Ingrediente A');
catalogUi.setProductIngredient(0, 1, '200');
catalogUi.setProductIngredient(0, 2, 'g/L');
catalogUi.addProductIngredient();
catalogUi.setProductIngredient(1, 0, 'Ingrediente B');
catalogUi.setProductIngredient(1, 1, '150');
catalogUi.addProductIngredient();
catalogUi.setProductIngredient(2, 0, 'Ingrediente C');
catalogUi.setProductIngredient(2, 1, '100');
catalogUi.addProductIngredient();
catalogUi.setProductIngredient(3, 0, 'Ingrediente D');
catalogUi.setProductIngredient(3, 1, '50');
await catalogUi.saveProduct();
assert.strictEqual(catalogUi.curve.products[0].id, 'new-product-id', 'O produto salvo deve ficar vinculado ao bloco que abriu o cadastro.');
assert.strictEqual(catalogUi.curve.products[0].name, 'Produto digitado');
assert.strictEqual(catalogUi.curve.products[0].formulationCode, 'SC');
assert.strictEqual(catalogUi.lastSavedProduct.activeIngredients.length, 4, 'A interface deve enviar todos os ingredientes ativos cadastrados.');
assert.strictEqual(JSON.stringify(catalogUi.lastSavedProduct.activeIngredients.map(item => item.concentration)), JSON.stringify(['200', '150', '100', '50']), 'A interface deve enviar a concentração correta de cada ingrediente ativo.');
assert.strictEqual(catalogUi.lastSavedProduct.activeIngredient, 'Ingrediente A + Ingrediente B + Ingrediente C + Ingrediente D', 'A interface deve gerar o campo legado com todos os ingredientes.');
assert(html.includes('function pasteEvaluationBlock(event,startRow,startColumn)'), 'A ficha deve permitir colar blocos de dados copiados do Excel.');
assert(html.includes('function evaluationGridKeydown(event,row,column)'), 'A ficha deve permitir navegação por teclado entre células.');
assert(html.includes('function queueEvaluationAutosave()'), 'A ficha deve salvar as alterações automaticamente.');
assert(html.includes('function evaluationExportPreviewView()'), 'A exportação deve apresentar uma prévia das variáveis e épocas.');
assert(html.includes('eval-progress-copy'), 'A ficha deve exibir o progresso do preenchimento.');
assert(html.includes('eval-save-status'), 'A ficha deve informar o status do salvamento.');
assert(html.includes('eval-invalid'), 'Valores inválidos devem ser destacados visualmente.');
assert(mainSource.includes('core.validateEvaluationData'), 'O backend deve validar todos os dados antes de salvar a ficha.');
assert(html.includes('function evaluationCurveTreatments(protocol)'), 'A interface deve preparar cada nível de curva como um tratamento.');
assert(html.includes("setCurveField('volume',sanitizeNumericInput(this))") && html.includes('setCurveProductDose(${index},sanitizeNumericInput(this))'), 'Os campos numéricos da curva devem filtrar letras pelo sanitizador comum.');
assert(html.includes('Ficha de avaliação'), 'A ficha deve estar identificada na interface.');
assert(html.indexOf("curve:'Curva dose-resposta'") < html.indexOf("evaluations:'Ficha de avaliação'"), 'A ficha deve ficar logo abaixo da curva no menu.');
const homeStart = html.indexOf('function home(){');
const homeEnd = html.indexOf('\nfunction liveResults()', homeStart);
const homeMarkup = html.slice(homeStart, homeEnd);
assert(homeMarkup.includes("tile('i-amber','evaluation','Ficha de avaliação'"), 'A ficha deve ficar junto das outras ferramentas principais na dashboard.');
assert(!homeMarkup.includes('<div class="shortcut-title">Ficha de avaliação</div>'), 'A ficha não deve permanecer no acesso rápido.');
assert(homeMarkup.includes('monte curvas dose-resposta, organize protocolos e registre avaliações experimentais'), 'A descrição inicial deve refletir as funcionalidades experimentais.');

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
near(c.convert('Líquido', 2, 200, 'ia', 'g/L', 'pc-to-ia').amount, 400);
near(c.convert('Líquido', '0,75', 480, 'ia', 'g/L', 'pc-to-ia').amount, 360);
near(c.convert('Sólido', 35, 840).amount, 41.6666666667);
near(c.convert('Sólido', 41.6666666667, 840, 'ia', 'g/kg', 'pc-to-ia').amount, 35);
near(c.convert('Sólido', 35, 84, 'ia', '% m/m').amount, 41.6666666667);
near(c.convert('Sólido', 41.6666666667, 84, 'ea', '% m/m', 'pc-to-ia').amount, 35);
assert.throws(() => c.convert('Líquido', 1, 200, 'ia', 'g/L', 'invalid'), /direção da conversão/);

near(c.convert('Líquido', 400, 200).amount, 2);
near(c.convert('Sólido', 35, 840).amount, 41.6666666667);
near(c.convert('Sólido', 35, 84, 'ia', '% m/m').amount, 41.6666666667);
assert.strictEqual(c.fmt(100), '100'); assert.strictEqual(c.parseNumber('1.234,5'), 1234.5);
assert.throws(() => one('GA', '1')); assert.throws(() => one('CS', 'abc'));

// Protocolos agrupam tratamentos independentes e têm nome próprio.
const protocol = c.createProtocol('Manejo de buva — área 1', [t1, t2, t3]);
assert.strictEqual(protocol.name, 'Manejo de buva — área 1');
assert.strictEqual(protocol.treatments.length, 3);
assert.strictEqual(protocol.container, '100', 'Protocolos antigos sem recipiente definido devem manter o padrão de 100 mL.');
const protocol2L = c.createProtocol('Protocolo 2 L', [{ ...t1, container: '2000' }]);
assert.strictEqual(protocol2L.container, '2000', 'O recipiente escolhido deve ficar salvo no protocolo.');
assert.throws(() => c.createProtocol('Protocolo misto', [
  { ...t1, container: '100' }, { ...t2, container: '2000' }
]), /mesmo recipiente/);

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
await c.exportXlsx([t1, t2, t3], out);
assert(fs.existsSync(out) && fs.statSync(out).size > 1000);
const outProtocol = path.join(os.tmpdir(), 'cdd-export-protocol.xlsx');
await c.exportXlsx(protocol.treatments.map(t => ({ ...t, protocolName: protocol.name })), outProtocol);
assert(fs.existsSync(outProtocol) && fs.statSync(outProtocol).size > 1000);
const applicationBook = new ExcelJS.Workbook();
await applicationBook.xlsx.readFile(outProtocol);
const applicationSheet = applicationBook.getWorksheet('Doses 100 mL');
assert(applicationSheet, 'A planilha de doses deve poder ser reaberta.');
assert.strictEqual(applicationSheet.rowCount, 1 + 6, 'Deve haver uma linha por produto, incluindo misturas.');
assert.strictEqual(applicationSheet.columnCount, 3, 'O relatório deve ter somente três colunas.');
assert.deepStrictEqual(
  [applicationSheet.getCell('A1').value, applicationSheet.getCell('B1').value, applicationSheet.getCell('C1').value],
  ['Tratamento', 'Produto', 'Dose para o recipiente']
);
assert.strictEqual(applicationSheet.getCell('A2').value, 'T1');
assert.strictEqual(applicationSheet.getCell('B2').value, 'Produto líquido');
near(applicationSheet.getCell('C2').value, 0.3);
assert.strictEqual(typeof applicationSheet.getCell('C2').value, 'number', 'A dose deve continuar sendo um valor numérico real.');
assert(applicationSheet.getCell('C2').numFmt.includes('mL'), 'A unidade deve aparecer na formatação da célula.');
const out2L = path.join(os.tmpdir(), 'cdd-export-2-litros.xlsx');
await c.exportXlsx(protocol.treatments, out2L, '2000');
const book2L = new ExcelJS.Workbook();
await book2L.xlsx.readFile(out2L);
const sheet2L = book2L.getWorksheet('Doses 2 L');
near(sheet2L.getCell('C2').value, 6);
assert.strictEqual(typeof sheet2L.getCell('C2').value, 'number');
assert(sheet2L.getCell('C2').numFmt.includes('mL'));
near(sheet2L.getCell('C4').value, 0.5);
assert(sheet2L.getCell('C4').numFmt.includes('g'), 'Produtos sólidos devem exibir g sem transformar o número em texto.');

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
const curveEvaluationTreatments = c.curveProtocolEvaluationTreatments(curveProtocol);
assert.strictEqual(curveEvaluationTreatments.length, 14, 'Cada nível de duas curvas de sete doses deve virar um tratamento.');
assert.strictEqual(curveEvaluationTreatments[0].curveProductName, 'Herbicida A');
assert.strictEqual(curveEvaluationTreatments[0].curveFactor, 0);
assert.strictEqual(curveEvaluationTreatments[0].products[0].dose, 0);
assert.strictEqual(curveEvaluationTreatments[1].products[0].dose, 0.15);
assert.strictEqual(curveEvaluationTreatments[7].curveProductName, 'Herbicida B');
assert.strictEqual(curveEvaluationTreatments[7].products[0].formulationCode, 'WG');
assert.strictEqual(curveEvaluationTreatments[8].products[0].dose, 12.5);
assert.strictEqual(new Set(curveEvaluationTreatments.map(t => t.id)).size, 14, 'Cada tratamento importado deve ter identificador próprio.');
assert.throws(() => c.curveProtocolEvaluationTreatments({ ...curveProtocol, curves: [{ ...curveA, results: Array.from({ length: 101 }, (_, i) => ({ factor: i, dose: i, q100: i, q2000: i, unit: 'mL', doseUnit: 'L/ha' })) }] }), /mais de 100 tratamentos/);
assert.throws(() => c.createCurveProtocol('', [curveA]));
assert.throws(() => c.createCurveProtocol('Protocolo vazio', []));
const curveBackup = path.join(os.tmpdir(), 'cdd-test-backup-curvas.json');
fs.writeFileSync(curveBackup, JSON.stringify({ products: [], calculations: [], sessionResults: [], protocols: [], curveProtocols: [curveProtocol], theme: 'light' }));
const restoredCurves = c.read(curveBackup);
assert.strictEqual(restoredCurves.curveProtocols.length, 1);
assert.strictEqual(restoredCurves.curveProtocols[0].curves.length, 2);
const curveXlsx = path.join(os.tmpdir(), 'cdd-export-curvas.xlsx');
await c.exportCurveXlsx([curveProtocol], curveXlsx);
assert(fs.existsSync(curveXlsx) && fs.statSync(curveXlsx).size > 1000);
const curveBook = new ExcelJS.Workbook();
await curveBook.xlsx.readFile(curveXlsx);
const curveSheet = curveBook.getWorksheet('Curva dose-resposta');
assert(curveSheet, 'A planilha de curvas deve poder ser reaberta.');
assert.strictEqual(curveSheet.rowCount, 15, 'Duas curvas de sete níveis devem gerar 14 linhas mais o cabeçalho.');
assert.strictEqual(curveSheet.getCell('B2').value, 'Herbicida A');
assert.strictEqual(curveSheet.getCell('G2').value, 0);
near(curveSheet.getCell('J3').value, 0.075);
assert.strictEqual(typeof curveSheet.getCell('J3').value, 'number');

// Texto com acentos, símbolos, quebras de linha e controles inválidos é tratado.
const specialTreatment = c.treatment('T&<1>', '200', [
  { name: 'Produto & A', formulationCode: 'SC', dose: '0,6' },
  { name: 'Produto <B>', formulationCode: 'WG', dose: '50' },
]);
const mixedXlsx = path.join(os.tmpdir(), 'cdd-export-mistura-especiais.xlsx');
await c.exportXlsx([{ ...specialTreatment, protocolName: 'Área & ensaio' }], mixedXlsx);
const mixedBook = new ExcelJS.Workbook();
await mixedBook.xlsx.readFile(mixedXlsx);
const mixedSheet = mixedBook.getWorksheet('Doses 100 mL');
assert.strictEqual(mixedSheet.getCell('A2').value, 'T&<1>');
assert.strictEqual(mixedSheet.getCell('B2').value, 'Produto & A');
assert.strictEqual(mixedSheet.getCell('B3').value, 'Produto <B>');
near(mixedSheet.getCell('C2').value, specialTreatment.products[0].q100);

const specialCurve = JSON.parse(JSON.stringify(curveProtocol));
specialCurve.name = 'Curva & teste <área>\u0001';
specialCurve.curves[0].product.name = 'Herbicida "A" & B';
const specialXlsx = path.join(os.tmpdir(), 'cdd-export-caracteres-especiais.xlsx');
await c.exportCurveXlsx([specialCurve], specialXlsx);
const specialBook = new ExcelJS.Workbook();
await specialBook.xlsx.readFile(specialXlsx);
const specialSheet = specialBook.getWorksheet('Curva dose-resposta');
assert.strictEqual(specialSheet.getCell('A2').value, 'Curva & teste <área>');
assert.strictEqual(specialSheet.getCell('B2').value, 'Herbicida "A" & B');

// Backups preservam fichas de avaliação e a referência ao protocolo de origem.
const evaluationBackup = path.join(os.tmpdir(), 'cdd-test-backup-avaliacoes.json');
const evaluationSheetFixture = {
  id: 'eval-1',
  title: 'Avaliação de buva',
  protocolId: 'pr1',
  protocolName: 'Protocolo A',
  treatments: [{ id: 't1', treatment: 'T1', products: [{ name: 'Produto A', formulationCode: 'SC', form: 'Líquido' }] }],
  periods: [{ id: 'p7', day: 7, reference: 'DAA' }],
  data: { control: { p7: { t1: ['80', '85'] } } }
};
fs.writeFileSync(evaluationBackup, JSON.stringify({
  products: [], calculations: [], sessionResults: [], protocols: [], curveProtocols: [],
  evaluationSheets: [evaluationSheetFixture], theme: 'light'
}));
const restoredEvaluations = c.read(evaluationBackup);
assert.strictEqual(restoredEvaluations.evaluationSheets.length, 1);
assert.strictEqual(restoredEvaluations.evaluationSheets[0].protocolId, 'pr1');
assert.strictEqual(restoredEvaluations.evaluationSheets[0].protocolName, 'Protocolo A');
assert.deepStrictEqual(restoredEvaluations.evaluationSheets[0].data.control.p7.t1, ['80', '85']);
// Exportação de fichas no formato de colunas esperado pelo AgroR Shiny App.
const evaluationForAgroR = {
  id: 'eval-agror-1',
  title: 'Ensaio fatorial para AgroR',
  species: 'Conyza spp.',
  crop: 'Soja',
  design: 'DBC',
  repetitions: 2,
  protocolName: 'Protocolo de herbicidas',
  reference: 'DAA',
  factorial: {
    factors: [
      { name: 'Herbicida', levels: ['Glyphosate', 'Glufosinate'] },
      { name: 'Dose', levels: ['1x', '2x'] }
    ]
  },
  treatments: [
    { id: 't1', treatment: 'T1', factorLevels: { fator_1: 'Glyphosate', fator_2: '1x' } },
    { id: 't2', treatment: 'T2', factorLevels: { fator_1: 'Glyphosate', fator_2: '2x' } }
  ],
  periods: [
    { id: 'p7', day: 7, date: '2026-12-18', reference: 'DAA' },
    { id: 'p14', day: 14, date: '2026-12-25', reference: 'DAA' }
  ],
  data: {
    control: {
      p7: { t1: ['80', '85'], t2: ['90', '95'] },
      p14: { t1: ['82', '87'], t2: ['92', '97'] }
    },
    height: {
      p7: { t1: ['12,5', '13,0'], t2: ['15,0', '15,5'] }
    }
  }
};
// Validação da ficha: percentuais em 0–100, demais medidas não negativas e respostas numéricas completas.
const validationFixture = {
  repetitions: 2,
  treatments: [{ id: 't1', treatment: 'T1' }],
  data: { control: { p7: { t1: ['100', '0'] } }, height: { p7: { t1: ['125,5', '30'] } } }
};
assert.strictEqual(c.validateEvaluationData(validationFixture), true);
assert.throws(() => c.validateEvaluationData({ ...validationFixture, data: { control: { p7: { t1: ['100,1', '20'] } } } }), /0 a 100/);
assert.throws(() => c.validateEvaluationData({ ...validationFixture, data: { control: { p7: { t1: ['-1', '20'] } } } }), /negativo/);
assert.throws(() => c.validateEvaluationData({ ...validationFixture, data: { height: { p7: { t1: ['85,', '20'] } } } }), /número completo/);
assert.throws(() => c.validateEvaluationData({ ...validationFixture, data: { height: { p7: { t1: ['12abc', '20'] } } } }), /número completo/);
assert.throws(() => c.validateEvaluationData({ ...validationFixture, data: { germination: { p7: { t1: ['101', '20'] } } } }), /0 a 100/);
const agFile = path.join(os.tmpdir(), 'cdd-ficha-agror.xlsx');
await c.exportEvaluationR(evaluationForAgroR, agFile);
const agBook = new ExcelJS.Workbook();
await agBook.xlsx.readFile(agFile);
assert.deepStrictEqual(agBook.worksheets.map(ws => ws.name), ['control_7DAA', 'control_14DAA', 'height_7DAA']);
const dbcFactor = agBook.getWorksheet('control_7DAA');
assert.deepStrictEqual(dbcFactor.getRow(1).values.slice(1), ['f1', 'f2', 'bloco', 'resp']);
assert.strictEqual(dbcFactor.rowCount, 5, 'Duas combinações com duas repetições devem gerar quatro observações.');
assert.strictEqual(dbcFactor.getCell('A2').value, 'Glyphosate');
assert.strictEqual(dbcFactor.getCell('B2').value, '1x');
assert.strictEqual(dbcFactor.getCell('C2').value, 1);
assert.strictEqual(dbcFactor.getCell('D2').value, 80);
assert.strictEqual(typeof dbcFactor.getCell('D2').value, 'number', 'A resposta precisa ser número real no XLSX.');

assert(!dbcFactor.getCell('D2').numFmt || dbcFactor.getCell('D2').numFmt === 'General', 'A coluna resp deve usar o formato Geral, sem separador decimal personalizado.');
const heightFactor = agBook.getWorksheet('height_7DAA');
assert(heightFactor, 'A aba de altura deve ser exportada.');
assert.strictEqual(heightFactor.getCell('D2').value, 12.5, 'Os decimais com vírgula digitados devem ser exportados como número decimal.');
assert.strictEqual(typeof heightFactor.getCell('D2').value, 'number', 'Valores decimais da coluna resp também devem continuar numéricos.');
assert.strictEqual(heightFactor.getCell('D3').value, 13, 'Inteiros digitados com zero decimal devem ser normalizados como número inteiro.');
assert(!heightFactor.getCell('D2').numFmt || heightFactor.getCell('D2').numFmt === 'General', 'Valores decimais também devem usar formato Geral.');
assert(!heightFactor.getCell('D3').numFmt || heightFactor.getCell('D3').numFmt === 'General', 'Valores inteiros também devem usar formato Geral.');

const dicFactor = {
  ...evaluationForAgroR,
  design: 'DIC',
  data: { control: { p7: { t1: ['80', '85'], t2: ['90', '95'] } } },
};
const dicFactorFile = path.join(os.tmpdir(), 'cdd-ficha-agror-dic-fatorial.xlsx');
await c.exportEvaluationR(dicFactor, dicFactorFile);
const dicFactorBook = new ExcelJS.Workbook();
await dicFactorBook.xlsx.readFile(dicFactorFile);
assert.deepStrictEqual(dicFactorBook.getWorksheet('control_7DAA').getRow(1).values.slice(1), ['f1', 'f2', 'resp']);
const dbcSimple = {
  ...evaluationForAgroR,
  factorial: null,
  treatments: [{ id: 't1', treatment: 'Testemunha' }, { id: 't2', treatment: 'Herbicida' }],
  data: { control: { p7: { t1: ['0', '0'], t2: ['80', '85'] } } },
};
const dbcSimpleFile = path.join(os.tmpdir(), 'cdd-ficha-agror-dbc-simples.xlsx');
await c.exportEvaluationR(dbcSimple, dbcSimpleFile);
const dbcSimpleBook = new ExcelJS.Workbook();
await dbcSimpleBook.xlsx.readFile(dbcSimpleFile);
assert.deepStrictEqual(dbcSimpleBook.getWorksheet('control_7DAA').getRow(1).values.slice(1), ['trat', 'bloco', 'resp']);
const dicSimple = { ...dbcSimple, design: 'DIC' };
const dicSimpleFile = path.join(os.tmpdir(), 'cdd-ficha-agror-dic-simples.xlsx');
await c.exportEvaluationR(dicSimple, dicSimpleFile);
const dicSimpleBook = new ExcelJS.Workbook();
await dicSimpleBook.xlsx.readFile(dicSimpleFile);
assert.deepStrictEqual(dicSimpleBook.getWorksheet('control_7DAA').getRow(1).values.slice(1), ['trat', 'resp']);
assert.strictEqual(dicSimpleBook.getWorksheet('control_7DAA').getCell('B2').value, 0);
// O fatorial segue limitado a três fatores, como no AgroR Shiny App.
const tripleFactor = {
  ...evaluationForAgroR,
  factorial: { factors: [
    ...evaluationForAgroR.factorial.factors,
    { name: 'Cultura', levels: ['Soja', 'Milho'] }
  ]},
  treatments: [
    { ...evaluationForAgroR.treatments[0], factorLevels: { fator_1: 'Glyphosate', fator_2: '1x', fator_3: 'Soja' } },
    { ...evaluationForAgroR.treatments[1], factorLevels: { fator_1: 'Glyphosate', fator_2: '2x', fator_3: 'Milho' } }
  ],
  data: { control: { p7: { t1: ['80', '85'], t2: ['90', '95'] } } },
};
const tripleFile = path.join(os.tmpdir(), 'cdd-ficha-agror-trifatorial.xlsx');
await c.exportEvaluationR(tripleFactor, tripleFile);
const tripleBook = new ExcelJS.Workbook();
await tripleBook.xlsx.readFile(tripleFile);
assert.deepStrictEqual(tripleBook.getWorksheet('control_7DAA').getRow(1).values.slice(1), ['f1', 'f2', 'f3', 'bloco', 'resp']);
await assert.rejects(
  c.exportEvaluationR({ ...tripleFactor, factorial: { factors: [...tripleFactor.factorial.factors, { name: 'Quarto', levels: ['A', 'B'] }] } }, path.join(os.tmpdir(), 'invalid-four-factor.xlsx')),
  /dois ou três fatores/
);
await assert.rejects(
  c.exportEvaluationR({ ...dicSimple, data: { control: { p7: { t1: ['0', ''], t2: ['80', '85'] } } } }, path.join(os.tmpdir(), 'incomplete-agror.xlsx')),
  /dados incompletos/
);
await assert.rejects(
  c.exportEvaluationR({ ...dicSimple, data: { control: { p7: { t1: ['85,', '90'], t2: ['80', '85'] } } } }, path.join(os.tmpdir(), 'trailing-decimal-agror.xlsx')),
  /número completo/
);
await assert.rejects(
  c.exportEvaluationR({ ...dicSimple, data: { control: { p7: { t1: ['101', '90'], t2: ['80', '85'] } } } }, path.join(os.tmpdir(), 'percentage-range-agror.xlsx')),
  /0 e 100/
);
await assert.rejects(
  c.exportEvaluationR({ ...dicSimple, data: { control: { p7: { t1: ['-1', '90'], t2: ['80', '85'] } } } }, path.join(os.tmpdir(), 'negative-agror.xlsx')),
  /negativo/
);

console.log('Todos os testes passaram: cálculos, protocolos e abertura/leitura real dos relatórios XLSX.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
 + '{tile(').length - 1;
assert(dashboardHomeTileCount === 3, 'O dashboard deve destacar três ferramentas principais.');
const dashboardHomeTileOrder = ['Cálculo de doses', 'Curva dose-resposta', 'Ficha de avaliação'].map(label => dashboardHomeMarkup.indexOf(label));
assert(dashboardHomeTileOrder.every((pos, i) => pos >= 0 && (i === 0 || pos > dashboardHomeTileOrder[i - 1])), 'As três ferramentas principais devem aparecer na ordem definida.');
assert(dashboardHomeMarkup.includes('Ferramentas de apoio') && dashboardHomeMarkup.includes('Conversor de dose') && dashboardHomeMarkup.includes('Produtos cadastrados'), 'O conversor e os produtos devem aparecer separados como ferramentas de apoio.');
assert(dashboardHomeMarkup.includes('function homeRecentItems()') && dashboardHomeMarkup.includes('Trabalhos recentes') && dashboardHomeMarkup.includes('function openHomeRecent(type,id)'), 'O dashboard deve listar e permitir abrir os trabalhos recentes.');
assert(dashboardHomeMarkup.includes('home-recent-item') && dashboardHomeMarkup.includes('home-tip') && dashboardHomeMarkup.includes('Ver atalhos'), 'O dashboard deve exibir itens recentes clicáveis e dicas de uso.');
assert(html.includes("k==='products'?") && html.includes('class="nav-divider"') && html.includes('aria-hidden="true"'), 'O menu lateral deve separar as ferramentas dos acessos de gestão.');
assert(html.includes('.nav-divider{height:1px') && html.includes('.home-primary-tools{grid-template-columns:repeat(3,minmax(0,1fr))'), 'O dashboard deve manter a divisória lateral e a grade de três ferramentas principais.');

const curvePageStart = html.indexOf('function curvePage()');
const curvePageEnd = html.indexOf('\nconst evaluationVariables', curvePageStart);
assert(curvePageStart >= 0 && curvePageEnd > curvePageStart, 'A tela da curva dose-resposta deve estar presente.');
const curvePageMarkup = html.slice(curvePageStart, curvePageEnd);
assert(curvePageMarkup.includes('<h2>Dados do tratamento</h2>'), 'A curva deve começar pela identificação e pelas condições do tratamento.');
assert(curvePageMarkup.includes('<h2>Produtos do tratamento</h2>') && curvePageMarkup.includes('<strong>Produtos deste tratamento</strong>'), 'A segunda etapa deve reunir os produtos do tratamento.');
assert(curvePageMarkup.includes('class="unified-fields workflow-fields"') && curvePageMarkup.includes('id="curve-treatment"') && curvePageMarkup.includes('id="curve-volume"'), 'A identificação do tratamento e o volume devem ficar no primeiro bloco.');
assert(curvePageMarkup.indexOf("${recipientSelector('curve')}") < curvePageMarkup.indexOf('<h2>Produtos do tratamento</h2>'), 'O recipiente deve ficar junto aos dados do tratamento, antes dos produtos.');
assert(curvePageMarkup.includes('class="unified-product-row"'), 'Os produtos da curva devem usar o mesmo padrão de linhas da calculadora.');
assert(curvePageMarkup.includes('class="unified-formula"') && curvePageMarkup.includes('class="unified-dose"'), 'As linhas da curva devem manter os campos de formulação e dose no padrão da calculadora.');
assert(curvePageMarkup.indexOf('id="curve-product-rows"') < curvePageMarkup.indexOf('class="curve-shared-area workflow-curve-parameters"'), 'Os parâmetros da curva devem aparecer abaixo do bloco de produtos.');
const curveParametersMarkup = curvePageMarkup.slice(curvePageMarkup.indexOf('class="curve-shared-area workflow-curve-parameters"'), curvePageMarkup.indexOf('class="workflow-submit-row"'));
assert(curveParametersMarkup.includes('id="curve-factor-picker"') && !curveParametersMarkup.includes('id="curve-factors"') && !curveParametersMarkup.includes('id="curve-volume"'), 'A terceira etapa deve exibir o seletor visual de fatores, sem campo de texto separado por ponto e vírgula.');
const curveThirdStepEnd=curvePageMarkup.indexOf('</section>',curvePageMarkup.indexOf('class="workflow-step-parameters"'));
const curveActionStart=curvePageMarkup.indexOf('class="workflow-action-row"',curveThirdStepEnd);
assert(curveThirdStepEnd>=0&&curveActionStart>curveThirdStepEnd, 'O botão da DRC deve ficar em uma linha separada, imediatamente abaixo da caixa 3.');
assert(curvePageMarkup.indexOf('onclick="calculateDoseCurve()"') < curvePageMarkup.indexOf('Os resultados aparecerão em “Curvas calculadas” abaixo.'), 'O texto auxiliar da curva deve aparecer abaixo do botão.');
assert(curvePageMarkup.includes('onclick="calculateDoseCurve()"') && curvePageMarkup.includes('＋ Adicionar tratamento à lista'), 'O botão da DRC deve ter o mesmo texto da calculadora de dose.');

assert(html.includes('const curvePresetFactors=[') && ['0× Testemunha','0,25×','0,5×','1× Referência','2×','4×','8×'].every(label=>html.includes(label)), 'A seleção deve exibir os sete fatores predefinidos com identificações claras para testemunha e referência.');
assert(html.includes('function toggleCurveFactor(value){') && html.includes("aria-pressed=\"'+(isSelected?'true':'false')+'\""), 'Os fatores devem poder ser ativados e desativados individualmente com estado acessível.');
assert(html.includes('function openCustomCurveFactor(){') && html.includes('function addCustomCurveFactor(){') && html.includes('placeholder="Ex.: 1,5"'), 'O usuário deve poder adicionar um fator personalizado sem digitar uma sequência com ponto e vírgula.');
assert(html.includes('function serializeCurveFactors(values){') && html.includes("join('; ')") && html.includes("String(curve.factors||'').split(';')"), 'Os fatores selecionados devem continuar compatíveis com o formato interno usado pelos cálculos.');
assert(html.includes('function resetCurveFactors(){'), 'Deve existir uma ação para restaurar os fatores predefinidos.');

assert(curvePageMarkup.includes('<div id="curve-output-root">${curveResultsPanel()}</div>'), 'A seção de curvas calculadas deve continuar presente abaixo do formulário.');
assert(html.includes("const treatment=String(curve.treatment||'').trim();") && html.includes('return {id:makeCurveId(),treatment,product'), 'A identificação preenchida deve acompanhar os resultados calculados.');
assert(html.includes('class="curve-result-treatment-tag"') && html.includes('${esc(record.treatment||\'—\')}'), 'Os resultados devem identificar o tratamento informado no marcador azul do tratamento.');
assert(html.includes('function registerProductForCurve()'), 'O cadastro de produto pela tela da curva deve continuar disponível.');
assert((html.match(/class="calc-help-fab"/g) || []).length === 3, 'A calculadora, a curva e o conversor devem ter um botão de ajuda discreto cada.');
assert(html.includes(`onclick="openCalculationHelp('calc')"`) && html.includes(`onclick="openCalculationHelp('curve')"`), 'Cada botão deve abrir a explicação correspondente à sua tela.');
assert(html.includes(`onclick="openCalculationHelp('conversion')"`), 'O conversor deve abrir sua própria explicação.');

assert(html.includes('.unified-calc{position:relative}') && html.includes('.unified-calc .calc-help-fab{position:absolute;top:0;right:0;bottom:auto;z-index:5;width:34px;height:34px}'), 'O botão de ajuda da calculadora normal deve permanecer no topo direito do formulário.');
assert(html.includes('.curve-page{position:relative;display:flex;flex-direction:column;gap:12px}') && html.includes('.curve-page .calc-help-fab{position:absolute;top:0;right:0;bottom:auto;z-index:5;width:34px;height:34px}'), 'O botão de ajuda da curva deve ocupar a mesma posição superior da calculadora normal.');

assert(html.includes('function calculationHelpView()') && html.includes('aria-modal="true"'), 'A ajuda deve abrir em uma janela acessível.');
assert(html.includes('class="evaluation-card-main"') && html.includes('onclick="openEvaluation(${js(sheet.id)})"'), 'O conteúdo principal do cartão deve abrir a ficha ao ser clicado.');
assert(!html.includes('>Abrir avaliação</button>'), 'O botão separado Abrir avaliação deve ser removido dos cartões.');
assert(html.includes('onclick="openEvaluationExportPreview(${js(sheet.id)})">Exportar para o Excel</button>') && html.includes('onclick="deleteEvaluationSheet(${js(sheet.id)})">Excluir</button>'), 'As ações de exportação e exclusão devem permanecer separadas do clique para abrir a ficha.');
assert(html.includes('.evaluation-card-main:focus-visible{outline:2px solid var(--blue)'), 'A área clicável da ficha deve continuar acessível pelo teclado.');

const evaluationExpandedStart = html.indexOf('function evaluationExpandedPage(sheet)');
const evaluationExpandedEnd = html.indexOf('function conversionPage()', evaluationExpandedStart);
assert(evaluationExpandedStart >= 0 && evaluationExpandedEnd > evaluationExpandedStart, 'A tela expandida da ficha de avaliação deve estar presente.');
const evaluationExpandedMarkup = html.slice(evaluationExpandedStart, evaluationExpandedEnd);
assert(evaluationExpandedMarkup.includes('onclick="closeEvaluationView()">Voltar à ficha</button>') && evaluationExpandedMarkup.includes('onclick="openEvaluationExportPreview(${js(sheet.id)})">Exportar para o Excel</button>') && evaluationExpandedMarkup.includes('onclick="saveCurrentEvaluation()">Salvar</button>'), 'O cabeçalho deve manter somente Voltar à ficha, Exportar para o Excel e Salvar.');

const exportPreviewStart = html.indexOf('function evaluationExportPreviewView()');
const exportPreviewEnd = html.indexOf('function confirmEvaluationExport()', exportPreviewStart);
assert(exportPreviewStart >= 0 && exportPreviewEnd > exportPreviewStart, 'A janela de conferência da exportação deve estar presente.');
const exportPreviewMarkup = html.slice(exportPreviewStart, exportPreviewEnd);
assert(exportPreviewMarkup.includes('<h3>Conferir exportação para o Excel</h3>'), 'O título da janela deve ser Conferir exportação para o Excel.');
assert(exportPreviewMarkup.includes('class="overlay eval-export-overlay"') && exportPreviewMarkup.includes('class="eval-export-table"'), 'A conferência deve aparecer como janela sobreposta e apresentar variáveis e épocas.');

assert(exportPreviewMarkup.includes('class="overlay eval-export-overlay"'), 'A janela de exportação deve usar uma camada própria sobre a ficha.');
assert(html.includes('.eval-fullscreen{position:fixed;inset:34px 0 0;z-index:30') && html.includes('.eval-export-overlay{z-index:40;padding:20px;box-sizing:border-box}'), 'A janela de exportação deve ficar acima da ficha e usar margens simétricas para centralizar no aplicativo inteiro.');

const openExportStart = html.indexOf('function openEvaluationExportPreview(id)');
const openExportEnd = html.indexOf('function evaluationExportGroups(sheet)', openExportStart);
const openExportMarkup = html.slice(openExportStart, openExportEnd);
assert(openExportMarkup.includes("$('modal-root').innerHTML=evaluationExportPreviewView()") && !openExportMarkup.includes('draw()'), 'A janela deve abrir sobre a ficha atual sem reconstruir ou sair da tela.');
assert(openExportMarkup.includes("$('modal-root').innerHTML=''"), 'Fechar a janela deve revelar novamente a ficha que estava aberta.');
assert(/evaluationExportPreviewId=null;\s*\$\('modal-root'\)\.innerHTML='';\s*exportEvaluationR\(id\);/.test(html), 'Ao gerar o Excel, a janela deve fechar antes de iniciar a exportação.');

assert(evaluationExpandedMarkup.includes('<div class="eval-foot-actions"><button class="secondary" onclick="draw()">Calcular</button><button class="secondary" onclick="clearEvaluationPeriod()">Limpar dados</button></div>'), 'O rodapé da ficha deve conter apenas Calcular e Limpar dados.');
assert(!evaluationExpandedMarkup.includes('Salvar avaliação'), 'O botão Salvar avaliação duplicado deve ser removido do rodapé.');
assert((evaluationExpandedMarkup.match(/onclick="saveCurrentEvaluation\(\)"/g) || []).length === 1, 'Deve existir apenas um botão manual para salvar a ficha.');

assert(!html.includes('<button class="topbtn" onclick="toggleTheme()">'), 'O controle de tema não deve permanecer no cabeçalho das páginas.');
assert(html.includes('<div class="sidebar-footer">') && html.includes('class="theme-toggle"') && html.includes('onclick="toggleTheme()"'), 'O controle de tema deve existir apenas no rodapé do menu lateral.');
assert(html.includes('.sidebar-footer{margin-top:auto;') && html.includes('id="theme-label"'), 'O controle de tema deve ficar ancorado à parte inferior da barra lateral e manter a atualização do rótulo.');
assert(html.includes('<img class="brandmark" src="assets/weedlab.svg" alt="" aria-hidden="true">'), 'A marca lateral deve reutilizar o mesmo arquivo SVG do ícone oficial do WeedLab.');
assert(html.includes('.brandmark{width:36px;height:36px;display:block;object-fit:contain;flex:none}'), 'O ícone oficial deve ocupar seu próprio bloco e permanecer centralizado, sem alinhamento de texto deslocá-lo.');
assert(html.includes('.windowbar{height:34px;flex:none;background:var(--surface);border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:flex-start;') && html.includes('<img class="titlebar-icon" src="assets/weedlab.svg" alt="" aria-hidden="true">') && html.includes('.titlebar-icon{width:16px;height:16px;display:block;object-fit:contain;flex:none}'), 'A barra superior deve reutilizar o ícone oficial do desktop e manter ícone e nome alinhados à esquerda.');
assert(html.includes('Quantidade (mL) = dose (L/ha) × recipiente (mL) ÷ volume de calda (L/ha)'), 'A ajuda da calculadora deve explicar o cálculo para produtos líquidos.');
assert(html.includes('Quantidade (g) = dose (g/ha) × recipiente (L) ÷ volume de calda (L/ha)'), 'A ajuda da calculadora deve explicar o cálculo para produtos sólidos.');
assert(html.includes('Dose calculada = dose de referência × fator'), 'A ajuda da curva deve explicar como os fatores geram cada dose.');
assert(html.includes('0,6 L/ha') && html.includes('4,80 L/ha'), 'A ajuda da curva deve apresentar um exemplo numérico de níveis de dose.');
assert(html.includes('não ajusta automaticamente modelos estatísticos'), 'A ajuda deve esclarecer que a tela não estima GR50 ou ED50 automaticamente.');


const protocolWorkflowMainSource = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
new vm.Script(protocolWorkflowMainSource, { filename: 'main.js' });
assert(protocolWorkflowMainSource.includes('O recipiente já foi definido neste protocolo.'), 'O processo principal deve impedir recipientes diferentes no mesmo protocolo.');
assert(protocolWorkflowMainSource.includes('treatment.container = container;'), 'O protocolo deve salvar o recipiente escolhido.');
const uiFactorStart = html.indexOf('function evaluationCurveTreatments(protocol)');
const uiFactorEnd = html.indexOf('\nfunction evaluationCreateView()', uiFactorStart);
assert(uiFactorStart >= 0 && uiFactorEnd > uiFactorStart, 'As funções de configuração fatorial devem estar presentes.');
let factorDrawCount = 0, factorToast = '';
const factorElements = {
  'eval-factor-auto-btn': { disabled: true, textContent: '' },
  'eval-factor-summary': { textContent: '' },
  'eval-factor-treatment-count': { textContent: '—' },
};
const factorUi = {
  evaluationCreate: {
    title: '', species: '', crop: '', design: 'DBC', repetitions: 4,
    treatmentCount: 7, protocolId: '', structure: 'factorial',
    factors: [{ name: 'Fator A', levelsText: '' }, { name: 'Fator B', levelsText: '' }],
    factorAssignments: [],
  },
  S: { db: { protocols: [], curveProtocols: [] } },
  fmt: value => Number(value).toLocaleString('pt-BR',{maximumFractionDigits:8}),
  $: id => factorElements[id] || null,
  draw: () => { factorDrawCount++; },
  toast: message => { factorToast = message; },
};
vm.runInNewContext(html.slice(uiFactorStart, uiFactorEnd), factorUi, { filename: 'WeedLab factorial UI helpers' });
factorUi.setEvaluationFactorName(0, 'Herbicida');
factorUi.setEvaluationFactorLevels(0, 'Glyphosate; Glufosinate');
factorUi.setEvaluationFactorName(1, 'Dose');
factorUi.setEvaluationFactorLevels(1, '0,5x; 1,0x; 1,5x');
assert.strictEqual(factorUi.evaluationFactorCombinationCount(), 6, 'O fatorial 2 × 3 deve gerar seis combinações.');
assert.strictEqual(factorUi.evaluationDraftTreatments().length, 6, 'Sem protocolo, os seis tratamentos devem ser gerados pelo fatorial.');
assert.strictEqual(factorElements['eval-factor-auto-btn'].disabled, false, 'O botão deve habilitar assim que os níveis estiverem válidos.');
assert.strictEqual(factorElements['eval-factor-treatment-count'].textContent, 6, 'A contagem exibida deve acompanhar o fatorial.');
assert.strictEqual(factorDrawCount, 0, 'Editar nomes e níveis não deve redesenhar e remover o botão antes do clique.');
factorUi.assignEvaluationFactorCombinations();
assert.strictEqual(factorUi.evaluationCreate.factorAssignments.length, 6, 'O botão automático deve atribuir as seis combinações.');
assert.strictEqual(factorUi.getEvaluationFactorAssignment(0, factorUi.evaluationDraftFactors(), 6).fator_1, 'Glyphosate');
assert.strictEqual(factorUi.getEvaluationFactorAssignment(0, factorUi.evaluationDraftFactors(), 6).fator_2, '0,5x');
assert.strictEqual(factorUi.getEvaluationFactorAssignment(5, factorUi.evaluationDraftFactors(), 6).fator_1, 'Glufosinate');
assert.strictEqual(factorUi.getEvaluationFactorAssignment(5, factorUi.evaluationDraftFactors(), 6).fator_2, '1,5x');
assert(factorToast.includes('6 tratamentos'), 'A geração automática deve confirmar a quantidade criada.');
const linkedProtocol = { id: 'p1', name: 'Protocolo herbicidas', treatments: Array.from({length:6},(_,i)=>({treatment:'T'+(i+1)})) };
factorUi.S.db.protocols = [linkedProtocol];
factorUi.openEvaluationCreate();
factorUi.setEvaluationProtocol('p1');
assert.strictEqual(factorUi.evaluationCreate.title, 'Protocolo herbicidas', 'Ao selecionar protocolo, o nome deve preencher o campo do experimento.');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'application', 'A origem deve identificar claramente o protocolo de aplicação.');
factorUi.setEvaluationProtocolType('curve');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'curve', 'A origem deve poder ser alternada para protocolo de curva dose-resposta.');
assert.strictEqual(factorUi.evaluationCreate.protocolId, '');
assert.strictEqual(factorUi.evaluationCreate.curveProtocolId, '');
factorUi.setEvaluationProtocolType('none');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'none', 'A origem manual deve ficar separada dos dois tipos de protocolo.');
assert(html.includes('Vincular protocolo (opcional)') && html.includes('for="eval-application-protocol"') && html.includes('for="eval-curve-protocol"'), 'Os protocolos devem ficar em seletores separados com seus rótulos acima, como na calculadora.');
assert(html.includes("setEvaluationProtocolChoice(\\'application\\',this.value)") && html.includes("setEvaluationProtocolChoice(\\'curve\\',this.value)"), 'Cada seletor deve atualizar o vínculo de protocolo correspondente.');
assert(!html.includes('eval-source-type') && !html.includes('Origem dos tratamentos'), 'Não deve existir um seletor extra de origem antes dos dois protocolos.');
factorUi.openEvaluationCreate('p1');
assert.strictEqual(factorUi.evaluationCreate.title, 'Protocolo herbicidas', 'Ao iniciar a ficha diretamente de um protocolo, o nome também deve ser preenchido.');
const linkedCurveProtocolFixture = {
  id: 'curve-pr1',
  name: 'Curvas de herbicidas',
  curves: [{
    id: 'curve-a',
    product: { name: 'Herbicida A', formulationCode: 'SC', physicalState: 'Líquido', doseUnit: 'L/ha', unit: 'mL' },
    results: [
      { factor: 0, dose: 0, q100: 0, q2000: 0, unit: 'mL', doseUnit: 'L/ha' },
      { factor: 1, dose: 0.6, q100: 0.3, q2000: 6, unit: 'mL', doseUnit: 'L/ha' }
    ]
  }]
};
factorUi.S.db.curveProtocols = [linkedCurveProtocolFixture];
factorUi.openEvaluationCreate('curve-pr1', 'curve');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'curve', 'A ficha deve aceitar protocolo de curva como origem.');
assert.strictEqual(factorUi.evaluationCreate.curveProtocolId, 'curve-pr1');
assert.strictEqual(factorUi.evaluationCreate.title, 'Curvas de herbicidas');
assert.strictEqual(factorUi.evaluationDraftTreatments().length, 2, 'Cada nível da curva deve virar um tratamento da ficha.');
assert.strictEqual(factorUi.evaluationDraftTreatments()[0].curveFactor, 0);
assert.strictEqual(factorUi.evaluationDraftTreatments()[1].products[0].dose, 0.6);
factorUi.setEvaluationProtocolChoice('application','p1');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'application', 'O seletor de aplicação deve vincular o protocolo escolhido.');
assert.strictEqual(factorUi.evaluationCreate.protocolId, 'p1');
assert.strictEqual(factorUi.evaluationCreate.curveProtocolId, '', 'Somente um dos dois protocolos pode permanecer vinculado.');
factorUi.setEvaluationProtocolChoice('curve','curve-pr1');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'curve', 'O seletor de curva deve substituir o protocolo de aplicação.');
assert.strictEqual(factorUi.evaluationCreate.curveProtocolId, 'curve-pr1');
assert.strictEqual(factorUi.evaluationCreate.protocolId, '');
factorUi.setEvaluationProtocolChoice('curve','');
assert.strictEqual(factorUi.evaluationCreate.protocolType, 'none', 'Limpar o seletor deve deixar a ficha sem protocolo vinculado.');
assert.strictEqual(factorUi.evaluationCreate.curveProtocolId, '');
const mainSource = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
assert(mainSource.includes('As combinações fatoriais devem estar todas presentes uma única vez.'), 'O backend deve rejeitar combinações fatoriais repetidas ou incompletas.');
assert(mainSource.includes('core.curveProtocolEvaluationTreatments(protocol)'), 'O backend deve importar os níveis de protocolos de curva como tratamentos.');
assert(mainSource.includes("const includeWitness = d.includeWitness === true && d.structure !== 'factorial';"), 'A testemunha automática deve ser aplicada apenas a fichas individuais sem protocolo.');
assert(mainSource.includes("treatment: includeWitness && i === 0 ? 'Testemunha'"), 'A testemunha deve ocupar uma das posições de tratamento sem aumentar a contagem configurada.');
assert(html.includes("Nenhum protocolo de aplicação está vinculado e não foi definida uma testemunha."), 'A ficha individual sem protocolo deve perguntar se o usuário deseja incluir uma testemunha.');
assert(html.includes("payload.includeWitness=api.confirm("), 'A decisão do usuário deve ser enviada ao backend na criação da ficha.');
assert(html.includes("evaluationCreate.protocolType!=='curve'"), 'O aviso de testemunha não deve aparecer para fluxos de curva dose-resposta.');
assert(html.includes("else if(!protocol&&evaluationCreate.protocolType!=='curve')"), 'O aviso deve ocorrer somente sem protocolo de aplicação vinculado e fora do fatorial.');

assert(html.includes('function evaluationExpandedPage(sheet)'), 'A ficha deve oferecer modo expandido.');
assert(html.includes('openEvaluationCreate(${id})'), 'Protocolos de aplicação salvos devem permitir criar uma ficha vinculada.');
assert(html.includes("openEvaluationCreate(${id},'curve')"), 'Protocolos de curva salvos também devem oferecer criação de ficha.');
assert(html.includes('function addCurveProductRow()'), 'A curva deve permitir adicionar outros produtos.');

const curveCardStart = html.indexOf("function curveResultCard(record,expanded,mode='current')");
const curveCardEnd = html.indexOf("function curveResultsPanel()", curveCardStart);
assert(curveCardStart >= 0 && curveCardEnd > curveCardStart, 'O componente compartilhado dos cartões de curva deve existir.');
const curveCardMarkup = html.slice(curveCardStart, curveCardEnd);
assert(curveCardMarkup.includes('class="curve-result-treatment-tag"') && curveCardMarkup.includes('${esc(record.treatment||\'—\')}'), 'O marcador do cartão de curva deve mostrar a identificação do tratamento, como T1.');
assert(!curveCardMarkup.includes('curve-result-product-icon') && !curveCardMarkup.includes('M8 3h8M10 3v6'), 'O ícone de frasco deve ser removido dos cartões de curva.');
assert(curveCardMarkup.includes("${esc(product.formulationCode||'')}") && curveCardMarkup.includes("${(record.results||[]).length} níveis"), 'A linha secundária deve manter formulação, estado físico e número de níveis.');
assert(!curveCardMarkup.includes("record.treatment?esc(record.treatment)"), 'A identificação do tratamento não deve aparecer novamente na linha secundária.');
assert(html.includes("curveResultCard({...c,container:c.container||protocol.container||'100'},expandedSavedCurveId===c.id,'saved')"), 'Os cartões de curvas dos protocolos salvos devem reutilizar o mesmo componente visual.');
assert(html.includes('.curve-result-treatment-tag{width:34px;height:34px;') && !html.includes('.curve-result-product-icon{width:34px;'), 'O marcador da identificação deve manter o tamanho e alinhamento do antigo ícone.');

assert(html.includes('<h2>Parâmetros da curva</h2>') && html.includes('id="curve-factor-picker"'), 'O seletor visual de fatores deve permanecer na terceira etapa da curva.');
assert(html.includes('onclick="registerProductForCurve()">＋ Cadastrar produto</button>') && html.includes('function registerProductForCurve()'), 'A tela da curva deve oferecer cadastro direto de produto.');
assert(html.includes('function openCurveProductModal(index)'), 'O cadastro pela curva deve reaproveitar a janela de cadastro de produtos.');
assert(html.includes('curve.products[curveTarget]={...curve.products[curveTarget],id:saved.id'), 'Ao salvar pela curva, o produto recém-cadastrado deve ser selecionado no bloco correspondente.');
const catalogStart = html.indexOf('function productIngredientUnitDefault()');
const catalogEnd = html.indexOf('\nasync function addTreatment()', catalogStart);
assert(catalogStart >= 0 && catalogEnd > catalogStart, 'O fluxo compartilhado de cadastro de produtos deve existir.');
const catalogUi = {
  modalTargetIndex: null, curveModalTargetIndex: null, detailId: null, edit: {},
  S: { db: { products: [] } },
  F: { products: [{ name: '', formulationCode: '' }] },
  curve: { products: [{ name: 'Produto digitado', formulationCode: '', referenceDose: '0,6' }] },
  isSolid: code => code === 'WG' || code === 'WP' || code === 'GR',
  draw: () => {}, toast: () => {}, renderCurveSummary: () => {}, syncTheme: () => {}, syncUndoState: () => {},
  api: { run: async (action, record) => {
    assert.strictEqual(action, 'product');
    catalogUi.lastSavedProduct = record;
    catalogUi.S.db.products = [{ ...record, id: 'new-product-id' }];
    return { db: catalogUi.S.db, msg: 'Produto salvo.' };
  }},
};
vm.runInNewContext(html.slice(catalogStart, catalogEnd), catalogUi, { filename: 'WeedLab product catalog UI helpers' });
catalogUi.openCurveProductModal(0);
assert.strictEqual(catalogUi.curveModalTargetIndex, 0, 'O cadastro precisa reter o índice do bloco de produto da curva.');
assert.strictEqual(catalogUi.edit.name, 'Produto digitado', 'O nome digitado no bloco deve ser preservado ao abrir o cadastro.');
catalogUi.edit.formulationCode = 'SC';
catalogUi.setProductIngredient(0, 0, 'Ingrediente A');
catalogUi.setProductIngredient(0, 1, '200');
catalogUi.setProductIngredient(0, 2, 'g/L');
catalogUi.addProductIngredient();
catalogUi.setProductIngredient(1, 0, 'Ingrediente B');
catalogUi.setProductIngredient(1, 1, '150');
catalogUi.addProductIngredient();
catalogUi.setProductIngredient(2, 0, 'Ingrediente C');
catalogUi.setProductIngredient(2, 1, '100');
catalogUi.addProductIngredient();
catalogUi.setProductIngredient(3, 0, 'Ingrediente D');
catalogUi.setProductIngredient(3, 1, '50');
await catalogUi.saveProduct();
assert.strictEqual(catalogUi.curve.products[0].id, 'new-product-id', 'O produto salvo deve ficar vinculado ao bloco que abriu o cadastro.');
assert.strictEqual(catalogUi.curve.products[0].name, 'Produto digitado');
assert.strictEqual(catalogUi.curve.products[0].formulationCode, 'SC');
assert.strictEqual(catalogUi.lastSavedProduct.activeIngredients.length, 4, 'A interface deve enviar todos os ingredientes ativos cadastrados.');
assert.strictEqual(JSON.stringify(catalogUi.lastSavedProduct.activeIngredients.map(item => item.concentration)), JSON.stringify(['200', '150', '100', '50']), 'A interface deve enviar a concentração correta de cada ingrediente ativo.');
assert.strictEqual(catalogUi.lastSavedProduct.activeIngredient, 'Ingrediente A + Ingrediente B + Ingrediente C + Ingrediente D', 'A interface deve gerar o campo legado com todos os ingredientes.');
assert(html.includes('function pasteEvaluationBlock(event,startRow,startColumn)'), 'A ficha deve permitir colar blocos de dados copiados do Excel.');
assert(html.includes('function evaluationGridKeydown(event,row,column)'), 'A ficha deve permitir navegação por teclado entre células.');
assert(html.includes('function queueEvaluationAutosave()'), 'A ficha deve salvar as alterações automaticamente.');
assert(html.includes('function evaluationExportPreviewView()'), 'A exportação deve apresentar uma prévia das variáveis e épocas.');
assert(html.includes('eval-progress-copy'), 'A ficha deve exibir o progresso do preenchimento.');
assert(html.includes('eval-save-status'), 'A ficha deve informar o status do salvamento.');
assert(html.includes('eval-invalid'), 'Valores inválidos devem ser destacados visualmente.');
assert(mainSource.includes('core.validateEvaluationData'), 'O backend deve validar todos os dados antes de salvar a ficha.');
assert(html.includes('function evaluationCurveTreatments(protocol)'), 'A interface deve preparar cada nível de curva como um tratamento.');
assert(html.includes("setCurveField('volume',sanitizeNumericInput(this))") && html.includes('setCurveProductDose(${index},sanitizeNumericInput(this))'), 'Os campos numéricos da curva devem filtrar letras pelo sanitizador comum.');
assert(html.includes('Ficha de avaliação'), 'A ficha deve estar identificada na interface.');
assert(html.indexOf("curve:'Curva dose-resposta'") < html.indexOf("evaluations:'Ficha de avaliação'"), 'A ficha deve ficar logo abaixo da curva no menu.');
const homeStart = html.indexOf('function home(){');
const homeEnd = html.indexOf('\nfunction liveResults()', homeStart);
const homeMarkup = html.slice(homeStart, homeEnd);
assert(homeMarkup.includes("tile('i-amber','evaluation','Ficha de avaliação'"), 'A ficha deve ficar junto das outras ferramentas principais na dashboard.');
assert(!homeMarkup.includes('<div class="shortcut-title">Ficha de avaliação</div>'), 'A ficha não deve permanecer no acesso rápido.');
assert(homeMarkup.includes('monte curvas dose-resposta, organize protocolos e registre avaliações experimentais'), 'A descrição inicial deve refletir as funcionalidades experimentais.');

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
near(c.convert('Líquido', 2, 200, 'ia', 'g/L', 'pc-to-ia').amount, 400);
near(c.convert('Líquido', '0,75', 480, 'ia', 'g/L', 'pc-to-ia').amount, 360);
near(c.convert('Sólido', 35, 840).amount, 41.6666666667);
near(c.convert('Sólido', 41.6666666667, 840, 'ia', 'g/kg', 'pc-to-ia').amount, 35);
near(c.convert('Sólido', 35, 84, 'ia', '% m/m').amount, 41.6666666667);
near(c.convert('Sólido', 41.6666666667, 84, 'ea', '% m/m', 'pc-to-ia').amount, 35);
assert.throws(() => c.convert('Líquido', 1, 200, 'ia', 'g/L', 'invalid'), /direção da conversão/);

near(c.convert('Líquido', 400, 200).amount, 2);
near(c.convert('Sólido', 35, 840).amount, 41.6666666667);
near(c.convert('Sólido', 35, 84, 'ia', '% m/m').amount, 41.6666666667);
assert.strictEqual(c.fmt(100), '100'); assert.strictEqual(c.parseNumber('1.234,5'), 1234.5);
assert.throws(() => one('GA', '1')); assert.throws(() => one('CS', 'abc'));

// Protocolos agrupam tratamentos independentes e têm nome próprio.
const protocol = c.createProtocol('Manejo de buva — área 1', [t1, t2, t3]);
assert.strictEqual(protocol.name, 'Manejo de buva — área 1');
assert.strictEqual(protocol.treatments.length, 3);
assert.strictEqual(protocol.container, '100', 'Protocolos antigos sem recipiente definido devem manter o padrão de 100 mL.');
const protocol2L = c.createProtocol('Protocolo 2 L', [{ ...t1, container: '2000' }]);
assert.strictEqual(protocol2L.container, '2000', 'O recipiente escolhido deve ficar salvo no protocolo.');
assert.throws(() => c.createProtocol('Protocolo misto', [
  { ...t1, container: '100' }, { ...t2, container: '2000' }
]), /mesmo recipiente/);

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
await c.exportXlsx([t1, t2, t3], out);
assert(fs.existsSync(out) && fs.statSync(out).size > 1000);
const outProtocol = path.join(os.tmpdir(), 'cdd-export-protocol.xlsx');
await c.exportXlsx(protocol.treatments.map(t => ({ ...t, protocolName: protocol.name })), outProtocol);
assert(fs.existsSync(outProtocol) && fs.statSync(outProtocol).size > 1000);
const applicationBook = new ExcelJS.Workbook();
await applicationBook.xlsx.readFile(outProtocol);
const applicationSheet = applicationBook.getWorksheet('Doses 100 mL');
assert(applicationSheet, 'A planilha de doses deve poder ser reaberta.');
assert.strictEqual(applicationSheet.rowCount, 1 + 6, 'Deve haver uma linha por produto, incluindo misturas.');
assert.strictEqual(applicationSheet.columnCount, 3, 'O relatório deve ter somente três colunas.');
assert.deepStrictEqual(
  [applicationSheet.getCell('A1').value, applicationSheet.getCell('B1').value, applicationSheet.getCell('C1').value],
  ['Tratamento', 'Produto', 'Dose para o recipiente']
);
assert.strictEqual(applicationSheet.getCell('A2').value, 'T1');
assert.strictEqual(applicationSheet.getCell('B2').value, 'Produto líquido');
near(applicationSheet.getCell('C2').value, 0.3);
assert.strictEqual(typeof applicationSheet.getCell('C2').value, 'number', 'A dose deve continuar sendo um valor numérico real.');
assert(applicationSheet.getCell('C2').numFmt.includes('mL'), 'A unidade deve aparecer na formatação da célula.');
const out2L = path.join(os.tmpdir(), 'cdd-export-2-litros.xlsx');
await c.exportXlsx(protocol.treatments, out2L, '2000');
const book2L = new ExcelJS.Workbook();
await book2L.xlsx.readFile(out2L);
const sheet2L = book2L.getWorksheet('Doses 2 L');
near(sheet2L.getCell('C2').value, 6);
assert.strictEqual(typeof sheet2L.getCell('C2').value, 'number');
assert(sheet2L.getCell('C2').numFmt.includes('mL'));
near(sheet2L.getCell('C4').value, 0.5);
assert(sheet2L.getCell('C4').numFmt.includes('g'), 'Produtos sólidos devem exibir g sem transformar o número em texto.');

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
const curveEvaluationTreatments = c.curveProtocolEvaluationTreatments(curveProtocol);
assert.strictEqual(curveEvaluationTreatments.length, 14, 'Cada nível de duas curvas de sete doses deve virar um tratamento.');
assert.strictEqual(curveEvaluationTreatments[0].curveProductName, 'Herbicida A');
assert.strictEqual(curveEvaluationTreatments[0].curveFactor, 0);
assert.strictEqual(curveEvaluationTreatments[0].products[0].dose, 0);
assert.strictEqual(curveEvaluationTreatments[1].products[0].dose, 0.15);
assert.strictEqual(curveEvaluationTreatments[7].curveProductName, 'Herbicida B');
assert.strictEqual(curveEvaluationTreatments[7].products[0].formulationCode, 'WG');
assert.strictEqual(curveEvaluationTreatments[8].products[0].dose, 12.5);
assert.strictEqual(new Set(curveEvaluationTreatments.map(t => t.id)).size, 14, 'Cada tratamento importado deve ter identificador próprio.');
assert.throws(() => c.curveProtocolEvaluationTreatments({ ...curveProtocol, curves: [{ ...curveA, results: Array.from({ length: 101 }, (_, i) => ({ factor: i, dose: i, q100: i, q2000: i, unit: 'mL', doseUnit: 'L/ha' })) }] }), /mais de 100 tratamentos/);
assert.throws(() => c.createCurveProtocol('', [curveA]));
assert.throws(() => c.createCurveProtocol('Protocolo vazio', []));
const curveBackup = path.join(os.tmpdir(), 'cdd-test-backup-curvas.json');
fs.writeFileSync(curveBackup, JSON.stringify({ products: [], calculations: [], sessionResults: [], protocols: [], curveProtocols: [curveProtocol], theme: 'light' }));
const restoredCurves = c.read(curveBackup);
assert.strictEqual(restoredCurves.curveProtocols.length, 1);
assert.strictEqual(restoredCurves.curveProtocols[0].curves.length, 2);
const curveXlsx = path.join(os.tmpdir(), 'cdd-export-curvas.xlsx');
await c.exportCurveXlsx([curveProtocol], curveXlsx);
assert(fs.existsSync(curveXlsx) && fs.statSync(curveXlsx).size > 1000);
const curveBook = new ExcelJS.Workbook();
await curveBook.xlsx.readFile(curveXlsx);
const curveSheet = curveBook.getWorksheet('Curva dose-resposta');
assert(curveSheet, 'A planilha de curvas deve poder ser reaberta.');
assert.strictEqual(curveSheet.rowCount, 15, 'Duas curvas de sete níveis devem gerar 14 linhas mais o cabeçalho.');
assert.strictEqual(curveSheet.getCell('B2').value, 'Herbicida A');
assert.strictEqual(curveSheet.getCell('G2').value, 0);
near(curveSheet.getCell('J3').value, 0.075);
assert.strictEqual(typeof curveSheet.getCell('J3').value, 'number');

// Texto com acentos, símbolos, quebras de linha e controles inválidos é tratado.
const specialTreatment = c.treatment('T&<1>', '200', [
  { name: 'Produto & A', formulationCode: 'SC', dose: '0,6' },
  { name: 'Produto <B>', formulationCode: 'WG', dose: '50' },
]);
const mixedXlsx = path.join(os.tmpdir(), 'cdd-export-mistura-especiais.xlsx');
await c.exportXlsx([{ ...specialTreatment, protocolName: 'Área & ensaio' }], mixedXlsx);
const mixedBook = new ExcelJS.Workbook();
await mixedBook.xlsx.readFile(mixedXlsx);
const mixedSheet = mixedBook.getWorksheet('Doses 100 mL');
assert.strictEqual(mixedSheet.getCell('A2').value, 'T&<1>');
assert.strictEqual(mixedSheet.getCell('B2').value, 'Produto & A');
assert.strictEqual(mixedSheet.getCell('B3').value, 'Produto <B>');
near(mixedSheet.getCell('C2').value, specialTreatment.products[0].q100);

const specialCurve = JSON.parse(JSON.stringify(curveProtocol));
specialCurve.name = 'Curva & teste <área>\u0001';
specialCurve.curves[0].product.name = 'Herbicida "A" & B';
const specialXlsx = path.join(os.tmpdir(), 'cdd-export-caracteres-especiais.xlsx');
await c.exportCurveXlsx([specialCurve], specialXlsx);
const specialBook = new ExcelJS.Workbook();
await specialBook.xlsx.readFile(specialXlsx);
const specialSheet = specialBook.getWorksheet('Curva dose-resposta');
assert.strictEqual(specialSheet.getCell('A2').value, 'Curva & teste <área>');
assert.strictEqual(specialSheet.getCell('B2').value, 'Herbicida "A" & B');

// Backups preservam fichas de avaliação e a referência ao protocolo de origem.
const evaluationBackup = path.join(os.tmpdir(), 'cdd-test-backup-avaliacoes.json');
const evaluationSheetFixture = {
  id: 'eval-1',
  title: 'Avaliação de buva',
  protocolId: 'pr1',
  protocolName: 'Protocolo A',
  treatments: [{ id: 't1', treatment: 'T1', products: [{ name: 'Produto A', formulationCode: 'SC', form: 'Líquido' }] }],
  periods: [{ id: 'p7', day: 7, reference: 'DAA' }],
  data: { control: { p7: { t1: ['80', '85'] } } }
};
fs.writeFileSync(evaluationBackup, JSON.stringify({
  products: [], calculations: [], sessionResults: [], protocols: [], curveProtocols: [],
  evaluationSheets: [evaluationSheetFixture], theme: 'light'
}));
const restoredEvaluations = c.read(evaluationBackup);
assert.strictEqual(restoredEvaluations.evaluationSheets.length, 1);
assert.strictEqual(restoredEvaluations.evaluationSheets[0].protocolId, 'pr1');
assert.strictEqual(restoredEvaluations.evaluationSheets[0].protocolName, 'Protocolo A');
assert.deepStrictEqual(restoredEvaluations.evaluationSheets[0].data.control.p7.t1, ['80', '85']);
// Exportação de fichas no formato de colunas esperado pelo AgroR Shiny App.
const evaluationForAgroR = {
  id: 'eval-agror-1',
  title: 'Ensaio fatorial para AgroR',
  species: 'Conyza spp.',
  crop: 'Soja',
  design: 'DBC',
  repetitions: 2,
  protocolName: 'Protocolo de herbicidas',
  reference: 'DAA',
  factorial: {
    factors: [
      { name: 'Herbicida', levels: ['Glyphosate', 'Glufosinate'] },
      { name: 'Dose', levels: ['1x', '2x'] }
    ]
  },
  treatments: [
    { id: 't1', treatment: 'T1', factorLevels: { fator_1: 'Glyphosate', fator_2: '1x' } },
    { id: 't2', treatment: 'T2', factorLevels: { fator_1: 'Glyphosate', fator_2: '2x' } }
  ],
  periods: [
    { id: 'p7', day: 7, date: '2026-12-18', reference: 'DAA' },
    { id: 'p14', day: 14, date: '2026-12-25', reference: 'DAA' }
  ],
  data: {
    control: {
      p7: { t1: ['80', '85'], t2: ['90', '95'] },
      p14: { t1: ['82', '87'], t2: ['92', '97'] }
    },
    height: {
      p7: { t1: ['12,5', '13,0'], t2: ['15,0', '15,5'] }
    }
  }
};
// Validação da ficha: percentuais em 0–100, demais medidas não negativas e respostas numéricas completas.
const validationFixture = {
  repetitions: 2,
  treatments: [{ id: 't1', treatment: 'T1' }],
  data: { control: { p7: { t1: ['100', '0'] } }, height: { p7: { t1: ['125,5', '30'] } } }
};
assert.strictEqual(c.validateEvaluationData(validationFixture), true);
assert.throws(() => c.validateEvaluationData({ ...validationFixture, data: { control: { p7: { t1: ['100,1', '20'] } } } }), /0 a 100/);
assert.throws(() => c.validateEvaluationData({ ...validationFixture, data: { control: { p7: { t1: ['-1', '20'] } } } }), /negativo/);
assert.throws(() => c.validateEvaluationData({ ...validationFixture, data: { height: { p7: { t1: ['85,', '20'] } } } }), /número completo/);
assert.throws(() => c.validateEvaluationData({ ...validationFixture, data: { height: { p7: { t1: ['12abc', '20'] } } } }), /número completo/);
assert.throws(() => c.validateEvaluationData({ ...validationFixture, data: { germination: { p7: { t1: ['101', '20'] } } } }), /0 a 100/);
const agFile = path.join(os.tmpdir(), 'cdd-ficha-agror.xlsx');
await c.exportEvaluationR(evaluationForAgroR, agFile);
const agBook = new ExcelJS.Workbook();
await agBook.xlsx.readFile(agFile);
assert.deepStrictEqual(agBook.worksheets.map(ws => ws.name), ['control_7DAA', 'control_14DAA', 'height_7DAA']);
const dbcFactor = agBook.getWorksheet('control_7DAA');
assert.deepStrictEqual(dbcFactor.getRow(1).values.slice(1), ['f1', 'f2', 'bloco', 'resp']);
assert.strictEqual(dbcFactor.rowCount, 5, 'Duas combinações com duas repetições devem gerar quatro observações.');
assert.strictEqual(dbcFactor.getCell('A2').value, 'Glyphosate');
assert.strictEqual(dbcFactor.getCell('B2').value, '1x');
assert.strictEqual(dbcFactor.getCell('C2').value, 1);
assert.strictEqual(dbcFactor.getCell('D2').value, 80);
assert.strictEqual(typeof dbcFactor.getCell('D2').value, 'number', 'A resposta precisa ser número real no XLSX.');

assert(!dbcFactor.getCell('D2').numFmt || dbcFactor.getCell('D2').numFmt === 'General', 'A coluna resp deve usar o formato Geral, sem separador decimal personalizado.');
const heightFactor = agBook.getWorksheet('height_7DAA');
assert(heightFactor, 'A aba de altura deve ser exportada.');
assert.strictEqual(heightFactor.getCell('D2').value, 12.5, 'Os decimais com vírgula digitados devem ser exportados como número decimal.');
assert.strictEqual(typeof heightFactor.getCell('D2').value, 'number', 'Valores decimais da coluna resp também devem continuar numéricos.');
assert.strictEqual(heightFactor.getCell('D3').value, 13, 'Inteiros digitados com zero decimal devem ser normalizados como número inteiro.');
assert(!heightFactor.getCell('D2').numFmt || heightFactor.getCell('D2').numFmt === 'General', 'Valores decimais também devem usar formato Geral.');
assert(!heightFactor.getCell('D3').numFmt || heightFactor.getCell('D3').numFmt === 'General', 'Valores inteiros também devem usar formato Geral.');

const dicFactor = {
  ...evaluationForAgroR,
  design: 'DIC',
  data: { control: { p7: { t1: ['80', '85'], t2: ['90', '95'] } } },
};
const dicFactorFile = path.join(os.tmpdir(), 'cdd-ficha-agror-dic-fatorial.xlsx');
await c.exportEvaluationR(dicFactor, dicFactorFile);
const dicFactorBook = new ExcelJS.Workbook();
await dicFactorBook.xlsx.readFile(dicFactorFile);
assert.deepStrictEqual(dicFactorBook.getWorksheet('control_7DAA').getRow(1).values.slice(1), ['f1', 'f2', 'resp']);
const dbcSimple = {
  ...evaluationForAgroR,
  factorial: null,
  treatments: [{ id: 't1', treatment: 'Testemunha' }, { id: 't2', treatment: 'Herbicida' }],
  data: { control: { p7: { t1: ['0', '0'], t2: ['80', '85'] } } },
};
const dbcSimpleFile = path.join(os.tmpdir(), 'cdd-ficha-agror-dbc-simples.xlsx');
await c.exportEvaluationR(dbcSimple, dbcSimpleFile);
const dbcSimpleBook = new ExcelJS.Workbook();
await dbcSimpleBook.xlsx.readFile(dbcSimpleFile);
assert.deepStrictEqual(dbcSimpleBook.getWorksheet('control_7DAA').getRow(1).values.slice(1), ['trat', 'bloco', 'resp']);
const dicSimple = { ...dbcSimple, design: 'DIC' };
const dicSimpleFile = path.join(os.tmpdir(), 'cdd-ficha-agror-dic-simples.xlsx');
await c.exportEvaluationR(dicSimple, dicSimpleFile);
const dicSimpleBook = new ExcelJS.Workbook();
await dicSimpleBook.xlsx.readFile(dicSimpleFile);
assert.deepStrictEqual(dicSimpleBook.getWorksheet('control_7DAA').getRow(1).values.slice(1), ['trat', 'resp']);
assert.strictEqual(dicSimpleBook.getWorksheet('control_7DAA').getCell('B2').value, 0);
// O fatorial segue limitado a três fatores, como no AgroR Shiny App.
const tripleFactor = {
  ...evaluationForAgroR,
  factorial: { factors: [
    ...evaluationForAgroR.factorial.factors,
    { name: 'Cultura', levels: ['Soja', 'Milho'] }
  ]},
  treatments: [
    { ...evaluationForAgroR.treatments[0], factorLevels: { fator_1: 'Glyphosate', fator_2: '1x', fator_3: 'Soja' } },
    { ...evaluationForAgroR.treatments[1], factorLevels: { fator_1: 'Glyphosate', fator_2: '2x', fator_3: 'Milho' } }
  ],
  data: { control: { p7: { t1: ['80', '85'], t2: ['90', '95'] } } },
};
const tripleFile = path.join(os.tmpdir(), 'cdd-ficha-agror-trifatorial.xlsx');
await c.exportEvaluationR(tripleFactor, tripleFile);
const tripleBook = new ExcelJS.Workbook();
await tripleBook.xlsx.readFile(tripleFile);
assert.deepStrictEqual(tripleBook.getWorksheet('control_7DAA').getRow(1).values.slice(1), ['f1', 'f2', 'f3', 'bloco', 'resp']);
await assert.rejects(
  c.exportEvaluationR({ ...tripleFactor, factorial: { factors: [...tripleFactor.factorial.factors, { name: 'Quarto', levels: ['A', 'B'] }] } }, path.join(os.tmpdir(), 'invalid-four-factor.xlsx')),
  /dois ou três fatores/
);
await assert.rejects(
  c.exportEvaluationR({ ...dicSimple, data: { control: { p7: { t1: ['0', ''], t2: ['80', '85'] } } } }, path.join(os.tmpdir(), 'incomplete-agror.xlsx')),
  /dados incompletos/
);
await assert.rejects(
  c.exportEvaluationR({ ...dicSimple, data: { control: { p7: { t1: ['85,', '90'], t2: ['80', '85'] } } } }, path.join(os.tmpdir(), 'trailing-decimal-agror.xlsx')),
  /número completo/
);
await assert.rejects(
  c.exportEvaluationR({ ...dicSimple, data: { control: { p7: { t1: ['101', '90'], t2: ['80', '85'] } } } }, path.join(os.tmpdir(), 'percentage-range-agror.xlsx')),
  /0 e 100/
);
await assert.rejects(
  c.exportEvaluationR({ ...dicSimple, data: { control: { p7: { t1: ['-1', '90'], t2: ['80', '85'] } } } }, path.join(os.tmpdir(), 'negative-agror.xlsx')),
  /negativo/
);

console.log('Todos os testes passaram: cálculos, protocolos e abertura/leitura real dos relatórios XLSX.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
