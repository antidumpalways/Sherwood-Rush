# Sherwood Volley

Game bidik-pantul bergiliran, dirender dengan Phaser 3.90.0. Tanpa timer: giliran berjalan saat pemain menembak.

## Menjalankan

- Mode solo: jalankan `python -m http.server 8080` dari folder ini, lalu buka `http://localhost:8080`. Membuka `index.html` langsung belum diuji untuk versi Phaser.
- Rooms, Tournaments, dan Hall of Fame butuh server Funtico, lihat `../FUNTICO-STAGING.md`.

## Menu

Practice, Daily, Rooms, Tournaments (daftar saja), Hall of Fame, History, How to Play, Back to Funtico.

## Akhir permainan

- Kalah: satu penyerbu melewati garis gerbang.
- Rooms dan Daily: 30 gelombang. Bertahan sampai tembakan ke-30 berarti menang, bonus 10.000 poin.
- Practice: tanpa batas.

## Run tersimpan

- Solo: disimpan di browser setiap tembakan selesai, bisa dilanjutkan dari lobby. Daily hanya bisa dilanjutkan di hari yang sama (UTC).
- Rooms: server menyimpan tiap tembakan sebelum dimainkan, jadi tidak bisa diulang. Bisa dilanjutkan setelah reload, buka ulang dari Funtico, atau server restart.
- Setiap mengubah aturan di `sim.js`, naikkan `RULES`. Halaman versi lama ditolak dan run solo lama dibuang.

## Cara bermain

- Geser untuk membidik, lepas untuk menembak. Lepas di bawah pemanah untuk batal.
- Keyboard: panah kiri/kanan membidik (Shift lebih cepat), Space menembak.
- Angka pada penyerbu adalah sisa kekuatannya. Ambil `+1` untuk tambah panah.
- Tiap 5 gelombang pilih satu upgrade gratis (berlaku untuk run itu saja):
  - Quiver: +3 panah.
  - Broadheads: damage ganda selama 3 tembakan.
  - Rockfall: hancurkan baris terdekat, dapat 10 poin per nyawa yang hancur, +1 panah.
- Tiap 10 gelombang muncul boss.
- Setiap 10 pantulan kena dalam satu tembakan menaikkan pengali skor sampai ×5.

## Struktur

- `sim.js`: aturan game, deterministik, dipakai browser dan server.
- `../funtico-run-store.mjs`: penyimpanan run room di server.
- `arena.js`: Phaser (gambar, animasi, input, suara). Semua gambar dibuat lewat kode.
- `app.js`: loading, lobby, rooms, daftar kompetisi, riwayat, koneksi server.
- `vendor/phaser.min.js`: Phaser 3.90.0 (lisensi MIT, dari cdn.jsdelivr.net/npm/phaser@3.90.0).

## Tes

```
node --test server.test.mjs volley/sim.test.mjs
```

## Belum ada

Iklan dan IAP, art final, entry turnamen.
