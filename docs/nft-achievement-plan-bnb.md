# Rencana: NFT Achievement di BNB Smart Chain (EVM) + Reown AppKit

Tanggal: 16 Desember 2026
Status: **Draft brainstorm** — dokumen perencanaan saja, belum ada dependency, kode, kontrak, atau deployment yang dibuat.
Cakupan: lapisan Web3 tambahan (badge/achievement on-chain) di atas produk Web2 yang sudah ada — versi teknis EVM/BNB Smart Chain dari [`nft-achievement-plan.md`](./nft-achievement-plan.md) (Sui/Move).
Referensi utama: business logic, requirements, dan user flow di dokumen ini **disalin dari** `nft-achievement-plan.md` — dokumen itu tidak diubah. Yang berbeda di sini murni lapisan teknis (chain, bahasa kontrak, toolchain, SDK wallet).

---

## 0. Apa yang berubah dari versi Sui, apa yang tidak

| Aspek | Versi Sui/Move | Versi BNB/EVM (dokumen ini) |
| --- | --- | --- |
| Business logic (milestone 7/30/90 hari, non-gating, opt-in wallet) | — | **Sama persis**, lihat `nft-achievement-plan.md` §1 |
| Batas data on-chain vs off-chain | — | **Sama persis**, lihat §8 di bawah |
| Chain | Sui Testnet | BNB Smart Chain Testnet (chainId 97) |
| Bahasa kontrak | Move | Solidity |
| Toolchain | Sui CLI | Foundry |
| Library kontrak | — (custom Move module) | OpenZeppelin Contracts |
| Wallet/login | Slush via `@mysten/dapp-kit` | Reown AppKit + Wagmi + Viem |
| Standar token | Objek Move custom | ERC-721 atau ERC-1155 (lihat §3) |

Dua dokumen ini adalah **alternatif**, bukan dua fitur yang jalan sekaligus — anggap ini opsi teknis kedua untuk fitur yang sama, sampai ada keputusan chain mana yang benar-benar dipakai untuk kompetisi.

---

## 1. Feature Overview dan Requirements

- **Apa:** tiap kali `User.currentStreak` menembus milestone tertentu (7 / 30 / 90 hari check-in beruntun), user bisa klaim NFT badge di BNB Smart Chain — dimiliki wallet mereka sendiri, bukan sekadar flag di database.
- **Kenapa on-chain:**
  1. **Kepemilikan portable** — badge tetap eksis di wallet user walau RuangPijar ganti database atau tutup.
  2. **Verifiable tanpa percaya ke kita** — siapa pun bisa cek di BscScan (testnet) bahwa badge itu beneran di-mint ke address tsb, tanpa perlu percaya klaim dari API kita.
  3. Nilai ini **showcase/demo untuk narasi "Hybrid Web2+Web3"**, bukan kebutuhan fungsional inti — app harus tetap jalan penuh untuk user yang gak connect wallet.
- **Requirement non-negosiasi (dibawa dari versi Sui):**
  - Tidak ada data check-in/Jejak/Insight (mood, energy, stress, sleep, reflection) yang pindah ke chain.
  - Connect wallet sifatnya opt-in tambahan — NextAuth (email/Google) tetap jadi auth utama.
  - "Connect wallet" harus dibuktikan kepemilikannya lewat signature, bukan sekadar address yang diketik/dikirim client.
  - Testnet dulu untuk pengembangan dan demo kompetisi, bukan mainnet.

## 2. Simple Blockchain Architecture

Arsitektur sengaja dibuat flat — tanpa indexer/subgraph kustom, tanpa queue, tanpa layanan baru di luar Next.js yang sudah ada:

```
Browser (Next.js + Wagmi + Viem + Reown AppKit)
   │  connect wallet, sign nonce, klik "Klaim"
   ▼
Next.js API routes (app/api/*)  ──── baca/tulis ────  MongoDB Atlas
   │  (relayer: viem WalletClient, 1 private key di env)        (User, Achievement — cache status klaim)
   ▼
BNB Smart Chain Testnet — kontrak AchievementBadge.sol
```

- Backend Next.js yang sudah ada bertindak sebagai **satu-satunya pemanggil `mint`** (lihat §4) — tidak perlu relayer/service terpisah.
- Status "sudah klaim tier mana" di-cache di MongoDB (`Achievement`) supaya UI gak perlu query on-chain tiap render; on-chain tetap jadi sumber kebenaran akhir (lihat §8).
- Tidak ada subgraph/indexer: dengan skala "satu badge per tier per user", baca langsung lewat RPC (`balanceOf`) atau cache Mongo sudah cukup — subgraph baru masuk akal kalau butuh query historis kompleks lintas banyak user, yang gak relevan di skala fitur ini.

## 3. Smart Contract Design

**Standar token:** direkomendasikan **ERC-1155**, bukan ERC-721.

Alasan: setiap tier (STREAK_7/30/90) adalah satu "jenis" achievement yang akan dimiliki banyak user — persis pola ERC-1155 (satu `tokenId` per tier, banyak address bisa punya saldo `1` dari id yang sama, metadata di-share per id). ERC-721 bisa juga dipakai, tapi butuh skema tokenId per-mint-event yang lebih rumit untuk mencapai hal yang sama. ERC-1155 juga satu kontrak untuk semua tier, bukan tiga.

Sketsa ilustratif (belum dikompilasi — nama hook `_update` berlaku untuk OpenZeppelin Contracts v5; **wajib dicek ulang** terhadap source yang benar-benar ter-install di `lib/openzeppelin-contracts/` sebelum dipakai, sesuai prinsip skill `develop-secure-contracts`: jangan asumsikan override point dari pengetahuan versi lama):

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

contract AchievementBadge is ERC1155, Ownable {
    // tier 1 = STREAK_7, 2 = STREAK_30, 3 = STREAK_90
    constructor(address initialOwner) ERC1155("") Ownable(initialOwner) {}

    function mint(address to, uint256 tier) external onlyOwner {
        require(balanceOf(to, tier) == 0, "Achievement: already claimed");
        _mint(to, tier, 1, "");
    }

    // Soulbound: hanya izinkan mint (from == 0) dan burn (to == 0).
    function _update(address from, address to, uint256[] memory ids, uint256[] memory values)
        internal
        override
    {
        require(from == address(0) || to == address(0), "Achievement: non-transferable");
        super._update(from, to, ids, values);
    }
}
```

Catatan desain:
- `onlyOwner` (OpenZeppelin `Ownable`) dipakai, **bukan** `AccessControl` — hanya ada satu pemanggil `mint` (relayer backend), jadi role-based access control cuma nambah konsep tanpa manfaat nyata di skala ini. Pindah ke `AccessControl` baru masuk akal kalau nanti butuh >1 address yang boleh mint.
- Anti-double-mint pakai `balanceOf(to, tier) == 0` — reuse storage ERC-1155 yang sudah ada, gak perlu mapping tambahan.
- Kontrak sengaja tidak menyimpan `earnedAt`/`streakAtEarn` on-chain — data itu lebih kaya dan lebih murah disimpan di `Achievement` (Mongo); kalau butuh timestamp mint yang "sah", itu sudah ada di block timestamp transaksinya sendiri (bisa diambil lewat `get_transaction_receipt`, lihat §7).
- Scaffolding nyata nanti sebaiknya pakai alur generate-compare-apply dari skill `develop-secure-contracts` (`npx @openzeppelin/contracts-cli solidity-erc1155 ...` sebagai baseline referensi) alih-alih nulis dari nol.

## 4. NFT Minting dan Ownership

Siapa yang memanggil `mint` — 2 opsi praktis, plus satu opsi yang sengaja **tidak** diambil:

| Opsi | Cara kerja | Plus | Minus |
| --- | --- | --- | --- |
| **A. Backend relayer mint (rekomendasi)** | Backend pegang satu private key (`onlyOwner`), panggil `mint(walletAddress, tier)` lewat Viem `WalletClient` saat user klik "Klaim" dan eligible | Simple — satu signer, gak perlu infra tambahan; user gak butuh BNB testnet buat gas | RuangPijar yang submit tx, bukan wallet user — mirip custodial |
| **B. User self-mint** | Mint dibuka ke address yang eligible (dibuktikan signature dari backend), user sendiri yang submit & bayar gas dari wallet-nya | Benar-benar aksi on-chain milik user | User wajib punya BNB testnet di wallet-nya — friksi demo naik |
| ~~C. Gasless meta-transaction (ERC-2771)~~ | User sign pesan off-chain, trusted forwarder contract + relayer submit tx atas nama user | User-owned signature + zero gas | **Sengaja tidak diambil** — butuh deploy contract forwarder tambahan + infra relayer terpisah; overengineering untuk skala fitur ini |

Rekomendasi: **A**, karena sejalan dengan instruksi "hindari unnecessary abstraction/infrastructure" — satu private key relayer di backend sudah cukup, dan wallet address user tetap tervalidasi kepemilikannya lewat signature di tahap connect (§6), jadi "custodial mint" ini tetap mint ke address yang terbukti milik user, bukan ke address sembarangan.

Anti-double-mint dijaga dua lapis (defense in depth, sama seperti versi Sui):
1. On-chain: `require(balanceOf(to, tier) == 0)` di §3.
2. Off-chain: unique index `(userId, tier)` di `Achievement` (§7) — mencegah panggilan klaim ganda yang race sebelum tx on-chain pertama confirmed.

## 5. Foundry Testing dan Deployment

Setup (dari skill `setup-solidity-contracts` — belum dijalankan, baru dicatat urutannya):

```bash
curl -L https://foundry.paradigm.xyz | bash && foundryup
forge init move-nya-ganti-nama-project   # nama folder kontrak, mis. contracts/
forge install OpenZeppelin/openzeppelin-contracts@v<PINNED_VERSION>
```

`remappings.txt`:
```
@openzeppelin/contracts/=lib/openzeppelin-contracts/contracts/
```

> Pin ke tag rilis tertentu (cek versi terbaru di halaman release OpenZeppelin), jangan biarkan `forge install` menarik default branch yang bisa berubah sewaktu-waktu.

Unit test minimal yang perlu ada di `test/AchievementBadge.t.sol` sebelum dianggap selesai:
- Owner mint ke address baru → sukses, `balanceOf` jadi 1.
- Mint tier yang sama ke address yang sama dua kali → revert.
- Non-owner coba mint → revert.
- Coba transfer badge antar address (`safeTransferFrom`) → revert (soulbound).

Deployment: `forge script` ke **BNB Smart Chain Testnet** (chainId 97) via RPC publik, lalu verifikasi kontrak di BscScan testnet supaya source code-nya bisa dibaca publik (relevan untuk klaim "verifiable" di §1). Mainnet (chainId 56) eksplisit di luar cakupan selama kompetisi — lihat bagian "Di luar cakupan".

## 6. Wallet Connection dan Frontend Integration

- Stack: **Reown AppKit** (modal connect multi-wallet) + **Wagmi** (React hooks) + **Viem** (client EVM level-rendah yang dipakai Wagmi di baliknya).
- Config diarahkan ke BNB Smart Chain Testnet sebagai chain default selama fase pengembangan/demo.
- **Sama seperti versi Sui — ini bukan boleh dilewatkan:** "connect wallet" harus dibuktikan dengan signature, bukan cuma nyimpen address yang dikirim client:
  1. Backend generate nonce sekali pakai untuk user yang sedang login (NextAuth session).
  2. Frontend minta user sign pesan berisi nonce itu lewat Wagmi (`useSignMessage`).
  3. Backend verifikasi signature cocok dengan address yang diklaim (Viem `verifyMessage`) sebelum menyimpan ke `User.evmWalletAddress`.
  4. Nonce expire setelah dipakai/beberapa menit — mencegah replay.
- Connect wallet tetap opt-in tambahan di atas NextAuth, sama seperti versi Sui — bukan pengganti login email/Google.

## 7. Backend Integration

Mengikuti pola `app/api/<resource>` yang sudah ada di proyek:

- `POST /api/wallet/connect` — generate/verifikasi nonce, simpan `User.evmWalletAddress` setelah signature valid.
- `GET /api/achievements` — daftar achievement eligible + claimed milik user, dihitung dari `User.currentStreak` + record `Achievement`.
- `POST /api/achievements/claim` — cek eligibility & belum pernah di-claim (unique index di §4), lalu backend (lewat Viem `WalletClient` memakai relayer key dari env) memanggil `mint`, simpan `txHash` + `tokenId` ke `Achievement` setelah transaksi confirmed.

Model baru, `models/Achievement.ts` (pola sama seperti `ActionLog.ts`):
```ts
{
  userId: ObjectId (ref User, index),
  tier: enum ["STREAK_7", "STREAK_30", "STREAK_90"],   // = tokenId ERC-1155
  streakAtEarn: Number,
  earnedAt: Date,
  claimStatus: enum ["ELIGIBLE", "CLAIMED"],
  txHash: String | null,
}
```
dengan unique index `(userId, tier)`.

`models/User.ts` — tambah field `evmWalletAddress` (nullable), terpisah dari `suiWalletAddress` di dokumen Sui (satu user bisa saja punya dua-duanya kalau kedua chain pernah hidup berdampingan, tapi itu di luar cakupan dokumen ini).

**Verifikasi manual selama pengembangan** (opsional, bukan dependency runtime aplikasi): tool MCP `bnbchain-mcp` bisa dipakai lewat chat untuk sanity-check — `get_transaction_receipt` buat mastiin tx mint sukses, atau `check_nft_ownership`/`get_nft_balance` buat konfirmasi badge beneran masuk ke wallet user, tanpa perlu bikin indexer sendiri. Ini tool bantu development, bukan bagian dari runtime backend (backend tetap pakai Viem langsung saat runtime).

## 8. On-Chain dan Off-Chain Storage

Sama persis dengan batas di versi Sui (`nft-achievement-plan.md` §3):

| Data | Lokasi | Alasan |
| --- | --- | --- |
| Mood, energy, stress, sleep, reflection (`CheckIn`) | Tetap MongoDB | Data kesehatan mental sensitif; publik+immutable = pelanggaran privasi |
| Insight, Personalization | Tetap MongoDB | Turunan dari check-in, sama sensitifnya |
| Streak counter (`currentStreak`) | Tetap MongoDB | Perlu bisa dikoreksi (edit/delete check-in), on-chain gak bisa "dibetulkan" |
| **Kepemilikan badge** (saldo tier per address) | **On-chain (BNB Smart Chain)** | Ini yang mau ditunjukin: kepemilikan + verifiability |
| `earnedAt`, `streakAtEarn`, riwayat klaim | Off-chain (`Achievement` di MongoDB) | Lebih murah & lebih kaya di-query daripada dipaksa on-chain; block timestamp tx tetap tersedia kalau perlu rujukan independen |
| Metadata badge (nama, gambar, deskripsi per tier) | Off-chain, dirujuk lewat `uri(tokenId)` ERC-1155 (mis. endpoint Next.js yang serve JSON statis per tier) | Standar NFT di EVM (OpenSea metadata format) lazim begini — gak perlu simpan gambar/teks on-chain |

## 9. Basic Security Considerations

- **Access control pada `mint`** — `onlyOwner`, tidak pernah dibuka publik/permissionless (lihat §3).
- **Signature verification wajib** saat connect wallet — nonce sekali pakai + expiry, bukan percaya address mentah dari client (§6).
- **Custody private key relayer** — hanya di environment variable server, tidak pernah di-commit atau di-log; idealnya hot wallet khusus bersaldo kecil (cuma cukup buat gas), bukan key yang juga pegang aset lain. Ini prinsip yang sama persis dengan aturan `bnbchain-mcp` sendiri soal `PRIVATE_KEY`.
- **Network eksplisit sebelum write apa pun** — setiap aksi yang menulis ke chain (deploy, mint) wajib menyebut testnet vs mainnet secara eksplisit, jangan pernah diam-diam default ke mainnet. Ini juga aturan baku dari skill `bnbchain-mcp` yang sejalan dipakai sebagai aturan proyek.
- **Soulbound override** (`_update` di §3) wajib diverifikasi ulang terhadap versi OpenZeppelin yang benar-benar ter-install sebelum dianggap final — nama hook ini pernah berubah antar versi major OZ.
- **Reentrancy** — risiko rendah untuk `mint` sesederhana ini selama `to` adalah EOA (wallet biasa, bukan contract); tetap disarankan `to` dibatasi ke address yang sudah lolos verifikasi signature di §6, bukan address bebas input.
- **Tidak ada data kesehatan mental yang pernah menyentuh chain** — batas ini absolut, sama seperti versi Sui (§8).

## 10. Implementation Roadmap

0. **Setup tooling** — Foundry + OpenZeppelin Contracts (pinned version), `wagmi` + `viem` + `@reown/appkit` di sisi Next.js.
1. **Wallet connect** — Reown AppKit provider, UI connect/disconnect, alur nonce-signature verification, simpan `User.evmWalletAddress`.
2. **Smart contract** — tulis `AchievementBadge.sol`, `forge test` (4 skenario di §5), deploy ke BNB Smart Chain Testnet, verifikasi di BscScan testnet.
3. **Eligibility & klaim** — model `Achievement`, endpoint `GET/POST /api/achievements*`, wiring relayer Viem.
4. **UI badge** — halaman/section achievement yang sudah diklaim + yang eligible, link ke BscScan testnet per transaksi.
5. **Evaluasi lanjutan** — cek apakah opsi A (§4) cukup untuk demo, atau ada kebutuhan nyata buat opsi B; opsi gasless meta-tx (C) tetap tidak direkomendasikan kecuali ada alasan konkret yang muncul belakangan.

---

## Di luar cakupan

- Memindahkan check-in/Jejak/Insight/reflection ke chain — tetap di MongoDB, selamanya (lihat §8).
- Marketplace atau trading badge antar user.
- Mengubah metadata palsu "Ditenagai AI... diamankan oleh jaringan Web3" di `app/layout.tsx` — tetap item roadmap terpisah, berlaku apa pun chain yang akhirnya dipakai (Sui atau BNB).
- Deploy ke BNB Smart Chain **mainnet** — testnet saja selama kompetisi.
- Menjalankan versi Sui dan versi BNB sekaligus sebagai dua fitur paralel — dokumen ini memperlakukan BNB sebagai jalur teknis alternatif untuk fitur yang sama, bukan tambahan di atas versi Sui, sampai ada keputusan lain.
- Infrastruktur gasless meta-transaction (ERC-2771 forwarder + relayer terpisah) — lihat opsi C di §4.
- Mengubah `nft-achievement-plan.md` (dokumen Sui) — dokumen itu tetap seperti semula.
