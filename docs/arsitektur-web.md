# Arsitektur & Perkembangan Web ReconShield

> **Terakhir diperbarui:** 2 Desember 2026 (migrasi eksekutor A2)
> **Tujuan dokumen:** menjadi patokan tunggal untuk pengerjaan web — apa yang sudah ada, dari mana asalnya di proposal, dan bagaimana web terhubung ke `reconshield-ml` serta MikroTik.

---

## 1. Ringkasan dalam satu paragraf

Web ReconShield adalah **dashboard admin** untuk insiden reconnaissance. Ia **tidak** melakukan inferensi sendiri: klasifikasi datang dari pipeline Python (`reconshield-ml`), hasilnya dibaca web dari database MySQL, lalu admin memutuskan mitigasi. **Eksekutor otomatis adalah Python (A2)**: `pipeline/responder.py` menulis tarpit ke RouterOS melalui guard + rate-limit + claim DB, sedangkan web tetap menjadi control plane dan pemilik aksi **manual** (approval/tarpit/release/verify). Kedua penulis memakai guard, protected networks, unique approval, audit, dan verifikasi yang sama. Uji nyata di perangkat hAP lite 6.48.6 masih terpisah.

```
MikroTik (NetFlow)  →  reconshield-ml (RF + responder)  →  MySQL  →  reconshield-web  →  Admin
                                      │                        ↑                         │
                                      └── auto write ──────────┘                         │
                    web manual ── guard + gate + rate-limit ──→ RouterOS API ──→ address-list / action=tarpit
```

---

## 2. Peta proposal → web

| Butir proposal (§6.2) | Wujud di web | Status |
|---|---|---|
| 6. Keputusan otomatis → mitigasi | `reconshield-ml/pipeline/responder.py`: Automatic → tarpit, Manual → approval; web `tarpit-worker.ts` legacy off by default | Kode selesai (uji lab menyusul) |
| 7–8. Generate aturan Dynamic Tarpit + RouterOS API | `mikrotik-service.ts` + `mikrotik-binary-service.ts` (add/remove address-list port 8728) + guardrail `tarpit-guard.ts` + rate-limit `rate-limit.ts`, gerbang `RECONSHIELD_ENABLE_ROUTER_WRITES` | Kode selesai, uji perangkat belum |
| 9. Catat log insiden ke database | `detections`, `evidence`, `audit_entries` | Selesai |
| 10. Web dashboard monitoring | `/dashboard`, `/threat-logs`, `/active-tarpit`, `/approvals`, `/ml-performance`, `/settings` | Selesai (polling 5–10 dtk, B2) |
| 11. Visualisasi log intervensi & alert | tabel insiden, audit, notifikasi topbar (dari DB) | Selesai |
| 12. Efektivitas tarpit | belum — butuh instrumen A9 | Belum (bagian MikroTik) |
| 14. Database MySQL | MySQL 8.4 + Prisma 7 (`@prisma/adapter-mariadb`) | Selesai |

---

## 3. Lapisan aplikasi

| Lapisan | Lokasi | Tanggung jawab |
|---|---|---|
| Halaman (App Router) | `src/app/(console)/*` | Server Component tipis, hanya merangkai view |
| View (client) | `src/components/*-view.tsx` | Interaksi admin, state formulir, modal |
| API route | `src/app/api/**/route.ts` | Batas HTTP; validasi input, panggil service |
| Service | `src/services/security-service.ts` | Orkestrasi sumber data + kebijakan fallback |
| Repository | `src/db/repositories/*.repo.ts` | Satu-satunya tempat query Prisma |
| Database | `prisma/schema.prisma` | Kontrak data; migration di `prisma/migrations/` |

**Aturan penting:** view tidak boleh memanggil Prisma. Repository tidak boleh tahu HTTP. Service tidak boleh memformat tampilan.

### Endpoint

| Endpoint | Fungsi |
|---|---|
| `GET /api/overview` | Agregat dashboard + deteksi/tarpit/layanan |
| `GET /api/traffic?range=1h|24h|7d` | Deret waktu deteksi dari DB |
| `GET /api/detections` | Daftar insiden |
| `GET /api/evidence/[detectionId]` | Snapshot bukti klasifikasi |
| `GET/PUT /api/settings` | Kebijakan mitigasi (baca/ubah + audit) |
| `GET/POST /api/approvals` | Daftar/buat permintaan persetujuan |
| `PATCH /api/approvals/[id]` | Setujui/tolak + audit; approve mengeksekusi tarpit (A4) |
| `GET /api/tarpit` | Daftar tarpit |
| `POST /api/tarpit` | Terapkan tarpit untuk satu `detectionId` (A4) |
| `DELETE /api/tarpit/[ip]` | Release: hapus address-list RouterOS + status DB + audit |
| `POST /api/tarpit/[ip]` | Verifikasi terhadap address-list |
| `GET /api/system`, `/api/system/history` | Resource router + riwayat CPU/memori |
| `GET /api/health` | configured + reachable + latency |
| `GET /api/reports/incidents?period=7d` | Laporan PDF (pdfkit) |

---

## 4. Model data

| Model | Isi | Catatan |
|---|---|---|
| `Detection` | insiden hasil klasifikasi | ditulis oleh pipeline ML |
| `Evidence` | 16 fitur + confidence + versi model/policy + arah flow | 1:1 dengan Detection |
| `TarpitEntry` | IP, durasi, `expiresAt`, status | status: Pending/Active/Released/Expired/Verified |
| `Approval` | permintaan persetujuan mode manual | status: pending/approved/rejected/cancelled |
| `AuditEntry` | jejak tindakan admin | `action` + `target` + `reason` |
| `MitigationSetting` | satu baris kebijakan | berbatas, bukan optimasi |
| `RouterSample` | sampel CPU/memori router | retensi 6 jam |
| `ModelEvaluation`, `FeatureImportance` | metrik model | ditulis `sync_metrics_db.py` |
| `ServiceStatus`, `User` | status layanan, akun | `User` belum dipakai (auth ditunda) |

---

## 5. Hubungan dengan `reconshield-ml`

**Arah data: ML → database → web.** Web tidak memanggil model.

| Hal | Detail |
|---|---|
| Transport | MySQL langsung; Python memakai PyMySQL (`config.connect_database`) |
| Lokasi kode | `reconshield-ml/pipeline/detect.py` menulis `detections` |
| ID insiden | `INC-####` dialokasikan dengan `GET_LOCK` (aman multi-writer) |
| Metrik | `training/sync_metrics_db.py` menulis `model_evaluations` + `feature_importances` |
| Opsional | `PYTHON_ML_API_URL` dipakai web hanya untuk membaca `/model/metrics` bila DB kosong |
| Bukti klasifikasi | Python **menulis `evidence`** — satu baris per insiden, dalam transaksi yang sama dengan `detections` (16 fitur, `modelName`/`modelVersion` dari nama artefak, `policyVersion`/`policySnapshot` dari `mitigation_settings`) |

**Penulis `evidence` (diputuskan):** pipeline ML. `detect.py` mengisi `features` (16 fitur
per-flow), `modelName`/`modelVersion` (dari nama file `.joblib` yang di-serve), dan
`policyVersion` (`policy-YYYY-MM-DD` dari `mitigation_settings.updatedAt`) + `policySnapshot`
(mode, ambang, durasi, batas entri, address-list). Web hanya membaca; seed tetap mengisi
contoh untuk data demo.

---

## 6. Hubungan dengan MikroTik

**Web adalah satu-satunya pemegang kredensial router.** Kredensial tidak pernah ke browser.

| Fungsi | Transport | Status |
|---|---|---|
| Baca address-list | API biner 8728 (`node-routeros`) | Ada, belum diuji perangkat |
| Baca `/system/resource` | API biner 8728 | Ada, dipakai health check |
| Tambah/hapus address-list | API biner 8728 | Ada, **digerbangi** `RECONSHIELD_ENABLE_ROUTER_WRITES` + rate-limit `RECONSHIELD_MAX_ROUTER_WRITES_PER_MINUTE` |

**Pemisahan tanggung jawab:**

- **Web**: kebijakan, audit, bukti, approval, status DB, laporan.
- **Bagian MikroTik**: rule `action=tarpit`, uji nyata tambah/hapus, BB-N, A9.

**Sumber kebenaran:** status mitigasi di **database**; router adalah objek verifikasi. Jangan menampilkan isi router sebagai kebenaran tunggal, karena kegagalan baca router bukan berarti tidak ada mitigasi.

Panduan langkah demi langkah: `docs/handoff-mikrotik.md`.

---

## 7. Batasan yang disepakati

1. **Auth di luar lingkup.** Jaringan lokal tertutup; aktor audit `admin lokal`; `administratorId` nullable. Opsi token admin disiapkan bila pembimbing meminta.
2. **Write path default mati.** Harus diaktifkan eksplisit dan hanya untuk uji lab.
3. **Bukan optimasi otomatis.** Kebijakan berbatas: ambang 60–99, durasi 15/60/240/360 menit, maksimum ≤720 menit, entry 10–100.
4. **Bukti, bukan alasan native.** Evidence = snapshot fitur + confidence + versi; bukan penjelasan internal Random Forest.
5. **Tarpit bukan pembakar CPU.** Klaim aman: menurunkan laju dan efisiensi reconnaissance.
6. **Selisih testbed (A19).** Proposal: CHR + RouterOS v7; lab: hAP lite + 6.48.6.
7. **Realtime = polling.** Sejak 13 Nov (B2) view hidup memakai `useApiResult(path, { refreshMs })` (5–10 dtk) — belum SSE/WebSocket.
8. **Eksekutor otomatis = Python (A2).** `reconshield-ml/pipeline/responder.py` mengeksekusi otomatis; web `services/tarpit-worker.ts` hanya legacy dan off by default (`RECONSHIELD_ENABLE_LEGACY_WORKER="true"` untuk rollback). Keduanya tunduk pada guardrail + `RECONSHIELD_ENABLE_ROUTER_WRITES` + batas tulis/menit + protected networks. Mode Manual membuat approval, bukan mengeksekusi otomatis.

---

## 8. Alur kerja yang disarankan

1. Admin membuka dashboard → angka dari agregat DB (`scoped:false` bila dari DB).
2. Insiden masuk dari pipeline ML → tampil di Log Ancaman.
3. Admin membuka detail → melihat **bukti klasifikasi** 16 fitur.
4. Mode Manual → insiden masuk **Pusat Persetujuan** → admin setujui/tolak (audit); approve mengeksekusi tarpit ke router.
5. Mitigasi aktif → tampil di Tarpit Aktif beserta `expiresAt`.
6. Admin dapat **Verifikasi** (cocokkan dengan router) dan **Lepas** (hapus address-list + status DB + audit).
7. Dari Log Ancaman, insiden reconnaissance dapat dimitigasi manual (`POST /api/tarpit`).
8. Laporan PDF diunduh untuk lampiran/bimbingan.

---

## 9. Pengembangan berikutnya (urut)

| Prioritas | Item | Pemilik |
|---|---|---|
| 1 | Uji `action=tarpit` + gerbang write (BB-D9) | bagian MikroTik |
| 2 | BB-N (Nmap/Hping3) + A9 (angka efektivitas) | bagian MikroTik |
| 3 | ~~Pipeline ML menulis `evidence`~~ ✅ 13 Nov — `pipeline/detect.py` | ML |
| 4 | ~~Loop otomatis: worker detection `Pending` + auto mode~~ ✅ 2 Des — pindah ke `reconshield-ml/pipeline/responder.py` (A2); worker web legacy | Python |
| 5 | ~~Realtime polling~~ ✅ 13 Nov — `useApiResult` `refreshMs` (B2); SSE/alert masih opsi | web |
| 6 | Auth/token admin (opsional, setelah bimbingan) | web |

---

## 10. Perintah harian

```powershell
# MySQL harus hidup (Laragon)
corepack pnpm dev
corepack pnpm lint      # tsc --noEmit
corepack pnpm test      # vitest run (47 test: policy, validasi, label, format, rate-limit, tarpit-guard)
corepack pnpm build
corepack pnpm db:generate
corepack pnpm db:migrate
corepack pnpm db:seed
```
