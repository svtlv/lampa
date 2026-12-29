// Run with: node --test tests/operations-docs.test.cjs
// Keep current operating guidance usable after retiring one-off records and guides.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {spawnSync} = require('node:child_process');
const {test} = require('node:test');
const root = path.join(__dirname, '..');
const maintained = ['README.md', 'backend/README.md', 'AGENTS.md', 'CLAUDE.md',
  'docs/designs/settings-sync-backend-design.md',
  'docs/plans/completed/20261108-parallel-playback-and-container-migration.md'];

test('completed migration documents, validation guide and retired backlog are absent', () => {
  for (const file of ['docs/container-migration-inventory.md',
    'docs/container-migration-runbook.md', 'docs/parallel-playback-validation.md',
    'docs/backlog/parallel-playback-resource-peaks-and-configuration.md']) {
    assert.equal(fs.existsSync(path.join(root, file)), false, file);
  }
});

test('maintained operating guidance has no broken local document links', () => {
  for (const file of maintained) {
    const content = fs.readFileSync(path.join(root, file), 'utf8');
    for (const [, link] of content.matchAll(/\]\(([^)]+)\)/g)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(link)) continue;
      const target = decodeURIComponent(link.split('#')[0]);
      if (!target) continue;
      assert.ok(fs.existsSync(path.resolve(root, path.dirname(file), target)), `${file}: ${link}`);
    }
  }
});

test('the TorrServer password check accepts only logins that Lampa can send', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const check = readme.match(/python3 -c '([^']*json\.load[^']*)' "\$TS_NEW"/)[1];
  const bundle = fs.readFileSync(path.join(root, 'app.min.js'), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(bundle.match(/  var Base64 = \{[\s\S]*?\n  \};/)[0], context);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lampa-accs-'));
  const file = path.join(directory, 'accs.db');
  const accepted = users => {
    fs.writeFileSync(file, JSON.stringify(users));
    const result = spawnSync('python3', ['-I', '-c', check, file]);
    assert.ok(result.status === 0 || result.status === 1, String(result.stderr || result.error));
    return result.status === 0;
  };
  const sendsUtf8 = login => context.Base64.encode(login) === Buffer.from(login).toString('base64');
  try {
    for (const [user, password] of [['user', 'pa:ss word'], ['\u00e9', '\u043f\u0430\u0440\u043e\u043b\u044c'], ['user', '\u20ac\uffff']]) {
      assert.equal(accepted({[user]: password}), true, user + ':' + password);
      assert.equal(sendsUtf8(user + ':' + password), true, user + ':' + password);
    }
    // The bundle encodes each half of a surrogate pair separately.
    for (const users of [{user: 'pass\u{1f511}'}, {'\u{1f511}': 'pass'}, {user: '\u{10000}'}]) {
      const [user, password] = Object.entries(users)[0];
      assert.equal(sendsUtf8(user + ':' + password), false);
      assert.equal(accepted(users), false, user + ':' + password);
    }
    for (const users of [{}, {'': 'pass'}, {user: ''}, {'a:b': 'pass'}, {' user': 'pass'}, {user: 'pass '}]) {
      assert.equal(accepted(users), false, JSON.stringify(users));
    }
    // The input editor uses trim(), which removes U+FEFF. Python strip() keeps it.
    for (const value of ['\ufeffvalue', 'value\ufeff']) {
      assert.notEqual(value.trim(), value);
      assert.equal(accepted({[value]: 'pass'}), false, 'user ' + JSON.stringify(value));
      assert.equal(accepted({user: value}), false, 'password ' + JSON.stringify(value));
    }
  } finally {
    fs.rmSync(directory, {recursive: true, force: true});
  }
});

test('the TorrServer password setup keeps accs.db when an input does not end', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const setup = readme.match(/```bash\n(TS_DIR=[\s\S]*?)```/)[1];
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lampa-accs-'));
  const file = path.join(directory, 'accs.db');
  const script = setup.replace(/^TS_DIR=.*$/m, 'TS_DIR="$1"');
  const run = (input, env) => spawnSync('bash', ['-c', script, 'bash', directory], {input, env, encoding: 'utf8'});
  try {
    fs.writeFileSync(file, 'old');
    for (const input of ['', 'use', 'user\n', 'user\npart']) {
      const result = run(input);
      assert.match(result.stdout, /^FAILED$/m, JSON.stringify(input) + result.stderr);
      assert.doesNotMatch(result.stdout, /OK/, JSON.stringify(input));
      assert.equal(fs.readFileSync(file, 'utf8'), 'old', JSON.stringify(input));
      assert.deepEqual(fs.readdirSync(directory), ['accs.db'], JSON.stringify(input));
    }
    const result = run('user\npass\n');
    assert.match(result.stdout, /^OK$/m, result.stderr);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {user: 'pass'});

    // A TS_NEW from the shell must survive an attempt that made no temporary file.
    const unrelated = path.join(directory, 'unrelated');
    fs.writeFileSync(unrelated, 'keep');
    assert.match(run('', {...process.env, TS_NEW: unrelated}).stdout, /^FAILED$/m);
    assert.equal(fs.readFileSync(unrelated, 'utf8'), 'keep');
    fs.rmSync(unrelated);

    fs.rmSync(file);
    fs.mkdirSync(file);
    const blocked = run('user\npass\n');
    assert.match(blocked.stdout, /^FAILED$/m, blocked.stderr);
    assert.doesNotMatch(blocked.stdout, /OK/);
    assert.deepEqual(fs.readdirSync(directory), ['accs.db']);
    assert.deepEqual(fs.readdirSync(file), []);
  } finally {
    fs.rmSync(directory, {recursive: true, force: true});
  }
});

test('README owns storage operations and a short collector usage example', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.match(readme, /^### Operations$/m);
  for (const file of ['torrserver/config', 'torrserver/cache', 'jackett/config']) {
    assert.ok(readme.includes('/home/deploy/svtlvtv/' + file), file);
  }
  assert.ok(readme.includes('TS_DONTKILL=1'));
  assert.ok(readme.includes('full settings object'));
  assert.ok(readme.includes('bash devops/measure-playback.sh'));
  assert.ok(readme.includes('--duration') && readme.includes('--interval'));
});
