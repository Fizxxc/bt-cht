# BT QR Chat

Aplikasi chat dan panggilan offline via Bluetooth dengan QR Code, enkripsi AES-256-GCM, dan tanpa database.

## Fitur

### QR Code Messaging (Prioritas)
- **Text ke QR**: Ketik pesan, QR code otomatis update setiap 1 detik (dapat diatur)
- **Suara ke QR**: Gunakan mikrofon untuk mengubah suara menjadi teks, lalu ke QR code
- **Scanner QR**: Scan QR code dari orang lain, pesan otomatis terdekripsi
- **Enkripsi AES-256-GCM**: Semua pesan dienkripsi sebelum diubah ke QR

### Bluetooth Chat & Call
- Scan dan hubungkan perangkat Bluetooth
- Jarak: ~125 meter per hop
- Relay otomatis untuk jaringan mesh
- Fitur call dan chat via BLE

### Privacy & Security
- Tanpa database - semua data di localStorage
- Enkripsi AES-256-GCM
- Hapus semua data lokal kapan saja
- Export/Import data untuk backup

## Cara Pakai

1. Buka `index.html` di browser (Chrome/Edge/Firefox)
2. Untuk offline: buka Settings > Install / Add to Home Screen
3. Ketik pesan di textarea - QR akan otomatis ter-update
4. Gunakan tombol 🎤 untuk input suara
5. Gunakan tombol 📷 untuk scan QR dari orang lain
6. Data terenkripsi dan disimpan di perangkat Anda

## Deploy ke Vercel

1. Push project ini ke GitHub/GitLab/Bitbucket
2. Import repository di Vercel
3. Vercel otomatis detect sebagai static site
4. Deploy — app akan tersedia di `https://<project-name>.vercel.app`
5. Pastikan deployment menggunakan HTTPS (Vercel default HTTPS)

Catatan: Bluetooth dan kamera hanya jalan jika diakses via HTTPS atau localhost. Vercel default sudah HTTPS, jadi aman.

## Browser Support

- **Chrome 83+** (Android/Desktop): penuh - QR scanner, Bluetooth, Speech Recognition
- **Edge 83+** (Android/Desktop): penuh
- **Safari 15.4+** (iOS/macOS): QR scanner + kamera, tanpa Web Bluetooth dan Speech Recognition
- **Firefox**: parsial - QR scanner via fallback, tanpa Bluetooth dan Speech Recognition

## Teknis

- **Frontend**: HTML5 + CSS3 + Vanilla JavaScript
- **QR Generator**: Custom implementation (ISO/IEC 18004)
- **Encryption**: Web Crypto API (AES-256-GCM)
- **Scanner**: Barcode Detection API (native) + manual paste fallback
- **Voice**: Web Speech API
- **Bluetooth**: Web Bluetooth API
- **Offline**: Service Worker + Cache API
- **Storage**: localStorage (no database)

## Catatan

- Web Bluetooth memerlukan HTTPS atau localhost, dan hanya tersedia di Chrome/Edge
- Kamera untuk scanner memerlukan HTTPS atau localhost
- Speech Recognition memerlukan Chrome/Edge
- Untuk testing, gunakan `npx serve` atau `python -m http.server`
- QR scanner menggunakan `BarcodeDetector` API dengan fallback manual paste
