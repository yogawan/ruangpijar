# Rencana: NFT Achievement di Sui (Move) + Login Wallet Slush

Tanggal: 16 Desember 2026
Status: **Draft brainstorm** — dokumen perencanaan saja, belum ada dependency, kode, atau Move package yang dibuat.
Cakupan: lapisan Web3 tambahan (badge/achievement on-chain) di atas produk Web2 yang sudah ada. Ditulis supaya diskusi brainstorm sebelumnya gak hilang, bukan sebagai commitment untuk langsung eksekusi.

---

## 1. Ringkasan

- **Apa:** tiap kali `User.currentStreak` menembus milestone tertentu (7 / 30 / 90 hari check-in beruntun), user bisa klaim NFT badge di Sui — dimiliki wallet mereka sendiri, bukan sekadar flag di database kita.
- **Kenapa on-chain (bukan cuma kolom boolean di Mongo):**
  1. **Kepemilikan portable** — badge tetap eksis di wallet user walau RuangPijar ganti database atau tutup.
  2. **Verifiable tanpa percaya ke kita** — siapa pun (termasuk juri MindCraft) bisa cek di Sui Explorer bahwa badge itu beneran di-mint ke address tsb pada tanggal tsb, tanpa perlu percaya klaim dari API kita.
  3. Nilai ini **showcase/demo untuk narasi "Hybrid Web2+Web3"**, bukan kebutuhan fungsional inti produk — app harus tetap jalan penuh untuk user yang gak connect wallet sama sekali.
- **Yang TIDAK berubah:** Check-in, Jejak, Insight, Ruang tetap 100% Web2 di MongoDB Atlas. Tidak ada mood/stress/sleep/reflection yang pindah ke chain — itu data kesehatan mental sensitif dan sifat blockchain yang publik+immutable bertabrakan langsung dengan prinsip privasi produk ini.

## 2. Baseline — kondisi proyek saat ini

- `package.json` belum punya dependency Sui/wallet apa pun ini fitur baru dari nol, bukan nerusin sesuatu yang sudah ada.
- Streak sudah ada dan jalan: `User.currentStreak` + `User.lastCheckInAt` (`models/User.ts`), dihitung oleh `nextStreakState()` di `lib/streak.ts` setiap check-in masuk, dan direset oleh sweep `/api/cron/streak-check` kalau lewat `STREAK_GRACE_DAYS` (3 hari) tanpa check-in baru.
- Belum ada konsep "achievement/badge" sama sekali — tidak di model, tidak di UI.
- Auth saat ini: NextAuth v5 beta (`@/auth`, session dibaca lewat `lib/session.ts`) dengan Google OAuth + credentials (bcryptjs). Belum ada identitas wallet/alamat Sui di mana pun.
- Tidak ada automated test suite di proyek ini sama sekali (dicatat di README Roadmap). Artinya Move contract test (`sui move test`) akan jadi satu-satunya lapisan test otomatis di repo — perlu disiplin sendiri, gak ada konvensi existing buat dicontek.

## 3. Lingkup: apa yang di-chain-kan, apa yang tidak

| Data | Lokasi | Alasan |
| --- | --- | --- |
| Mood, energy, stress, sleep, reflection (`CheckIn`) | Tetap MongoDB | Data kesehatan mental sensitif; publik+immutable = pelanggaran privasi |
| Insight, Personalization | Tetap MongoDB | Turunan dari check-in, sama sensitifnya |
| Streak counter (`currentStreak`) | Tetap MongoDB | Perlu bisa dikoreksi (edit/delete check-in), on-chain gak bisa "dibetulkan" |
| **Achievement badge** (tier + tanggal earn) | **On-chain (Sui)** | Ini yang mau ditunjukin: kepemilikan + verifiability |
| Metadata badge (gambar, nama) | Bisa off-chain (pakai Sui `Display` standard nunjuk ke URL) atau fully on-chain tergantung kompleksitas yang mau diambil | Standar NFT di Sui lazim begini |

## 4. Arsitektur yang diusulkan

### 4.1 Login wallet (Slush)

- Pakai `@mysten/dapp-kit` (React provider + hooks resmi Sui) — kompatibel dengan Slush out of the box via wallet-standard.
- **Penting:** "connect wallet" bukan "login" dalam arti auth kalau cuma nyimpen address yang di-submit client. Supaya gak bisa dipalsuin (orang lain ngaku pakai address milik orang lain), perlu challenge-response: backend kasih nonce → user sign pakai wallet → backend verifikasi signature cocok sama address sebelum nyimpen ke `User.suiWalletAddress`.
- Connect wallet sifatnya **opt-in tambahan**, bukan pengganti NextAuth. User tetap login lewat email/Google seperti biasa; wallet cuma ditautkan ke akun yang sudah ada.
- Dependency tambahan yang kemungkinan perlu: `@mysten/dapp-kit`, `@mysten/sui`, dan `@tanstack/react-query` (peer dependency `dapp-kit` yang belum ada di proyek ini).

### 4.2 Move package — Badge object

Sketsa ilustratif (belum dikompilasi/diverifikasi terhadap Sui Move compiler aktual — baru arah struktur):

```move
module ruangpijar_badge::achievement {
    use sui::object::{Self, UID};
    use sui::transfer;
    use sui::tx_context::TxContext;

    /// Tanpa ability `store` — gak bisa dibungkus objek lain / ditransfer
    /// bebas, biar mendekati sifat "soulbound" (achievement pribadi).
    struct Achievement has key {
        id: UID,
        tier: u8,            // 1 = STREAK_7, 2 = STREAK_30, 3 = STREAK_90
        streak_at_mint: u64,
        earned_at_ms: u64,
    }

    public entry fun mint(
        tier: u8,
        streak_at_mint: u64,
        earned_at_ms: u64,
        recipient: address,
        ctx: &mut TxContext,
    ) {
        transfer::transfer(
            Achievement { id: object::new(ctx), tier, streak_at_mint, earned_at_ms },
            recipient,
        );
    }
}
```

Detail ability yang tepat buat soulbound (hilangin `store`, custom transfer policy, dll.) perlu riset/eksperimen Move lebih lanjut sebelum diklaim final.

### 4.3 Siapa yang mint — 3 opsi, perlu diputuskan

| Opsi | Cara kerja | Plus | Minus |
| --- | --- | --- | --- |
| **A. Custodial backend** | Backend pegang satu keypair Sui, auto-mint & transfer ke `suiWalletAddress` user begitu milestone tercapai | Zero friction, jalan walau user connect wallet belakangan | Kurang "genuine" — RuangPijar yang kontrol minting, bukan user |
| **B. User-signed claim** | User pencet "Klaim", wallet sendiri yang sign tx mint | Achievement beneran aksi user, demo lebih meyakinkan | User harus connect wallet + punya SUI testnet buat gas |
| **C. Sponsored tx (rekomendasi)** | User sign, tapi gas dibayar backend (Sui gas station/sponsored transaction) | User-owned signature + zero friction gas | Perlu setup sponsorship, sedikit lebih kompleks dari A/B |

Rekomendasi: **C**, dengan **A sebagai fallback** kalau sponsorship kehabisan waktu setup untuk demo kompetisi.

### 4.4 Perubahan sisi Web2

- `models/User.ts` — tambah field `suiWalletAddress` (nullable).
- `models/Achievement.ts` (baru) — mengikuti pola `ActionLog.ts`:
  ```ts
  {
    userId: ObjectId (ref User, index),
    tier: enum ["STREAK_7", "STREAK_30", "STREAK_90"],
    streakAtEarn: Number,
    earnedAt: Date,
    claimStatus: enum ["ELIGIBLE", "CLAIMED"],
    suiObjectId: String | null,
    suiTxDigest: String | null,
  }
  ```
  dengan unique index `(userId, tier)` supaya satu tier gak bisa di-mint dobel.
- Endpoint baru (mengikuti pola `app/api/<resource>` yang sudah ada):
  - `POST /api/wallet/connect` — verifikasi signature nonce, simpan `suiWalletAddress`.
  - `GET /api/achievements` — daftar achievement eligible + claimed milik user saat ini.
  - `POST /api/achievements/claim` — proses klaim sesuai opsi yang dipilih di 4.3.

### 4.5 Jaringan

Pakai **Sui Testnet** (faucet gratis) selama pengembangan dan demo kompetisi — bukan mainnet. Badge testnet gak punya nilai riil dan ini perlu jelas disampaikan ke juri sebagai demo, bukan klaim production.

## 5. Fase implementasi (urutan yang disarankan)

0. **Setup tooling** — install Sui CLI, `@mysten/dapp-kit` + `@mysten/sui` + `@tanstack/react-query`, buat direktori `move/` (`Move.toml` + `sources/`).
1. **Wallet connect** — provider dapp-kit, UI connect/disconnect, alur signature-verification, simpan `suiWalletAddress`.
2. **Move package** — tulis & `sui move test` modul Achievement secara lokal, publish ke testnet, catat package ID.
3. **Eligibility & klaim** — model `Achievement`, endpoint `GET/POST`, logic deteksi milestone dari `currentStreak`.
4. **UI badge** — halaman/section nunjukin achievement yang sudah diklaim + yang eligible buat diklaim, link ke Sui Explorer per objek.
5. **Gas sponsorship** — pasang sponsored transaction (opsi C di 4.3), baru fallback ke custodial (opsi A) kalau waktu mepet.

## 6. Risiko & keputusan terbuka

- **Opsi mint (4.3)** belum diputuskan — perlu pilih A/B/C sebelum mulai coding.
- **Verifikasi wallet** wajib pakai challenge-response signature, bukan sekadar nyimpen address yang diketik/dikirim client — kalau dilewatin, siapa pun bisa klaim pakai address orang lain.
- **User eligible sebelum connect wallet** — perlu diputuskan: achievement "nunggu" sampai user connect (queued), atau auto-mint custodial begitu eligible lalu ditransfer belakangan.
- **Soulbound enforcement** di Move snippet 4.2 masih ilustratif — perlu riset ability yang benar sebelum diklaim final.
- **Tidak ada test suite otomatis di proyek ini sama sekali** — Move contract butuh test sendiri (`sui move test`) biar gak nambah kode tanpa test ke codebase yang sudah nol test.

## 7. Eksplisit di luar cakupan

- Memindahkan check-in/Jejak/Insight/reflection ke chain — tetap di MongoDB, selamanya (lihat bagian 3).
- Marketplace atau trading badge antar user.
- Mengubah metadata palsu "Ditenagai AI... diamankan oleh jaringan Web3" di `app/layout.tsx` — itu tetap item roadmap terpisah. Begitu fitur ini beneran live, klaim itu baru valid buat **diupdate jadi akurat**, bukan dihapus seperti rencana roadmap saat ini.
- Deploy ke Sui mainnet — testnet saja selama kompetisi.
