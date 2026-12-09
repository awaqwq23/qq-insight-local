const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let DatabaseSync = null;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  // Optional built-in SQLite; JSON/TOML scanning still works without it.
}

function unquoteTomlString(raw) {
  const value = String(raw || '').trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    const inner = value.slice(1, -1);
    if (value.startsWith('"')) {
      return inner.replace(/\\(["\\ntr])/g, (_, ch) => ({ '"': '"', '\\': '\\', n: '\n', t: '\t', r: '\r' }[ch] || ch));
    }
    return inner;
  }
  return value;
}

function stripTomlComment(line) {
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inDouble) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inDouble = false;
    } else if (inSingle) {
      if (ch === "'") inSingle = false;
    } else if (ch === '"') {
      inDouble = true;
    } else if (ch === "'") {
      inSingle = true;
    } else if (ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

function splitSectionPath(header) {
  const parts = [];
  let cur = '';
  let quote = '';
  for (let i = 0; i < header.length; i += 1) {
    const ch = header[i];
    if (quote) {
      if (ch === quote) quote = '';
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '.') {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function parseSimpleToml(text) {
  const root = {};
  let current = root;
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = stripTomlComment(rawLine).trim();
    if (!line) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      const inner = line.replace(/^\[+|\]+$/g, '').trim();
      const segments = splitSectionPath(inner);
      let target = root;
      for (const seg of segments) {
        if (!target[seg] || typeof target[seg] !== 'object' || Array.isArray(target[seg])) {
          target[seg] = {};
        }
        target = target[seg];
      }
      current = target;
      continue;
    }
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = unquoteTomlString(line.slice(0, eq).trim());
    const rawVal = line.slice(eq + 1).trim();
    if (!key) continue;
    if (rawVal === 'true') current[key] = true;
    else if (rawVal === 'false') current[key] = false;
    else if (/^-?\d+(?:\.\d+)?$/.test(rawVal)) current[key] = Number(rawVal);
    else current[key] = unquoteTomlString(rawVal);
  }
  return root;
}

function normalizeHttpUrl(raw) {
  const text = String(raw || '').trim().replace(/\/+$/, '');
  if (!text) return '';
  try {
    const parsed = new URL(text);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function inferProviderFromUrl(baseUrl, hint = '') {
  if (hint === 'anthropic') return 'anthropic';
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    if (host === 'api.anthropic.com' || host.endsWith('.anthropic.com')) return 'anthropic';
    if (host === 'api.deepseek.com' || host.endsWith('.deepseek.com')) return 'deepseek';
    if (host === 'api.minimaxi.com' || host === 'api.minimax.chat' || host === 'api.minimax.io' || host === 'api.minimax.cn') return 'minimax';
    if (host === 'api.openai.com') return 'openai';
  } catch {
    // Fallback below.
  }
  return hint || 'openai-compatible';
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function readTomlSafe(filePath) {
  try {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return null;
    return parseSimpleToml(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function extractFromEnvObject(envObj, sourceLabel, fallbackName, candidates) {
  if (!envObj || typeof envObj !== 'object') return;
  const anthUrl = normalizeHttpUrl(envObj.ANTHROPIC_BASE_URL);
  const anthKey = String(envObj.ANTHROPIC_AUTH_TOKEN || envObj.ANTHROPIC_API_KEY || '').trim();
  const anthModel = String(
    envObj.ANTHROPIC_MODEL
    || envObj.ANTHROPIC_DEFAULT_SONNET_MODEL
    || envObj.ANTHROPIC_DEFAULT_OPUS_MODEL
    || envObj.ANTHROPIC_DEFAULT_HAIKU_MODEL
    || ''
  ).trim();
  if (anthUrl || anthKey) {
    const baseUrl = anthUrl || 'https://api.anthropic.com/v1';
    candidates.push({
      name: fallbackName || 'Claude',
      provider: 'anthropic',
      protocol: 'chat',
      baseUrl: baseUrl.endsWith('/v1') ? baseUrl : `${baseUrl}/v1`,
      model: anthModel,
      apiKey: anthKey,
      source: sourceLabel,
    });
  }

  const openaiUrl = normalizeHttpUrl(envObj.OPENAI_BASE_URL || envObj.OPENAI_API_BASE);
  const openaiKey = String(envObj.OPENAI_API_KEY || '').trim();
  const openaiModel = String(envObj.OPENAI_MODEL || '').trim();
  if (openaiUrl || openaiKey) {
    const baseUrl = openaiUrl || 'https://api.openai.com/v1';
    candidates.push({
      name: fallbackName || 'OpenAI',
      provider: inferProviderFromUrl(baseUrl),
      protocol: 'chat',
      baseUrl,
      model: openaiModel,
      apiKey: openaiKey,
      source: sourceLabel,
    });
  }
}

function extractFromCodexToml(parsed, authObj, sourceLabel, env, candidates) {
  if (!parsed || typeof parsed !== 'object') return;
  const topModel = String(parsed.model || '').trim();
  const topProvider = String(parsed.model_provider || '').trim();
  const authKey = String(authObj?.OPENAI_API_KEY || authObj?.api_key || '').trim();

  const providers = parsed.model_providers || parsed.providers;
  if (providers && typeof providers === 'object') {
    for (const [key, cfg] of Object.entries(providers)) {
      if (!cfg || typeof cfg !== 'object') continue;
      const baseUrl = normalizeHttpUrl(cfg.base_url || cfg.baseUrl || cfg.url);
      if (!baseUrl) continue;
      const envKeyName = String(cfg.env_key || '').trim();
      const apiKey = String(
        cfg.api_key
        || cfg.apiKey
        || (envKeyName ? env?.[envKeyName] : '')
        || (key === topProvider || !topProvider ? authKey : '')
        || ''
      ).trim();
      const wire = String(cfg.wire_api || cfg.protocol || '').toLowerCase();
      const protocol = wire === 'responses' ? 'responses' : 'chat';
      const model = String(cfg.model || (key === topProvider ? topModel : '') || topModel || '').trim();
      candidates.push({
        name: `${sourceLabel} · ${cfg.name || key}`,
        provider: inferProviderFromUrl(baseUrl),
        protocol,
        baseUrl,
        model,
        apiKey,
        source: sourceLabel,
      });
    }
  } else {
    const baseUrl = normalizeHttpUrl(parsed.base_url || parsed.baseUrl);
    if (baseUrl || authKey) {
      const url = baseUrl || 'https://api.openai.com/v1';
      candidates.push({
        name: sourceLabel,
        provider: inferProviderFromUrl(url),
        protocol: String(parsed.wire_api || '').toLowerCase() === 'responses' ? 'responses' : 'chat',
        baseUrl: url,
        model: topModel,
        apiKey: String(parsed.api_key || parsed.apiKey || authKey || '').trim(),
        source: sourceLabel,
      });
    }
  }

  if (parsed.shell_environment_policy?.set) {
    extractFromEnvObject(parsed.shell_environment_policy.set, sourceLabel, `${sourceLabel} (env)`, candidates);
  }
}

function scanCcSwitchDb(dbPath, env, candidates) {
  if (!DatabaseSync || !fs.existsSync(dbPath)) return;
  let db = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    const rows = db.prepare('SELECT id, app_type, name, settings_config FROM providers').all();
    for (const row of rows) {
      let cfg;
      try {
        cfg = JSON.parse(String(row.settings_config || '{}'));
      } catch {
        continue;
      }
      const label = `CC Switch · ${row.name || row.id || row.app_type || 'Provider'}`;
      if (cfg.env && typeof cfg.env === 'object') {
        extractFromEnvObject(cfg.env, 'cc-switch', label, candidates);
      }
      if (typeof cfg.config === 'string' && cfg.config.trim()) {
        const tomlParsed = parseSimpleToml(cfg.config);
        extractFromCodexToml(tomlParsed, cfg.auth || null, label, env, candidates);
      } else if (cfg.baseUrl || cfg.base_url || cfg.apiKey || cfg.api_key) {
        const baseUrl = normalizeHttpUrl(cfg.baseUrl || cfg.base_url);
        if (baseUrl) {
          candidates.push({
            name: label,
            provider: inferProviderFromUrl(baseUrl, row.app_type === 'claude' ? 'anthropic' : ''),
            protocol: String(cfg.protocol || cfg.wire_api || '').toLowerCase() === 'responses' ? 'responses' : 'chat',
            baseUrl,
            model: String(cfg.model || '').trim(),
            apiKey: String(cfg.apiKey || cfg.api_key || cfg.auth?.OPENAI_API_KEY || '').trim(),
            source: 'cc-switch',
          });
        }
      }
    }
  } catch {
    // Ignore locked or incompatible SQLite files gracefully.
  } finally {
    try { db?.close(); } catch {}
  }
}

function scanGenericConfigDir(dirPath, sourceLabel, env, candidates) {
  if (!dirPath || !fs.existsSync(dirPath)) return;
  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    const full = path.join(dirPath, entry.name);
    if (ext === '.toml') {
      const parsed = readTomlSafe(full);
      extractFromCodexToml(parsed, null, sourceLabel, env, candidates);
    } else if (ext === '.json' && /setting|config|provider/i.test(entry.name)) {
      const parsed = readJsonSafe(full);
      if (!parsed || typeof parsed !== 'object') continue;
      if (parsed.env) extractFromEnvObject(parsed.env, sourceLabel, sourceLabel, candidates);
      if (parsed.model_providers || parsed.providers) {
        extractFromCodexToml(parsed, parsed.auth || null, sourceLabel, env, candidates);
      } else if (parsed.base_url || parsed.baseUrl) {
        const baseUrl = normalizeHttpUrl(parsed.base_url || parsed.baseUrl);
        if (baseUrl) {
          candidates.push({
            name: `${sourceLabel} · ${path.basename(entry.name, '.json')}`,
            provider: inferProviderFromUrl(baseUrl),
            protocol: String(parsed.wire_api || parsed.protocol || '').toLowerCase() === 'responses' ? 'responses' : 'chat',
            baseUrl,
            model: String(parsed.model || '').trim(),
            apiKey: String(parsed.api_key || parsed.apiKey || parsed.token || '').trim(),
            source: sourceLabel,
          });
        }
      }
    }
  }
}

function scanLocalAIConfigs({
  homeDir = os.homedir(),
  appDataDir = process.env.APPDATA || '',
  localAppDataDir = process.env.LOCALAPPDATA || '',
  env = process.env,
} = {}) {
  const candidates = [];

  // 1. ~/.codex/config.toml + auth.json + magpie-settings.json
  const codexDir = path.join(homeDir, '.codex');
  if (fs.existsSync(codexDir)) {
    const codexToml = readTomlSafe(path.join(codexDir, 'config.toml'));
    const codexAuth = readJsonSafe(path.join(codexDir, 'auth.json'));
    extractFromCodexToml(codexToml, codexAuth, 'Codex', env, candidates);
    const magpieSettings = readJsonSafe(path.join(codexDir, 'magpie-settings.json'));
    if (magpieSettings) {
      if (magpieSettings.env) extractFromEnvObject(magpieSettings.env, 'Magpie', 'Magpie', candidates);
      if (magpieSettings.model_providers || magpieSettings.providers) {
        extractFromCodexToml(magpieSettings, magpieSettings.auth || null, 'Magpie', env, candidates);
      }
    }
  }

  // 2. ~/.claude/settings.json + config.json
  const claudeDir = path.join(homeDir, '.claude');
  if (fs.existsSync(claudeDir)) {
    for (const file of ['settings.json', 'config.json']) {
      const data = readJsonSafe(path.join(claudeDir, file));
      if (data?.env) extractFromEnvObject(data.env, 'Claude', 'Claude (.claude)', candidates);
    }
  }

  // 3. CC Switch (~/.cc-switch/cc-switch.db + *.toml/*.json + %APPDATA%/cc-switch)
  for (const dir of [path.join(homeDir, '.cc-switch'), appDataDir && path.join(appDataDir, 'cc-switch')].filter(Boolean)) {
    scanCcSwitchDb(path.join(dir, 'cc-switch.db'), env, candidates);
    scanGenericConfigDir(dir, 'CC Switch', env, candidates);
  }

  // 4. Magpie (~/.magpie, %APPDATA%/magpie, %LOCALAPPDATA%/magpie)
  for (const dir of [
    path.join(homeDir, '.magpie'),
    appDataDir && path.join(appDataDir, 'magpie'),
    localAppDataDir && path.join(localAppDataDir, 'magpie'),
  ].filter(Boolean)) {
    scanGenericConfigDir(dir, 'Magpie', env, candidates);
  }

  // Deduplicate by (provider, baseUrl, model), preferring entries that have an API key.
  const dedup = new Map();
  for (const item of candidates) {
    if (!item.baseUrl) continue;
    const key = `${item.provider}|${item.baseUrl.toLowerCase()}|${item.model.toLowerCase()}`;
    const prev = dedup.get(key);
    if (!prev || (!prev.apiKey && item.apiKey)) {
      dedup.set(key, item);
    }
  }
  return [...dedup.values()];
}

function importLocalAIConfigs({ store, ...scanOptions } = {}) {
  if (!store) throw new Error('SettingsStore is required.');
  const discovered = scanLocalAIConfigs(scanOptions);
  let importedCount = 0;
  let updatedCount = 0;
  const importedSummary = [];

  for (const item of discovered) {
    const existing = (store.data.modelProfiles || []).find(
      (p) => p.baseUrl?.replace(/\/+$/, '').toLowerCase() === item.baseUrl.toLowerCase()
        && p.provider === item.provider
        && (p.model || '').toLowerCase() === (item.model || '').toLowerCase()
    );
    const profilePayload = {
      id: existing?.id || `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: existing?.name || item.name.slice(0, 60),
      provider: item.provider,
      protocol: item.protocol || 'chat',
      baseUrl: item.baseUrl,
      model: item.model,
      ...(item.apiKey ? { apiKey: item.apiKey } : {}),
    };
    store.save({ modelProfile: profilePayload });
    if (existing) updatedCount += 1;
    else importedCount += 1;
    importedSummary.push({
      id: profilePayload.id,
      name: profilePayload.name,
      provider: profilePayload.provider,
      protocol: profilePayload.protocol,
      baseUrl: profilePayload.baseUrl,
      model: profilePayload.model,
      source: item.source,
      hasApiKey: Boolean(item.apiKey || existing?.apiKeyEncrypted || existing?.apiKey),
    });
  }

  return {
    totalFound: discovered.length,
    importedCount,
    updatedCount,
    items: importedSummary,
    settings: store.publicValue(),
  };
}

module.exports = {
  importLocalAIConfigs,
  parseSimpleToml,
  scanLocalAIConfigs,
};
