// DAWNBANNER — program serah-terima entry.
//
// Tugasnya cuma 3 langkah, urut dan tanpa cabang aneh:
//   1. salin folder game/ dan screenshots/ dari repo ini ke folder keluaran,
//   2. minta vendor/makefun-game.ts menyusun dossier dari salinan itu,
//   3. simpan hasilnya sebagai dossier.json di folder keluaran yang sama.
//
// Folder keluaran ditentukan grader lewat /output. Di mesin lokal, variabel
// MAKEFUN_OUTPUT_DIR menggantikannya supaya hasil bisa diperiksa sebelum kirim.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as kit from './vendor/makefun-game.ts';

// Batas yang dipakai scorer bounty ini. Angka-angkanya sengaja ditulis di sini
// (bukan dibaca dari file lain) supaya program ini gagal di tempat yang sama
// persis dengan kegagalan di grader bila ada yang melewati batas.
const BATAS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
} as const;

const akarRepo: string = dirname(fileURLToPath(import.meta.url));

function folderKeluaran(): string {
  const dariEnv = process.env.MAKEFUN_OUTPUT_DIR;
  if (dariEnv !== undefined && dariEnv.trim() !== '') return resolve(dariEnv);
  return '/output';
}

// Hitung isi sebuah folder secara rekursif buat laporan akhir: berapa file
// yang ikut tersalin dan berapa byte totalnya. Folder kosong = 0/0.
function ukurFolder(dir: string): { berkas: number; byte: number } {
  let berkas = 0;
  let byte = 0;
  for (const entri of readdirSync(dir, { withFileTypes: true })) {
    const penuh = join(dir, entri.name);
    if (entri.isDirectory()) {
      const dalam = ukurFolder(penuh);
      berkas += dalam.berkas;
      byte += dalam.byte;
    } else if (entri.isFile()) {
      berkas += 1;
      byte += statSync(penuh).size;
    }
  }
  return { berkas, byte };
}

// Salin 1 folder utuh ke tujuan. Tujuan lama dibuang dulu supaya tidak ada
// sisa file dari serah-terima sebelumnya yang ikut terkirim diam-diam.
function salinBersih(nama: string, tujuanInduk: string): { berkas: number; byte: number } {
  const sumber = join(akarRepo, nama);
  if (!existsSync(sumber) || !statSync(sumber).isDirectory()) {
    throw new Error(`folder ${nama}/ tidak ketemu di repo (${sumber})`);
  }
  const tujuan = join(tujuanInduk, nama);
  rmSync(tujuan, { recursive: true, force: true });
  cpSync(sumber, tujuan, { recursive: true });
  return ukurFolder(tujuan);
}

function main(): void {
  const keluar = folderKeluaran();
  mkdirSync(keluar, { recursive: true });

  const game = salinBersih('game', keluar);
  const bidikan = salinBersih('screenshots', keluar);

  // Dossier disusun dari salinan di folder keluaran, bukan dari repo, jadi
  // yang dinilai grader persis yang barusan disalin.
  const dossier: Uint8Array = kit.buildDossier(keluar, BATAS);
  const berkasDossier = join(keluar, 'dossier.json');
  writeFileSync(berkasDossier, dossier);

  console.log(`keluaran     : ${keluar}`);
  console.log(`game/        : ${game.berkas} berkas, ${game.byte} byte`);
  console.log(`screenshots/ : ${bidikan.berkas} berkas, ${bidikan.byte} byte`);
  console.log(`dossier.json : ${dossier.byteLength} byte`);
}

try {
  main();
} catch (galat) {
  const pesan = galat instanceof Error ? galat.message : String(galat);
  console.error(`serah-terima gagal: ${pesan}`);
  process.exitCode = 1;
}
