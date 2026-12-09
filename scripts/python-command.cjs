const path = require('node:path');

const override = process.env.QQ_INSIGHT_PYTHON;
const python = override && /[\\/]/.test(override)
  ? path.resolve(__dirname, '..', override)
  : override || (process.platform === 'win32' ? 'py' : 'python3');
const pythonArgs = process.platform === 'win32' && /^py(?:\.exe)?$/i.test(path.basename(python))
  ? ['-3.14'] : [];

module.exports = {python, pythonArgs};
