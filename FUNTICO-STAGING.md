# Sherwood Rush — build uji Funtico

Build ini memakai Funtico staging. Dari Funtico, game menerima `?token=...` sesuai contoh Raw JS SDK. Server menukar token itu dengan sesi pemain dan browser langsung membersihkan token dari bilah alamat. Practice tetap tersedia saat game dibuka tanpa token. Untuk kembali ke Explorer setelah reload, buka lagi game dari Funtico.

## Jalankan server uji

1. Siapkan Node.js 20 atau lebih baru.
2. Atur `FUNTICO_PUBLIC_GAME_KEY` dan `FUNTICO_PRIVATE_GAME_KEY` sebagai variabel lingkungan privat di proses server. Jangan taruh key di file bawaan game.
3. Dari folder yang berisi file ini, jalankan `node funtico-launch-server.mjs`. Default lokalnya `http://127.0.0.1:4174/`. Pastikan port itu tidak sedang dipakai server Explorer versi terminal.

Untuk hosting, sertakan `funtico-launch-server.mjs`, `funtico-explorer-server.mjs`, dan folder `zero60`. Setel `PUBLIC_ORIGIN` ke alamat HTTPS game tanpa path, serta `HOST` dan `PORT` sesuai hosting. Jika menggunakan reverse proxy, teruskan header `Host` asli dan nonaktifkan pencatatan query string untuk halaman game agar token peluncuran tidak terekam.

Setelah URL HTTPS tersedia, gunakan URL tersebut pada **Game Links → Default** di Funtico staging dan buka game dari portal untuk memverifikasi peluncuran dengan akun tester. Uji Practice, lalu masuk Explorer, selesaikan satu ronde, dan cek hasil. Server uji ini memakai sesi sementara di satu proses dan mengirim skor dari browser. Gunakan untuk pengujian staging.
