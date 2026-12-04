# Prompt kit boneka (rig) untuk GPT Image

Tujuannya: satu gambar per karakter yang berisi **semua bagian tubuh terpisah**. Saya potong bagian-bagian itu, rangkai dengan sendi di Phaser, lalu gerakkan lewat kode (berjalan, menarik busur, kena pukul, jatuh).

## Cara pakai
1. Lampirkan gambar karakter yang sudah ada sebagai acuan (contoh `volley/assets/art/src/archer/archer-idle.png`), supaya wajah, pakaian, dan gaya sama.
2. Latar **transparan**, PNG, ukuran 1536x1024 (lebar), kualitas tinggi.
3. Periksa hasilnya sebelum dikirim:
   - Setiap bagian **terpisah dengan celah**, tidak ada yang bersentuhan atau bertumpuk.
   - Tidak ada bagian yang terpotong tepi gambar.
   - Jumlah bagian lengkap, sesuai daftar.
4. Simpan dengan nama di kolom "Nama berkas", taruh di `volley/assets/art/src/rig/`. Saya yang memotongnya menjadi bagian-bagian.
5. Kalau satu bagian jelek, buat ulang seluruh kit. Jangan campur bagian dari dua hasil berbeda, karena warna dan garisnya akan beda.

Hal yang paling sering gagal: lengan dan kaki menyatu dengan badan. Kalau itu terjadi, ulangi dengan menambahkan kalimat: `Every part is a separate island with a clear gap of empty space around it.`

---

## Aturan sudut kamera (berlaku untuk SEMUA aset)

Satu kamera untuk seluruh game: **kamera tinggi di belakang pemanah, menatap ke depan sepanjang lapangan, miring sekitar 45 derajat ke bawah.** Pemain seolah berdiri di belakang Robin.
- Pemanah: tampak **belakang tiga perempat**, sedikit dari atas. Yang terlihat punggung, kerudung, tempat anak panah, dan sebagian pipi.
- Musuh dan boss: tampak **depan**, sedikit dari atas, berjalan mendekati kamera (turun di layar).
- Latar: tanah dan jalan dilihat dari atas dengan sedikit perspektif, bukan pemandangan dari samping.

Jangan ada gambar tampak samping murni. Itulah penyebab kesan "setengah 2D, setengah 3D".

---

## Blok dasar (tempel di AWAL setiap prompt)

```
Use the attached image as the exact character reference: same face, outfit, colours, proportions and hand-inked illuminated-manuscript woodcut style (bold black ink outlines, cross-hatching, gold-leaf highlights).

Create a 2D cut-out PUPPET PARTS SHEET for skeletal animation of this character, like a Spine or paper-puppet kit. Camera: high and slightly above, about 45 degrees looking down, as in a top-down mobile game. VIEW is given below. Every body part drawn as a separate, complete, unconnected piece, laid out flat on a transparent background with generous empty space between all pieces. No piece touches or overlaps another. Nothing cut off by the image edge.

Rules for every limb piece: drawn straight and relaxed (not bent), with ROUNDED, slightly extended ends at each joint (shoulder, elbow, wrist, hip, knee, ankle) so pieces can rotate under each other without gaps. Pieces are drawn complete even where they would normally be hidden by another part. Same scale for all pieces, as if taken apart from one standing figure. No shadows, no text, no labels, no numbers, no arrows, no guide lines, no border.
```

---

## 1. Pemanah tampak belakang — `rig-archer-back.png`

Lampirkan `volley/assets/art/src/archer/archer-idle.png` sebagai acuan wajah dan pakaian. Taruh hasilnya di `volley/assets/art/src/rig/`. Rig lama (tampak samping) tetap dipakai sampai yang ini siap.

```
[BLOK DASAR]
VIEW: the archer seen from BEHIND and slightly above, three-quarter back view, as if the camera stands behind him looking over his shoulders up a long field. We see the back of the green hood, his back, the quiver on his back, and only a sliver of his cheek and ear. He will aim AWAY from the camera, up the screen.
PIECES (13), arranged roughly where they belong on the body, each seen from this same back view:
1 head with the green hood up, seen from behind, a sliver of cheek and ear showing
2 hood tail, separate fluttering cloth piece
3 torso seen from the back, tunic and belt, no arms, no legs, shoulders square to the camera
4 red ragged cape hanging from the shoulders, seen from behind, separate
5 quiver full of arrows, worn diagonally on the back, separate
6 left upper arm (sleeve), seen from above and behind
7 left forearm with leather bracer
8 left hand open, gripping pose, holding nothing, seen from behind (back of the hand)
9 right upper arm (sleeve)
10 right forearm with bracer
11 right hand, fingers curled ready to pull a bowstring, seen from behind
12 left leg with boot, one piece, seen from behind
13 right leg with boot, one piece, seen from behind
Plus, separate: the longbow on its own WITHOUT a string, seen from behind as he would hold it upright pointing away from the camera (so it looks foreshortened, a slim curved stave); one single arrow on its own pointing straight up; nothing else.
```

Kenapa kaki hanya satu potong: dari belakang kaki hampir tidak menekuk saat membidik. Badan atas yang berputar ke kiri dan kanan mengikuti arah bidikan, jadi pemanah tidak perlu dibalik lagi.

Kalau hasilnya jelek di bagian busur (busur tampak samping, bukan dari belakang), ulangi dengan menambahkan: `The bow is seen end-on from behind the archer, very foreshortened, not from the side.`

## 2. Prajurit (satu rig dipakai 3 tingkat) — `rig-soldier.png`

Lampirkan `volley/assets/art/soldier-2.png` sebagai acuan.

```
[BLOK DASAR]
VIEW: FRONT view from slightly above, the soldier marching TOWARD the camera.
Character: the Sheriff's man-at-arms in chainmail, red-and-brown tabard and kettle helm, slightly comic nervous face.
PIECES (12): head with kettle helm; torso with tabard, no arms, no legs; front upper arm; front forearm; front fist; back upper arm; back forearm; back fist; front thigh; front shin with boot; back thigh; back shin with boot.
Plus, separate: a spear; a sword; a round kettle helm alone; a soft leather cap alone; a closed great helm alone (so the same body can wear three different helmets).
```

Tiga tingkat musuh nanti saya bedakan dengan helm yang berbeda, warna jubah lewat kode, dan piringan ancaman.

## 3. Pembawa perisai — `rig-shield.png`
Lampirkan `shield.png`.
```
[BLOK DASAR]
Character: heavy soldier with a nasal helm and mail.
PIECES: head with helm; torso; front upper arm; front forearm; front fist; back upper arm; back forearm; back fist; front thigh; front shin with boot; back thigh; back shin with boot.
Plus, separate: the large oxblood-and-gold tower shield on its own, front view.
```

## 4. Tabib — `rig-physician.png`
Lampirkan `physician.png`.
```
[BLOK DASAR]
Character: the Sheriff's plague-doctor alchemist in a long green robe and hood with a beak mask.
PIECES: head with hood and beak mask; upper robe/torso; lower robe skirt as its own piece; front upper arm in sleeve; front forearm in sleeve; front hand; back upper arm; back forearm; back hand; two boots as separate pieces.
Plus, separate: a bubbling green round flask; a small syringe; a wisp of green mist.
```

## 5. Boss (satu per berkas)

| Nama berkas | Acuan | Karakter |
|---|---|---|
| `rig-sheriff.png` | `boss-sheriff.png` | stout Sheriff, fur-collared oxblood robe, gold chain; separate pieces for head with hat, torso with robe, belly/robe skirt, both upper arms, forearms, hands, both legs (thigh + shin with shoe), plus his gilded staff on its own |
| `rig-knight.png` | `boss-knight.png` | Black Knight; head (great helm), torso armour, both arms in 3 pieces, both legs in 2 pieces, plus kite shield and sword on their own |
| `rig-guy.png` | `boss-guy.png` | Sir Guy; head, torso in mail, crimson cloak as its own piece, both arms in 3 pieces, both legs in 2 pieces, plus sword on its own and a green magic flame on its own |

Pakai blok dasar yang sama. Untuk prajurit perisai, tabib, dan semua boss, tambahkan juga baris `VIEW: FRONT view from slightly above, walking TOWARD the camera.`

---

## Urutan yang disarankan
1. Kirim `rig-archer-back.png` dulu. Saya rangkai dan animasikan pemanah, lalu Anda menilai hasilnya di HP.
2. Kalau cocok, lanjut `rig-soldier.png` (satu rig ini menutup tiga tingkat musuh), lalu yang lain.

Gerakan yang saya buat lewat kode: berjalan, bernapas, menarik dan melepas busur, kena pukul, bersorak, jatuh. Jubah dan kerudung berkibar.
