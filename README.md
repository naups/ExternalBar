# ExternalBar v1.3.2

Ekstensi **Manifest V3** (Chrome, Brave, Edge, Vivaldi) yang mengubah perilaku Omnibox dan New Tab bawaan Chromium menjadi gaya **Zen Browser / Firefox AwesomeBar / Arc Command Bar**.

## Pembaruan v1.3.2
- **Default `backdropBlur: false` (Heavy-Workload Friendly)**: Overlay kini non-blur secara bawaan untuk mengurangi beban GPU compositor; efek kaca tetap dapat diaktifkan dari menu `⚙️` dan mengikuti `prefers-reduced-transparency` serta `prefers-reduced-motion`.
- **Audit Hardening & Performa**: Perbaikan ReDoS `rgb`/`hsl`, batas rekursi/panjang `evaluateMath`, lone-surrogate `URIError`, `use_dynamic_url: true` + `chrome.runtime.getURL("_favicon/")`, fallback `copyToClipboard()` dalam modal `<dialog>`, guard IME (`isComposing`/`229`), lazy CSS & non-HTML bailout, deduplikasi in-flight cache + epoch guard, `history.onVisitRemoved`, `windows.onRemoved`, guard `tabs.onCreated`/`onUpdated`/`onActivated`, allowlist + cooldown FX, eviksi parsial `urlMetaCache`, optimasi hot-loop `rankCandidates`, serta `DocumentFragment`/event delegation pada list hasil.

## Pembaruan v1.3.1
- **Anti Focus-Stealing pada Textbox & Modal Website**: Overlay in-page kini dirender dalam native Top-Layer `<dialog>.showModal()` disertai capture-phase focus & keyboard shield (`focus`/`focusin`/`blur`/`focusout`/`beforeinput` di `document_start`) serta `window.focus()`, sehingga mengetik di kotak email, modal Focus-Trap (Radix/MUI/React), native `<dialog>.showModal()`, `window.onfocus`, maupun cross-origin `<iframe>` tidak lagi mencuri input saat ExternalBar dibuka.

## Pembaruan v1.3.0
- **Stabilitas Keyboard & Navigasi**: Guard `Alt+ArrowLeft/Right` mencegah Back/Forward saat modifier `Alt` ter-latch, pelepasan `keyup` modifier tidak ditelan, pembersihan overlay otomatis pada `pagehide`/`pageshow` (anti-beku BFCache), isolasi capture-phase penuh di `window`, serta isolasi keyboard di form Custom Bang Settings (`Tab`/`Enter` bekerja normal di dalam form).
- **Performa SQLite FTS & Kurs Non-Blocking**: Panggilan `chrome.history.search` dilewati saat seluruh history sudah termuat di memori RAM (`< 1000` entri) dan di-cache secara LRU untuk history besar — memangkas lonjakan latensi 130–295 ms saat mengetik cepat. Kurs FX kini memakai *stale-while-revalidate* non-blocking dengan deduplikasi request.
- **Keamanan & Polish UI**: Normalisasi + validasi protokol `http(s)://` pada Custom Bang, layout Settings drawer responsif anti-terpotong pada viewport kecil, pilihan **Tema Manual** (`Auto / Terang / Gelap`), sinkronisasi preview URL saat hover mouse, toast sukses untuk Quick Actions (`>mute`, `>pin`, `>bookmark`), penyaringan URL internal pada New Tab & `>reopen`, serta pengecualian tab aktif sendiri pada mode overlay `Ctrl+T`.
- **Ikon Khusus Fitur & Brand Bangs**: Seluruh aksi cepat (`>`), kalkulator, konverter unit/FX, micro-tools dev, tab baru ditutup (`↺`), dan seluruh Search Bangs (`!gh`, `!yt`, `!w`, `!rd`, `!g`, `!mdn`, `!npm`, `!maps`, `!tr`, serta favicon otomatis untuk bang kustom) memiliki ikon vektor/brand tersendiri.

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

## Mengaktifkan Shortcut Current Tab Bar di Brave (Sekali Saja — 10 Detik)
Di Windows, **`Ctrl+L`** adalah pilihan paling stabil (bebas konflik menu bar `Alt` Windows):
1. Buka `brave://settings/system/shortcuts`, cari **Focus location**, lalu hapus **`Ctrl + L`** (biarkan `F6` atau `Alt + D` sebagai cadangan Omnibox bawaan).
2. Buka `brave://extensions/shortcuts`, cari **ExternalBar → Open ExternalBar for Current Tab**, lalu tekan **`Ctrl + L`**.
3. Jika tetap ingin memakai **`Alt + D`**, pastikan **`Alt + D`** dihapus terlebih dahulu dari **Focus location** di `brave://settings/system/shortcuts`. Untuk **`Ctrl + T`**, kosongkan shortcut *Open New Tab Bar* di `brave://extensions/shortcuts` agar Zen Mode (`interceptCtrlT`) bekerja tunggal tanpa bentrok.
