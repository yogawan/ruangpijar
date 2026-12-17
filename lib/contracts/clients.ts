// lib/contracts/clients.ts
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

// Env-configurable because a public RPC can legitimately need overriding
// (rate limits/outages) — unlike the contract address/chain, which are
// fixed constants (see lib/contracts/achievement-badge.ts).
const RPC_URL =
  process.env.BSC_TESTNET_RPC_URL ??
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545";

export const publicClient = createPublicClient({
  chain: bscTestnet,
  transport: http(RPC_URL),
});

let relayerWalletClient: ReturnType<typeof createRelayerWalletClient> | null =
  null;

function createRelayerWalletClient(privateKey: `0x${string}`) {
  return createWalletClient({
    account: privateKeyToAccount(privateKey),
    chain: bscTestnet,
    transport: http(RPC_URL),
  });
}

// Lazily constructed (and cached) rather than at module load: importing
// this file must not throw for code paths that never mint — same reasoning
// as lib/cloudinary.ts's getCloudinary().
export function getRelayerWalletClient() {
  if (!relayerWalletClient) {
    const privateKey = process.env.ACHIEVEMENT_RELAYER_PRIVATE_KEY;
    if (!privateKey) {
      throw new Error(
        "Missing ACHIEVEMENT_RELAYER_PRIVATE_KEY environment variable",
      );
    }
    relayerWalletClient = createRelayerWalletClient(
      privateKey as `0x${string}`,
    );
  }
  return relayerWalletClient;
}
