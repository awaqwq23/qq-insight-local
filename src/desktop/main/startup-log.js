const {app, dialog} = require('electron');
const os = require('node:os');
const {createLog, errorKind} = require('./diagnostics');

const log = createLog();
log.record('main.start', {
  version: require('../../../package.json').version,
  os: os.release(), arch: process.arch, electron: process.versions.electron,
});
let failing = false;
function startupFailed(event, error) {
  if (failing) return;
  failing = true;
  log.record(event, {error: errorKind(error)});
  try {
    const hint = log.directory ? '日志目录：\n' + log.directory : '本次无法写入日志，请检查磁盘剩余空间与目录权限。';
    dialog.showErrorBox('QQ Insight 无法继续运行', hint);
  } finally {
    app.exit(1);
  }
}

process.on('uncaughtException', error => startupFailed('main.uncaught-exception', error));
process.on('unhandledRejection', error => log.record('main.unhandled-rejection', {error: errorKind(error)}));
app.on('quit', (_event, code) => log.record('main.quit', {code}));
module.exports = {log, startupFailed};
