const fs = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { UPDATE_MANIFEST_URL, isNewerVersion, validateManifest } = require('./update-utils');

const MAX_DOWNLOAD_BYTES = 300 * 1024 * 1024;
const HELPER_NAME = 'WeedLabUpdater.exe';
const READY_MARKER = 'WEEDLAB_UPDATER_READY';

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
          onProgress({ received, total, percent: total > 0 ? Math.min(100, Math.round(received / total * 100)) : null });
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

function appendUpdaterLog(logPath, message) {
  try { fs.appendFileSync(logPath, '[' + new Date().toISOString() + '] ' + message + '\r\n', 'utf8'); } catch {}
}
function readText(filePath) {
  try { return fs.readFileSync(filePath, 'utf8').trim(); } catch { return ''; }
}

function waitForNativeHelper(child, readyPath, logPath, stderrPath, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let interval = null;
    let timeout = null;
    let exitCode = null;

    const finish = error => {
      if (settled) return;
      settled = true;
      if (interval) clearInterval(interval);
      if (timeout) clearTimeout(timeout);
      child.removeListener('error', onError);
      child.removeListener('exit', onExit);
      if (error) reject(error); else resolve(true);
    };
    const ready = () => readText(readyPath).includes(READY_MARKER);
    const failureDetails = () => {
      const details = [readText(logPath), readText(stderrPath)].filter(Boolean).join('\n');
      return details ? '\nDiagnóstico do auxiliar:\n' + details.slice(-5000) : '\nO auxiliar não conseguiu gravar o diagnóstico.';
    };
    const onError = error => finish(new Error('Não foi possível iniciar o auxiliar nativo do Windows: ' + error.message + failureDetails()));
    const onExit = code => { exitCode = code; inspect(); };
    const inspect = () => {
      if (ready() && child.exitCode === null) return finish();
      if (exitCode !== null || child.exitCode !== null) {
        const code = exitCode !== null ? exitCode : child.exitCode;
        return finish(new Error('O auxiliar nativo encerrou antes de confirmar a inicialização (código ' + code + ').' + failureDetails()));
      }
    };

    child.once('error', onError);
    child.once('exit', onExit);
    interval = setInterval(inspect, 100);
    timeout = setTimeout(() => finish(new Error('O auxiliar nativo não confirmou a inicialização em 30 segundos.' + failureDetails())), timeoutMs);
    inspect();
  });
}

function createWindowsUpdater({ app }) {
  let availableManifest = null;
  let downloadedPath = null;

  async function check() {
    const currentVersion = app.getVersion();
    if (process.platform !== 'win32' || !app.isPackaged)
      return { supported: false, available: false, currentVersion };
    try {
      const manifest = validateManifest(JSON.parse(await requestText(UPDATE_MANIFEST_URL)));
      const available = isNewerVersion(manifest.version, currentVersion);
      availableManifest = available ? manifest : null;
      downloadedPath = null;
      return {
        supported: true, available, configured: true, currentVersion,
        version: manifest.version, notes: manifest.notes,
        publishedAt: manifest.publishedAt, size: manifest.size,
      };
    } catch (error) {
      availableManifest = null;
      downloadedPath = null;
      const message = String(error.message || error);
      const notConfigured = /HTTP 404|HTTP 403/.test(message);
      return {
        supported: true, available: false, configured: !notConfigured, currentVersion,
        message: notConfigured
          ? 'O canal público de atualizações ainda não foi configurado.'
          : 'Não foi possível verificar atualizações. Confira sua conexão e tente novamente.',
      };
    }
  }

  async function download(onProgress) {
    if (!availableManifest) throw new Error('Não há uma atualização disponível para baixar.');
    const destination = path.join(app.getPath('temp'), 'WeedLab-update-' + availableManifest.version + '-' + Date.now() + '.exe');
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

  async function install() {
    if (process.platform !== 'win32' || !app.isPackaged)
      throw new Error('A atualização automática está disponível apenas na versão portátil do Windows.');
    if (!downloadedPath || !fs.existsSync(downloadedPath))
      throw new Error('Baixe a atualização antes de instalá-la.');

    const portableExecutable = process.env.PORTABLE_EXECUTABLE_FILE;
    if (!portableExecutable || !fs.existsSync(portableExecutable))
      throw new Error('Não foi possível localizar o WeedLab.exe portátil. Reinstale a versão portátil para habilitar atualizações.');

    const targetPath = path.resolve(portableExecutable);
    if (path.basename(targetPath).toLowerCase() !== 'weedlab.exe')
      throw new Error('O atualizador encontrou um executável portátil com nome inesperado. O arquivo deve se chamar WeedLab.exe.');

    const targetDirectory = path.dirname(targetPath);
    try { fs.accessSync(targetDirectory, fs.constants.W_OK); }
    catch {
      throw new Error('O Windows não permite atualizar o executável nesta pasta. Mova o WeedLab.exe para uma pasta em que você tenha permissão de gravação e tente novamente.');
    }

    const helperPath = path.join(process.resourcesPath, HELPER_NAME);
    if (!fs.existsSync(helperPath))
      throw new Error('O auxiliar nativo de atualização não foi incluído nesta instalação. Reinstale o WeedLab com o pacote completo.');

    const suffix = Date.now();
    const readyPath = path.join(app.getPath('temp'), 'WeedLab-update-' + suffix + '.ready');
    const logPath = path.join(app.getPath('temp'), 'WeedLab-update.log');
    const stdoutPath = path.join(app.getPath('temp'), 'WeedLab-updater-' + suffix + '.stdout.log');
    const stderrPath = path.join(app.getPath('temp'), 'WeedLab-updater-' + suffix + '.stderr.log');
    for (const file of [readyPath, stdoutPath, stderrPath, logPath]) {
      try { fs.rmSync(file, { force: true }); } catch {}
    }

    appendUpdaterLog(logPath, 'Solicitação de instalação recebida.');
    appendUpdaterLog(logPath, 'Versão de destino: ' + availableManifest.version);
    appendUpdaterLog(logPath, 'Versão atual: ' + app.getVersion());
    appendUpdaterLog(logPath, 'PID Electron: ' + process.pid);
    appendUpdaterLog(logPath, 'Executável portátil: ' + targetPath);
    appendUpdaterLog(logPath, 'Arquivo baixado: ' + downloadedPath);
    appendUpdaterLog(logPath, 'Auxiliar nativo: ' + helperPath);

    let child;
    try {
      const stdoutFd = fs.openSync(stdoutPath, 'a');
      const stderrFd = fs.openSync(stderrPath, 'a');
      try {
        child = spawn(helperPath, [
          '--install', targetPath, downloadedPath, availableManifest.sha256,
          String(availableManifest.size), String(process.pid), readyPath, logPath, availableManifest.version,
        ], { detached: true, stdio: ['ignore', stdoutFd, stderrFd], windowsHide: true });
      } finally {
        fs.closeSync(stdoutFd);
        fs.closeSync(stderrFd);
      }
    } catch (error) {
      appendUpdaterLog(logPath, 'FALHA AO CRIAR AUXILIAR NATIVO: ' + error.message);
      throw new Error('Não foi possível iniciar o auxiliar nativo do Windows: ' + error.message + '. Consulte o log: ' + logPath);
    }

    try {
      await waitForNativeHelper(child, readyPath, logPath, stderrPath);
      child.unref();
      try { fs.rmSync(readyPath, { force: true }); } catch {}
      appendUpdaterLog(logPath, 'Auxiliar nativo confirmou inicialização. O WeedLab será encerrado para liberar o executável.');
      setTimeout(() => app.quit(), 600);
      return { restarting: true, version: availableManifest.version };
    } catch (error) {
      appendUpdaterLog(logPath, 'FALHA NA INICIALIZAÇÃO DO AUXILIAR NATIVO: ' + error.message);
      try { child.kill(); } catch {}
      throw new Error(error.message + ' Consulte o log: ' + logPath);
    }
  }

  return { check, download, install };
}

module.exports = { createWindowsUpdater, waitForNativeHelper };
