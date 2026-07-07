const vscode = require('vscode');
const path = require('path');
const fs = require('fs');
const jsonc = require('jsonc-parser');
const { runPolicyAudit } = require('./policyAudit');

const diagnostics = vscode.languages.createDiagnosticCollection('stacktora');
let statusBarItem;
const debounceTimers = new Map();

function isStacktoraManifest(document) {
  return path.basename(document.fileName) === 'stacktora.json';
}

function findCompanyManifest(stacktoraJsonPath) {
  const cfgName = vscode.workspace.getConfiguration('stacktora').get('companyManifest', 'company.stacktora.json');
  const dir = path.dirname(stacktoraJsonPath);

  // 1. Same folder as stacktora.json
  const sameDir = path.join(dir, cfgName);
  if (fs.existsSync(sameDir)) return sameDir;

  // 2. Each workspace folder root (covers the common case of a monorepo
  //    subfolder recipe with a company policy file at the repo root)
  const folders = vscode.workspace.workspaceFolders || [];
  for (const folder of folders) {
    const atRoot = path.join(folder.uri.fsPath, cfgName);
    if (fs.existsSync(atRoot)) return atRoot;
  }

  return null;
}

function safeReadJSON(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const errors = [];
    const value = jsonc.parse(raw, errors, { allowTrailingComma: true });
    if (errors.length) return { value: null, error: 'malformed JSON' };
    return { value, error: null };
  } catch (e) {
    return { value: null, error: e.message };
  }
}

function rangeForPath(document, tree, jsonPath) {
  const node = jsonc.findNodeAtLocation(tree, jsonPath);
  if (!node) return new vscode.Range(0, 0, 0, 1);
  const start = document.positionAt(node.offset);
  const end = document.positionAt(node.offset + node.length);
  return new vscode.Range(start, end);
}

function clearFor(document) {
  diagnostics.delete(document.uri);
  if (statusBarItem && vscode.window.activeTextEditor && vscode.window.activeTextEditor.document === document) {
    statusBarItem.hide();
  }
}

function runAudit(document) {
  if (!document || !isStacktoraManifest(document)) return;

  const companyPath = findCompanyManifest(document.fileName);
  if (!companyPath) {
    // Matches CLI/Action behavior exactly: no company.stacktora.json means
    // nothing to check, not an error.
    clearFor(document);
    return;
  }

  const manifestText = document.getText();
  const manifestErrors = [];
  const manifestTree = jsonc.parseTree(manifestText);
  const manifest = jsonc.parse(manifestText, manifestErrors, { allowTrailingComma: true });
  if (manifestErrors.length || !manifestTree) {
    // Invalid JSON — let VS Code's own JSON language features surface the
    // syntax error; we just stay quiet rather than piling on.
    clearFor(document);
    return;
  }

  const { value: company, error: companyError } = safeReadJSON(companyPath);
  if (companyError || !company) {
    const diag = new vscode.Diagnostic(
      new vscode.Range(0, 0, 0, 1),
      'company.stacktora.json exists but could not be read: ' + companyError,
      vscode.DiagnosticSeverity.Warning
    );
    diagnostics.set(document.uri, [diag]);
    return;
  }

  const results = runPolicyAudit({ manifest, company });
  const fails = results.filter(r => !r.ok);

  const diags = fails.map(r => {
    const range = rangeForPath(document, manifestTree, r.path);
    const message = r.label + (r.detail ? ' — ' + r.detail : '') + ' (company.stacktora.json)';
    const d = new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Warning);
    d.source = 'stacktora';
    return d;
  });

  diagnostics.set(document.uri, diags);

  if (statusBarItem && vscode.window.activeTextEditor && vscode.window.activeTextEditor.document === document) {
    if (fails.length === 0) {
      statusBarItem.text = '$(check) Stacktora: compliant';
      statusBarItem.tooltip = 'stacktora.json passes every check in ' + path.basename(companyPath);
    } else {
      statusBarItem.text = '$(warning) Stacktora: ' + fails.length + ' violation' + (fails.length > 1 ? 's' : '');
      statusBarItem.tooltip = fails.map(f => '✗ ' + f.label + (f.detail ? ' — ' + f.detail : '')).join('\n');
    }
    statusBarItem.show();
  }
}

function scheduleAudit(document, delayMs) {
  if (!isStacktoraManifest(document)) return;
  const key = document.uri.toString();
  clearTimeout(debounceTimers.get(key));
  debounceTimers.set(key, setTimeout(() => runAudit(document), delayMs));
}

function activate(context) {
  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = 'stacktora.runAudit';
  context.subscriptions.push(statusBarItem, diagnostics);

  context.subscriptions.push(
    vscode.commands.registerCommand('stacktora.runAudit', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor) runAudit(editor.document);
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(doc => scheduleAudit(doc, 0)),
    vscode.workspace.onDidSaveTextDocument(doc => scheduleAudit(doc, 0)),
    vscode.workspace.onDidChangeTextDocument(e => scheduleAudit(e.document, 400)),
    vscode.window.onDidChangeActiveTextEditor(editor => {
      if (editor && isStacktoraManifest(editor.document)) {
        runAudit(editor.document);
      } else if (statusBarItem) {
        statusBarItem.hide();
      }
    })
  );

  // Audit any stacktora.json files already open when the extension activates.
  vscode.workspace.textDocuments.forEach(doc => scheduleAudit(doc, 0));
}

function deactivate() {
  debounceTimers.forEach(t => clearTimeout(t));
  diagnostics.dispose();
}

module.exports = { activate, deactivate };
