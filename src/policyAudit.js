// Ported 1:1 from bin/stacktora.js:cmdAudit (CLI) / stacktora/audit-action's
// runPolicyAudit — same checks, same order, same messages — so the CLI, the
// GitHub Action, and this extension can never quietly disagree about what
// "compliant" means. Each result additionally carries a `path` (an array of
// JSON property/array keys) so the caller can map a violation back to a
// location in the actual document for inline diagnostics.

function runPolicyAudit({ manifest, company }) {
  const stack = manifest.stack || {};
  const policy = company.policy || {};
  const results = [];
  const push = (ok, label, detail, path) => results.push({ ok, label, detail: detail || null, path });

  if (Array.isArray(policy.allowedRuntimes) && policy.allowedRuntimes.length) {
    const ok = policy.allowedRuntimes.indexOf(stack.runtime) !== -1;
    push(ok, 'Runtime: ' + stack.runtime, ok ? null : 'not in allowed list — ' + policy.allowedRuntimes.join(', '), ['stack', 'runtime']);
  }

  if (policy.requiredTools && typeof policy.requiredTools === 'object') {
    Object.keys(policy.requiredTools).forEach(key => {
      const want = policy.requiredTools[key];
      const have = (stack.tools || {})[key];
      const ok = have === want;
      push(ok, 'tools.' + key + ': ' + (have || '(unset)'), ok ? null : 'company policy requires "' + want + '"', ['stack', 'tools', key]);
    });
  }

  if (Array.isArray(policy.bannedDatastores) && policy.bannedDatastores.length) {
    const found = (stack.datastores || []).filter(d => policy.bannedDatastores.indexOf(d) !== -1);
    const ok = found.length === 0;
    push(ok, 'Banned datastores', ok ? null : found.join(', ') + ' not allowed by company policy', ['stack', 'datastores']);
  }

  if (Array.isArray(policy.allowedDatastores) && policy.allowedDatastores.length) {
    const found = (stack.datastores || []).filter(d => policy.allowedDatastores.indexOf(d) === -1);
    const ok = found.length === 0;
    push(ok, 'Datastores within allowed list', ok ? null : found.join(', ') + ' not on the allowed list — ' + policy.allowedDatastores.join(', '), ['stack', 'datastores']);
  }

  if (Array.isArray(policy.bannedServices) && policy.bannedServices.length) {
    const found = (stack.services || []).filter(s => policy.bannedServices.indexOf(s) !== -1);
    const ok = found.length === 0;
    push(ok, 'Banned services', ok ? null : found.join(', ') + ' not allowed by company policy', ['stack', 'services']);
  }

  if (Array.isArray(policy.allowedServices) && policy.allowedServices.length) {
    const found = (stack.services || []).filter(s => policy.allowedServices.indexOf(s) === -1);
    const ok = found.length === 0;
    push(ok, 'Services within allowed list', ok ? null : found.join(', ') + ' not on the allowed list — ' + policy.allowedServices.join(', '), ['stack', 'services']);
  }

  if (policy.requireEnvSource) {
    const vars = ((stack.config || {}).env || []);
    const missing = vars.filter(v => !v || !v.source || !String(v.source).trim()).map(v => (v && v.key) || '(unnamed)');
    const ok = vars.length === 0 || missing.length === 0;
    push(ok, 'Env vars have a source note', ok ? null : missing.join(', ') + ' missing a source — company policy requires one on every variable', ['stack', 'config', 'env']);
  }

  if (Array.isArray(policy.requiredOutputs) && policy.requiredOutputs.length) {
    const outputs = (stack.config || {}).outputs || {};
    const missing = policy.requiredOutputs.filter(key => !outputs[key]);
    const ok = missing.length === 0;
    push(ok, 'Required outputs enabled', ok ? null : missing.join(', ') + ' must be enabled — company policy requires them', ['stack', 'config', 'outputs']);
  }

  if (policy.requireHealthGate) {
    const ok = !!(stack.config || {}).healthGate;
    push(ok, 'Health gate required', ok ? null : 'company policy requires config.healthGate to be true', ['stack', 'config', 'healthGate']);
  }

  return results;
}

module.exports = { runPolicyAudit };
