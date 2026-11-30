// A player's page for tests of Save slides: a video of three seconds, one colour each (red, green, blue),
// recorded in the page and played the way YouTube plays (a MediaSource), so it can be moved through.
// `window.ready` once it shows a picture (at 1s, paused, at 0.6 of its volume); `window.moves` lists what
// the video was doing each time it was moved.
export const COLOUR_PLAYER = `<video width="320" height="180"></video><script>
  (async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
    const context = canvas.getContext('2d');
    const started = performance.now();
    const paint = () => {
      const second = Math.floor((performance.now() - started) / 1000);
      context.fillStyle = ['#f00', '#0f0', '#00f'][Math.min(second, 2)];
      context.fillRect(0, 0, 320, 180);
      if (second < 4) requestAnimationFrame(paint);
    };
    paint();
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm; codecs=vp8' });
    const parts = [];
    recorder.ondataavailable = event => parts.push(event.data);
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start();
    setTimeout(() => recorder.stop(), 3300);
    await stopped;
    const video = document.querySelector('video');
    const source = new MediaSource();
    video.src = URL.createObjectURL(source);
    await new Promise(resolve => source.addEventListener('sourceopen', resolve, { once: true }));
    const buffer = source.addSourceBuffer('video/webm; codecs="vp8"');
    buffer.appendBuffer(await new Blob(parts).arrayBuffer());
    await new Promise(resolve => buffer.addEventListener('updateend', resolve, { once: true }));
    source.endOfStream();
    // What the video was doing each time it was moved, for the test.
    window.moves = [];
    video.addEventListener('seeking', () => window.moves.push({ to: video.currentTime, muted: video.muted, paused: video.paused }));
    video.currentTime = 1;
    video.volume = 0.6;
    video.addEventListener('seeked', () => { window.ready = true; }, { once: true });
  })();
</script>`;
