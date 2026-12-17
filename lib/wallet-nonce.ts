// lib/wallet-nonce.ts
// Shared by app/api/wallet/nonce (issues) and app/api/wallet/verify (checks)
// so both sides build the exact same message for the user's wallet to sign.
// Proves control of an address without ever trusting a bare address string
// sent by the client.

/** How long an issued nonce stays valid before it must be re-issued. */
export const WALLET_NONCE_TTL_MS = 5 * 60 * 1000;

export function buildWalletLinkMessage(params: {
  userId: string;
  nonce: string;
  expiresAt: Date;
}): string {
  return [
    "Hubungkan wallet ke RuangPijar",
    "",
    `User: ${params.userId}`,
    `Nonce: ${params.nonce}`,
    `Kedaluwarsa: ${params.expiresAt.toISOString()}`,
  ].join("\n");
}
