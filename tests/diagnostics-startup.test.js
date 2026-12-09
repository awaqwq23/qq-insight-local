const {app, shell} = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'qq-diagnostics-startup-'));
const logDir = path.join(folder, 'QQ Insight', 'logs');

process.env.LOCALAPPDATA = folder;
process.env.QQ_INSIGHT_PYTHON = path.join(folder, 'unavailable-private-path.exe');
app.setPath('userData', folder);
app.setPath('documents', folder);
fs.writeFileSync(path.join(folder, 'settings.json'), '{"autoDiscover":false}');
shell.openPath = async target => { assert.equal(target, logDir); return ''; };
const deadline = setTimeout(() => { console.error('Missing-core check timed out'); app.exit(1); }, 20000);

app.on('browser-window-created', (_event, win) => {
  win.hide();
  win.webContents.once('did-finish-load', async () => {
    try {
      const result = await win.webContents.executeJavaScript(
        'window.qqInsight.openDiagnostics().then(result => { setTimeout(() => {throw Error("PRIVATE_MARKER")}, 0); return result; })');
      assert.equal(result.opened, true);
      const file = path.join(logDir, fs.readdirSync(logDir).find(name => name.endsWith('.log')));
      let lines;
      for (let i = 0; i < 100; i++) {
        lines = fs.readFileSync(file, 'utf8');
        if (lines.includes('renderer.script-error')) break;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      const events = lines.trim().split('\n').map(line => JSON.parse(line));
      assert.ok(events.some(row => row.event === 'core.spawn-failed' && row.error === 'ENOENT'));
      assert.ok(events.some(row => row.event === 'renderer.script-error'));
      assert.ok(events.some(row => row.event === 'renderer.loaded'));
      assert.ok(!lines.includes(folder) && !lines.includes('PRIVATE_MARKER') && !lines.includes('unavailable-private-path'));
      console.log('Missing core, renderer exception, diagnostics folder and redaction verified.');
      app.quit();
    } catch (error) {
      console.error(error);
      app.exit(1);
    } finally {
      clearTimeout(deadline);
    }
  });
});
require('../src/desktop/main/bootstrap');
