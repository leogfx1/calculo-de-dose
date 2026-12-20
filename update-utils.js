const UPDATE_REPOSITORY = 'leogfx1/weedlab-updates';
const UPDATE_MANIFEST_URL = 'https://github.com/leogfx1/weedlab-updates/releases/latest/download/latest.json';

function parseVersion(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(value || '').trim());
  if (!match) throw new Error('Versão inválida. Use o formato X.Y.Z.');
  return match.slice(1).map(Number);
}

function compareVersions(left, right) {
  const a = parseVersion(left), b = parseVersion(right);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return 1;
    if (a[i] < b[i]) return -1;
  }
  return 0;
}

function isNewerVersion(candidate, current) {
  return compareVersions(candidate, current) > 0;
}

function validateManifest(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('O arquivo de atualização possui formato inválido.');

  const version = String(input.version || '').trim();
  parseVersion(version);

  const assetName = String(input.assetName || '');
  if (assetName !== 'WeedLab.exe')
    throw new Error('O pacote de atualização não é um executável WeedLab reconhecido.');

  const assetUrl = new URL(String(input.assetUrl || ''));
  if (assetUrl.protocol !== 'https:' || assetUrl.hostname !== 'github.com' ||
      !assetUrl.pathname.startsWith('/' + UPDATE_REPOSITORY + '/releases/download/') ||
      !assetUrl.pathname.endsWith('/WeedLab.exe'))
    throw new Error('O endereço do pacote de atualização não é confiável.');

  const sha256 = String(input.sha256 || '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(sha256))
    throw new Error('O manifesto não contém um SHA-256 válido.');

  const size = Number(input.size);
  if (!Number.isSafeInteger(size) || size < 10000000 || size > 300000000)
    throw new Error('O tamanho informado para a atualização é inválido.');

  return {
    version,
    notes: String(input.notes || '').slice(0, 5000),
    publishedAt: String(input.publishedAt || ''),
    assetName,
    assetUrl: assetUrl.toString(),
    sha256,
    size,
  };
}

module.exports = {
  UPDATE_REPOSITORY,
  UPDATE_MANIFEST_URL,
  parseVersion,
  compareVersions,
  isNewerVersion,
  validateManifest,
};
