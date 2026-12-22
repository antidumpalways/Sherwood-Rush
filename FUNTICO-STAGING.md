# Sherwood Volley — build uji Funtico

Build ini memakai Funtico staging. Dari Funtico, game menerima `?token=...` sesuai contoh Raw JS SDK. Server menukar token itu dengan sesi pemain dan browser langsung membersihkan token dari bilah alamat. Practice tetap tersedia saat game dibuka tanpa token. Untuk kembali ke Explorer setelah reload, buka lagi game dari Funtico.

## Jalankan server uji

1. Siapkan Node.js 20 atau lebih baru.
2. Atur `FUNTICO_PUBLIC_GAME_KEY` dan `FUNTICO_PRIVATE_GAME_KEY` sebagai variabel lingkungan privat di proses server. Jangan taruh key di file bawaan game.
3. Dari folder yang berisi file ini, jalankan `node funtico-launch-server.mjs`. Default lokalnya `http://127.0.0.1:4174/`. Pastikan port itu tidak sedang dipakai server Explorer versi terminal.

Untuk hosting, sertakan `funtico-launch-server.mjs`, `funtico-explorer-server.mjs`, `funtico-run-store.mjs`, `funtico-daily.mjs`, dan folder `volley` (termasuk `volley/vendor`). Sertakan juga `funtico-env.mjs`. Folder `zero60` adalah game lama dan tidak lagi disajikan. Setel `PUBLIC_ORIGIN` ke alamat HTTPS game tanpa path, serta `HOST` dan `PORT` sesuai hosting. Jika menggunakan reverse proxy, teruskan header `Host` asli dan nonaktifkan pencatatan query string untuk halaman game agar token peluncuran tidak terekam.

Setelah URL HTTPS tersedia, gunakan URL tersebut pada **Game Links → Default** di Funtico staging dan buka game dari portal untuk memverifikasi peluncuran dengan akun tester. Uji Practice, lalu masuk Rooms, selesaikan satu run, dan cek hasil. Pastikan juga dua akun di room yang sama mendapat susunan musuh yang sama: server membuat seed dari `EventId`, dan anggapan bahwa `EventId` dipakai bersama oleh pemain satu room belum diverifikasi.

## Mode real-time

Gameplay utama sekarang real-time (`volley/action.html`, aturan di `volley/action-sim.js`). Rooms dan Daily memakai mode ini: browser mengirim input pemain sekitar sekali per detik, dan server memainkan ulang input itu dengan seed yang sama, jadi skor dihitung server. Turn-based lama tetap ada sebagai **Classic**. Run turn-based yang belum selesai tetap bisa dilanjutkan.

## Penyimpanan dan batas

- Run room yang belum selesai disimpan di folder `data` (satu file per pemain). Ubah dengan `DATA_DIR`. Folder ini harus tetap ada setelah restart dan deploy; di hosting dengan disk sementara, pasang volume permanen.
- Jalankan **satu** proses server. Beberapa proses tidak berbagi sesi maupun run dengan aman.
- Sesi login ada di memori (`MAX_SESSIONS`, default 5000; saat penuh, yang paling lama tidak dipakai dilepas). Setelah restart, pemain membuka lagi dari Funtico dan run-nya tetap ada.
- Server memainkan tiap tembakan sendiri, jadi skor dari browser tidak dipakai.
- Kegagalan SDK dicatat ke konsol server.
- Saat mengubah aturan game, naikkan `RULES` di `volley/sim.js` dan deploy server serta file game bersamaan.

## Langkah uji Rooms

1. Masuk ke akun tester di `https://staging.funtico.com`, buka halaman game, pastikan pesan "Open Sherwood Volley from Funtico" **tidak** muncul.
2. Rooms → Explorer → room gratis → Enter. Lakukan 2–3 tembakan.
3. Muat ulang halaman, buka lagi game: kartu "Unfinished room" harus muncul. Resume.
4. Selesaikan run (atau End & Submit Score). Catat pesan dan peringkat yang muncul.
5. Daily → Play: pastikan namamu atau `Archer XXXX` muncul di papan setelah selesai.
6. Bila ada yang gagal, salin pesan di layar dan baris log server (diawali waktu dan nama operasi).

## Wajib diuji di staging (belum diverifikasi)

- Dua akun di room yang sama mendapat `EventId` yang sama.
- Field nama pemain pada `GetUserData`. SDK tidak mendeklarasikannya; tanpa itu papan Daily memakai `Archer XXXX`.
- `EndRoomSP` diterima dari sesi login baru, misalnya setelah reload atau restart.
- Mengirim ulang skor setelah gagal.
- Berapa lama Funtico membiarkan room terbuka. Game tidak membatasi waktu per giliran.

## Belum ditangani

- Bot pembidik: aturan game terbuka di browser, jadi program bisa mencoba semua sudut. Server hanya menjamin langkah dan skornya sah.

## Produksi (funtico.com)

Pakai layanan Railway terpisah, supaya staging tetap bisa dites.

| Variabel | Isi |
| --- | --- |
| `FUNTICO_ENV` | `production` (kosong = staging) |
| `FUNTICO_PUBLIC_GAME_KEY`, `FUNTICO_PRIVATE_GAME_KEY` | kunci dari portal produksi, bukan kunci staging |
| `FUNTICO_GAME_SLUG` | bagian akhir alamat game di funtico.com (bawaan `sherwood-rush`) |
| `PUBLIC_ORIGIN` | alamat HTTPS layanan produksi |
| `DATA_DIR` | volume permanen milik layanan produksi |

Di portal produksi: impor `campaign_levels.json`, simpan format level, pasang item dan hadiah, isi Store page, lalu Submit for review.
