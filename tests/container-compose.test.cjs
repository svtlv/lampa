// Run with: node --test tests/container-compose.test.cjs
// Requires the Docker Compose CLI, but never contacts a daemon or starts services.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {test} = require('node:test');

const root = path.join(__dirname, '..');
const baseCompose = fs.readFileSync(path.join(root, 'devops/docker-compose.yaml'), 'utf8');
const localCompose = fs.readFileSync(path.join(root, 'devops/docker-compose.override.yaml'), 'utf8');
const serverCompose = fs.readFileSync(path.join(root, 'devops/docker-compose.server.yaml'), 'utf8');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/deploy-docker.yaml'), 'utf8');
const example = fs.readFileSync(path.join(root, 'devops/.env.example'), 'utf8');
const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
const serverExample = example +
  '\nCOMPOSE_FILE=docker-compose.yaml:docker-compose.server.yaml\nLAMPA_IMAGE_BASE=ghcr.io/fixture/lampa\n';
const pin = 'ghcr.io/yourok/torrserver:MatriX.150';
const jackettPin = 'lscr.io/linuxserver/jackett:v0.24.3030-ls30';
const flaresolverrPin = 'ghcr.io/flaresolverr/flaresolverr:v3.5.2';
// Ignore real account/deploy inputs and implicit Compose overrides in the test environment.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^(LAMPA_|COMPOSE_|DOCKER_DEFAULT_PLATFORM$)/.test(key)));

function fixture(t, content = serverCompose, dotenv = serverExample) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lampa-compose-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const devops = path.join(dir, 'devops');
  fs.mkdirSync(devops);
  fs.writeFileSync(path.join(devops, 'docker-compose.yaml'), baseCompose);
  fs.writeFileSync(path.join(devops, 'docker-compose.override.yaml'), localCompose);
  fs.writeFileSync(path.join(devops, 'docker-compose.server.yaml'), content);
  fs.writeFileSync(path.join(devops, '.env'), dotenv);
  return dir;
}

function render(dir) {
  return spawnSync('docker', ['compose', '--project-name', 'lampa-fixture',
    'config', '--format', 'json'],
  {cwd: path.join(dir, 'devops'), env, encoding: 'utf8', timeout: 15000});
}

function config(dir) {
  const result = render(dir);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function workflowScript(name) {
  const step = workflow.split('      - name: ' + name + '\n')[1];
  assert.ok(step, 'workflow step must exist: ' + name);
  const script = step.split('        run: |\n')[1]?.match(/^(?:          .*\n|\n)+/)?.[0];
  assert.ok(script, 'workflow step must have a shell script: ' + name);
  return script.replace(/^          /gm, '');
}

test('the local default builds web and API and runs only their PostgreSQL dependency', t => {
  const dir = fixture(t, serverCompose, example);
  const model = config(dir);
  assert.deepEqual(Object.keys(model.services).sort(), ['lampa-api', 'lampa-db', 'lampa-web']);
  assert.deepEqual(Object.keys(model.networks), ['default']);
  for (const service of Object.values(model.services)) assert.equal(service.container_name, undefined);
  const web = model.services['lampa-web'];
  const api = model.services['lampa-api'];
  assert.equal(web.image, 'lampa-web:dev');
  assert.equal(web.build.context, fs.realpathSync(dir));
  assert.deepEqual(web.build.args, {domain: 'localhost:8092', prefix: 'http://'});
  assert.equal(web.ports[0].published, '8092');
  assert.equal(api.image, 'lampa-api:dev');
  assert.equal(api.build.context, path.join(fs.realpathSync(dir), 'backend'));
  assert.equal(api.depends_on['lampa-db'].condition, 'service_healthy');
  const {container_name, ...serverDatabase} = config(fixture(t)).services['lampa-db'];
  assert.equal(container_name, 'svtlvtv_lampa_db');
  assert.deepEqual(model.services['lampa-db'], serverDatabase);
});

test('Apache keeps its own scheme unless the gateway forwards exactly https', () => {
  // public sign-in builds the origin from the browser Host
  assert.match(dockerfile, /^\s*'ProxyPreserveHost On' \\$/m);
  // the second line must follow the first, or the request scheme overwrites the forwarded one
  const lines = dockerfile.match(/^\s*'RequestHeader .*' \\$/gm).map(line => line.trim().slice(1, -3));
  assert.deepEqual(lines, [
    'RequestHeader set X-Lampa-Proto "expr=%{REQUEST_SCHEME}"',
    'RequestHeader set X-Lampa-Proto https "expr=%{HTTP:X-Forwarded-Proto} =~ /^https$/"'
  ]);
});

test('PostgreSQL publishes port 5434 on host interfaces for Hermes', t => {
  const database = config(fixture(t)).services['lampa-db'];
  assert.equal(database.ports.length, 1);
  assert.ok(!database.ports[0].host_ip || database.ports[0].host_ip === '0.0.0.0');
  assert.equal(database.ports[0].published, '5434');
  assert.equal(database.ports[0].target, 5432);
  assert.equal(database.ports[0].protocol, 'tcp');
});

test('TorrServer retains its image, runtime, data, public TCP port and both network aliases', t => {
  const model = config(fixture(t));
  const server = model.services.torrserver;
  assert.equal(server.image, pin);
  assert.equal(server.container_name, 'torrserver');
  assert.equal(server.user, '0:0');
  assert.equal(server.restart, 'unless-stopped');
  assert.deepEqual(server.environment, {
    TS_CONF_PATH: '/opt/ts/config', TS_LOG_PATH: '/opt/ts/log',
    TS_TORR_DIR: '/opt/ts/torrents', TS_PORT: '8090', TS_DONTKILL: '1',
    TS_HTTPAUTH: '1', GODEBUG: 'madvdontneed=1'
  });
  // Use the vendor entrypoint unchanged; TS_HTTPAUTH is its only auth switch.
  // No command-line flags, injected credentials, migration or settings rewrite.
  for (const key of ['command', 'entrypoint', 'depends_on', 'cpus', 'pids_limit', 'deploy', 'configs', 'secrets']) {
    assert.ok(server[key] == null, key);
  }
  // CacheSize is per torrent; the container cap bounds the whole process without swap.
  assert.equal(String(server.mem_limit), String(4 * 1024 ** 3));
  assert.equal(String(server.memswap_limit), String(4 * 1024 ** 3));
  assert.equal(server.volumes.length, 2);
  assert.deepEqual(server.volumes.map(({type, source, target, read_only}) =>
    ({type, source, target, read_only: !!read_only})), [
    {type: 'bind', source: '/home/deploy/svtlvtv/torrserver/config', target: '/opt/ts/config', read_only: false},
    {type: 'bind', source: '/home/deploy/svtlvtv/torrserver/cache', target: '/opt/ts/torrents', read_only: false}
  ]);
  assert.equal(server.ports.length, 1);
  assert.equal(server.ports[0].published, '8090');
  assert.equal(server.ports[0].target, 8090);
  assert.equal(server.ports[0].protocol, 'tcp');
  assert.ok(!server.ports[0].host_ip || server.ports[0].host_ip === '0.0.0.0');
  assert.deepEqual(server.networks, {
    default: {aliases: ['torrserver']}, monitoring_external: {aliases: ['torrserver']}
  });
  assert.equal(model.networks.monitoring_external.name, 'svtlv_monitoring_external');
  assert.equal(model.networks.monitoring_external.external, true);
  assert.equal(model.services['lampa-web'].ports[0].published, '8092');
  assert.deepEqual(Object.keys(model.volumes), ['lampa_db_data']);
});

test('the server Compose file holds no TorrServer password or accs.db content', () => {
  // the account file lives only on the server; comments may name it, settings must not
  const settings = serverCompose.replace(/^\s*#.*$/gm, '');
  assert.doesNotMatch(settings, /password|accs\.db/i);
  // accs.db is a {"user":"password"} object, which must not appear even in a comment
  assert.doesNotMatch(serverCompose, /\{\s*"[^"\n]*"\s*:\s*"[^"\n]*"/);
});

test('TorrServer liveness uses only the bounded credential-free version endpoint', t => {
  const health = config(fixture(t)).services.torrserver.healthcheck;
  assert.deepEqual(health.test,
    ['CMD', 'wget', '-q', '-T', '3', '-O', '/dev/null', 'http://127.0.0.1:8090/echo']);
  assert.equal(health.interval, '30s');
  assert.equal(health.timeout, '5s');
  assert.equal(health.start_period, '30s');
  assert.equal(health.retries, 5);
});

test('Jackett preserves its pinned image, s6 identity, no-update environment and complete config bind', t => {
  const model = config(fixture(t));
  const server = model.services.jackett;
  assert.equal(server.image, jackettPin);
  assert.equal(server.container_name, 'jackett');
  assert.equal(server.restart, 'unless-stopped');
  assert.deepEqual(server.environment, {
    PUID: '1000', PGID: '1000', TZ: 'Asia/Jerusalem',
    XDG_DATA_HOME: '/config', XDG_CONFIG_HOME: '/config', TMPDIR: '/run/jackett-temp'
  });
  // Leave /init and the vendor launcher intact, including --NoUpdates by default.
  for (const key of ['user', 'command', 'entrypoint', 'depends_on', 'mem_limit', 'memswap_limit', 'cpus', 'pids_limit', 'deploy']) {
    assert.ok(server[key] == null, key);
  }
  assert.deepEqual(server.volumes.map(({type, source, target, read_only}) =>
    ({type, source, target, read_only: !!read_only})), [
    {type: 'bind', source: '/home/deploy/svtlvtv/jackett/config', target: '/config', read_only: false}
  ]);
  assert.deepEqual(Object.keys(model.services).sort(),
    ['flaresolverr', 'jackett', 'lampa-api', 'lampa-db', 'lampa-web', 'torrserver']);
});

test('Jackett keeps its public TCP endpoint and Torznab DNS alias on both networks', t => {
  const model = config(fixture(t));
  const server = model.services.jackett;
  assert.equal(server.ports.length, 1);
  assert.equal(server.ports[0].published, '9117');
  assert.equal(server.ports[0].target, 9117);
  assert.equal(server.ports[0].protocol, 'tcp');
  assert.ok(!server.ports[0].host_ip || server.ports[0].host_ip === '0.0.0.0');
  assert.deepEqual(server.networks, {
    default: {aliases: ['jackett']}, monitoring_external: {aliases: ['jackett']}
  });
  for (const network of Object.keys(server.networks)) {
    assert.ok(model.services.torrserver.networks[network]);
  }
});

test('Jackett readiness uses a bounded anonymous health request without searching indexers', t => {
  const health = config(fixture(t)).services.jackett.healthcheck;
  assert.deepEqual(health.test, ['CMD', 'curl', '-fsS', '--max-time', '3',
    '--output', '/dev/null', 'http://127.0.0.1:9117/health']);
  assert.equal(health.interval, '30s');
  assert.equal(health.timeout, '5s');
  assert.equal(health.start_period, '30s');
  assert.equal(health.retries, 5);
});

test('FlareSolverr keeps its Jackett alias and joins the monitoring network without a host port', t => {
  const model = config(fixture(t));
  const server = model.services.flaresolverr;
  assert.equal(server.image, flaresolverrPin);
  assert.equal(server.container_name, 'flaresolverr');
  assert.equal(server.restart, 'unless-stopped');
  assert.deepEqual(server.environment, {
    LOG_LEVEL: 'info', LOG_HTML: 'false', CAPTCHA_SOLVER: 'none', TZ: 'Asia/Jerusalem'
  });
  // Jackett and Monitoring use the same DNS name on their respective Docker networks.
  assert.ok(server.ports == null, 'ports');
  assert.deepEqual(server.networks, {
    default: {aliases: ['flaresolverr']}, monitoring_external: {aliases: ['flaresolverr']}
  });
  assert.equal(model.networks.monitoring_external.name, 'svtlv_monitoring_external');
  assert.equal(model.networks.monitoring_external.external, true);
  assert.deepEqual(server.tmpfs, ['/tmp:size=256M,mode=1777']);
  assert.deepEqual(server.healthcheck.test, ['CMD', 'curl', '-fsS', '--max-time', '3',
    '--output', '/dev/null', 'http://127.0.0.1:8191/health']);
});

test('Compose rejects an invalid Jackett port mapping', t => {
  const result = render(fixture(t, serverCompose.replace('9117:9117/tcp', 'invalid:9117/tcp')));
  assert.ifError(result.error);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /port/i);
});

for (const environment of ['Test', 'Production', '']) {
  test('Compose preserves the API environment and vendor service: ' + (environment || 'default'), t => {
    const dotenv = serverExample.replace(/^LAMPA_ENVIRONMENT=.*$/m, environment ? 'LAMPA_ENVIRONMENT=' + environment : '');
    const model = config(fixture(t, serverCompose, dotenv));
    assert.equal(model.services['lampa-api'].environment.LAMPA_ENVIRONMENT, environment || 'Test');
    assert.equal(model.services.torrserver.image, pin);
    assert.equal(model.services.jackett.image, jackettPin);
    assert.equal(model.services.flaresolverr.image, flaresolverrPin);
  });
}

for (const key of ['LAMPA_DB_PASSWORD', 'LAMPA_API_DATA_KEY', 'LAMPA_KEYCLOAK_CLIENT_SECRET']) {
  for (const empty of [false, true]) {
    test('Compose rejects ' + (empty ? 'empty ' : 'missing ') + key, t => {
      for (const envFile of [example, serverExample]) {
        const dotenv = envFile.replace(new RegExp('^' + key + '=.*$', 'm'), empty ? key + '=' : '');
        const result = render(fixture(t, serverCompose, dotenv));
        assert.ifError(result.error);
        assert.notEqual(result.status, 0);
        assert.ok(result.stderr.includes(key), result.stderr);
      }
    });
  }
}

test('Compose rejects an invalid TorrServer port mapping', t => {
  const result = render(fixture(t, serverCompose.replace('8090:8090/tcp', 'invalid:8090/tcp')));
  assert.ifError(result.error);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /port/i);
});

test('the server file uses the published application images from the workflow environment', t => {
  const dir = fixture(t);
  const prepared = spawnSync('bash', ['-eu', '-c', workflowScript('Prepare deployment env')], {
    cwd: dir, env: {...env, REGISTRY: 'ghcr.io', IMAGE_PREFIX: 'fixture/lampa', ENVIRONMENT: 'Production',
      LAMPA_DB_PASSWORD: 'fixture-db', LAMPA_API_DATA_KEY: Buffer.alloc(32).toString('base64'),
      LAMPA_KEYCLOAK_CLIENT_SECRET: 'fixture-secret'},
    encoding: 'utf8', timeout: 15000
  });
  assert.ifError(prepared.error);
  assert.equal(prepared.status, 0, prepared.stderr);
  fs.renameSync(path.join(dir, 'deploy.env'), path.join(dir, 'devops/.env'));
  const {services} = config(dir);
  assert.deepEqual(Object.keys(services).sort(),
    ['flaresolverr', 'jackett', 'lampa-api', 'lampa-db', 'lampa-web', 'torrserver']);
  assert.equal(services['lampa-api'].environment.LAMPA_ENVIRONMENT, 'Production');
  for (const service of ['web', 'api']) {
    assert.equal(services['lampa-' + service].build, undefined);
    assert.equal(services['lampa-' + service].image, 'ghcr.io/fixture/lampa-' + service + ':latest');
  }
  const copy = workflowScript('Copy deployment files to server');
  assert.match(copy, /scp devops\/docker-compose\.yaml \\\n\s+"\$SSH_TARGET:\$\{DEPLOY_DIR\}\/docker-compose\.yaml\.next"/);
  assert.match(copy, /scp devops\/docker-compose\.server\.yaml \\\n\s+"\$SSH_TARGET:\$\{DEPLOY_DIR\}\/docker-compose\.server\.yaml\.next"/);
});

test('deployment validation accepts safe fixtures and rejects malformed secret inputs', () => {
  const script = workflowScript('Validate required configuration');
  const valid = {DEPLOY_DIR: '/home/deploy/svtlvtv', GHCR_PAT: 'fixture',
    LAMPA_DB_PASSWORD: 'a'.repeat(64), LAMPA_API_DATA_KEY: Buffer.alloc(32).toString('base64'),
    LAMPA_KEYCLOAK_CLIENT_SECRET: 'fixture-client-secret', SSH_PRIVATE_KEY: 'fixture',
    SSH_USER: 'fixture', TAILSCALE_AUTHKEY: 'fixture'};
  for (const [key, value] of [[null, null], ['LAMPA_DB_PASSWORD', 'not-hex'],
    ['LAMPA_API_DATA_KEY', 'invalid'], ['LAMPA_KEYCLOAK_CLIENT_SECRET', 'invalid$secret']]) {
    const result = spawnSync('bash', ['-eu', '-c', script], {
      env: {...env, ...valid, ...(key ? {[key]: value} : {})}, encoding: 'utf8', timeout: 15000
    });
    assert.ifError(result.error);
    if (!key) assert.equal(result.status, 0, result.stderr);
    else {
      assert.notEqual(result.status, 0);
      assert.ok(result.stderr.includes(key), result.stderr);
    }
  }
});
