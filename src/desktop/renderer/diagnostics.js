// Listen in the main world so promise rejections are visible with context isolation.
window.addEventListener('error', event => {
  window.qqInsight?.reportDiagnostic(event.target === window ? 'script-error' : 'resource-error');
}, true);
window.addEventListener('unhandledrejection', () => {
  window.qqInsight?.reportDiagnostic('unhandled-rejection');
});
