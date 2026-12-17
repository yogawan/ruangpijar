# Handoff: Smart Contract `AchievementBadge` → Tim Fullstack Next.js

- **Dari:** Tim Smart Contract
- **Ke:** Tim Fullstack Next.js
- **Tanggal:** 2026-12-17
- **Status kontrak:** Deployed & berfungsi di testnet. Siap diintegrasikan.
- **Konteks lengkap (opsional, kalau butuh "kenapa"):** `docs/nft-achievement-bnb-contract-brief.md` di repo ini. **Catatan:** folder `docs/` di-gitignore di repo `contracts/` ini (lihat `.gitignore`), jadi file di dalamnya cuma ada di working tree lokal tim smart contract, bukan di git history. Kalau butuh isinya, minta dikirim langsung atau minta foldernya di-untrack dari `.gitignore`. Dokumen handoff ini (`HANDOFF_NEXTJS.md`) sengaja ditaruh di root repo, bukan di `docs/`, supaya bisa ke-commit dan kebaca tim lain.

---

## 1. TL;DR

- Kontrak `AchievementBadge` (ERC-1155, soulbound/non-transferable) sudah deploy ke **BNB Smart Chain Testnet (chainId 97)**.
- Address: `0x8626A8aD8d3E977Eab1D0d83BA842cd1E5d87722`
- ABI lengkap ada di §5 bawah (copy-paste langsung, gak perlu install Foundry).
- **Paling penting buat diketahui:** `mint()` di-gate `onlyOwner`. User **gak bisa mint badge sendiri** dari wallet mereka — backend Next.js yang harus signing & kirim tx mint pakai key owner/relayer. Detail & keputusan yang perlu dikoordinasikan ada di §6.
- Endpoint metadata (`/api/badge-metadata/{id}.json`) **belum ada** — itu kerjaan tim Next.js, spec-nya di §8.
- Verifikasi source code di BscScan masih **pending** di queue per tulisan ini — cek link di §3 lagi nanti.

---

## 2. Jaringan (Network)

| Item | Nilai |
| --- | --- |
| Nama | BNB Smart Chain Testnet ("Chapel") |
| Chain ID | **97** (hex `0x61`) — **bukan 56 (mainnet)** |
| RPC resmi | `https://data-seed-prebsc-1-s1.bnbchain.org:8545` (alternatif: `https://bsc-testnet-dataseed.bnbchain.org`) |
| Explorer | `https://testnet.bscscan.com` |
| Native token | tBNB — **gak ada nilai riil**, cuma buat bayar gas di testnet |
| Faucet | `https://www.bnbchain.org/en/testnet-faucet` |

Kalau butuh definisi chain buat viem/wagmi:

```ts
export const bscTestnet = {
  id: 97,
  name: "BNB Smart Chain Testnet",
  nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://data-seed-prebsc-1-s1.bnbchain.org:8545"] },
  },
  blockExplorers: {
    default: { name: "BscScan", url: "https://testnet.bscscan.com" },
  },
} as const;
```

(wagmi/viem sudah punya `bscTestnet` built-in di `viem/chains` — ini cuma fallback kalau butuh custom.)

---

## 3. Alamat Kontrak & Link

| Item | Nilai |
| --- | --- |
| Contract address | `0x8626A8aD8d3E977Eab1D0d83BA842cd1E5d87722` |
| BscScan | https://testnet.bscscan.com/address/0x8626A8aD8d3E977Eab1D0d83BA842cd1E5d87722 |
| Owner (deployer) address | `0x9eda507B4d6DF01C9B8Eb33D1078266a805ad5b9` |
| Deploy tx hash | `0x9fcb1176695e5881575e39a28f413774dad96e1c57ae6b6bc915dc4da41fcfb0` |
| Block number | `148973450` |
| Verifikasi | Sourcify: **full match**. BscScan: **pending in queue** saat ditulis — cek link di atas, biasanya butuh beberapa menit sampai jam. |

Kontrak **tidak upgradeable** (bukan proxy) — address di atas final untuk versi ini.

---

## 4. Cara Kerja Kontrak (wajib dibaca sebelum coding)

Source: `src/AchievementBadge.sol`. ERC-1155 standar dari OpenZeppelin v5.7.0 + `Ownable`, dengan 2 modifikasi:

1. **3 tier badge tetap** (public constants, bisa dibaca on-chain atau di-hardcode di frontend):
   - `STREAK_7 = 1`
   - `STREAK_30 = 2`
   - `STREAK_90 = 3`
   - Kontrak **tidak memvalidasi** bahwa `tier` yang di-mint adalah salah satu dari 3 ini — `mint()` menerima `uint256` apa saja. Validasi "tier harus 1/2/3" jadi tanggung jawab backend Next.js sebelum manggil `mint`.

2. **Soulbound (non-transferable).** Override di `_update()` me-revert semua transfer (`safeTransferFrom`, `safeBatchTransferFrom`, termasuk yang lewat `setApprovalForAll`) dengan pesan `"Achievement: non-transferable"`, kecuali `from == address(0)` (mint). Kontrak **tidak punya fungsi burn** yang exposed, jadi `to == address(0)` juga gak pernah tercapai lewat entrypoint publik manapun — **sekali ter-mint, badge itu permanen nempel di address itu, gak bisa ditransfer atau dibakar**.
   - **Implikasi UI:** jangan bikin tombol "transfer"/"kirim ke teman"/listing marketplace untuk badge ini — akan selalu revert.

3. **`mint(address to, uint256 tier)` — `onlyOwner`.**
   - Revert kalau `balanceOf(to, tier) != 0` (pesan: `"Achievement: already claimed"`) — mencegah double-mint tier yang sama ke address yang sama. Aman dipanggil defensif, tapi lebih hemat gas kalau backend cek `balanceOf` dulu sebelum submit tx.
   - **Hanya address owner yang bisa manggil ini.** Owner saat ini = deployer address di §3.

4. **`setURI(string newuri)` — `onlyOwner`.** Bisa dipakai update base URI metadata kapan saja tanpa redeploy kontrak (misal domain pindah, atau format path berubah).

5. **`uri(uint256 id)` — view, siapa saja bisa panggil.** Return URI template yang sedang aktif: `https://ruangpijar.vercel.app/api/badge-metadata/{id}.json`. Sesuai standar ERC-1155, client (wallet/explorer/frontend) wajib substitusi `{id}` dengan **hex id, lowercase, tanpa prefix `0x`, di-pad ke 64 karakter**. Lihat §8 untuk detail & contoh.

6. **`balanceOf(address account, uint256 id)` — view.** Cara paling murah buat cek "user ini udah punya badge tier X belum" di UI profile, tanpa perlu indexer.

Semua 4 skenario wajib (mint sukses, revert double-mint, revert non-owner mint, revert transfer) sudah pass di `test/AchievementBadge.t.sol` dan sudah di-sanity-check manual on-chain di testnet (lihat `DEPLOYMENT.md`).

---

## 5. ABI

Full ABI hasil compile (`out/AchievementBadge.sol/AchievementBadge.json` → field `abi`). File `out/` di-gitignore di repo ini (artifact build Foundry), jadi kalau kalian cuma pull repo ini tanpa `forge build`, file itu gak akan ada — makanya di-paste lengkap di sini supaya self-contained:

```json
[
  {
    "type": "constructor",
    "inputs": [
      { "name": "initialOwner", "type": "address", "internalType": "address" },
      { "name": "uri_", "type": "string", "internalType": "string" }
    ],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "STREAK_30",
    "inputs": [],
    "outputs": [{ "name": "", "type": "uint256", "internalType": "uint256" }],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "STREAK_7",
    "inputs": [],
    "outputs": [{ "name": "", "type": "uint256", "internalType": "uint256" }],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "STREAK_90",
    "inputs": [],
    "outputs": [{ "name": "", "type": "uint256", "internalType": "uint256" }],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "balanceOf",
    "inputs": [
      { "name": "account", "type": "address", "internalType": "address" },
      { "name": "id", "type": "uint256", "internalType": "uint256" }
    ],
    "outputs": [{ "name": "", "type": "uint256", "internalType": "uint256" }],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "balanceOfBatch",
    "inputs": [
      { "name": "accounts", "type": "address[]", "internalType": "address[]" },
      { "name": "ids", "type": "uint256[]", "internalType": "uint256[]" }
    ],
    "outputs": [{ "name": "", "type": "uint256[]", "internalType": "uint256[]" }],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "isApprovedForAll",
    "inputs": [
      { "name": "account", "type": "address", "internalType": "address" },
      { "name": "operator", "type": "address", "internalType": "address" }
    ],
    "outputs": [{ "name": "", "type": "bool", "internalType": "bool" }],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "mint",
    "inputs": [
      { "name": "to", "type": "address", "internalType": "address" },
      { "name": "tier", "type": "uint256", "internalType": "uint256" }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "owner",
    "inputs": [],
    "outputs": [{ "name": "", "type": "address", "internalType": "address" }],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "renounceOwnership",
    "inputs": [],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "safeBatchTransferFrom",
    "inputs": [
      { "name": "from", "type": "address", "internalType": "address" },
      { "name": "to", "type": "address", "internalType": "address" },
      { "name": "ids", "type": "uint256[]", "internalType": "uint256[]" },
      { "name": "values", "type": "uint256[]", "internalType": "uint256[]" },
      { "name": "data", "type": "bytes", "internalType": "bytes" }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "safeTransferFrom",
    "inputs": [
      { "name": "from", "type": "address", "internalType": "address" },
      { "name": "to", "type": "address", "internalType": "address" },
      { "name": "id", "type": "uint256", "internalType": "uint256" },
      { "name": "value", "type": "uint256", "internalType": "uint256" },
      { "name": "data", "type": "bytes", "internalType": "bytes" }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "setApprovalForAll",
    "inputs": [
      { "name": "operator", "type": "address", "internalType": "address" },
      { "name": "approved", "type": "bool", "internalType": "bool" }
    ],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "setURI",
    "inputs": [{ "name": "newuri", "type": "string", "internalType": "string" }],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "supportsInterface",
    "inputs": [{ "name": "interfaceId", "type": "bytes4", "internalType": "bytes4" }],
    "outputs": [{ "name": "", "type": "bool", "internalType": "bool" }],
    "stateMutability": "view"
  },
  {
    "type": "function",
    "name": "transferOwnership",
    "inputs": [{ "name": "newOwner", "type": "address", "internalType": "address" }],
    "outputs": [],
    "stateMutability": "nonpayable"
  },
  {
    "type": "function",
    "name": "uri",
    "inputs": [{ "name": "", "type": "uint256", "internalType": "uint256" }],
    "outputs": [{ "name": "", "type": "string", "internalType": "string" }],
    "stateMutability": "view"
  },
  {
    "type": "event",
    "name": "ApprovalForAll",
    "inputs": [
      { "name": "account", "type": "address", "indexed": true, "internalType": "address" },
      { "name": "operator", "type": "address", "indexed": true, "internalType": "address" },
      { "name": "approved", "type": "bool", "indexed": false, "internalType": "bool" }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "OwnershipTransferred",
    "inputs": [
      { "name": "previousOwner", "type": "address", "indexed": true, "internalType": "address" },
      { "name": "newOwner", "type": "address", "indexed": true, "internalType": "address" }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "TransferBatch",
    "inputs": [
      { "name": "operator", "type": "address", "indexed": true, "internalType": "address" },
      { "name": "from", "type": "address", "indexed": true, "internalType": "address" },
      { "name": "to", "type": "address", "indexed": true, "internalType": "address" },
      { "name": "ids", "type": "uint256[]", "indexed": false, "internalType": "uint256[]" },
      { "name": "values", "type": "uint256[]", "indexed": false, "internalType": "uint256[]" }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "TransferSingle",
    "inputs": [
      { "name": "operator", "type": "address", "indexed": true, "internalType": "address" },
      { "name": "from", "type": "address", "indexed": true, "internalType": "address" },
      { "name": "to", "type": "address", "indexed": true, "internalType": "address" },
      { "name": "id", "type": "uint256", "indexed": false, "internalType": "uint256" },
      { "name": "value", "type": "uint256", "indexed": false, "internalType": "uint256" }
    ],
    "anonymous": false
  },
  {
    "type": "event",
    "name": "URI",
    "inputs": [
      { "name": "value", "type": "string", "indexed": false, "internalType": "string" },
      { "name": "id", "type": "uint256", "indexed": true, "internalType": "uint256" }
    ],
    "anonymous": false
  },
  {
    "type": "error",
    "name": "ERC1155InsufficientBalance",
    "inputs": [
      { "name": "sender", "type": "address", "internalType": "address" },
      { "name": "balance", "type": "uint256", "internalType": "uint256" },
      { "name": "needed", "type": "uint256", "internalType": "uint256" },
      { "name": "tokenId", "type": "uint256", "internalType": "uint256" }
    ]
  },
  {
    "type": "error",
    "name": "ERC1155InvalidApprover",
    "inputs": [{ "name": "approver", "type": "address", "internalType": "address" }]
  },
  {
    "type": "error",
    "name": "ERC1155InvalidArrayLength",
    "inputs": [
      { "name": "idsLength", "type": "uint256", "internalType": "uint256" },
      { "name": "valuesLength", "type": "uint256", "internalType": "uint256" }
    ]
  },
  {
    "type": "error",
    "name": "ERC1155InvalidOperator",
    "inputs": [{ "name": "operator", "type": "address", "internalType": "address" }]
  },
  {
    "type": "error",
    "name": "ERC1155InvalidReceiver",
    "inputs": [{ "name": "receiver", "type": "address", "internalType": "address" }]
  },
  {
    "type": "error",
    "name": "ERC1155InvalidSender",
    "inputs": [{ "name": "sender", "type": "address", "internalType": "address" }]
  },
  {
    "type": "error",
    "name": "ERC1155MissingApprovalForAll",
    "inputs": [
      { "name": "operator", "type": "address", "internalType": "address" },
      { "name": "owner", "type": "address", "internalType": "address" }
    ]
  },
  {
    "type": "error",
    "name": "OwnableInvalidOwner",
    "inputs": [{ "name": "owner", "type": "address", "internalType": "address" }]
  },
  {
    "type": "error",
    "name": "OwnableUnauthorizedAccount",
    "inputs": [{ "name": "account", "type": "address", "internalType": "address" }]
  }
]
```

Fungsi yang **relevan** buat integrasi: `mint`, `balanceOf`, `uri`, `setURI`, `owner`. Sisanya (`safeTransferFrom`, `setApprovalForAll`, dll.) adalah bagian standar ERC-1155 yang tetap ada di ABI tapi **akan selalu revert** di kontrak ini (lihat §4 poin 2) — gak perlu dipakai di UI.

---

## 6. Alur Minting & Keputusan yang Perlu Dikoordinasikan

Karena `mint()` di-gate `onlyOwner`, alurnya **bukan** "user connect wallet lalu mint sendiri". Alur yang dimaksud:

```
User mencapai milestone (streak 7/30/90 hari)
        ↓
Backend Next.js mendeteksi ini (logic di luar scope kontrak — ada di app/lib kalian)
        ↓
Backend sign & kirim tx mint(userAddress, tier) pakai private key OWNER
        ↓
Tunggu konfirmasi tx → update UI / DB (status badge "earned")
```

**Keputusan yang masih terbuka — tolong disepakati bareng tim smart contract, jangan diasumsikan sepihak:**

1. **Siapa yang pegang private key owner buat minting dari backend?**
   - Saat ini owner = deployer address (`0x9eda5...d5b9`), key-nya cuma ada di `.env` lokal repo `contracts/` (gitignored, gak pernah di-commit).
   - Opsi A: reuse address yang sama, key-nya dipindah/diduplikasi ke secret store backend Next.js (Vercel env var "Sensitive", atau secrets manager lain).
   - Opsi B: `transferOwnership(newRelayerAddress)` ke wallet baru yang didedikasikan buat backend minting (lebih isolated, blast radius lebih kecil kalau ada kebocoran). Ini bisa dilakukan kapan saja tanpa redeploy.
   - **Rekomendasi:** Opsi B — tapi ini keputusan bareng, bukan keputusan sepihak dari handoff ini.

2. **⚠️ Next.js-specific footgun:** private key owner/relayer **wajib** disimpan sebagai env var *server-only* (tanpa prefix `NEXT_PUBLIC_`). Env var dengan prefix `NEXT_PUBLIC_` di-bundle ke client-side JS dan kebaca siapa saja yang buka DevTools. Pastikan signing tx mint cuma terjadi di Server Action / Route Handler / server component — **never** di client component.

3. **Relayer wallet butuh tBNB buat gas.** Saldo deployer saat tulisan ini dibuat ~`0.09763 tBNB` (snapshot, cek realtime di BscScan). Di testnet ini manual top-up via faucet — gak ada auto-refill. Kalau volume minting tinggi, perlu monitoring saldo + proses top-up rutin.

4. **Backend perlu tahu EVM address user.** Ini bergantung ke task wallet-connect yang **terpisah** dari kontrak ini (di luar scope handoff ini) — kemungkinan nyimpen di field semacam `User.evmWalletAddress`. Kalau task itu belum jalan, minting belum bisa punya target address yang valid.

---

## 7. Checklist Kerjaan di Sisi Next.js

- [ ] Simpan ABI (§5) + address kontrak (§3) + config network (§2) sebagai constants di project (misal `lib/contracts/achievementBadge.ts`).
- [ ] Implementasi service "mint badge" di server-side (Server Action/Route Handler) yang manggil `mint(address,uint256)` pakai relayer key — lihat keputusan di §6.
- [ ] Bikin endpoint metadata `/api/badge-metadata/[id]` — spec lengkap di §8.
- [ ] Read-side: pakai `balanceOf(address,uint256)` buat nampilin status "sudah earned" per tier di UI profile/achievement page.
- [ ] Koordinasi dengan tim wallet-connect soal `evmWalletAddress` user (dependency, bukan bagian dari kontrak ini).
- [ ] Env vars yang perlu disiapkan (server-only, jangan `NEXT_PUBLIC_`): RPC URL testnet, chain ID `97`, contract address, relayer/owner private key.

---

## 8. Spec Endpoint Metadata (`/api/badge-metadata/{id}.json`)

URI template yang ter-set di kontrak sekarang: `https://ruangpijar.vercel.app/api/badge-metadata/{id}.json`.

Sesuai ERC-1155, wallet/explorer akan substitusi `{id}` jadi **hex, lowercase, tanpa `0x`, di-pad 64 karakter**. Untuk 3 tier yang ada:

| Tier | `tokenId` (decimal) | Request yang bakal masuk ke endpoint kalian |
| --- | --- | --- |
| `STREAK_7` | `1` | `.../api/badge-metadata/0000000000000000000000000000000000000000000000000000000000000001.json` |
| `STREAK_30` | `2` | `.../api/badge-metadata/0000000000000000000000000000000000000000000000000000000000000002.json` |
| `STREAK_90` | `3` | `.../api/badge-metadata/0000000000000000000000000000000000000000000000000000000000000003.json` |

Response harus JSON metadata standar ERC-1155/OpenSea-style, kira-kira begini (isi `name`/`description`/`image`/`attributes` silakan disesuaikan tim — ini cuma shape-nya):

```json
{
  "name": "Streak 7 Hari",
  "description": "Badge pencapaian streak 7 hari berturut-turut di Ruang Pijar.",
  "image": "https://ruangpijar.vercel.app/badges/streak-7.png",
  "attributes": [
    { "trait_type": "Tier", "value": "Streak 7" },
    { "trait_type": "Streak Length (days)", "value": 7 }
  ]
}
```

Catatan:
- Endpoint ini **dipanggil publik** (oleh wallet/explorer mana saja yang resolve metadata token), jadi harus bisa diakses tanpa auth.
- Kalau mau lebih simpel, boleh juga terima id dalam bentuk decimal (`/api/badge-metadata/1.json`) dan normalize di route handler — tapi URI template di kontrak tetap format hex padded, jadi route-nya harus bisa parse itu (atau panggil `setURI` ulang buat ganti format — `onlyOwner`, koordinasi dulu).
- Kalau base URI berubah (domain pindah, dsb), kontrak punya `setURI` buat update tanpa redeploy — tapi itu butuh tx dari owner, bukan sesuatu yang Next.js bisa trigger sendiri tanpa akses key yang sama dari §6.

---

## 9. Catatan Operasional

- Tx deploy pertama sempat gagal karena estimasi gas price Foundry (1 wei) di bawah minimum testnet (0.1 gwei); retry pakai gas price eksplisit berhasil. Kalau nanti backend Next.js kirim raw tx langsung (bukan lewat Foundry), **set gas price eksplisit**, jangan andalkan default estimation di RPC testnet ini.
- Kontrak bukan proxy/upgradeable — kalau ada perubahan logic di masa depan, itu redeploy + address baru, bukan upgrade in-place.

---

## 10. Referensi

- `DEPLOYMENT.md` (root repo ini) — catatan deployment mentah (tx hash, block, versi compiler, dll).
- `src/AchievementBadge.sol` — source code kontrak.
- `test/AchievementBadge.t.sol` — 4 test case yang membuktikan mint/soulbound behavior.
- `docs/nft-achievement-bnb-contract-brief.md` — rationale & scope asli task ini (gitignored, lihat catatan di bagian atas dokumen ini).
