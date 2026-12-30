import { spawn } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';

const mode = process.argv[2];
if (mode !== 'build' && mode !== 'dev') throw new Error('Expected the build or dev argument.');

const backendUrl = new URL(process.env.AMPLIFY_BACKEND_URL ?? '');
const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
const local = ['localhost', '127.0.0.1', '[::1]'].includes(backendUrl.hostname);

if (
  backendUrl.username || backendUrl.password || backendUrl.pathname !== '/' ||
  backendUrl.search || backendUrl.hash || !publishableKey || /\s/.test(publishableKey) ||
  (mode === 'dev' && (!local || publishableKey !== 'hpk_v1.local')) ||
  (mode === 'build' && (local || backendUrl.protocol !== 'https:' || publishableKey === 'hpk_v1.local'))
) {
  throw new Error('Expected the Gen 3 backend origin and its publishable key for this build mode.');
}

const flow = new URL('../', import.meta.url);
const configPath = new URL(
  mode === 'build' ? 'dist/productivity/browser/amplify-config.json' : 'public/amplify-config.json',
  flow,
);
const config = JSON.stringify({ backendUrl: backendUrl.origin, publishableKey });

if (mode === 'build') {
  await writeFile(configPath, config);
} else {
  await runPackage(new URL('../../packages/shared/', import.meta.url), ['run', 'build']);
  await writeFile(configPath, config);
  try {
    await runPackage(flow, ['start', '--host', 'localhost', '--port', process.env.PORT ?? '4200']);
  } finally {
    await rm(configPath, { force: true });
  }
}

async function runPackage(cwd, args) {
  const child = spawn('pnpm', args, { cwd, stdio: 'inherit' });
  const interrupt = () => child.kill('SIGINT');
  const terminate = () => child.kill('SIGTERM');
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', terminate);
  try {
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', resolve);
    });
    if (code !== 0 && code !== null) throw new Error(`pnpm ${args[0]} exited with status ${code}.`);
  } finally {
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', terminate);
  }
}
