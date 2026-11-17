# Sherwood 60

Prototype browser game score-attack 60 detik. Tidak perlu instalasi atau dependency.

## Menjalankan

Cara tercepat: buka `index.html` langsung di Chrome, Edge, atau Firefox.

Jika browser membatasi fitur lokal, jalankan server sederhana dari folder ini:

```powershell
python -m http.server 8080
```

Lalu buka `http://localhost:8080`.

## Cara bermain

- Tekan `1–4` atau tap tombol warna untuk mengganti warna aktif.
- Klik/tap target yang warnanya sama.
- Target salah, klik kosong, target terlewat, dan hazard mengurangi skor atau combo.
- Ambil `×2` untuk Overdrive dan `+` untuk Shield.
- 10 detik terakhir adalah Frenzy dengan spawn lebih cepat dan skor ganda.
- Tekan `Space` untuk mulai dan `R` untuk bermain ulang.

High score tersimpan otomatis di browser melalui local storage. Menu Tournament merupakan mockup leaderboard yang menampilkan local best pemain.
