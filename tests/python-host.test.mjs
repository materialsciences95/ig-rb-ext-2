import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, writeFile, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const python = ['python3', 'python'].find(command => spawnSync(command, ['--version']).status === 0);

// Talks to python/host.py exactly like the browser: 4-byte length + JSON.
async function startHost(detectorsDir) {
  const host = spawn(python, ['-u', 'python/host.py'], { env: { ...process.env, DETECTORS_DIR: detectorsDir } });
  let buffer = Buffer.alloc(0);
  const waiting = [];
  host.stdout.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 4 && buffer.length >= 4 + buffer.readUInt32LE(0)) {
      const length = buffer.readUInt32LE(0);
      waiting.shift()(JSON.parse(buffer.subarray(4, 4 + length).toString('utf8')));
      buffer = buffer.subarray(4 + length);
    }
  });
  let id = 0;
  return {
    scan: page => new Promise(resolve => {
      waiting.push(resolve);
      const data = Buffer.from(JSON.stringify({ id: id++, page }));
      const header = Buffer.alloc(4);
      header.writeUInt32LE(data.length);
      host.stdin.write(Buffer.concat([header, data]));
    }),
    close: () => host.stdin.end(),
  };
}

test('python host runs detectors, filters by MATCHES, captures print, and survives errors', { skip: !python && 'python not installed' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'detectors-'));
  await writeFile(join(dir, 'finds.py'), `
def detect(page):
    print('checked', page.title)
    return ['https://cdn.test/a.jpg', {'url': 'https://cdn.test/stream', 'video': True, 'thumbnail': 'https://cdn.test/t.jpg'}]
`);
  await writeFile(join(dir, 'only_other_site.py'), `MATCHES = [r'other\\.test']\ndef detect(page): return ['https://cdn.test/never.jpg']\n`);
  await writeFile(join(dir, 'broken.py'), `def detect(page): raise RuntimeError('boom')\n`);
  await writeFile(join(dir, 'bad_result.py'), `def detect(page): return ['not a url']\n`);
  await writeFile(join(dir, '_disabled.py'), `def detect(page): return ['https://cdn.test/disabled.jpg']\n`);
  const host = await startHost(dir);
  try {
    const reply = await host.scan({ url: 'https://site.test/page', title: 'Page', html: '<html></html>' });
    assert.deepEqual(reply.media, [
      { url: 'https://cdn.test/a.jpg' },
      { url: 'https://cdn.test/stream', thumbnail: 'https://cdn.test/t.jpg', video: true },
    ]);
    assert.ok(reply.logs.includes('finds: checked Page'));
    assert.ok(reply.logs.some(line => line.startsWith('broken: error') && line.includes('boom')));
    assert.ok(reply.logs.some(line => line.startsWith('bad_result: error') && line.includes('not an http(s) media URL')));

    // Edited detectors reload on the next scan without restarting the host.
    const path = join(dir, 'finds.py');
    await writeFile(path, `def detect(page): return ['https://cdn.test/edited.jpg']\n`);
    const later = new Date(Date.now() + 5000);
    await utimes(path, later, later);
    const edited = await host.scan({ url: 'https://site.test/page' });
    assert.deepEqual(edited.media, [{ url: 'https://cdn.test/edited.jpg' }]);
  } finally {
    host.close();
  }
});

test('bundled open_graph example finds meta-tag media', { skip: !python && 'python not installed' }, async () => {
  const host = await startHost('python/detectors');
  try {
    const html = `<meta property="og:image" content="https://cdn.test/cover.jpg">
      <meta property="og:video:secure_url" content="https://cdn.test/clip.mp4?a=1&amp;b=2">`;
    const reply = await host.scan({ url: 'https://site.test/', html });
    assert.deepEqual(reply.media, [
      { url: 'https://cdn.test/cover.jpg', video: false },
      { url: 'https://cdn.test/clip.mp4?a=1&b=2', video: true },
    ]);
  } finally {
    host.close();
  }
});
