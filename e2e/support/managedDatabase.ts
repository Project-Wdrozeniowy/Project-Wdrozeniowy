import { spawnSync } from 'node:child_process';

/** SQL fixtures and independent oracles only on the launcher's disposable PostgreSQL. */
export function fixtureSql(sql: string) {
  const project = process.env.E2E_PROJECT ?? '';
  if (process.env.E2E_MANAGED_RUN !== '1' || !/^orbita-e2e-\d+-[a-f0-9]+$/.test(project)) {
    throw new Error('Not an owned E2E database');
  }
  const result = spawnSync(
    'docker',
    [
      'compose',
      '-f',
      'compose.yml',
      '-p',
      project,
      'exec',
      '-T',
      'postgres',
      'psql',
      '-U',
      'orbita_e2e',
      '-d',
      'orbita_e2e',
      '-At',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: sql, encoding: 'utf8', timeout: 10_000, windowsHide: true }
  );
  if (result.status !== 0) throw new Error(result.error?.message ?? result.stderr);
  return result.stdout.trim();
}
