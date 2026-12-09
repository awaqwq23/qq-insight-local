const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const { importLocalAIConfigs, parseSimpleToml, scanLocalAIConfigs } = require('../src/desktop/main/local-config-import');

const parsed = parseSimpleToml(`
model = "gpt-6.2-sol"
model_provider = "magpie"
[model_providers.magpie]
base_url = "https://magpie.example.test/v1" # inline comment
wire_api = "responses"
api_key = "synthetic-magpie-key"
`);
assert.equal(parsed.model, 'gpt-6.2-sol');
assert.equal(parsed.model_providers.magpie.base_url, 'https://magpie.example.test/v1');
assert.equal(parsed.model_providers.magpie.wire_api, 'responses');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qq-insight-local-cfg-'));
try {
  // 1. .codex/config.toml + auth.json
  const codexDir = path.join(root, '.codex');
  fs.mkdirSync(codexDir, { recursive: true });
  fs.writeFileSync(path.join(codexDir, 'config.toml'), `
model = "gpt-5.6-sol"
model_provider = "magpie"
[model_providers.magpie]
base_url = "https://magpie.example.test/v1"
wire_api = "responses"
`, 'utf8');
  fs.writeFileSync(path.join(codexDir, 'auth.json'), JSON.stringify({ OPENAI_API_KEY: 'synthetic-codex-key' }), 'utf8');

  // 2. .claude/settings.json
  const claudeDir = path.join(root, '.claude');
  fs.mkdirSync(claudeDir, { recursive: true });
  fs.writeFileSync(path.join(claudeDir, 'settings.json'), JSON.stringify({
    env: {
      ANTHROPIC_BASE_URL: 'https://claude-relay.example.test',
      ANTHROPIC_AUTH_TOKEN: 'synthetic-claude-token',
      ANTHROPIC_DEFAULT_SONNET_MODEL: 'claude-sonnet-4-5',
    },
  }), 'utf8');

  // 3. .cc-switch/cc-switch.db
  const ccDir = path.join(root, '.cc-switch');
  fs.mkdirSync(ccDir, { recursive: true });
  const db = new DatabaseSync(path.join(ccDir, 'cc-switch.db'));
  db.exec('CREATE TABLE providers (id TEXT, app_type TEXT, name TEXT, settings_config TEXT)');
  db.prepare('INSERT INTO providers VALUES (?, ?, ?, ?)').run(
    'p1',
    'codex',
    'DeepSeek Relay',
    JSON.stringify({
      auth: { OPENAI_API_KEY: 'synthetic-ds-key' },
      config: 'model = "deepseek-chat"\n[model_providers.ds]\nbase_url = "https://api.deepseek.com/v1"\nwire_api = "chat"\n',
    }),
  );
  db.close();

  // 4. .magpie/providers.toml
  const magpieDir = path.join(root, '.magpie');
  fs.mkdirSync(magpieDir, { recursive: true });
  fs.writeFileSync(path.join(magpieDir, 'providers.toml'), `
[providers.custom]
base_url = "https://custom-magpie.example.test/v1"
model = "kimi-k2.5"
api_key = "synthetic-kimi-key"
`, 'utf8');

  const scanned = scanLocalAIConfigs({ homeDir: root, appDataDir: '', localAppDataDir: '', env: {} });
  assert.equal(scanned.length, 4, 'finds .codex, .claude, cc-switch.db, and .magpie');
  assert.ok(scanned.some((x) => x.baseUrl === 'https://magpie.example.test/v1' && x.protocol === 'responses' && x.apiKey === 'synthetic-codex-key'));
  assert.ok(scanned.some((x) => x.provider === 'anthropic' && x.baseUrl === 'https://claude-relay.example.test/v1' && x.model === 'claude-sonnet-4-5'));
  assert.ok(scanned.some((x) => x.provider === 'deepseek' && x.model === 'deepseek-chat' && x.apiKey === 'synthetic-ds-key'));
  assert.ok(scanned.some((x) => x.baseUrl === 'https://custom-magpie.example.test/v1' && x.model === 'kimi-k2.5'));

  // Import into a mock SettingsStore and verify secrets are never returned in summary.
  const savedProfiles = [];
  const mockStore = {
    data: { modelProfiles: savedProfiles },
    save({ modelProfile }) {
      const idx = savedProfiles.findIndex((p) => p.id === modelProfile.id);
      if (idx >= 0) savedProfiles[idx] = { ...savedProfiles[idx], ...modelProfile };
      else savedProfiles.push({ ...modelProfile });
    },
    publicValue() {
      return { modelProfiles: savedProfiles.map(({ apiKey, ...rest }) => ({ ...rest, hasApiKey: Boolean(apiKey) })) };
    },
  };
  const first = importLocalAIConfigs({ store: mockStore, homeDir: root, appDataDir: '', localAppDataDir: '', env: {} });
  assert.equal(first.importedCount, 4);
  assert.equal(first.updatedCount, 0);
  assert.ok(!JSON.stringify(first).includes('synthetic-codex-key'), 'plaintext API keys must never be returned');

  const second = importLocalAIConfigs({ store: mockStore, homeDir: root, appDataDir: '', localAppDataDir: '', env: {} });
  assert.equal(second.importedCount, 0);
  assert.equal(second.updatedCount, 4);
  console.log('Local AI config importer passed: .codex TOML/auth, .claude JSON, CC Switch SQLite, Magpie TOML, deduplication, and secret redaction.');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
