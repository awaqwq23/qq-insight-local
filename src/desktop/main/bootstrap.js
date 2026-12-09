const {startupFailed} = require('./startup-log');
try {
  require('./main');
} catch (error) {
  startupFailed('main.module-load-failed', error);
}
