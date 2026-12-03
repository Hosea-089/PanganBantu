# PanganBantu

Prototipe React/TypeScript dengan FastAPI, SQLAlchemy, dan Alembic. Akun, stok, preferensi, rencana, dan cek belanja akun disimpan di database per pengguna; mode demo tetap lokal. Katalog bahan, resep, harga referensi, dan nutrisi dibaca dari database. Tidak ada harga toko waktu nyata.

## Menjalankan

Memerlukan Node.js 22.12+, pnpm 10+, dan Python 3.10+.

Dependensi Python dipasang di virtual environment `.venv` agar tidak bentrok dengan paket Python sistem (OR-Tools memerlukan protobuf 6):

```powershell
pnpm install
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Di macOS/Linux aktifkan dengan `source .venv/bin/activate`. Aktifkan `.venv` di setiap terminal sebelum menjalankan perintah `pnpm` yang memakai Python (`backend:dev`, `db:*`, `test:backend`, `check`, `test:e2e`).

Salin `.env.example` ke `.env` bila belum ada. Terminal pertama menjalankan migrasi, seed, dan API:

```sh
pnpm backend:dev
```

Terminal kedua menjalankan antarmuka:

```sh
pnpm dev
```

Database lokal memakai SQLite. Untuk MySQL, atur `DATABASE_URL` ke `mysql+pymysql://user:password@host:3306/panganbantu`, lalu jalankan `pnpm db:migrate` dan `pnpm db:seed`. Jangan pakai kredensial produksi untuk demo.

Build: `pnpm build`. Pemeriksaan lengkap: `pnpm check` (frontend dan backend). Uji backend dan optimizer: `pnpm test:backend`. Uji browser desktop/ponsel: `pnpm test:e2e` (Microsoft Edge; Playwright menyiapkan SQLite terpisah).

Pilih **Jelajahi demo** untuk rencana lokal, atau daftar memakai email fiktif dan kata sandi minimal 8 karakter. Akun terdaftar memakai sesi JWT dan dapur tersimpan di backend per akun. Prototipe belum disiapkan untuk deployment: gunakan HTTPS, secret JWT yang kuat, dan kontrol operasional produksi.

## Backend dan katalog

`GET /api/v1/catalog` menyajikan data publik. `GET/PUT /api/v1/me/kitchen` dan `GET/PATCH /api/auth/me` memerlukan token Bearer serta membatasi data ke pemilik token. Migrasi berada di `migrations/`; `backend.seed` hanya menambahkan data contoh yang belum ada agar perubahan database tetap terjaga.

Katalog memakai ID bahan tetap dari database. Harga minimum/maksimum dihitung dari harga BPS 2025 dan konversi per satuan; API menyertakan kuantitas/satuan referensi, sumber, wilayah, periode observasi, tanggal pembaruan, serta sumber dan faktor konversi. Nutrisi bahan memakai TKPI 2020 dan BDD; nutrisi resep dihitung per porsi. Bahan tanpa harga positif, konversi, nutrisi, atau provenance lengkap—serta resep yang merujuk bahan tersebut—tidak masuk katalog optimizer. Perubahan katalog di database tidak mengubah algoritme optimizer. `POST /api/v1/plans/optimize` (publik, dipakai juga oleh mode demo) menerima peserta, durasi, anggaran, stok, dan preferensi, lalu mengembalikan menu yang direkomendasikan serta alternatif termurah.

## Asisten kuliner (opsional)

Asisten menjawab pertanyaan resep, teknik memasak, penyimpanan/penggantian bahan, serta rencana aktif. Retrieval memakai maksimal tiga resep katalog yang dimuat dari API database saat server dimulai. Pertanyaan, konteks resep, dan jadwal rencana dikirim ke provider LLM; jangan kirim informasi kesehatan atau data sensitif.

Isi `LLM_PROVIDER`, `LLM_API_URL`, `LLM_API_KEY`, dan `LLM_MODEL` di `.env`. `LLM_PROVIDER` bernilai `openai` (bawaan) atau `gemini`; Gemini punya kuota gratis dengan key dari Google AI Studio, memakai URL `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` dan model seperti `gemini-3.5-flash-lite`. Pada kuota gratis, Google dapat memakai isi permintaan untuk meningkatkan produknya. Setelah itu jalankan `pnpm api` setelah backend siap. Vite meneruskan `/api/assistant/recipes` ke `127.0.0.1:8787`. API dapat berjalan tanpa key, tetapi jawaban yang memerlukan model akan gagal dengan pesan konfigurasi. Kunci LLM hanya berada di server. Mulai ulang assistant setelah katalog berubah.

Stok, preferensi, dan anggaran tidak dikirim ke provider. Asisten tidak menilai alergi/kondisi medis, memberi klaim gizi, atau menghitung harga. Pembatas permintaan saat ini berlaku per alamat pada satu proses.

## Mengubah komponen

Lihat [panduan komponen dan arsitektur](docs/KOMPONEN.md). Halaman/dialog memakai lazy loading; optimasi menu berjalan di backend (`backend/optimizer.py`).

```sh
pnpm blocks                 # Semua blok komponen
pnpm blocks Navbar          # Navigasi beranda dan aplikasi
pnpm blocks MealCard        # Kartu menu
pnpm blocks planning        # Modul perencanaan
```

## Perhitungan

- Kuantitas resep tersimpan per porsi dan diskalakan sesuai jumlah orang.
- Stok dialokasikan sekali secara kronologis; hanya kekurangan masuk daftar belanja dan biaya.
- Harga memakai rentang per satuan; batas atas menentukan kelayakan anggaran.
- Optimizer memakai CP-SAT (Google OR-Tools). Variabelnya jumlah penyajian tiap resep per waktu makan; kendalanya satu resep per waktu makan per hari dan pembelian = kebutuhan − stok (tidak negatif). Tahap pertama meminimalkan batas atas biaya; bila masih melebihi anggaran, rencana dinyatakan tidak layak dan alternatif termurah ditampilkan. Bila layak, dalam anggaran optimizer berturut-turut memaksimalkan variasi resep, meratakan pengulangan, mengutamakan bahan disukai, memaksimalkan protein, lalu meminimalkan biaya. Tiap tahap dibatasi 0,8 detik (NFR-001: ≤ 5 detik). Katalog memuat 21 bahan dan 15 resep (lima per waktu makan), termasuk pilihan vegetarian, vegan, dan bebas ikan/telur.
- Pantangan, pola makan, dan alergi wajib dikecualikan; favorit hanya preferensi lunak. Vegetarian mengecualikan bahan bertanda `meat`; vegan mengecualikan semua bahan bertanda `animal` (termasuk telur).
- Gizi per orang per hari dibandingkan dengan AKG Permenkes 28/2019 sesuai kelompok umur dan jenis kelamin yang dipilih pada langkah pertama. Ini informasi umum, bukan saran medis.
- Jika katalog berubah, dapur akun yang merujuk bahan atau resep yang sudah dihapus dibersihkan otomatis saat dimuat. Token yang kedaluwarsa mengarahkan pengguna ke halaman masuk.
- Centang belanja tidak mengubah stok atau kebutuhan. Pembelian aktual tidak tersedia.

## Sumber data dan foto

Harga memakai _Statistik Harga Konsumen Perdesaan Kelompok Makanan 2025_, BPS, Publikasi 06200.26006, tabel 1.1, 1.9, 1.12, 1.16, 1.20, 1.41, 1.49, 1.50, 1.51, 1.52, 1.53, 1.57, 1.58, 1.61, 1.63, 1.64, 1.65, 1.70, 1.79, 1.82, dan 1.83: [publikasi BPS](https://www.bps.go.id/id/publication/2026/04/24/bf06c6b8d3adfdefce0a9032/statistik-harga-konsumen-perdesaan-kelompok-makanan-2025.html). Nutrisi mengacu pada TKPI 2020, Kementerian Kesehatan RI: [katalog resmi](https://repository.kemkes.go.id/book/668). Konversi telur dan BDD disimpan bersama provenance API. Harga adalah estimasi agregat, bukan harga aktual toko.

Cara data diambil (lihat `backend/seed.py`): harga minimum/maksimum adalah harga bulanan nasional perdesaan terendah dan tertinggi Januari–Desember 2025 pada tabel BPS terkait. Nilai gizi per 100 g BDD dibaca dari kode TKPI 2020 yang tercatat pada tiap bahan (misalnya `HR002` telur ayam ras, `CP061` tahu mentah). Sel TKPI yang diarsir (nilai imputasi) dan tidak terbaca pada pindaian tidak dipakai; satu-satunya pengecualian adalah serat kubis (`DR114`) yang diambil dari USDA FoodData Central 169975 dan dicatat pada sumber gizinya. Ikan kembung (`GR050`) tidak memiliki data serat di TKPI dan dicatat 0 g. Varietas yang dipilih: pisang ambon (`ER074`), terung panjang (`DR159`), sawi hijau sebagai caisin (`DR016`), daging ayam utuh (`FR005`, BDD 58%). Minyak, garam, dan bumbu belum termasuk dalam biaya maupun gizi. Migrasi `0004_catalog_corrections` memperbaiki kode dan nilai bahan lama yang tidak sesuai TKPI.

Foto hanya ilustrasi; pelengkap foto tidak selalu termasuk komposisi resep. Tinjau lisensi sebelum penggunaan komersial.

- Nasi goreng: https://pupswithchopsticks.com/nasi-goreng-indonesian-fried-rice/
- Soto: https://www.orami.co.id/tools/resep/resep-soto-ayam-bumbu-kuning
- Tahu wortel: https://cookpad.com/id/resep/2031291 (Andry)
- Ayam kecap: https://karawangpost.pikiran-rakyat.com/resep/pr-14210077721/resep-ayam-kecap-sederhana-yang-mantap
- Tempe: https://www.briliofood.net/resep/10-resep-olahan-tempe-bakar-enak-dan-simpel-210606l.html
- Sup sayur: https://cookpad.com/id/resep/13177509 (Oci)
- Nasi tempe: https://toasttohome.com/tempeh-recipe/
- Bubur sayur: https://aromaresepmasakan.blogspot.com/2021/07/29-resep-bubur-nasi-campur-sayur.html (foto Cookpad)
