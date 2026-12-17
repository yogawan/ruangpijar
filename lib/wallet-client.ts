// lib/wallet-client.ts
// Browser-only — imported exclusively from the "use client" profile page.
// Talks directly to the injected EIP-1193 provider (MetaMask et al.) via
// viem, deliberately without wagmi/@reown/appkit: minting stays backend-
// relayed (see app/api/achievements/claim), so linking a wallet only ever
// needs a personal_sign-style message signature, never a transaction —
// which means no chain/switchChain logic is needed here at all.
import { type Address, createWalletClient, custom, type Hex } from "viem";

export function hasInjectedWallet(): boolean {
  return typeof window !== "undefined" && Boolean(window.ethereum);
}

export async function signWalletLinkMessage(
  message: string,
): Promise<{ address: Address; signature: Hex }> {
  const provider = typeof window !== "undefined" ? window.ethereum : undefined;
  if (!provider) {
    throw new Error(
      "Wallet browser tidak terdeteksi. Install MetaMask atau wallet kompatibel lain.",
    );
  }

  const walletClient = createWalletClient({ transport: custom(provider) });
  const [address] = await walletClient.requestAddresses();
  const signature = await walletClient.signMessage({
    account: address,
    message,
  });
  return { address, signature };
}

export function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
