// Run with: npm run seed:demo
// Creates demo artists/tracks/album/playlist/homepage features with programmatically
// generated short MP3s (via ffmpeg) and covers (via sharp). Idempotent: skips if demo
// tracks already exist. No binaries are committed — fixtures are generated at run time.
import dotenv from 'dotenv';
dotenv.config({ path: ['.env.local', '.env'], quiet: true });
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { query, closePool, withTransaction } from '../lib/db';
import { saveFile } from '../lib/storage';
import { slugify, uniqueSlug } from '../lib/slug';

const run = promisify(execFile);

interface DemoTrack {
  title: string;
  artist: string;
  genre: string;
  description: string;
  freq: number;
  seconds: number;
  colorA: string;
  colorB: string;
}

const DEMO_ARTIST_1 = 'JD Demo';
const DEMO_ARTIST_2 = 'Night Signals';

const TRACKS: DemoTrack[] = [
  { title: 'Midnight Drive', artist: DEMO_ARTIST_1, genre: 'Electronic', description: 'A late-night synth demo track.', freq: 220, seconds: 8, colorA: '#6366f1', colorB: '#0a0a1a' },
  { title: 'Static Bloom', artist: DEMO_ARTIST_1, genre: 'Ambient', description: 'Slow ambient textures (demo).', freq: 330, seconds: 8, colorA: '#22c55e', colorB: '#04140a' },
  { title: 'Neon Rain', artist: DEMO_ARTIST_2, genre: 'Synthwave', description: 'Synthwave demo with JD Demo.', freq: 440, seconds: 8, colorA: '#ec4899', colorB: '#160414' },
];

async function generateMp3(freq: number, seconds: number, out: string) {
  await run('ffmpeg', [
    '-y',
    '-f', 'lavfi',
    '-i', `sine=frequency=${freq}:duration=${seconds}`,
    '-filter:a', 'volume=0.25,afade=t=in:st=0:d=0.5,afade=t=out:st=' + (seconds - 1) + ':d=1',
    '-codec:a', 'libmp3lame',
    '-q:a', '6',
    out,
  ]);
}

async function generateCover(title: string, colorA: string, colorB: string): Promise<Buffer> {
  const svg = `<svg width="600" height="600" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${colorA}"/><stop offset="100%" stop-color="${colorB}"/>
    </linearGradient></defs>
    <rect width="600" height="600" fill="url(#g)"/>
    <text x="50%" y="52%" font-family="sans-serif" font-size="42" font-weight="700" fill="#ffffff" text-anchor="middle">${title}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

async function findOrCreateArtist(name: string, siteId: string): Promise<string> {
  const res = await query<{ id: string }>('SELECT id FROM artists WHERE lower(name)=lower($1) AND site_id=$2', [name, siteId]);
  if (res.rows[0]) return res.rows[0].id;
  const slugs = await query<{ slug: string }>('SELECT slug FROM artists WHERE site_id=$1', [siteId]);
  const slug = uniqueSlug(slugify(name), slugs.rows.map((r) => r.slug));
  const ins = await query<{ id: string }>('INSERT INTO artists (name, slug, bio, site_id) VALUES ($1,$2,$3,$4) RETURNING id', [
    name,
    slug,
    `${name} — demo artist created by seed:demo.`,
    siteId,
  ]);
  return ins.rows[0].id;
}

async function main() {
  // Idempotency: skip when demo tracks already exist.
  const existing = await query('SELECT 1 FROM tracks WHERE title = ANY($1) LIMIT 1', [TRACKS.map((t) => t.title)]);
  if (existing.rows.length > 0) {
    console.log('Demo content already present — nothing to do.');
    return;
  }

  const siteSlug = process.env.DEFAULT_SITE || 'freqdom';
  const siteRes = await query<{ id: string }>('SELECT id FROM sites WHERE slug = $1', [siteSlug]);
  const site = siteRes.rows[0];
  if (!site) throw new Error(`Site "${siteSlug}" not found — run the multisite migration first.`);

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'jdtunes-demo-'));
  const artist1 = await findOrCreateArtist(DEMO_ARTIST_1, site.id);
  const artist2 = await findOrCreateArtist(DEMO_ARTIST_2, site.id);
  const trackIds: string[] = [];

  for (const t of TRACKS) {
    const mp3Path = path.join(tmp, `${slugify(t.title)}.mp3`);
    await generateMp3(t.freq, t.seconds, mp3Path);
    const audio = await fs.readFile(mp3Path);
    const cover = await generateCover(t.title, t.colorA, t.colorB);
    const id = crypto.randomUUID();
    const audioPath = await saveFile('jdtunes-audio', siteSlug, `${id}.mp3`, audio);
    const imagePath = await saveFile('jdtunes-images', siteSlug, `${id}.jpg`, cover);
    const mainArtist = t.artist === DEMO_ARTIST_1 ? artist1 : artist2;

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO tracks (id, title, audio_path, image_path, genre, description, duration_seconds, file_size_bytes, site_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [id, t.title, audioPath, imagePath, t.genre, t.description, t.seconds, audio.length, site.id],
      );
      await client.query('INSERT INTO track_artists (track_id, artist_id, position) VALUES ($1,$2,0)', [id, mainArtist]);
    });
    trackIds.push(id);
    console.log(`Created track: ${t.title}`);
  }

  // Album with first two tracks.
  const albumSlug = uniqueSlug(
    'demo-sessions',
    (await query<{ slug: string }>('SELECT slug FROM albums WHERE site_id=$1', [site.id])).rows.map((r) => r.slug),
  );
  const albumCover = await saveFile('jdtunes-images', siteSlug, `${crypto.randomUUID()}.jpg`, await generateCover('Demo Sessions', '#6366f1', '#0a0a1a'));
  const album = await query<{ id: string }>('INSERT INTO albums (title, slug, cover_path, position, site_id) VALUES ($1,$2,$3,0,$4) RETURNING id', [
    'Demo Sessions',
    albumSlug,
    albumCover,
    site.id,
  ]);
  for (let i = 0; i < 2; i++) {
    await query('INSERT INTO album_tracks (album_id, track_id, position) VALUES ($1,$2,$3)', [album.rows[0].id, trackIds[i], i]);
  }

  // Playlist with all tracks.
  const plSlug = uniqueSlug(
    'demo-mix',
    (await query<{ slug: string }>('SELECT slug FROM playlists WHERE site_id=$1', [site.id])).rows.map((r) => r.slug),
  );
  const plCover = await saveFile('jdtunes-images', siteSlug, `${crypto.randomUUID()}.jpg`, await generateCover('Demo Mix', '#ec4899', '#160414'));
  const playlist = await query<{ id: string }>('INSERT INTO playlists (title, slug, cover_path, position, site_id) VALUES ($1,$2,$3,0,$4) RETURNING id', [
    'Demo Mix',
    plSlug,
    plCover,
    site.id,
  ]);
  for (let i = 0; i < trackIds.length; i++) {
    await query('INSERT INTO playlist_tracks (playlist_id, track_id, position) VALUES ($1,$2,$3)', [playlist.rows[0].id, trackIds[i], i]);
  }

  // Homepage features: first track, artist, album, playlist.
  let pos = 0;
  await query("INSERT INTO homepage_features (feature_type, ref_id, position, site_id) VALUES ('track',$1,$2,$3) ON CONFLICT (site_id, feature_type, ref_id) DO NOTHING", [trackIds[0], pos++, site.id]);
  await query("INSERT INTO homepage_features (feature_type, ref_id, position, site_id) VALUES ('artist',$1,$2,$3) ON CONFLICT (site_id, feature_type, ref_id) DO NOTHING", [artist1, pos++, site.id]);
  await query("INSERT INTO homepage_features (feature_type, ref_id, position, site_id) VALUES ('album',$1,$2,$3) ON CONFLICT (site_id, feature_type, ref_id) DO NOTHING", [album.rows[0].id, pos++, site.id]);
  await query("INSERT INTO homepage_features (feature_type, ref_id, position, site_id) VALUES ('playlist',$1,$2,$3) ON CONFLICT (site_id, feature_type, ref_id) DO NOTHING", [playlist.rows[0].id, pos++, site.id]);

  await fs.rm(tmp, { recursive: true, force: true });
  console.log(`Demo content seeded for site "${siteSlug}": 2 artists, 3 tracks, 1 album, 1 playlist, 4 homepage features.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
