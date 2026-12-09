const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const sessionName = /^session-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-\d+\.log$/;
const errorCodes = new Set(['ENOENT', 'EACCES', 'EPERM', 'ENOSPC', 'ENOMEM', 'EPIPE', 'EBUSY',
  'EMFILE', 'ENOTDIR', 'MODULE_NOT_FOUND', 'ERR_MODULE_NOT_FOUND', 'ERR_STREAM_DESTROYED',
  'CORE_TIMEOUT', 'CORE_START_FAILED', 'CORE_STOPPED']);
const errorTypes = new Set(['Error', 'SyntaxError', 'RangeError', 'TypeError', 'ReferenceError']);

function errorKind(error) {
  if (errorCodes.has(error?.code)) return error.code;
  return errorTypes.has(error?.name) ? error.name : 'unknown';
}

function createLog(roots = [process.env.LOCALAPPDATA, os.tmpdir()]) {
  const name = 'session-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid + '.log';
  const maxBytes = 512 * 1024;
  let directory;
  let file;
  let size = 0;
  for (const root of roots.filter(Boolean)) {
    const candidate = path.join(root, 'QQ Insight', 'logs');
    try {
      fs.mkdirSync(candidate, {recursive: true});
      const dest = path.join(candidate, name);
      fs.writeFileSync(dest, '', {flag: 'wx', mode: 0o600});
      directory = candidate;
      file = dest;
      break;
    } catch { /* Try the next writable location. */ }
  }
  if (directory) {
    try {
      const entries = fs.readdirSync(directory).filter(n => sessionName.test(n)).sort().reverse();
      for (const expired of entries.slice(10)) {
        for (const suffix of ['', '.previous']) fs.rmSync(path.join(directory, expired + suffix), {force: true});
      }
    } catch { /* A locked old log must not prevent startup. */ }
  }

  // Callers supply literal event names and explicitly classified values only.
  function record(event, fields = {}) {
    if (!file) return;
    try {
      const line = JSON.stringify({time: new Date().toISOString(), event, ...fields}) + '\n';
      const bytes = Buffer.byteLength(line);
      if (size + bytes > maxBytes) {
        fs.renameSync(file, file + '.previous');
        size = 0;
      }
      fs.appendFileSync(file, line, {mode: 0o600});
      size += bytes;
    } catch { /* Logging cannot interrupt application work. */ }
  }
  return {directory, record};
}

const coreEvent = /^QQ_INSIGHT_CORE_DIAG_V1 (starting|service_import|service_init|ready|stopped|import_failed|startup_failed|permission_denied|disk_full|sqlite_error|file_missing|dependency_missing|unexpected_error|invalid_json|request_failed|internal_error)$/;
function recordCoreLine(log, line) {
  const match = coreEvent.exec(line);
  if (match) log.record('core.' + match[1]);
  else log.record('core.unclassified-stderr');
}

module.exports = {createLog, errorKind, recordCoreLine};
