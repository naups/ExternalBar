# ExternalBar v1.2

Ekstensi **Manifest V3** (Chrome, Brave, Edge, Vivaldi) yang mengubah perilaku Omnibox dan New Tab bawaan Chromium menjadi gaya **Zen Browser / Firefox AwesomeBar / Arc Command Bar**.

## Pembaruan v1.2
- **Kalkulator Math Lokal (0ms, CSP-Safe)**: Mendukung `+ - * / ^ %`, persen (`150 + 10%`, `20% of 500`), serta fungsi ilmiah dasar (`sqrt`, `pow`, `sin`, `cos`, `tan`, `log`, `ln`, `pi`, `e`). Menekan `Enter` menyalin hasil sekaligus mengganti input dengan angka hasil agar bisa langsung lanjut menghitung.
- **Color Picker & Konverter**: Perintah `>color` membuka **Eyedropper** native untuk mengambil warna dari layar ke clipboard; mengetik `#hex`, `rgb(...)`, atau `hsl(...)` menampilkan pratinjau warna + konversi HEX/RGB/HSL instan.
- **Browser Quick Actions (`>` Command Palette)**: `>mute`, `>pin`, `>dup`, `>reopen`, `>copy`, `>copymd`, `>bookmark`, `>incognito`, `>reload`, `>close`, `>close-others`, dan halaman internal (`>downloads`, `>extensions`, `>shortcuts`, `>history`, `>settings`).
- **Unit & Currency Converter**: Konversi unit offline (`100 km to mi`, `32 c to f`, `256 mb ke gb`, `16px to rem`, `2.5 h to min`) serta konversi mata uang opsional (`usd to idr`, `0.24 usd to yuan`) dengan cache lokal 6 jam (*Rates by ExchangeRate-API*, dapat dimatikan di pengaturan `⚙️`).
- **Custom Search Bangs (`!`)**: Bawaan `!yt`, `!gh`, `!w`, `!wid`, `!rd`, `!g`, `!mdn`, `!npm`, `!maps`, `!tr`, plus form tambah/hapus bang kustom di menu `⚙️`.
- **Recently Closed Tabs (`Closed Tab ↺`)**: Mencari dan memulihkan tab yang baru ditutup langsung dari bar via `chrome.sessions`.
- **Dev Micro-Tools**: `>uuid`, konversi Unix timestamp ↔ tanggal (10/13 digit inline atau `>now`/`>ts`), serta `>b64` / `>b64d` dan `>url` / `>urld`.

## Fitur Utama
- **Floating Search Bar di Tengah (`Ctrl+T` & `Alt+D`)**:
  - **`Ctrl+T`**: Menampilkan *search bar* bersih di tengah layar tanpa sampah berita/iklan dan tanpa meninggalkan tab kosong bila dibatalkan (`Esc`). Dilengkapi toggle 1-klik (`⚙️`) antara *Overlay di halaman aktif* atau *Halaman New Tab minimalis*.
  - **`Alt+D` (Current Tab Bar)**: Menampilkan *search bar* di atas tab aktif dengan URL halaman langsung terblok otomatis (`Ctrl+C` untuk salin, atau langsung ketik untuk berpindah situs/pencarian di tab saat ini).
- **Keyboard URL Preview**: Navigasi `↑`/`↓`/`Tab` menampilkan URL penuh di kotak input dengan kursor di ujung akhir sehingga `Backspace` langsung mengedit ujung URL.
- **Bebas Search Bar Poisoning & Bookmark-First *Frecency***:
  - 0 saran *autocomplete* liar dari mesin pencari, membuang riwayat SERP, serta memberi penalti pada judul SPA `undefined`.
  - Operator filter cepat: `*` (Bookmark), `%` (Open Tab), `^` (History), `?` (Web Search), `>` (Quick Actions), `!` (Search Bangs), dan `Shift+Delete` (hapus 1 URL dari history).

## Cara Instalasi (Load Unpacked)
1. Buka `brave://extensions` (atau `chrome://extensions`).
2. Aktifkan **Developer mode** di pojok kanan atas.
3. Klik **Load unpacked** lalu pilih folder `ExternalBar` ini.

## Mengaktifkan Shortcut `Alt+D` Murni di Brave (Sekali Saja — 10 Detik)
Secara bawaan Chromium mengunci `Alt+D` ke Omnibox atas. Di Brave Anda dapat memindahkannya penuh ke ExternalBar:
1. Buka `brave://settings/system/shortcuts`, cari **Focus address bar**, lalu klik ikon hapus pada `Alt + D` (biarkan `Ctrl + L` atau `F6` sebagai cadangan jika perlu).
2. Buka `brave://extensions/shortcuts`, cari **ExternalBar → Open ExternalBar for Current Tab**, lalu tekan `Alt + D`.
