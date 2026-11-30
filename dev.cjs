// Watch-rebuild every bundle; `npm run dev` runs this after a one-shot build.
// Each target is a separate Vite process because content scripts must be
// self-contained (see vite.config.ts).
const { spawn } = require('child_process');

for (const target of ['', 'gallery', 'background', 'panel']) {
  spawn('npx', ['vite', 'build', '--watch', '--emptyOutDir', 'false'], {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, BUILD_TARGET: target },
  });
}
