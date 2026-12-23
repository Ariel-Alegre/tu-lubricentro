const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
(async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'tulubricentro-main-test-'));
  const env = { ...process.env, DESKTOP_TEST_DATA: folder }; delete env.ELECTRON_RUN_AS_NODE;
  try {
    for (const phase of ['first', 'resume']) {
      const child = spawn(require('electron'), [path.join(__dirname, 'main-smoke.cjs'), phase], { env, stdio: 'inherit', windowsHide: true });
      let code;
      try { [code] = await once(child, 'exit', { signal: AbortSignal.timeout(90000) }); }
      catch (error) { const stopped = once(child, 'exit'); child.kill(); await stopped; throw error; }
      if (code !== 0) throw new Error(`Falló el arranque real (${phase})`);
    }
  } finally {
    if (path.dirname(folder) === os.tmpdir() && path.basename(folder).startsWith('tulubricentro-main-test-')) await fs.rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
