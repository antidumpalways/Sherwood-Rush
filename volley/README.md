# Sherwood Volley — prototipe

Game bidik-pantul bergiliran. Tanpa timer: run berakhir saat penyerbu mencapai gerbang.

## Menjalankan

Buka `index.html` langsung di Chrome, Edge, atau Firefox. Tidak perlu instalasi.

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

- `sim.js`: aturan game, deterministik, berjalan di browser dan Node.
- `game.js`: gambar, input, suara.
- `sim.test.mjs`: tes, jalankan dengan `node --test volley/sim.test.mjs`.

`VolleySim.replay(seed, actions)` menghitung ulang skor dari daftar tembakan, untuk verifikasi di server.

## Belum ada

Integrasi Funtico (login, Rooms, Tournaments, verifikasi skor di server), iklan dan IAP, art final.
