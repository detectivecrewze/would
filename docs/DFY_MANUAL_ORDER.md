# Confession — pesanan Terima Jadi manual

Implementasi di atas rilis produk `714a273`; Aldo telah mengizinkan push/deploy fitur manual ini. Form website tetap memakai kontrak rilis tersebut. Working tree awal `Desktop/crush-note` berisi pilot musik dan perubahan lama; jangan menyalin seluruh tree itu ke rilis. Versi deployment dan bukti pemeriksaan dicatat di `Valentine-Platform/docs/confession-dfy/manual-release/`.

## Alur admin

Admin → Antrean bahan customer → **Buat Pesanan Terima Jadi**. Isi nama customer dan WhatsApp, lalu **Buat & dapatkan link form**. Salin link form untuk dikirim lewat chat setelah pembayaran manual dikonfirmasi. **Buka Studio** membuat akses internal melalui endpoint admin yang sudah ada. Tidak ada checkout, transaksi D1, email atau pesan WhatsApp yang dibuat oleh fitur ini.

Nama pemesan hanya masuk metadata admin; pengirim/penerima gift tetap kosong sampai diisi customer. Nomor WhatsApp diprefill di bagian kontak form. Foto, MP3, isi surat dan nama dari demo tidak disalin. Order bertanda **Pesanan manual** masuk antrean dan Detail Order yang sama. Link dapat disalin lagi melalui Detail Order → Salin link form.

Form, upload, submit, perbandingan/import terpilih, Studio, publish dan riwayat/reopen memakai pipeline intake yang sama dengan pesanan website. Submit customer tidak mengganti draft Studio atau gift terbit. Tombol **Buat gift baru** tetap memakai alur legacy/Self Edit.

## Endpoint dan penyimpanan

`POST /api/admin/orders/manual` — admin-only, intake feature guard dan CORS yang sama. Body hanya `requestId` (UUID), `customerName` (1–80 karakter), `customerWhatsapp` (format telepon, 7–15 digit). Browser tidak dapat memilih project/order ID atau menyatakan pembayaran lewat payload ini.

ID operation menghasilkan namespace project dan order manual tersendiri. `manual-order:<requestId>` menyimpan intent/fingerprint untuk retry. Bootstrap hanya mengisi key yang masih kosong: metadata, draft Studio, hash token Studio, draft form, hash akses form, lalu `dfy-order` sebagai index terakhir. Kegagalan di tengah dapat dilanjutkan dengan operation yang sama; replay tidak mereset status, token Studio, submission, revisi atau edit manual. Konflik fingerprint/ownership ditolak. Tidak mengonversi project/order lama menjadi pesanan manual.

Respons admin memberi `projectId`, `orderId`, `source: manual`, `customerName`, `formUrl` dan status idempotency. Tidak memberi link Studio melalui link form. Kontak/nama pemesan disimpan di record order privat, tidak pada project gift. Tidak ada migrasi D1, binding, secret, atau service baru.

Client menahan request ID dan input pending di sessionStorage sebelum mengirim, mengunci input selama retry, memulihkan percobaan yang belum terkonfirmasi setelah refresh, dan tidak membuat operation baru otomatis. Sesudah sukses, pending dibersihkan. Link form pada bukti screenshot dimask.

Tetap KV sesuai keputusan Aldo: intent/mutex bukan transaksi/CAS lintas lokasi Cloudflare. Unit dan emulator menguji retry/faults/concurrency pada satu isolate. Jangan mengklaim jaminan distributed locking. Cek remote kembali saat rilis baru diizinkan.

## Pengujian lokal

`node --test tests/*.test.mjs worker/*.test.mjs` dari repo produk. Tambahan test mencakup auth, validasi, bootstrap, konflik, partial failure di setiap key, lost ACK, retry sesudah submit/reopen, isolasi pesanan website/Self Edit.

Konfigurasi emulator dan browser QA: `Valentine-Platform/tmp/confession-manual/`. Worker `5347`, frontend `5346`, state KV/R2 lokal terpisah. `wrangler dev --local` saja; jangan `--remote`. Script preview mem-proxy API/media hanya ke loopback. Bukti: `Valentine-Platform/docs/confession-dfy/manual/`.

Rilis hanya Worker produk dan frontend Confession dari perubahan terisolasi. Storefront/gateway tidak membutuhkan deployment untuk fitur manual ini. Pertahankan semua secrets/bindings dan feature flag intake yang sudah live. Verifikasi ulang endpoint manual di sandbox terpisah sebelum produksi, lalu gunakan fixture QA sendiri untuk pemeriksaan live.
