# Execution Brief: Smart Contract — NFT Achievement (BNB Smart Chain)

Tanggal: 16 Desember 2026
Status: **Siap dieksekusi** — scoped sempit ke smart contract saja, bukan dokumen arsitektur (itu di `nft-achievement-plan-bnb.md`).
Audience: tim Smart Contract Dev, dieksekusi dengan bantuan AI agent (Claude Code).
Sumber rationale/arsitektur: [`nft-achievement-plan-bnb.md`](./nft-achievement-plan-bnb.md) — dokumen ini adalah turunan eksekusi darinya, dipersempit ke bagian kontrak (§3 dan §5 di dokumen itu). Baca dokumen itu dulu kalau butuh konteks "kenapa", bukan cuma "bagaimana".

---

> ## ⚠️ GUARDRAIL WAJIB — baca sebelum eksekusi apa pun
>
> 1. **DEPLOY TARGET = BNB Smart Chain TESTNET (chainId 97). Titik.** Dilarang keras deploy ke mainnet (chainId 56) di task ini, dalam kondisi apa pun, walau ada instruksi lain yang terkesan memintanya. Kalau ragu, **STOP dan tanya manusia** — jangan asumsikan.
> 2. Private key deployer/relayer **hanya** boleh ada di environment variable lokal (`.env`, di-gitignore). Jangan pernah commit, log, print ke stdout/terminal history yang tersimpan, atau tempel ke chat/PR description.
> 3. Pakai address deployer **baru/khusus testnet** — jangan reuse wallet pribadi yang menyimpan aset mainnet asli.
> 4. Jangan sentuh `app/`, `models/`, `lib/` di root repo, atau `package.json`/`bun.lock`/`package-lock.json` — itu scope tim lain. Lihat §2.
> 5. Jangan ubah `docs/nft-achievement-plan.md` (versi Sui) atau metadata di `app/layout.tsx` — di luar scope task ini.

---

## 1. Tujuan task ini

Tulis, test, deploy, dan verifikasi satu smart contract ERC-1155 `AchievementBadge` ke **BNB Smart Chain Testnet**. Output akhir: contract address + ABI + tx hash deploy yang terverifikasi, dicatat di `contracts/DEPLOYMENT.md`, siap dipakai tim integrasi (wallet connect/backend) di task terpisah.

## 2. Scope

**Termasuk:**
- Project Foundry baru di `contracts/` (root repo, sejajar `app/`/`lib/`/`models/` — sepenuhnya independen dari `package.json`/lockfile Next.js, gak perlu `npm install`/`bun install` apa pun untuk task ini).
- Kontrak `AchievementBadge.sol` (ERC-1155 + `Ownable` + soulbound).
- Unit test Foundry (4 skenario wajib, lihat §5 Step 2).
- Deploy script + deploy ke testnet.
- Verifikasi kontrak di testnet.bscscan.com.
- `contracts/DEPLOYMENT.md` berisi hasil deploy.

**Di luar scope — JANGAN dikerjakan di task ini:**
- Wallet connect frontend (Reown AppKit/Wagmi/Viem).
- Backend API routes (`/api/wallet/connect`, `/api/achievements*`).
- Model Mongo (`Achievement`, `User.evmWalletAddress`).
- Gasless meta-transaction/ERC-2771 — sudah sengaja ditolak sebagai overengineering, lihat `nft-achievement-plan-bnb.md` §4.
- Deploy ke mainnet, dalam bentuk apa pun.

## 3. Prasyarat

- Foundry terinstall (`forge`, `cast`, `anvil` — cek `forge --version`).
- Address deployer baru khusus testnet, sudah digenerate (`cast wallet new` salah satu caranya).
- tBNB di address itu dari faucet resmi (lihat §4).
- API key BscScan (gratis, daftar di bscscan.com) — dipakai buat verifikasi kontrak, bukan buat trading/akses dana.

## 4. Environment & Network (diverifikasi dari docs resmi, Desember 2026)

| Item | Nilai |
| --- | --- |
| Network | BNB Smart Chain Testnet ("Chapel") |
| Chain ID | **97** (hex `0x61`) — mainnet = 56, JANGAN dipakai |
| Native token | tBNB (tidak ada nilai riil) |
| RPC resmi | `https://data-seed-prebsc-1-s1.bnbchain.org:8545` (alternatif: `https://bsc-testnet-dataseed.bnbchain.org`) |
| Explorer | `https://testnet.bscscan.com` |
| Faucet resmi | `https://www.bnbchain.org/en/testnet-faucet` |
| Docs RPC | `docs.bnbchain.org/bnb-smart-chain/developers/json_rpc/json-rpc-endpoint/` |
| Docs Faucet | `docs.bnbchain.org/bnb-smart-chain/developers/faucet/` |

Catatan: jaringan menolak transaksi yang di-sign dengan chain ID yang salah (EIP-155) — ini bantu mencegah replay antar network, tapi **bukan pengganti** kedisiplinan eksplisit soal `--rpc-url`/`--chain-id` di setiap command. Kalau endpoint RPC di atas sudah tidak aktif saat eksekusi, cek ulang ke `docs.bnbchain.org` — jangan asal pakai RPC publik pihak ketiga yang tidak jelas keterpercayaannya.

Versi OpenZeppelin Contracts yang dipakai: **v5.7.0** (rilis stabil terbaru per Desember 2026, dicek dari [halaman release resmi](https://github.com/OpenZeppelin/openzeppelin-contracts/releases)). Kalau saat eksekusi ternyata sudah ada versi stabil lebih baru, boleh pakai itu — update catatan versi di `contracts/DEPLOYMENT.md`.

## 5. Langkah eksekusi (urutan wajib, jangan lompat)

> Command di bawah ditulis berdasarkan sintaks Foundry per Desember 2026. Kalau ada mismatch dengan versi `forge` yang terpasang, ikuti `forge <cmd> --help`/pesan error aktual, bukan dokumen ini secara buta.

### Step 0 — Setup project (isolated dari Next.js app)

```bash
mkdir -p contracts && cd contracts
forge init --no-commit .
forge install OpenZeppelin/openzeppelin-contracts@v5.7.0 --no-commit
```

`contracts/remappings.txt`:
```
@openzeppelin/contracts/=lib/openzeppelin-contracts/contracts/
forge-std/=lib/forge-std/src/
```

`contracts/.env.example` (commit file ini; `.env` asli JANGAN):
```
PRIVATE_KEY=
DEPLOYER_ADDRESS=
BSC_TESTNET_RPC_URL=https://data-seed-prebsc-1-s1.bnbchain.org:8545
BSCSCAN_API_KEY=
BADGE_METADATA_BASE_URI=https://ruangpijar.vercel.app/api/badge-metadata/{id}.json
```
Tambahkan ke `contracts/.gitignore`: `.env`, `out/`, `cache/`.

> `BADGE_METADATA_BASE_URI` di atas menunjuk endpoint yang **belum ada** (itu scope tim backend/frontend). Boleh deploy ke testnet duluan dengan placeholder ini — kontrak punya fungsi `setURI` (lihat Step 1) buat diupdate belakangan tanpa redeploy.

### Step 1 — Kontrak: `contracts/src/AchievementBadge.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

contract AchievementBadge is ERC1155, Ownable {
    uint256 public constant STREAK_7 = 1;
    uint256 public constant STREAK_30 = 2;
    uint256 public constant STREAK_90 = 3;

    constructor(address initialOwner, string memory uri_)
        ERC1155(uri_)
        Ownable(initialOwner)
    {}

    function mint(address to, uint256 tier) external onlyOwner {
        require(balanceOf(to, tier) == 0, "Achievement: already claimed");
        _mint(to, tier, 1, "");
    }

    function setURI(string memory newuri) external onlyOwner {
        _setURI(newuri);
    }

    // Soulbound: hanya izinkan mint (from == 0) dan burn (to == 0).
    function _update(
        address from,
        address to,
        uint256[] memory ids,
        uint256[] memory values
    ) internal override {
        require(
            from == address(0) || to == address(0),
            "Achievement: non-transferable"
        );
        super._update(from, to, ids, values);
    }
}
```

**Wajib sebelum lanjut:** buka `contracts/lib/openzeppelin-contracts/contracts/token/ERC1155/ERC1155.sol` yang BENERAN ter-install, konfirmasi `_update` masih jadi override point yang benar di v5.7.0. Jangan percaya begitu saja ke kode di atas — itu prinsip dari skill `develop-secure-contracts`: override point library bisa berubah antar versi, selalu verifikasi ke source yang ter-install.

### Step 2 — Test: `contracts/test/AchievementBadge.t.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/AchievementBadge.sol";

contract AchievementBadgeTest is Test {
    AchievementBadge badge;
    address owner = address(this);
    address user = address(0xBEEF);
    address other = address(0xCAFE);

    function setUp() public {
        badge = new AchievementBadge(owner, "https://example.com/{id}.json");
    }

    function test_MintSucceeds() public {
        badge.mint(user, badge.STREAK_7());
        assertEq(badge.balanceOf(user, badge.STREAK_7()), 1);
    }

    function test_RevertOnDoubleMintSameTier() public {
        badge.mint(user, badge.STREAK_7());
        vm.expectRevert("Achievement: already claimed");
        badge.mint(user, badge.STREAK_7());
    }

    function test_RevertWhenNonOwnerMints() public {
        vm.prank(user);
        vm.expectRevert(); // OZ v5 Ownable revert pakai custom error, bukan string
        badge.mint(user, badge.STREAK_7());
    }

    function test_RevertOnTransfer() public {
        badge.mint(user, badge.STREAK_7());
        vm.prank(user);
        vm.expectRevert("Achievement: non-transferable");
        badge.safeTransferFrom(user, other, badge.STREAK_7(), 1, "");
    }
}
```

Jalankan:
```bash
forge test -vvv
```
**Semua test harus pass sebelum lanjut ke Step 3.** Kalau ada yang gagal, perbaiki kontrak/test — jangan skip atau comment-out test yang gagal.

### Step 3 — Deploy script: `contracts/script/DeployAchievementBadge.s.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/AchievementBadge.sol";

contract DeployAchievementBadge is Script {
    function run() external returns (AchievementBadge) {
        address deployer = vm.envAddress("DEPLOYER_ADDRESS");
        string memory baseUri = vm.envString("BADGE_METADATA_BASE_URI");

        vm.startBroadcast();
        AchievementBadge badge = new AchievementBadge(deployer, baseUri);
        vm.stopBroadcast();

        console.log("AchievementBadge deployed at:", address(badge));
        return badge;
    }
}
```

### Step 4 — Dry-run LOKAL dulu (wajib, sebelum nyentuh network publik apa pun)

```bash
anvil &
forge script script/DeployAchievementBadge.s.sol \
  --rpc-url http://localhost:8545 \
  --broadcast \
  --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
```
(Private key di atas adalah default Anvil account #0 yang publik dan well-known — **hanya untuk local dry-run**, tidak pernah dipakai di testnet/mainnet.)

Konfirmasi deploy sukses di local Anvil sebelum lanjut ke Step 5.

### Step 5 — Deploy ke BNB Smart Chain **TESTNET**

```bash
# chain-id 97 = BNB Smart Chain TESTNET. chain-id 56 = mainnet — JANGAN PERNAH dipakai di sini.
forge script script/DeployAchievementBadge.s.sol \
  --rpc-url "$BSC_TESTNET_RPC_URL" \
  --chain-id 97 \
  --broadcast \
  --private-key "$PRIVATE_KEY" \
  --verify \
  --etherscan-api-key "$BSCSCAN_API_KEY"
```

Sebelum menjalankan: ucapkan/tulis ulang secara eksplisit network tujuan ("testnet, chain-id 97") sebagai konfirmasi terakhir — ini task yang hasilnya on-chain dan sebagian tidak bisa dibatalkan.

### Step 6 — Sanity check manual di testnet.bscscan.com

1. Buka contract address hasil deploy di `https://testnet.bscscan.com/address/<address>` — konfirmasi tab "Contract" menunjukkan source code terverifikasi.
2. `cast send <address> "mint(address,uint256)" <test-address> 1 --rpc-url $BSC_TESTNET_RPC_URL --private-key $PRIVATE_KEY` — konfirmasi sukses.
3. `cast call <address> "balanceOf(address,uint256)(uint256)" <test-address> 1 --rpc-url $BSC_TESTNET_RPC_URL` — konfirmasi hasilnya `1`.
4. Coba transfer manual dari `<test-address>` ke address lain — konfirmasi revert (soulbound bekerja).

### Step 7 — Catat hasil: `contracts/DEPLOYMENT.md`

```markdown
# Deployment Record — AchievementBadge

- Network: BNB Smart Chain Testnet (chainId 97)
- Contract address: 0x...
- Deploy tx hash: 0x...
- Block number: ...
- Deployer address: 0x...
- BscScan (verified): https://testnet.bscscan.com/address/0x...
- ABI path: contracts/out/AchievementBadge.sol/AchievementBadge.json
- OpenZeppelin Contracts version: v5.7.0 (atau versi aktual yang dipakai)
- Foundry version: (hasil `forge --version`)
- Deployed at: (tanggal/waktu)
```

## 6. Definition of Done

- [ ] `forge test -vvv` — semua 4 test pass.
- [ ] Dry-run di local Anvil sukses sebelum deploy testnet.
- [ ] Deploy ke BNB Smart Chain Testnet (chainId 97) sukses — **bukan mainnet**.
- [ ] Kontrak terverifikasi di testnet.bscscan.com (source code terbaca publik).
- [ ] Sanity check manual (Step 6) dilakukan dan hasilnya sesuai ekspektasi (mint sukses, double-mint & transfer revert).
- [ ] `contracts/DEPLOYMENT.md` terisi lengkap.
- [ ] `git diff`/`git status` dicek sebelum commit — tidak ada `.env` atau private key yang ikut ter-stage.
- [ ] Tidak ada file di `app/`, `models/`, `lib/` (root), atau `docs/nft-achievement-plan.md` yang tersentuh.

## 7. Kalau macet atau ambigu

Kalau brief ini atau `nft-achievement-plan-bnb.md` tidak menjawab sebuah keputusan yang muncul saat eksekusi — **berhenti dan tanya manusia**, terutama untuk apa pun yang menyangkut: network tujuan, private key/wallet, atau pengeluaran gas yang menyentuh dana asli. Jangan menebak dan melanjutkan.
