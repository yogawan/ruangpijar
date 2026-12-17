// types/global.d.ts
// Ambient augmentation, same convention as types/next-auth.d.ts. Typed
// optional (not every visitor has a wallet extension installed) — see
// lib/wallet-client.ts's hasInjectedWallet() guard.
import type { EIP1193Provider } from "viem";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}
