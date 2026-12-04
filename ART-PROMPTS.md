# Sherwood Volley: prompt pack untuk GPT Image

Cara pakai
1. Buat **satu aset per gambar**, bukan lembar berisi banyak figur. Satu figur per gambar membuat pose lebih dinamis dan wajah lebih hidup daripada sprite sheet.
2. Mulai dari **Langkah 0** (karakter acuan). Lampirkan hasil yang Anda setujui sebagai gambar acuan pada semua prompt berikutnya, supaya gaya dan wajah konsisten.
3. Pilih latar **transparan** (opsi background transparent di GPT Image, format PNG). Kalau tidak tersedia, pakai latar abu-abu polos rata dan kirim ke saya, saya potong.
4. Kualitas tinggi, ukuran persegi 1024x1024 untuk figur, 1024x1536 untuk tokoh tinggi, 1536x1024 untuk gambar lebar.
5. Beri nama berkas persis seperti kolom "Nama berkas", taruh di `volley/assets/art/`. Jangan diperkecil.

Catatan: gambar buatan AI perlu dicek syarat lisensinya dan kebijakan aset AI Funtico sebelum rilis.

---

## Blok gaya (tempel di AWAL setiap prompt)

```
STYLE: hand-inked illuminated-manuscript woodcut illustration for a mobile game. Bold uneven black ink outlines, cross-hatching for shadow, flat fills with slight parchment grain, small gold-leaf highlights. Limited palette: parchment cream, forest green, oxblood red, antique gold, ink black, steel grey. Slightly comic, exaggerated proportions with big expressive eyes. Strong clear silhouette that stays readable at 48 pixels tall. Dramatic dynamic pose with real weight and motion, asymmetric, weight on one leg, twisted torso, clothing and cloak caught in motion. NOT stiff, NOT a front-facing A-pose, NOT a character-sheet pose. Full body visible, centered, generous empty margin on all sides. Transparent background, no ground, no shadow, no text, no border, no watermark.
```

## Langkah 0: karakter acuan pemanah

Prompt:
```
[STYLE]
SUBJECT: Robin, the hooded outlaw archer of Sherwood. Ragged forest-green tunic and hood with a stitched seam, brown leather bracers and boots, belt with pouch, two quivers of arrows, longbow. Lean, young, determined face with big eyes and a cocky half-smile. Pose: mid-stride, leaning forward, drawing the bowstring back to the cheek, aiming up and to the right, hood flapping.
```
Simpan sebagai `archer-draw.png`. Pakai juga sebagai acuan wajah.

## Pemanah (pakai acuan Langkah 0 di semua prompt ini)

Tambahkan di akhir tiap prompt: `Use the attached image as the exact character reference: same face, outfit, proportions, colours and line style. Only the pose changes.`

| Nama berkas | Pose |
|---|---|
| `archer-idle.png` | Relaxed ready stance, bow lowered in one hand, weight on one hip, eyes scanning ahead, cloak swaying, a hint of a smirk |
| `archer-draw.png` | (dari Langkah 0) |
| `archer-release.png` | The instant after release: bowstring snapped forward, drawing hand flung open behind the cheek, body recoiling, an arrow just leaving the bow with a small gold motion streak |
| `archer-cheer.png` | Victory leap, both feet off the ground, bow thrust high in one fist, mouth open in a shout, hood thrown back |
| `archer-hurt.png` | Flinching and wincing, stumbling back, one arm raised to shield the face, hood slipping |
| `archer-fall.png` | Knocked flat on his back in defeat, bow flying away, boots in the air, dizzy spiral eyes |

## Prajurit Sheriff

Tambahkan: `Facing slightly left (toward the player's side is the bottom of the screen), marching pose.` Setiap musuh punya SATU gambar utama.

| Nama berkas | Deskripsi |
|---|---|
| `soldier-1.png` | Sheriff's footman, light threat: leather jerkin, soft cap, spear carried at an angle, nervous wide eyes, mid-march with one knee raised, tunic bouncing |
| `soldier-2.png` | Sheriff's man-at-arms, medium threat: chainmail and kettle helm, halberd on the shoulder, scowling, heavy stomping stride |
| `soldier-3.png` | Sheriff's knight-sergeant, high threat: full plate with plume, sword raised overhead mid-swing, roaring, aggressive lunge |
| `shield.png` | Soldier crouched behind a huge oxblood-and-gold tower shield, only helm and eyes peeking over the top, one boot forward, bracing for impact |
| `physician.png` | The Sheriff's alchemist: plague-doctor beak mask, green robe, hood, one hand swinging a bubbling green flask, the other holding a syringe, sneaky hunched stride, green mist curling off the flask |
| `cart.png` | Powder keg on a wooden handcart with a hissing lit fuse throwing sparks, cart tilted as if rolling fast, wheels mid-spin, comic nervous face painted on the keg |

Tingkat kesulitan hanya ditandai piringan berwarna oleh game, jadi gambar tidak perlu warna khusus.

## Boss (portrait 1024x1536, lebih besar dan megah)

| Nama berkas | Deskripsi |
|---|---|
| `boss-sheriff.png` | The Sheriff of Nottingham: stout, pompous, ornate oxblood-and-gold robe with fur collar, heavy chain of office, gilded staff pointed forward, sneering, chin raised, belly thrust out, laughing villainously |
| `boss-knight.png` | The Black Knight: towering dark plate armour, great helm with a glowing eye slit, huge dark kite shield swung in front, sword dragging, menacing forward step |
| `boss-guy.png` | Sir Guy of Gisborne: tall, pale, smirking, long crimson cloak billowing, sword raised, free hand glowing with green healing magic |

Tambahkan juga di akhir prompt boss: `Imposing, bigger-than-life presence, slightly low camera angle.`

## Reaksi musuh (opsional, bikin tidak kaku)

Untuk 6 musuh biasa, satu gambar "kena pukul" per musuh dengan nama `<nama>-hit.png`, contoh `soldier-1-hit.png`:
```
Same character as the attached image, identical outfit and style. Pose: struck by an arrow, head snapped back, eyes squeezed shut or crossed, mouth open in a yelp, body recoiling, small gold impact star near the chest.
```

## Latar (1024x1536 portrait, tanpa karakter)

Latar harus tenang di tengah supaya musuh terbaca.

```
[STYLE minus the transparent background and the character pose lines]
Portrait game backdrop, no characters, calm and low-contrast in the middle, darker edges. 
```
| Nama berkas | Isi |
|---|---|
| `backdrop-0.png` | Sherwood forest road at dusk, tall oaks framing both sides, a winding dirt path, soft mist, pale moon |
| `backdrop-1.png` | Night camp in the forest, blue moonlit trees, stars, small embers and a distant campfire glow |
| `backdrop-2.png` | Blood-red moon over a ruined stone wall and dead trees, red mist, ominous castle on a far hill |

## Logo dan gambar utama

Teks di gambar AI sering salah ketik, jadi periksa huruf demi huruf.

```
[STYLE minus transparent-pose lines]
Game logo: the exact words "SHERWOOD VOLLEY" in hand-lettered blackletter capitals on a curled parchment ribbon banner, gold-leaf lettering with ink outline, a green arrow crossing diagonally through the letters, small oak leaves. Exact spelling, no other text. Transparent background.
```
Nama: `logo.png`.

Gambar utama 1536x1024 (`keyart.png`): lembar utama sudah ada di `volley/assets/art/src/keyart.jpg`, boleh dipakai ulang atau dibuat ulang dengan acuan pemanah baru.

## Setelah semua jadi
Kirim berkas ke folder `volley/assets/art/` dengan nama di atas. Yang langsung dipakai game: `archer-idle`, `soldier-1..3`, `shield`, `physician`, `cart`, `boss-*`. Pose pemanah lain, gambar "kena", latar, dan logo akan saya pasang ke animasi setelah berkasnya ada.
