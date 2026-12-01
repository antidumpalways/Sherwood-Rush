# Sherwood Volley

Game bidik-pantul bergiliran, dirender dengan Phaser 3.90.0. Tanpa timer: giliran berjalan saat pemain menembak.

## Menjalankan

- Mode solo: jalankan `python -m http.server 8080` dari folder ini, lalu buka `http://localhost:8080`. Membuka `index.html` langsung belum diuji untuk versi Phaser.
- Rooms, Tournaments, dan Hall of Fame butuh server Funtico, lihat `../FUNTICO-STAGING.md`.

## Menu

Campaign, Practice, Daily, Rooms, Tournaments (daftar saja), Hall of Fame, Talents, History, How to Play, Back to Funtico.

## Akhir permainan

- Kalah: satu penyerbu melewati garis gerbang.
- Rooms dan Daily: 30 gelombang. Bertahan sampai tembakan ke-30 berarti menang, bonus 10.000 poin.
- Practice: tanpa batas.
- Campaign: setelah gelombang terakhir tidak ada raider baru; menang bila lapangan bersih.

## Campaign

12 level di `LEVELS` (`sim.js`), terbuka berurutan. Bintang: 3 bila selesai paling banyak 1 tembakan setelah jumlah gelombang, 2 bila paling banyak 3, selain itu 1.

## Daily, streak, misi

- Dibuka dari Funtico: satu run berperingkat per hari (UTC), seed rahasia dari server, papan 10 teratas. Nama diambil dari `UserName`/`DisplayName`/`NickName` bila ada, selain itu `Archer XXXX`.
- Tanpa Funtico: run Daily lokal tanpa papan peringkat.
- Streak naik setiap hari berturut-turut dan memberi bonus koin (50 × hari, maksimal 7).
- Tiga misi per hari, masing-masing 150 koin. Misi, koin, dan bintang disimpan di browser.

## Run tersimpan

- Solo: disimpan di browser setiap tembakan selesai, bisa dilanjutkan dari lobby. Daily hanya bisa dilanjutkan di hari yang sama (UTC).
- Rooms: server menyimpan tiap tembakan sebelum dimainkan, jadi tidak bisa diulang. Bisa dilanjutkan setelah reload, buka ulang dari Funtico, atau server restart.
- Setiap mengubah aturan di `sim.js`, naikkan `RULES`. Halaman versi lama ditolak dan run solo lama dibuang.

## Cara bermain

- Geser untuk membidik, lepas untuk menembak. Lepas di bawah pemanah untuk batal.
- Keyboard: panah kiri/kanan membidik (Shift lebih cepat), Space menembak.
- Angka pada penyerbu adalah sisa kekuatannya. Ambil `+1` untuk tambah panah.
- Tiap 5 gelombang pilih satu dari 3 upgrade. Pilihannya sama untuk semua pemain pada seed yang sama.
- Tiap 10 gelombang muncul boss: Warlord (10), Iron Warden berperisai (20), Blood Chief penyembuh (30).
- Setiap 10 pantulan kena dalam satu tembakan menaikkan pengali skor sampai ×5.

## Upgrade run

| Upgrade | Efek |
|---|---|
| Quiver | +3 panah |
| Broadheads | Damage ganda, 3 tembakan |
| Rockfall | Hancurkan baris terdekat, 10 poin per nyawa, +1 panah |
| Piercing Arrows | Menembus raider pertama (termasuk perisai), 2 tembakan |
| Fire Arrows | Kena pertama membakar raider di sekitarnya, 2 tembakan |
| Deep Frost | Raider diam dan tidak ada gelombang baru, 1 tembakan |
| Palisade | Menahan satu jebolan gerbang |
| Giant Slayer | Damage ganda ke armored dan boss, sepanjang run |
| War Banner | Pengali skor naik tiap 6 kena, sepanjang run |

## Raider

Armored (nyawa ganda, mulai gelombang 8), Powder Keg (meledak, mulai 6), Shaman (menyembuhkan tetangga, mulai 12), Shieldbearer (panah dari bawah memantul tanpa damage, mulai 16).

## Talent permanen

Koin didapat dari Practice dan Daily, disimpan di browser. Talent hanya berlaku di Campaign dan Practice: Deep Quiver (+1 panah, 3 level), Eagle Eye (garis bidik menunjukkan pantulan pertama), Plunder (+20% koin, 3 level), Head Start (pilih upgrade sebelum gelombang 1). Karena disimpan di browser, koin bisa diubah pemain; jangan dipakai untuk hadiah atau pembelian tanpa penyimpanan di server.

## Struktur

- `sim.js`: aturan game, deterministik, dipakai browser dan server.
- `../funtico-run-store.mjs`: penyimpanan run di server.
- `../funtico-daily.mjs`: Daily berperingkat, papan, dan streak.
- `arena.js`: Phaser (animasi, efek, input).
- `art.js`: semua gambar, dibuat lewat kode.
- `audio.js`: efek suara dan musik. Memakai file di `assets/`, dengan suara sintetis sebagai cadangan.
- `assets/`: 5 lagu RandomMind, 27 efek suara dan 7 sprite partikel Kenney, semuanya CC0 (lihat `assets/CREDITS.md`), sekitar 19 MB. Lagu baru diunduh saat dibutuhkan. Safari lama mungkin tidak bisa membaca `.ogg`; efeknya jatuh ke suara sintetis (belum diuji).
- `app.js`: loading, lobby, rooms, daftar kompetisi, riwayat, koneksi server.
- `vendor/phaser.min.js`: Phaser 3.90.0 (lisensi MIT, dari cdn.jsdelivr.net/npm/phaser@3.90.0).

## Tes

```
node --test server.test.mjs volley/sim.test.mjs
```

## Belum ada

Iklan dan IAP, art final, entry turnamen.
