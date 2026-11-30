// The Python host's yt-dlp side, against a stand-in yt-dlp on PATH that answers the way
// the real one does (`-J` information, errors on stderr, downloads that end later).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const python = ['python3', 'python'].find(command => spawnSync(command, ['--version']).status === 0);
const skip = (!python || process.platform === 'win32') && 'needs python, and a shell script on PATH';

const STAND_IN = String.raw`#!/usr/bin/env python3
import json, sys, time
args = sys.argv[1:]
url = args[-1]
if args == ['--version']:
    print('2020.01.01'); sys.exit(0)
fmt = lambda id, protocol='https', v='avc1', a='mp4a', height=None, tbr=None: {
    'format_id': id, 'url': f'https://cdn.test/{id}', 'protocol': protocol, 'vcodec': v, 'acodec': a, 'height': height, 'tbr': tbr}
formats = [fmt('storyboard', 'mhtml', 'none', 'none'), fmt('video1080', v='avc1', a='none', height=1080),
           fmt('audio', v='none', a='mp4a', tbr=128), fmt('both360', height=360), fmt('both720hls', 'm3u8_native', height=720)]
if '-J' in args:
    if 'slow' in url: time.sleep(2)
    if 'bot' in url:
        print("ERROR: [youtube] abc: Sign in to confirm you’re not a bot", file=sys.stderr); sys.exit(1)
    if 'youtube' in url:
        print('WARNING: [youtube] No supported JavaScript runtime could be found', file=sys.stderr)
    if 'apart' in url: formats = [f for f in formats if f['format_id'] in ('video1080', 'audio')]
    info = {'title': 'A clip — with a dash', 'formats': formats}
    if 'sized' in url:
        info.update(ext='mp4', height=1080, requested_formats=[{'height': 1080, 'filesize': 80000000}, {'filesize_approx': 4000000.4}])
    if 'no-size' in url: info.update(ext='webm', requested_formats=[{'height': 720, 'filesize': 80000000}, {}])
    if 'playlist' in url: info = {'_type': 'playlist', 'entries': [None, info]}
    print(json.dumps(info)); sys.exit(0)
# A download: --print after_move:filepath says where it went, once it has.
time.sleep(1.5)
if 'fails-later' in url:
    print('ERROR: unable to download video data: HTTP Error 403: Forbidden', file=sys.stderr); sys.exit(1)
print('/home/me/Downloads/A clip [abc].mp4'); sys.exit(0)
`;

async function startHost() {
  const bin = await mkdtemp(join(tmpdir(), 'yt-dlp-stand-in-'));
  await writeFile(join(bin, 'yt-dlp'), STAND_IN);
  await chmod(join(bin, 'yt-dlp'), 0o755);
  const host = spawn(python, ['-u', 'python/host.py'], {
    env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, YT_DLP_START_WAIT: '1', DETECTORS_DIR: bin },
  });
  const messages = [];
  const listeners = [];
  let buffer = Buffer.alloc(0);
  host.stdout.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 4 && buffer.length >= 4 + buffer.readUInt32LE(0)) {
      const length = buffer.readUInt32LE(0);
      messages.push(JSON.parse(buffer.subarray(4, 4 + length).toString('utf8')));
      buffer = buffer.subarray(4 + length);
      listeners.splice(0).forEach(listener => listener());
    }
  });
  let nextId = 0;
  const until = found => new Promise(resolve => {
    const check = () => { const message = messages.find(found); if (message) resolve(message); else listeners.push(check); };
    check();
  });
  return {
    messages,
    /** Sends a request; resolves with its reply (not its progress lines). */
    ask(request) {
      const id = nextId++;
      const data = Buffer.from(JSON.stringify({ id, ...request }));
      const header = Buffer.alloc(4);
      header.writeUInt32LE(data.length);
      host.stdin.write(Buffer.concat([header, data]));
      return { id, reply: until(message => message.id === id && !('progress' in message)) };
    },
    progress: id => messages.filter(message => message.id === id && 'progress' in message).map(message => message.progress),
    until,
    close: () => host.stdin.end(),
  };
}

test('yt-dlp information: the file with picture and sound, a plain one ahead of a stream playlist', { skip }, async () => {
  const host = await startHost();
  try {
    const { id, reply } = host.ask({ ytdlp: { url: 'https://site.test/clip' } });
    assert.deepEqual(await reply, { id, urls: ['https://cdn.test/both360'], withSound: true, title: 'A clip — with a dash' });
    assert.ok(host.progress(id).includes('yt-dlp 2020.01.01'), 'the version is said');
    assert.ok(!host.progress(id).some(line => line.startsWith('Hint')), 'a run that works gets no hints');
  } finally { host.close(); }
});

test('yt-dlp information: YouTube also gets the sound alone; a warning still gets its hint', { skip }, async () => {
  const host = await startHost();
  try {
    const { id, reply } = host.ask({ ytdlp: { url: 'https://www.youtube.com/watch?v=abcdefghijk' } });
    assert.deepEqual((await reply).urls, ['https://cdn.test/both360', 'https://cdn.test/audio']);
    assert.ok(host.progress(id).some(line => line.startsWith('Hint: YouTube needs a JavaScript runtime')));
  } finally { host.close(); }
});

test('yt-dlp information: picture and sound apart, when there is no file with both; a playlist gives its first video', { skip }, async () => {
  const host = await startHost();
  try {
    const apart = await host.ask({ ytdlp: { url: 'https://site.test/apart' } }).reply;
    assert.deepEqual(apart.urls, ['https://cdn.test/video1080', 'https://cdn.test/audio']);
    assert.equal(apart.withSound, undefined);
    assert.deepEqual((await host.ask({ ytdlp: { url: 'https://site.test/playlist' } }).reply).urls, ['https://cdn.test/both360']);
  } finally { host.close(); }
});

test('yt-dlp information: what a download would save, its size the formats it takes together', { skip }, async () => {
  const host = await startHost();
  try {
    assert.deepEqual((await host.ask({ ytdlp: { url: 'https://site.test/sized' } }).reply).download, { size: 84000000, quality: '1080p', ext: 'mp4' });
    assert.deepEqual((await host.ask({ ytdlp: { url: 'https://site.test/no-size' } }).reply).download, { quality: '720p', ext: 'webm' },
      'no size when a format\'s is unknown');
  } finally { host.close(); }
});

test('a failure says what would fix it', { skip }, async () => {
  const host = await startHost();
  try {
    const { id, reply } = host.ask({ ytdlp: { url: 'https://www.youtube.com/watch?v=bot' } });
    assert.match((await reply).error, /not a bot/);
    assert.ok(host.progress(id).some(line => line.startsWith('Hint: the site wants a signed-in browser')));
    assert.ok(host.progress(id).some(line => /^Hint: this yt-dlp is \d+ days old/.test(line)), 'an old yt-dlp is pointed out when it fails');
  } finally { host.close(); }
});

test('a slow yt-dlp run holds up neither a detector scan nor another run', { skip }, async () => {
  const host = await startHost();
  try {
    const slow = host.ask({ ytdlp: { url: 'https://site.test/slow' } });
    const scan = host.ask({ page: { url: 'https://site.test/', html: '' } });
    const quick = host.ask({ ytdlp: { url: 'https://site.test/clip' } });
    await Promise.all([slow.reply, scan.reply, quick.reply]);
    const answered = host.messages.filter(message => !('progress' in message)).map(message => message.id);
    assert.ok(answered.indexOf(scan.id) < answered.indexOf(slow.id), 'the scan is answered first');
    assert.ok(answered.indexOf(quick.id) < answered.indexOf(slow.id), 'so is the quick run');
  } finally { host.close(); }
});

test('a download says where it saved the file once it ends, or why it stopped', { skip }, async () => {
  const host = await startHost();
  try {
    const done = host.ask({ ytdlpDownload: { url: 'https://site.test/clip' } });
    assert.equal((await done.reply).started, true);
    const last = await host.until(message => message.id === done.id && message.final);
    assert.equal(last.progress, 'Done: saved /home/me/Downloads/A clip [abc].mp4');

    const stopped = host.ask({ ytdlpDownload: { url: 'https://site.test/fails-later' } });
    assert.equal((await stopped.reply).started, true);
    const end = await host.until(message => message.id === stopped.id && message.final);
    assert.match(end.progress, /^Failed: the download stopped: .*403/);
    assert.ok(host.progress(stopped.id).some(line => line.startsWith('Hint: yt-dlp may be out of date')));
  } finally { host.close(); }
});
