#!/usr/bin/env node
// Smoke test against a running Freqdom Player server.
// Usage: BASE_URL=http://127.0.0.1:4201 node scripts/smoke.mjs
const BASE = (process.env.BASE_URL || 'http://127.0.0.1:4201').replace(/\/$/, '');

let failures = 0;

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (e) {
    failures++;
    console.log(`FAIL ${name}: ${e.message}`);
  }
}

function expect(cond, msg) {
  if (!cond) throw new Error(msg);
}

await check('GET /health returns ok JSON', async () => {
  const res = await fetch(`${BASE}/health`);
  expect(res.status === 200, `status ${res.status}`);
  const json = await res.json();
  expect(json.status === 'ok' && json.service === 'jdtunes-3', JSON.stringify(json));
});

await check('GET / renders home', async () => {
  const res = await fetch(`${BASE}/`);
  expect(res.status === 200, `status ${res.status}`);
  const html = await res.text();
  expect(html.includes('Freqdom Player'), 'missing brand');
});

await check('GET /search renders', async () => {
  const res = await fetch(`${BASE}/search?q=test`);
  expect(res.status === 200, `status ${res.status}`);
});

await check('GET /login renders', async () => {
  const res = await fetch(`${BASE}/login`);
  expect(res.status === 200, `status ${res.status}`);
});

// Discover a track link from the home page; if the catalogue is empty, note and skip track checks.
const home = await (await fetch(`${BASE}/`)).text();
const trackMatch = home.match(/\/track\/([0-9a-f-]{36})/);

if (!trackMatch) {
  console.log('SKIP track/stream/download checks (no tracks published yet — run npm run seed:demo)');
} else {
  const trackId = trackMatch[1];

  await check('GET /track/:id renders', async () => {
    const res = await fetch(`${BASE}/track/${trackId}`);
    expect(res.status === 200, `status ${res.status}`);
  });

  await check('GET stream returns audio', async () => {
    const res = await fetch(`${BASE}/api/tracks/${trackId}/stream`);
    expect(res.status === 200, `status ${res.status}`);
    expect((res.headers.get('content-type') || '').includes('audio'), res.headers.get('content-type'));
    await res.arrayBuffer();
  });

  await check('GET stream honours Range (206)', async () => {
    const res = await fetch(`${BASE}/api/tracks/${trackId}/stream`, { headers: { Range: 'bytes=0-99' } });
    expect(res.status === 206, `status ${res.status}`);
    expect(res.headers.get('content-range')?.startsWith('bytes 0-99/'), res.headers.get('content-range'));
    const buf = await res.arrayBuffer();
    expect(buf.byteLength === 100, `got ${buf.byteLength} bytes`);
  });

  await check('POST play count dedupes', async () => {
    const one = await (await fetch(`${BASE}/api/tracks/${trackId}/play`, { method: 'POST' })).json();
    const two = await (await fetch(`${BASE}/api/tracks/${trackId}/play`, { method: 'POST' })).json();
    expect(one.ok && two.ok, 'not ok');
    expect(!(one.counted && two.counted), `both counted (${JSON.stringify({ one, two })})`);
  });

  await check('GET download returns mp3 with filename', async () => {
    const res = await fetch(`${BASE}/api/tracks/${trackId}/download`);
    expect(res.status === 200, `status ${res.status}`);
    const cd = res.headers.get('content-disposition') || '';
    expect(cd.includes('attachment') && cd.includes('.mp3'), cd);
    await res.arrayBuffer();
  });

  await check('admin routes reject guests', async () => {
    const res = await fetch(`${BASE}/admin`, { redirect: 'manual' });
    expect(res.status === 307 || res.status === 302, `status ${res.status}`);
    const up = await fetch(`${BASE}/api/admin/upload`, { method: 'POST', body: new FormData() });
    expect(up.status === 403, `status ${up.status}`);
  });
}

console.log(failures === 0 ? '\nAll smoke checks passed.' : `\n${failures} smoke check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
