import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanupAbandonedRuns } from './cleanup.mjs';

const runId = '1795709375319-0e122a31';
const project = `orbita-e2e-${runId}`;

function fixture(t, { owner = { pid: 43210, hostname: os.hostname() }, labels = {} } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orbita-cleanup-'));
  t.after(() => {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith('orbita-cleanup-'));
    fs.rmSync(root, { recursive: true, force: true });
  });
  const artifacts = path.join(root, 'artifacts', runId);
  const runtime = path.join(root, '.runtime', runId);
  fs.mkdirSync(artifacts, { recursive: true });
  fs.mkdirSync(runtime, { recursive: true });
  fs.writeFileSync(path.join(artifacts, 'run.json'), JSON.stringify({ runId, project, owner }));
  const calls = [];
  const container = {
    id: 'owned-container-id',
    labels: {
      'com.docker.compose.project': project,
      'com.docker.compose.project.working_dir': root,
      'com.docker.compose.project.config_files': path.join(root, 'compose.yml'),
      'com.docker.compose.project.environment_file': path.join(runtime, 'empty.env'),
      ...labels,
    },
  };
  const docker = async (args) => {
    calls.push(args);
    if (args[0] === 'ps') return container.id;
    if (args[0] === 'inspect') return JSON.stringify(container);
    if (args[0] === 'network' && args[1] === 'ls') return 'owned-network-id';
    if (args[0] === 'network' && args[1] === 'inspect')
      return JSON.stringify({
        id: 'owned-network-id',
        labels: { 'com.docker.compose.project': project },
        containers: {},
      });
    return '';
  };
  return { root, artifacts, runtime, calls, docker };
}

test('recovers only a verified run whose launcher is gone, preserving its test result', async (t) => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.artifacts, 'result.json'), '{"exitCode":1}');
  const result = await cleanupAbandonedRuns({ ...f, alive: () => false });
  assert.deepEqual(result.recovered, [project]);
  assert.ok(f.calls.some((args) => args.join(' ') === 'rm --force --volumes owned-container-id'));
  assert.ok(f.calls.some((args) => args.join(' ') === 'network rm owned-network-id'));
  assert.equal(fs.existsSync(f.runtime), false);
  assert.equal(fs.readFileSync(path.join(f.artifacts, 'result.json'), 'utf8'), '{"exitCode":1}');
  assert.deepEqual(
    JSON.parse(fs.readFileSync(path.join(f.artifacts, 'cleanup-recovery.json'), 'utf8'))
      .removedContainerIds,
    ['owned-container-id']
  );
});

test('does not touch an active test launcher or its runtime', async (t) => {
  const f = fixture(t);
  const result = await cleanupAbandonedRuns({ ...f, alive: () => true });
  assert.deepEqual(result.recovered, []);
  assert.equal(fs.existsSync(f.runtime), true);
  assert.ok(!f.calls.some((args) => args.includes('rm')));
});

test('ignores development projects', async (t) => {
  const f = fixture(t, { labels: { 'com.docker.compose.project': 'project-wdrozeniowy' } });
  const result = await cleanupAbandonedRuns({
    ...f,
    root: path.join(f.root, 'empty'),
    alive: () => false,
  });
  assert.deepEqual(result, { recovered: [], skipped: [] });
  assert.ok(!f.calls.some((args) => args.includes('rm')));
  assert.equal(fs.existsSync(f.runtime), true);
});

test('an empty daemon without recovery inputs needs no inspection or mutation', async (t) => {
  const f = fixture(t);
  const calls = [];
  const result = await cleanupAbandonedRuns({
    root: path.join(f.root, 'empty'),
    docker: async (args) => {
      calls.push(args);
      return '';
    },
  });
  assert.deepEqual(result, { recovered: [], skipped: [] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'ps');
});

test('recovers a retained runtime and network even if containers are already gone', async (t) => {
  const f = fixture(t);
  const docker = async (args) => (args[0] === 'ps' ? '' : f.docker(args));
  const result = await cleanupAbandonedRuns({ ...f, docker, alive: () => false });
  assert.deepEqual(result.recovered, [project]);
  assert.equal(fs.existsSync(f.runtime), false);
  assert.ok(!f.calls.some((args) => args[0] === 'rm'));
  assert.ok(f.calls.some((args) => args.join(' ') === 'network rm owned-network-id'));
});

test('removes only exact project image tags, leaving unrelated images alone', async (t) => {
  const f = fixture(t);
  const docker = async (args) => {
    if (args[0] === 'image' && args[1] === 'ls')
      return `${project}-backend:latest\n${project}-gateway:latest\nredis:7-alpine`;
    if (args[0] === 'ps' && args.some((arg) => arg.startsWith('ancestor='))) return '';
    return f.docker(args);
  };
  const result = await cleanupAbandonedRuns({ ...f, docker, alive: () => false });
  assert.deepEqual(result.recovered, [project]);
  assert.deepEqual(
    f.calls.filter((args) => args[0] === 'image' && args[1] === 'rm'),
    [
      ['image', 'rm', '--no-prune', `${project}-backend:latest`],
      ['image', 'rm', '--no-prune', `${project}-gateway:latest`],
    ]
  );
  assert.deepEqual(
    JSON.parse(fs.readFileSync(path.join(f.artifacts, 'cleanup-recovery.json'), 'utf8'))
      .removedImageTags,
    [`${project}-backend:latest`, `${project}-gateway:latest`]
  );
});

test('a project image still referenced by a container is preserved with its recovery inputs', async (t) => {
  const f = fixture(t);
  const docker = async (args) => {
    if (args[0] === 'image' && args[1] === 'ls') return `${project}-gateway:latest`;
    if (args[0] === 'ps' && args.some((arg) => arg.startsWith('ancestor=')))
      return 'another-container';
    return f.docker(args);
  };
  await assert.rejects(
    cleanupAbandonedRuns({ ...f, docker, alive: () => false }),
    /image still has containers/
  );
  assert.ok(!f.calls.some((args) => args[0] === 'image' && args[1] === 'rm'));
  assert.ok(fs.existsSync(f.runtime));
});

test('failed image deletion keeps the runtime for a later retry', async (t) => {
  const f = fixture(t);
  const docker = async (args) => {
    if (args[0] === 'image' && args[1] === 'ls') return `${project}-gateway:latest`;
    if (args[0] === 'ps' && args.some((arg) => arg.startsWith('ancestor='))) return '';
    if (args[0] === 'image' && args[1] === 'rm') throw new Error('Image removal failed');
    return f.docker(args);
  };
  await assert.rejects(
    cleanupAbandonedRuns({ ...f, docker, alive: () => false }),
    /Image removal failed/
  );
  assert.ok(fs.existsSync(f.runtime));
});

test('a missing run record never authorizes removal', async (t) => {
  const f = fixture(t);
  fs.unlinkSync(path.join(f.artifacts, 'run.json'));
  const result = await cleanupAbandonedRuns({ ...f, alive: () => false });
  assert.deepEqual(result.recovered, []);
  assert.ok(!f.calls.some((args) => args.includes('rm')));
});

for (const [name, options] of [
  ['legacy run without an owner', { owner: undefined }],
  ['foreign hostname', { owner: { pid: 43210, hostname: 'another-machine' } }],
  ['different repository', { labels: { 'com.docker.compose.project.working_dir': '/another' } }],
  [
    'different compose file',
    { labels: { 'com.docker.compose.project.config_files': '/other.yml' } },
  ],
  [
    'different runtime',
    { labels: { 'com.docker.compose.project.environment_file': '/other.env' } },
  ],
]) {
  test(`refuses automatic recovery of ${name}`, async (t) => {
    const f = fixture(t, options);
    if (name.startsWith('legacy')) {
      fs.writeFileSync(path.join(f.artifacts, 'run.json'), JSON.stringify({ runId, project }));
    }
    const result = await cleanupAbandonedRuns({ ...f, alive: () => false });
    assert.deepEqual(result.recovered, []);
    assert.equal(fs.existsSync(f.runtime), true);
    assert.ok(!f.calls.some((args) => args.includes('rm')));
  });
}

test('a failed Docker removal preserves recovery inputs and reports failure', async (t) => {
  const f = fixture(t);
  const docker = async (args) => {
    if (args[0] === 'rm') throw new Error('Docker unavailable');
    return f.docker(args);
  };
  await assert.rejects(
    cleanupAbandonedRuns({ ...f, docker, alive: () => false }),
    /Docker unavailable/
  );
  assert.equal(fs.existsSync(f.runtime), true);
  assert.equal(fs.existsSync(path.join(f.artifacts, 'cleanup-recovery.json')), false);
});

test('rejects a manifest trying to escape the owned runtime', async (t) => {
  const f = fixture(t);
  fs.writeFileSync(
    path.join(f.artifacts, 'run.json'),
    JSON.stringify({ runId: '../escape', project, owner: { pid: 43210, hostname: os.hostname() } })
  );
  const result = await cleanupAbandonedRuns({ ...f, alive: () => false });
  assert.deepEqual(result.recovered, []);
  assert.ok(!f.calls.some((args) => args.includes('rm')));
  assert.equal(fs.existsSync(f.runtime), true);
});

test('does not remove a project network still used by another container', async (t) => {
  const f = fixture(t);
  const docker = async (args) => {
    if (args[0] === 'network' && args[1] === 'inspect')
      return JSON.stringify({
        id: 'owned-network-id',
        labels: { 'com.docker.compose.project': project },
        containers: { 'unexpected-container': {} },
      });
    return f.docker(args);
  };
  await assert.rejects(
    cleanupAbandonedRuns({ ...f, docker, alive: () => false }),
    /network still has containers/
  );
  assert.ok(!f.calls.some((args) => args.join(' ') === 'network rm owned-network-id'));
  assert.equal(fs.existsSync(f.runtime), true);
});
