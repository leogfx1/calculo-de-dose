const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const {
  UPDATE_MANIFEST_URL,
  isNewerVersion,
  validateManifest,
} = require('./update-utils');

const MAX_DOWNLOAD_BYTES = 300 * 1024 * 1024;

function requestText(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) return reject(new Error('O servidor de atualização redirecionou muitas vezes.'));
    const request = https.get(url, {
      headers: { 'User-Agent': 'WeedLab-Updater', Accept: 'application/json' },
    }, response => {
      const status = response.statusCode || 0;
      if (status >= 300 && status < 400 && response.headers.location) {
        response.resume();
        const nextUrl = new URL(response.headers.location, url);
        if (nextUrl.protocol !== 'https:') return reject(new Error('O servidor tentou usar uma conexão não segura.'));
        requestText(nextUrl.toString(), redirects + 1).then(resolve, reject);
        return;
      }
      if (status !== 200) {
        response.resume();
        return reject(new Error('O servidor de atualização respondeu HTTP ' + status + '.'));
      }
      let body = '';
      let bytes = 0;
      response.setEncoding('utf8');
      response.on('data', chunk => {
        bytes += Buffer.byteLength(chunk, 'utf8');
        if (bytes > 1024 * 1024) {
          request.destroy(new Error('O manifesto de atualização excede o tamanho permitido.'));
          return;
        }
        body += chunk;
      });
      response.on('end', () => resolve(body));
      response.on('error', reject);
    });
    request.setTimeout(15000, () => request.destroy(new Error('Tempo limite ao consultar atualizações.')));
    request.on('error', reject);
  });
}

function downloadFile(url, destination, onProgress, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) return reject(new Error('O download foi redirecionado muitas vezes.'));
    const request = https.get(url, {
      headers: { 'User-Agent': 'WeedLab-Updater', Accept: 'application/octet-stream' },
    }, response => {
      const status = response.statusCode || 0;
      if (status >= 300 && status < 400 && response.headers.location) {
        response.resume();
        const nextUrl = new URL(response.headers.location, url);
        if (nextUrl.protocol !== 'https:') return reject(new Error('O download tentou usar uma conexão não segura.'));
        downloadFile(nextUrl.toString(), destination, onProgress, redirects + 1).then(resolve, reject);
        return;
      }
      if (status !== 200) {
        response.resume();
        return reject(new Error('Não foi possível baixar a atualização (HTTP ' + status + ').'));
      }

      const total = Number(response.headers['content-length'] || 0);
      if (total > MAX_DOWNLOAD_BYTES) {
        response.resume();
        return reject(new Error('O arquivo de atualização excede o tamanho permitido.'));
      }

      let received = 0;
      const hash = crypto.createHash('sha256');
      const output = fs.createWriteStream(destination);
      let settled = false;
      const fail = error => {
        if (settled) return;
        settled = true;
        output.destroy();
        try { fs.rmSync(destination, { force: true }); } catch {}
        reject(error);
      };

      response.on('data', chunk => {
        received += chunk.length;
        if (received > MAX_DOWNLOAD_BYTES) {
          request.destroy(new Error('O arquivo de atualização excede o tamanho permitido.'));
          return;
        }
        hash.update(chunk);
        if (typeof onProgress === 'function') {
          onProgress({
            received,
            total,
            percent: total > 0 ? Math.min(100, Math.round(received / total * 100)) : null,
          });
        }
      });
      response.on('error', fail);
      response.on('aborted', () => fail(new Error('O download foi interrompido.')));
      output.on('error', fail);
      output.on('finish', () => {
        if (settled) return;
        settled = true;
        output.close(() => resolve({ size: received, sha256: hash.digest('hex') }));
      });
      response.pipe(output);
    });
    request.setTimeout(120000, () => request.destroy(new Error('O download demorou mais que o permitido.')));
    request.on('error', error => {
      try { fs.rmSync(destination, { force: true }); } catch {}
      reject(error);
    });
  });
}

function psQuote(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function createPortableUpdateScript({ targetPath, sourcePath, processId, parentProcessId, expectedSha256, logPath, readyPath, selfTest = false }) {
  const lines = [
    "$ErrorActionPreference = 'Stop'",
    '$target = ' + psQuote(targetPath),
    '$source = ' + psQuote(sourcePath),
    '$staging = $target + \'.update\'',
    '$backup = $target + \'.previous\'',
    '$targetDirectory = Split-Path -LiteralPath $target -Parent',
    // Não usar $processId: PowerShell trata esse nome como a variável automática $PID.
    '$weedLabProcessId = ' + Number(processId),
    '$parentProcessId = ' + Number(parentProcessId || 0),
    '$expectedSha256 = ' + psQuote(expectedSha256 || ''),
    '$logPath = ' + psQuote(logPath),
    '$readyPath = ' + psQuote(readyPath || (logPath + '.ready')),
    'function Write-UpdateLog([string]$message) {',
    "  $timestamp = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')",
    "  $entry = '[' + $timestamp + '] ' + $message",
    '  [System.IO.File]::AppendAllText($logPath, $entry + [Environment]::NewLine, [System.Text.Encoding]::UTF8)',
    '}',
    'function Wait-ForProcessExit([int]$id, [string]$label, [int]$timeoutSeconds) {',
    '  if ($id -le 0) { throw ("PID inválido para " + $label + ".") }',
    '  $deadline = (Get-Date).AddSeconds($timeoutSeconds)',
    '  while (Get-Process -Id $id -ErrorAction SilentlyContinue) {',
    "    if ((Get-Date) -gt $deadline) { throw ($label + ' não encerrou no tempo esperado.') }",
    '    Start-Sleep -Milliseconds 350',
    '  }',
    '  Write-UpdateLog ($label + " encerrado.")',
    '}',
  ];
  if (selfTest) {
    // O PowerShell apenas confirma a execução pela saída padrão.
    // O processo Node grava stdout/stderr no log que criou previamente.
    return [
      "$ErrorActionPreference = 'Stop'",
      '$logPath = ' + psQuote(logPath),
      '$readyPath = ' + psQuote(readyPath || (logPath + '.ready')),
      'function Write-UpdateLog([string]$message) {',
      "  $timestamp = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')",
      "  $entry = '[' + $timestamp + '] ' + $message",
      '  [System.IO.File]::AppendAllText($logPath, $entry + [Environment]::NewLine, [System.Text.Encoding]::UTF8)',
      '}',
      'try {',
      '  Write-UpdateLog "AUXILIAR_POWERSHELL_INICIADO"',
      '  [System.IO.File]::WriteAllText($readyPath, "AUXILIAR_POWERSHELL_INICIADO", [System.Text.Encoding]::ASCII)',
      '  Write-Output "AUXILIAR_POWERSHELL_INICIADO"',
      '  Write-Output "TESTE_ATUALIZADOR_CONCLUIDO"',
      '} catch {',
      '  [Console]::Error.WriteLine($_.Exception.ToString())',
      '  exit 91',
      '}',
      'exit 0',
    ].join(os.EOL);
  }
  lines.push(
    '$replacementComplete = $false',
    '$launchConfirmed = $false',
    'try {',
    '  Write-UpdateLog "AUXILIAR_POWERSHELL_INICIADO"',
    '  [System.IO.File]::WriteAllText($readyPath, "AUXILIAR_POWERSHELL_INICIADO", [System.Text.Encoding]::ASCII)',
    '  Write-UpdateLog ("Executável portátil: " + $target)',
    '  Write-UpdateLog ("PID Electron: " + $weedLabProcessId + "; PID pai (diagnóstico, não bloqueante): " + $parentProcessId)',
    '  Wait-ForProcessExit -id $weedLabProcessId -label "Processo principal do WeedLab" -timeoutSeconds 120',
    '  if (-not (Test-Path -LiteralPath $source)) { throw "O arquivo baixado não foi encontrado." }',
    '  Copy-Item -LiteralPath $source -Destination $staging -Force',
    '  $sourceSize = (Get-Item -LiteralPath $source).Length',
    '  $stagingItem = Get-Item -LiteralPath $staging',
    '  if ($stagingItem.Length -ne $sourceSize) { throw "A cópia temporária do executável ficou incompleta." }',
    '  $stagingHash = (Get-FileHash -LiteralPath $staging -Algorithm SHA256).Hash.ToLowerInvariant()',
    '  if ($expectedSha256 -and $stagingHash -ne $expectedSha256) { throw "A cópia temporária não passou na verificação SHA-256." }',
    '  Write-UpdateLog ("Cópia temporária validada: " + $sourceSize + " bytes; SHA-256 conferido.")',
    '  $unlocked = $false',
    '  $unlockDeadline = (Get-Date).AddSeconds(90)',
    '  while (-not $unlocked) {',
    '    if (-not (Test-Path -LiteralPath $target)) { throw "O executável original desapareceu antes da substituição." }',
    '    try {',
    '      $stream = [System.IO.File]::Open($target, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::None)',
    '      $stream.Dispose()',
    '      $unlocked = $true',
    '    } catch {',
    '      if ((Get-Date) -gt $unlockDeadline) { throw ("O executável continua bloqueado pelo Windows. Detalhe: " + $_.Exception.Message) }',
    '      Start-Sleep -Milliseconds 500',
    '    }',
    '  }',
    '  Write-UpdateLog "Executável original liberado para substituição."',
    '  if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force }',
    '  Move-Item -LiteralPath $target -Destination $backup -Force',
    '  try {',
    '    Move-Item -LiteralPath $staging -Destination $target -Force',
    '    $replacementComplete = $true',
    '  } catch {',
    '    Move-Item -LiteralPath $backup -Destination $target -Force',
    '    throw',
    '  }',
    '  $installedItem = Get-Item -LiteralPath $target',
    '  if ($installedItem.Length -ne $sourceSize) { throw "O executável instalado não passou na verificação de tamanho." }',
    '  $installedHash = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant()',
    '  if ($expectedSha256 -and $installedHash -ne $expectedSha256) { throw "O executável instalado não passou na verificação SHA-256." }',
    '  Write-UpdateLog "Executável substituído e validado; backup anterior preservado."',
    '  $launched = Start-Process -FilePath $target -WorkingDirectory $targetDirectory -PassThru',
    '  if (-not $launched) { throw "O Windows não confirmou a abertura da nova versão." }',
    '  Start-Sleep -Seconds 5',
    '  if (-not (Get-Process -Id $launched.Id -ErrorAction SilentlyContinue)) { throw "O novo executável iniciou, mas encerrou imediatamente. A instalação será revertida." }',
    '  $launchConfirmed = $true',
    '  Write-UpdateLog ("Nova versão permaneceu ativa após a inicialização. PID: " + $launched.Id)',
    '  Remove-Item -LiteralPath $source -Force -ErrorAction SilentlyContinue',
    '  Remove-Item -LiteralPath $staging -Force -ErrorAction SilentlyContinue',
    '  Write-UpdateLog "ATUALIZACAO_CONCLUIDA"',
    '} catch {',
    '  $failure = $_.Exception.Message',
    '  Write-UpdateLog ("FALHA: " + $failure)',
    '  if ((Test-Path -LiteralPath $backup) -and (-not $launchConfirmed)) {',
    '    try {',
    '      if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Force }',
    '      Move-Item -LiteralPath $backup -Destination $target -Force',
    '      Write-UpdateLog "A versão anterior foi restaurada."',
    '      Start-Process -FilePath $target -WorkingDirectory $targetDirectory',
    '    } catch {',
    '      Write-UpdateLog ("ERRO AO RESTAURAR A VERSÃO ANTERIOR: " + $_.Exception.Message)',
    '    }',
    '  } elseif ((-not (Test-Path -LiteralPath $target)) -and (Test-Path -LiteralPath $backup)) {',
    '    try { Move-Item -LiteralPath $backup -Destination $target -Force; Write-UpdateLog "A versão anterior foi restaurada." }',
    '    catch { Write-UpdateLog ("ERRO AO RESTAURAR A VERSÃO ANTERIOR: " + $_.Exception.Message) }',
    '  }',
    '  exit 1',
    '}'
  );
  return lines.join(os.EOL);
}
function appendUpdaterLog(logPath, message) {
  try {
    const timestamp = new Date().toISOString();
    fs.appendFileSync(logPath, '[' + timestamp + '] ' + message + os.EOL, 'utf8');
  } catch {}
}

function waitForUpdaterReady(child, readyPath, diagnosticPaths = [], timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let interval = null;
    let timeout = null;
    const finish = error => {
      if (settled) return;
      settled = true;
      if (interval) clearInterval(interval);
      if (timeout) clearTimeout(timeout);
      child.removeListener('error', onError);
      child.removeListener('exit', onExit);
      if (error) reject(error);
      else resolve(true);
    };
    const onError = error => finish(new Error('O PowerShell não conseguiu iniciar: ' + error.message));
    const ready = () => {
      try {
        return fs.readFileSync(readyPath, 'utf8').includes('AUXILIAR_POWERSHELL_INICIADO');
      } catch {
        return false;
      }
    };
    const onExit = code => {
      const outputs = diagnosticPaths.map(file => {
        try {
          const value = fs.readFileSync(file, 'utf8').trim();
          return value ? ('\\n' + file + ':\\n' + value) : '';
        } catch {
          return '';
        }
      }).join('');
      finish(new Error('O PowerShell encerrou antes de confirmar a inicialização do auxiliar (código ' + code + ').' + outputs));
    };
    const check = () => {
      if (child.exitCode !== null) return onExit(child.exitCode);
      if (ready()) return finish();
    };
    child.once('error', onError);
    child.once('exit', onExit);
    interval = setInterval(check, 100);
    timeout = setTimeout(() => finish(new Error('O PowerShell foi aberto, mas não criou o sinal de inicialização do atualizador em 15 segundos.')), timeoutMs);
    check();
  });
}

function createWindowsUpdater({ app }) {
  let availableManifest = null;
  let downloadedPath = null;

  async function check() {
    const currentVersion = app.getVersion();
    if (process.platform !== 'win32' || !app.isPackaged) {
      return { supported: false, available: false, currentVersion };
    }
    try {
      const raw = await requestText(UPDATE_MANIFEST_URL);
      const manifest = validateManifest(JSON.parse(raw));
      const available = isNewerVersion(manifest.version, currentVersion);
      availableManifest = available ? manifest : null;
      downloadedPath = null;
      return {
        supported: true,
        available,
        configured: true,
        currentVersion,
        version: manifest.version,
        notes: manifest.notes,
        publishedAt: manifest.publishedAt,
        size: manifest.size,
      };
    } catch (error) {
      availableManifest = null;
      downloadedPath = null;
      const message = String(error.message || error);
      const notConfigured = /HTTP 404|HTTP 403/.test(message);
      return {
        supported: true,
        available: false,
        configured: !notConfigured,
        currentVersion,
        message: notConfigured
          ? 'O canal público de atualizações ainda não foi configurado.'
          : 'Não foi possível verificar atualizações. Confira sua conexão e tente novamente.',
      };
    }
  }

  async function download(onProgress) {
    if (!availableManifest) throw new Error('Não há uma atualização disponível para baixar.');
    const destination = path.join(
      app.getPath('temp'),
      'WeedLab-update-' + availableManifest.version + '-' + Date.now() + '.exe'
    );
    const result = await downloadFile(availableManifest.assetUrl, destination, onProgress);
    if (result.sha256 !== availableManifest.sha256) {
      fs.rmSync(destination, { force: true });
      throw new Error('A verificação de integridade falhou. O arquivo baixado foi descartado.');
    }
    if (result.size !== availableManifest.size) {
      fs.rmSync(destination, { force: true });
      throw new Error('O tamanho do arquivo baixado não corresponde ao manifesto. O arquivo foi descartado.');
    }
    downloadedPath = destination;
    return { downloaded: true, size: result.size, version: availableManifest.version };
  }

  function install() {
    if (process.platform !== 'win32' || !app.isPackaged)
      throw new Error('A atualização automática está disponível apenas na versão portátil do Windows.');
    if (!downloadedPath || !fs.existsSync(downloadedPath))
      throw new Error('Baixe a atualização antes de instalá-la.');

    const portableExecutable = process.env.PORTABLE_EXECUTABLE_FILE;
    if (!portableExecutable || !fs.existsSync(portableExecutable))
      throw new Error('Não foi possível localizar o WeedLab.exe portátil. Reinstale a versão portátil para habilitar atualizações.');
    const targetPath = path.resolve(portableExecutable);
    const targetDirectory = path.dirname(targetPath);
    try {
      fs.accessSync(targetDirectory, fs.constants.W_OK);
    } catch {
      throw new Error('O Windows não permite atualizar o executável nesta pasta. Mova o WeedLab.exe para uma pasta em que você tenha permissão de gravação e tente novamente.');
    }

    const suffix = Date.now();
    const scriptPath = path.join(app.getPath('temp'), 'WeedLab-update-' + suffix + '.ps1');
    const readyPath = path.join(app.getPath('temp'), 'WeedLab-update-' + suffix + '.ready');
    const stdoutPath = scriptPath + '.stdout.log';
    const stderrPath = scriptPath + '.stderr.log';
    const logPath = path.join(app.getPath('temp'), 'WeedLab-update.log');
    try { fs.rmSync(readyPath, { force: true }); } catch {}
    try { fs.writeFileSync(stdoutPath, '', 'utf8'); } catch {}
    try { fs.writeFileSync(stderrPath, '', 'utf8'); } catch {}
    try { fs.rmSync(logPath, { force: true }); } catch {}
    appendUpdaterLog(logPath, 'Solicitação de instalação recebida.');
    appendUpdaterLog(logPath, 'Versão de destino: ' + (availableManifest ? availableManifest.version : 'desconhecida'));
    appendUpdaterLog(logPath, 'PID Electron: ' + process.pid + '; PID pai (diagnóstico): ' + process.ppid);
    appendUpdaterLog(logPath, 'Executável portátil: ' + targetPath);
    appendUpdaterLog(logPath, 'Arquivo baixado: ' + downloadedPath);

    const script = createPortableUpdateScript({
      targetPath,
      sourcePath: downloadedPath,
      processId: process.pid,
      parentProcessId: process.ppid,
      expectedSha256: availableManifest ? availableManifest.sha256 : '',
      logPath,
      readyPath,
    });
    fs.writeFileSync(scriptPath, '\uFEFF' + script, 'utf8');

    return new Promise((resolve, reject) => {
      let child;
      try {
        const stdoutFd = fs.openSync(stdoutPath, 'a');
        const stderrFd = fs.openSync(stderrPath, 'a');
        try {
          child = spawn('powershell.exe', [
            '-NoLogo',
            '-NoProfile',
            '-NonInteractive',
            '-ExecutionPolicy',
            'Bypass',
            '-File',
            scriptPath,
          ], { detached: true, stdio: ['ignore', stdoutFd, stderrFd], windowsHide: true });
        } finally {
          fs.closeSync(stdoutFd);
          fs.closeSync(stderrFd);
        }
      } catch (error) {
        appendUpdaterLog(logPath, 'FALHA AO CRIAR PROCESSO POWERSHELL: ' + error.message);
        reject(new Error('Não foi possível preparar o atualizador do Windows: ' + error.message + '. O arquivo de log está em ' + logPath));
        return;
      }

      child.once('error', error => {
        appendUpdaterLog(logPath, 'FALHA AO INICIAR POWERSHELL: ' + error.message);
        reject(new Error('Não foi possível iniciar o atualizador do Windows: ' + error.message + '. O arquivo de log está em ' + logPath));
      });

      child.once('spawn', async () => {
        appendUpdaterLog(logPath, 'Processo PowerShell criado (PID ' + child.pid + '). Script: ' + scriptPath);
        appendUpdaterLog(logPath, 'Aguardando sinal de inicialização: ' + readyPath);
        try {
          await waitForUpdaterReady(child, readyPath, [stdoutPath, stderrPath]);
          child.unref();
          try { fs.rmSync(readyPath, { force: true }); } catch {}
          appendUpdaterLog(logPath, 'Sinal de inicialização recebido pelo arquivo separado. O aplicativo será encerrado para liberar o executável.');
          setTimeout(() => app.quit(), 900);
          resolve({ restarting: true, version: availableManifest ? availableManifest.version : '' });
        } catch (error) {
          appendUpdaterLog(logPath, 'FALHA NA CONFIRMAÇÃO DO ATUALIZADOR: ' + error.message);
          for (const [label, file] of [['STDOUT POWERSHELL', stdoutPath], ['STDERR POWERSHELL', stderrPath]]) {
            try {
              const output = fs.readFileSync(file, 'utf8').trim();
              if (output) appendUpdaterLog(logPath, label + ': ' + output);
            } catch {}
          }
          try { child.kill(); } catch {}
          reject(new Error(error.message + ' Consulte o log: ' + logPath));
        }
      });
    });
  }

  async function test() {
    if (process.platform !== 'win32' || !app.isPackaged)
      return { ok: false, message: 'O teste do atualizador está disponível na versão portátil do Windows.' };

    const suffix = Date.now();
    const scriptPath = path.join(app.getPath('temp'), 'WeedLab-updater-self-test-' + suffix + '.ps1');
    const logPath = path.join(app.getPath('temp'), 'WeedLab-updater-self-test.log');
    try {
      // Cria o arquivo no Node.js antes de iniciar o PowerShell.
      // Assim sempre há um registro, mesmo se powershell.exe não abrir ou o script falhar no parsing.
      fs.mkdirSync(path.dirname(logPath), { recursive: true });
      fs.writeFileSync(logPath, '[' + new Date().toISOString() + '] Teste do atualizador solicitado.' + os.EOL, 'utf8');
      appendUpdaterLog(logPath, 'Arquivo de diagnóstico criado pelo WeedLab.');
      appendUpdaterLog(logPath, 'Script auxiliar: ' + scriptPath);

      const readyPath = logPath + '.ready';
      try { fs.rmSync(readyPath, { force: true }); } catch {}
      const script = createPortableUpdateScript({
        targetPath: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath,
        sourcePath: '',
        processId: process.pid,
        parentProcessId: process.ppid,
        expectedSha256: '',
        logPath,
        readyPath,
        selfTest: true,
      });
      fs.writeFileSync(scriptPath, '\uFEFF' + script, 'utf8');
      appendUpdaterLog(logPath, 'Script PowerShell salvo. Iniciando powershell.exe...');

      const execution = spawnSync('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
      ], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 15000,
        maxBuffer: 2 * 1024 * 1024,
      });

      if (execution.stdout) appendUpdaterLog(logPath, 'STDOUT: ' + execution.stdout.trim());
      if (execution.stderr) appendUpdaterLog(logPath, 'STDERR: ' + execution.stderr.trim());
      if (execution.error) appendUpdaterLog(logPath, 'ERRO DO PROCESSO: ' + execution.error.message);
      appendUpdaterLog(logPath, 'Código de saída do PowerShell: ' + String(execution.status));

      if (execution.error)
        throw new Error('Não foi possível executar powershell.exe: ' + execution.error.message);
      if (execution.status !== 0)
        throw new Error('O PowerShell encerrou com código ' + String(execution.status) + '.');
      const output = String(execution.stdout || '');
      if (!output.includes('AUXILIAR_POWERSHELL_INICIADO') || !output.includes('TESTE_ATUALIZADOR_CONCLUIDO'))
        throw new Error('O PowerShell abriu, mas não confirmou a inicialização e a conclusão pela saída padrão.');
      if (!fs.existsSync(readyPath) || !fs.readFileSync(readyPath, 'utf8').includes('AUXILIAR_POWERSHELL_INICIADO'))
        throw new Error('O PowerShell não criou o arquivo-sinal de inicialização usado pelo instalador real.');
      // O log é verificado separadamente do sinal de inicialização.
      const log = fs.readFileSync(logPath, 'utf8');
      if (!log.includes('AUXILIAR_POWERSHELL_INICIADO') || !log.includes('TESTE_ATUALIZADOR_CONCLUIDO'))
        throw new Error('A saída do PowerShell não foi persistida no arquivo de diagnóstico.');
      return { ok: true, message: 'Teste concluído: o PowerShell iniciou o auxiliar e confirmou a resposta.', logPath };
    } catch (error) {
      appendUpdaterLog(logPath, 'FALHA NO TESTE: ' + (error.message || String(error)));
      return {
        ok: false,
        message: (error.message || 'Não foi possível testar o atualizador.') + ' Log: ' + logPath,
        logPath,
      };
    } finally {
      try { fs.rmSync(scriptPath, { force: true }); } catch {}
      try { fs.rmSync(logPath + '.ready', { force: true }); } catch {}
    }
  }

  return { check, download, install, test };
}

module.exports = { createWindowsUpdater, createPortableUpdateScript, waitForUpdaterReady };
