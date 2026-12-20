const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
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

function createPortableUpdateScript({ targetPath, sourcePath, processId, logPath }) {
  return [
    "$ErrorActionPreference = 'Stop'",
    '$target = ' + psQuote(targetPath),
    '$source = ' + psQuote(sourcePath),
    '$staging = $target + \'.update\'',
    '$backup = $target + \'.previous\'',
    '$processId = ' + Number(processId),
    '$logPath = ' + psQuote(logPath),
    'try {',
    '  $deadline = (Get-Date).AddMinutes(2)',
    '  while (Get-Process -Id $processId -ErrorAction SilentlyContinue) {',
    '    if ((Get-Date) -gt $deadline) { throw "O WeedLab não encerrou dentro do tempo esperado." }',
    '    Start-Sleep -Milliseconds 350',
    '  }',
    '  Copy-Item -LiteralPath $source -Destination $staging -Force',
    '  if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Force }',
    '  Move-Item -LiteralPath $target -Destination $backup -Force',
    '  try {',
    '    Move-Item -LiteralPath $staging -Destination $target -Force',
    '  } catch {',
    '    Move-Item -LiteralPath $backup -Destination $target -Force',
    '    throw',
    '  }',
    '  Start-Process -FilePath $target',
    '  Remove-Item -LiteralPath $source -Force -ErrorAction SilentlyContinue',
    '  Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue',
    '} catch {',
    '  if ((-not (Test-Path -LiteralPath $target)) -and (Test-Path -LiteralPath $backup)) {',
    '    Move-Item -LiteralPath $backup -Destination $target -Force',
    '  }',
    '  ("Falha ao atualizar o WeedLab: " + $_.Exception.Message) | Out-File -LiteralPath $logPath -Encoding utf8',
    '  exit 1',
    '}',
  ].join(os.EOL);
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

    const scriptPath = path.join(app.getPath('temp'), 'WeedLab-update-' + Date.now() + '.ps1');
    const logPath = path.join(app.getPath('temp'), 'WeedLab-update.log');
    const script = createPortableUpdateScript({
      targetPath,
      sourcePath: downloadedPath,
      processId: process.pid,
      logPath,
    });
    fs.writeFileSync(scriptPath, script, 'utf8');

    return new Promise((resolve, reject) => {
      const child = spawn('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        scriptPath,
      ], { detached: true, stdio: 'ignore', windowsHide: true });
      child.once('spawn', () => {
        child.unref();
        setTimeout(() => app.quit(), 700);
        resolve({ restarting: true, version: availableManifest ? availableManifest.version : '' });
      });
      child.once('error', error => {
        try { fs.rmSync(scriptPath, { force: true }); } catch {}
        reject(new Error('Não foi possível iniciar o atualizador do Windows: ' + error.message));
      });
    });
  }

  return { check, download, install };
}

module.exports = { createWindowsUpdater, createPortableUpdateScript };
