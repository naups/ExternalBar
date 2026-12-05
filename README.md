# ExternalBar v1.1

Ekstensi **Manifest V3** (Chrome, Brave, Edge, Vivaldi) yang mengubah perilaku Omnibox dan New Tab bawaan Chromium menjadi gaya **Zen Browser / Firefox AwesomeBar / Arc Command Bar**.

## Pembaruan v1.1
- **Eksekusi `Enter` Deterministik saat Ketik Cepat**: Mencegah *race condition* ketika pengguna mengetik cepat lalu langsung menekan `Enter` (tidak lagi salah mengeksekusi item histori lama dari daftar sebelum kueri selesai).
- **Fokus & Transisi `Ctrl+T` Lebih Cepat**: Mengaktifkan kembali tab asal dan fokus input secara instan tanpa menunggu muat pengaturan, daftar histori, atau pembacaan CSS berulang.
- **Optimasi Mesin Ranking**: Memoisasi parsing URL dan pra-kompilasi *token matcher* per kueri agar pengetikan tetap responsif.

## Fitur Utama
- **Floating Search Bar di Tengah (`Ctrl+T` & `Alt+D`)**:
  - **`Ctrl+T`**: Menampilkan *search bar* bersih di tengah layar tanpa sampah berita/iklan dan tanpa meninggalkan tab kosong bila dibatalkan (`Esc`). Dilengkapi toggle 1-klik (`⚙️`) antara *Overlay di halaman aktif* atau *Halaman New Tab minimalis*.
  - **`Alt+D` (Current Tab Bar)**: Menampilkan *search bar* di atas tab aktif dengan URL halaman langsung terblok otomatis (`Ctrl+C` untuk salin, atau langsung ketik untuk berpindah situs/pencarian di tab saat ini).
- **Bebas Search Bar Poisoning**:
  - 0 saran *autocomplete* liar dari mesin pencari.
  - Otomatis membuang riwayat halaman hasil pencarian (`google.com/search?q=...`, Brave Search, Bing, DuckDuckGo) dari daftar saran.
  - Penalti otomatis untuk judul SPA rusak seperti `undefined Chapter undefined` agar judul asli selalu unggul.
- **Bookmark-First & Algoritma *Frecency* (Firefox Places)**:
  - *Bookmark* (`★`) dan *Open Tab* (`Switch to Tab →`) selalu diprioritaskan dan tidak pernah tergeser oleh situs baru atau domain lama yang sudah ditinggalkan.
  - Pencarian *multi-token* bebas urutan pada **Judul Halaman + URL** (contoh: ketik `docs 61` atau `lazy guide` untuk menemukan judul halaman meskipun URL berupa UUID acak).
- **Operator Cepat & Pembersih History Khas Firefox**:
  - `* kata` → Khusus Bookmark
  - `% kata` → Khusus Tab Terbuka (*Switch to Tab*)
  - `^ kata` → Khusus History
  - `? kata` → Paksa cari di *Default Search Engine*
  - `Shift+Delete` → Hapus item URL yang sedang disorot langsung dari history browser.
  - `Alt+Enter` / `Ctrl+Enter` → Balik target pembukaan (Tab Baru ↔ Tab Saat Ini).

## Cara Instalasi (Load Unpacked)
1. Buka `brave://extensions` (atau `chrome://extensions`).
2. Aktifkan **Developer mode** di pojok kanan atas.
3. Klik **Load unpacked** lalu pilih folder `ExternalBar` ini.

## Mengaktifkan Shortcut `Alt+D` Murni di Brave (Sekali Saja — 10 Detik)
Secara bawaan Chromium mengunci `Alt+D` ke Omnibox atas. Di Brave Anda dapat memindahkannya penuh ke ExternalBar:
1. Buka `brave://settings/system/shortcuts`, cari **Focus address bar**, lalu klik ikon hapus pada `Alt + D` (biarkan `Ctrl + L` atau `F6` sebagai cadangan jika perlu).
2. Buka `brave://extensions/shortcuts`, cari **ExternalBar → Open ExternalBar for Current Tab**, lalu tekan `Alt + D`.
