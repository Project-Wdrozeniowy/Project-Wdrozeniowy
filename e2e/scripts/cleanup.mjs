import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertOwnedRuntime } from './environment.mjs';

const e2e = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const containerFormat = '{"id":{{json .Id}},"labels":{{json .Config.Labels}}}';
const networkFormat =
  '{"id":{{json .Id}},"labels":{{json .Labels}},"containers":{{json .Containers}}}';

function dockerCommand(args) {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    timeout: 30_000,
  }).trim();
}

/** Unknown/denied process access is treated as alive. PID reuse can only defer cleanup. */
function processAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== 'ESRCH';
  }
}

const lines = (text) => text.trim().split(/\r?\n/).filter(Boolean);
const samePath = (a, b) => typeof a === 'string' && path.resolve(a) === path.resolve(b);

/**
 * Recover force-killed managed runs from this checkout only. Never infer ownership from a name
 * prefix alone, reuse a test database, kill a process, or prune Docker globally. Legacy records
 * without a local launcher owner require an operator to inspect their exact resources instead.
 */
export async function cleanupAbandonedRuns({
  root = e2e,
  docker = dockerCommand,
  alive = processAlive,
  hostname = os.hostname(),
} = {}) {
  const report = { recovered: [], skipped: [] };
  const ids = lines(
    await docker(['ps', '--all', '--quiet', '--filter', 'label=com.docker.compose.project'])
  );
  const containers = ids.length
    ? lines(await docker(['inspect', '--format', containerFormat, ...ids])).map((line) =>
        JSON.parse(line)
      )
    : [];
  const groups = Map.groupBy(
    containers,
    (container) => container.labels?.['com.docker.compose.project']
  );
  // A failed teardown may already have removed every container but left its network/runtime.
  const runtimeRoot = path.resolve(root, '.runtime');
  if (fs.existsSync(runtimeRoot)) {
    if (fs.lstatSync(runtimeRoot).isSymbolicLink()) {
      throw new Error(`Refusing cleanup through a runtime symlink: ${runtimeRoot}`);
    }
    for (const entry of fs.readdirSync(runtimeRoot, { withFileTypes: true })) {
      if (
        entry.isDirectory() &&
        /^\d{13}-[a-f0-9]{8}$/.test(entry.name) &&
        fs.existsSync(path.join(root, 'artifacts', entry.name, 'run.json'))
      ) {
        const project = `orbita-e2e-${entry.name}`;
        if (!groups.has(project)) groups.set(project, []);
      }
    }
  }
  for (const [project, members] of groups) {
    const match = /^orbita-e2e-(\d{13}-[a-f0-9]{8})$/.exec(project ?? '');
    if (!match) continue;
    const runId = match[1];
    const artifacts = path.join(root, 'artifacts', runId);
    let record;
    try {
      record = JSON.parse(fs.readFileSync(path.join(artifacts, 'run.json'), 'utf8'));
    } catch {
      report.skipped.push({ project, reason: 'No valid local run record' });
      continue;
    }
    const runtime = path.join(runtimeRoot, runId);
    const owner = record.owner;
    const owned =
      record.runId === runId &&
      record.project === project &&
      owner?.hostname === hostname &&
      Number.isSafeInteger(owner.pid) &&
      owner.pid > 1 &&
      members.every(
        ({ labels }) =>
          samePath(labels['com.docker.compose.project.working_dir'], root) &&
          samePath(
            labels['com.docker.compose.project.config_files'],
            path.join(root, 'compose.yml')
          ) &&
          samePath(
            labels['com.docker.compose.project.environment_file'],
            path.join(runtime, 'empty.env')
          )
      );
    if (!owned) {
      report.skipped.push({ project, reason: 'Ownership is not fully verified' });
      continue;
    }
    if (alive(owner.pid)) {
      report.skipped.push({ project, reason: 'Launcher is still alive' });
      continue;
    }
    assertOwnedRuntime(runtimeRoot, runtime);
    for (const directory of [runtimeRoot, runtime]) {
      if (fs.existsSync(directory) && fs.lstatSync(directory).isSymbolicLink()) {
        throw new Error(`Refusing cleanup through a runtime symlink: ${directory}`);
      }
    }
    const removedContainerIds = members.map((container) => container.id);
    if (removedContainerIds.length) {
      await docker(['rm', '--force', '--volumes', ...removedContainerIds]);
    }
    const networks = lines(
      await docker([
        'network',
        'ls',
        '--quiet',
        '--filter',
        `label=com.docker.compose.project=${project}`,
      ])
    );
    for (const networkId of networks) {
      const network = JSON.parse(
        await docker(['network', 'inspect', '--format', networkFormat, networkId])
      );
      if (network.labels?.['com.docker.compose.project'] !== project) {
        throw new Error(`Refusing network cleanup: ownership changed for ${project}`);
      }
      if (Object.keys(network.containers ?? {}).length !== 0) {
        throw new Error(`Refusing cleanup: network still has containers for ${project}`);
      }
      await docker(['network', 'rm', network.id]);
    }
    const expectedImages = new Set([`${project}-backend:latest`, `${project}-gateway:latest`]);
    const removedImageTags = [];
    const images = lines(
      await docker([
        'image',
        'ls',
        '--format',
        '{{.Repository}}:{{.Tag}}',
        '--filter',
        `label=com.docker.compose.project=${project}`,
      ])
    ).filter((tag) => expectedImages.has(tag));
    for (const tag of images) {
      const users = lines(await docker(['ps', '--all', '--quiet', '--filter', `ancestor=${tag}`]));
      if (users.length) throw new Error(`Refusing cleanup: image still has containers: ${tag}`);
      // No force and no parent pruning: other image tags and shared base images stay intact.
      await docker(['image', 'rm', '--no-prune', tag]);
      removedImageTags.push(tag);
    }
    fs.rmSync(runtime, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    fs.writeFileSync(
      path.join(artifacts, 'cleanup-recovery.json'),
      JSON.stringify(
        { recoveredAt: new Date().toISOString(), owner, removedContainerIds, removedImageTags },
        null,
        2
      )
    );
    report.recovered.push(project);
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await cleanupAbandonedRuns();
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(`[E2E cleanup] ${error.message}`);
    process.exitCode = 1;
  }
}
