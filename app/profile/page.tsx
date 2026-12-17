// @/app/profile/page.tsx
"use client";

import { CircleUser } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { type ChangeEvent, type FormEvent, useEffect, useState } from "react";
import AvatarCropModal from "@/components/AvatarCropModal";
import LoadingState from "@/components/LoadingState";
import NavbarGlobal from "@/components/NavbarGlobal";
import OnboardingTour from "@/components/OnboardingTour";
import {
  CHECK_IN_FREQUENCIES,
  editablePersonalization,
  FOCUS_AREAS,
  type Personalization,
} from "@/lib/personalization-labels";
import { restartTours } from "@/lib/tour";
import { shortenAddress, signWalletLinkMessage } from "@/lib/wallet-client";

// Shape returned by GET /api/me. passwordHash, googleId and the wallet-link
// nonce fields are select:false server side, so they never reach the client.
// evmWalletAddress has no schema default (see models/User.ts — a stored
// `null` would still occupy the sparse unique index), so it's simply absent
// from the response until a wallet is linked, not `null`.
type Me = {
  name: string;
  email: string;
  avatarUrl: string | null;
  evmWalletAddress?: string;
  createdAt: string;
};

// Shape returned by GET /api/achievements — status is computed live from
// currentStreak server-side, not stored, so this is always fresh.
type AchievementStatus = "locked" | "eligible" | "claimed";

type AchievementTier = {
  tier: number;
  key: string;
  label: string;
  threshold: number;
  status: AchievementStatus;
  earnedAt: string | null;
  txHash: string | null;
};

type Achievements = {
  currentStreak: number;
  tiers: AchievementTier[];
};

type Section = "account" | "preferences";

const NAME_MAX = 100;

const JOINED_FORMAT = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

const LOAD_ERROR = "Profilmu belum bisa dimuat. Coba muat ulang halaman.";
const NETWORK_ERROR = "Tidak bisa terhubung ke server. Periksa koneksimu.";

const ERROR_BY_STATUS: Record<number, string> = {
  400: "Ada isian yang belum sesuai. Coba periksa lagi.",
};

const FIELD_CLASS =
  "w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

const CHOICE_CLASS =
  "flex cursor-pointer items-center gap-3 rounded-xl border border-border px-4 py-3 text-sm transition-colors hover:bg-muted has-[:checked]:border-primary has-[:checked]:bg-primary/10";

const ALERT_CLASS =
  "rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300";

const HINT_CLASS = "text-xs text-muted-foreground";

const PRIMARY_BUTTON_CLASS =
  "w-full rounded-xl bg-primary px-4 py-3 font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60";

const OUTLINE_BUTTON_CLASS =
  "w-full rounded-xl border border-border px-4 py-3 font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60";

const SECTION_CLASS = "rounded-xl border border-border px-4 py-5";

export default function ProfilePage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  // Controlled (unlike the rest of the account form, which reads straight
  // off the DOM via FormData on submit) because handleAvatarChange has to
  // update it programmatically once an upload finishes.
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  // Object URL of a just-picked file, while the crop step is open.
  const [pendingCropSrc, setPendingCropSrc] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<Personalization | null>(null);
  const [achievements, setAchievements] = useState<Achievements | null>(null);
  const [walletConnecting, setWalletConnecting] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [claimingTier, setClaimingTier] = useState<number | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Each section saves to its own endpoint, so pending and saved state are
  // tracked per section rather than for the page as a whole.
  const [saving, setSaving] = useState<Section | null>(null);
  const [saved, setSaved] = useState<Section | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [meResponse, prefResponse, achievementsResponse] =
          await Promise.all([
            fetch("/api/me"),
            fetch("/api/personalization"),
            fetch("/api/achievements"),
          ]);

        if (
          meResponse.status === 401 ||
          prefResponse.status === 401 ||
          achievementsResponse.status === 401
        ) {
          router.replace("/auth/login");
          return;
        }

        if (!meResponse.ok || !prefResponse.ok || !achievementsResponse.ok) {
          if (active) setError(LOAD_ERROR);
          return;
        }

        const [meData, prefData, achievementsData] = (await Promise.all([
          meResponse.json(),
          prefResponse.json(),
          achievementsResponse.json(),
        ])) as [Me, Personalization, Achievements];

        if (!active) return;

        setMe(meData);
        setAvatarUrl(meData.avatarUrl);
        setPreferences(editablePersonalization(prefData));
        setAchievements(achievementsData);
      } catch {
        if (active) setError(NETWORK_ERROR);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, [router]);

  // Shared by both sections: returns true when the save landed.
  async function save(section: Section, url: string, body: unknown) {
    setError(null);
    setSaved(null);
    setSaving(section);

    try {
      const response = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (response.status === 401) {
        router.replace("/auth/login");
        return false;
      }

      if (!response.ok) {
        setError(
          ERROR_BY_STATUS[response.status] ??
            "Perubahanmu belum tersimpan. Coba lagi sebentar lagi.",
        );
        return false;
      }

      setSaved(section);
      return true;
    } catch {
      setError(NETWORK_ERROR);
      return false;
    } finally {
      setSaving(null);
    }
  }

  async function handleAccountSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);

    const updated = await save("account", "/api/me", {
      name: String(formData.get("name") ?? "").trim(),
      avatarUrl,
    });

    // Keeps the header in step with the name that was just saved.
    if (updated) router.refresh();
  }

  function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Otherwise picking the same file again after "Hapus foto" is a no-op:
    // the input's value already equals it, so no change event fires.
    event.target.value = "";
    if (!file) return;

    setAvatarError(null);
    setPendingCropSrc(URL.createObjectURL(file));
  }

  // Shared by an explicit Batal and by a successful crop (which closes the
  // modal before it starts uploading) — revokes the object URL either way
  // rather than only on the cancel path.
  function closeCropModal() {
    if (pendingCropSrc) URL.revokeObjectURL(pendingCropSrc);
    setPendingCropSrc(null);
  }

  async function handleCropped(blob: Blob) {
    closeCropModal();
    setAvatarUploading(true);

    try {
      const body = new FormData();
      body.append("file", blob, "avatar.jpg");

      const response = await fetch("/api/upload", { method: "POST", body });

      if (response.status === 401) {
        router.replace("/auth/login");
        return;
      }

      if (!response.ok) {
        setAvatarError("Foto belum bisa diunggah. Coba lagi sebentar lagi.");
        return;
      }

      const data = (await response.json()) as { url: string };
      setAvatarUrl(data.url);
      setSaved(null);
    } catch {
      setAvatarError("Tidak bisa terhubung ke server. Periksa koneksimu.");
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handlePreferencesSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!preferences) return;

    await save("preferences", "/api/personalization", preferences);
  }

  function toggleFocusArea(value: string) {
    setSaved(null);
    setPreferences((current) =>
      current === null
        ? current
        : {
            ...current,
            focusAreas: current.focusAreas.includes(value)
              ? current.focusAreas.filter((area) => area !== value)
              : [...current.focusAreas, value],
          },
    );
  }

  async function handleConnectWallet() {
    setWalletError(null);
    setWalletConnecting(true);

    try {
      const nonceResponse = await fetch("/api/wallet/nonce", {
        method: "POST",
      });

      if (nonceResponse.status === 401) {
        router.replace("/auth/login");
        return;
      }

      if (!nonceResponse.ok) {
        const data = await nonceResponse.json().catch(() => null);
        setWalletError(
          data?.error ?? "Gagal memulai koneksi wallet. Coba lagi.",
        );
        return;
      }

      const { message } = (await nonceResponse.json()) as { message: string };
      const { address, signature } = await signWalletLinkMessage(message);

      const verifyResponse = await fetch("/api/wallet/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address, signature }),
      });

      if (verifyResponse.status === 401) {
        router.replace("/auth/login");
        return;
      }

      if (!verifyResponse.ok) {
        const data = await verifyResponse.json().catch(() => null);
        setWalletError(
          data?.error ?? "Wallet belum berhasil terhubung. Coba lagi.",
        );
        return;
      }

      const verified = (await verifyResponse.json()) as {
        evmWalletAddress: string;
      };
      setMe((current) =>
        current
          ? { ...current, evmWalletAddress: verified.evmWalletAddress }
          : current,
      );
    } catch (walletException) {
      setWalletError(
        walletException instanceof Error
          ? walletException.message
          : "Tidak bisa terhubung ke wallet.",
      );
    } finally {
      setWalletConnecting(false);
    }
  }

  async function handleClaim(tier: number) {
    setClaimError(null);
    setClaimingTier(tier);

    try {
      const response = await fetch("/api/achievements/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier }),
      });

      if (response.status === 401) {
        router.replace("/auth/login");
        return;
      }

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setClaimError(
          data?.error ?? "Klaim belum berhasil. Coba lagi sebentar lagi.",
        );
        return;
      }

      const refreshed = await fetch("/api/achievements");
      if (refreshed.ok) setAchievements(await refreshed.json());
    } catch {
      setClaimError("Tidak bisa terhubung ke server. Periksa koneksimu.");
    } finally {
      setClaimingTier(null);
    }
  }

  if (!me || !preferences || !achievements) {
    return (
      <>
        <NavbarGlobal variant="app" />

        <main className="flex flex-1 items-center justify-center px-6 py-12">
          <div className="w-full max-w-md text-center">
            {error ? (
              <p role="alert" className={ALERT_CLASS}>
                {error}
              </p>
            ) : (
              <LoadingState label="Memuat profilmu…" />
            )}
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <NavbarGlobal variant="app" />

      <main className="flex flex-1 justify-center px-6 py-12">
        <div className="w-full max-w-md">
          {/* Header */}
          <div className="mb-8 text-center">
            <h1 className="text-3xl font-bold tracking-tight">Profil</h1>

            <p className="mt-2 text-sm text-muted-foreground">
              Bergabung sejak {JOINED_FORMAT.format(new Date(me.createdAt))}.
            </p>
          </div>

          {error ? (
            <p role="alert" className={`mb-5 ${ALERT_CLASS}`}>
              {error}
            </p>
          ) : null}

          {/* Akun — PATCH /api/me */}
          <form
            data-tour="profile-account"
            onSubmit={handleAccountSubmit}
            className={SECTION_CLASS}
          >
            <h2 className="text-sm font-medium">Akun</h2>

            <div className="mt-4 space-y-5">
              <div className="space-y-2">
                <label htmlFor="name" className="text-sm font-medium">
                  Nama
                </label>

                <input
                  id="name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  defaultValue={me.name}
                  maxLength={NAME_MAX}
                  required
                  onChange={() => setSaved(null)}
                  className={FIELD_CLASS}
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="email" className="text-sm font-medium">
                  Email
                </label>

                {/* Read-only: the API does not accept an email change, since
                    it is the credentials login identity. */}
                <input
                  id="email"
                  type="email"
                  value={me.email}
                  readOnly
                  disabled
                  className={`${FIELD_CLASS} cursor-not-allowed opacity-60`}
                />

                <p className={HINT_CLASS}>
                  Email tidak bisa diubah untuk saat ini.
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-sm font-medium">Foto profil</span>

                <div className="flex items-center gap-4">
                  {avatarUrl ? (
                    <Image
                      src={avatarUrl}
                      alt=""
                      width={64}
                      height={64}
                      className="h-16 w-16 rounded-full object-cover"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="flex h-16 w-16 items-center justify-center rounded-full bg-surface-muted"
                    >
                      <CircleUser className="h-8 w-8 text-muted-foreground" />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      className={`inline-flex cursor-pointer items-center rounded-xl border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-muted ${
                        avatarUploading ? "cursor-not-allowed opacity-60" : ""
                      }`}
                    >
                      {avatarUploading ? "Mengunggah…" : "Ganti foto"}

                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        disabled={avatarUploading}
                        onChange={handleAvatarChange}
                        className="sr-only"
                      />
                    </label>

                    {avatarUrl ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAvatarUrl(null);
                          setSaved(null);
                        }}
                        disabled={avatarUploading}
                        className="block text-xs text-muted-foreground hover:underline disabled:cursor-not-allowed"
                      >
                        Hapus foto
                      </button>
                    ) : null}
                  </div>
                </div>

                {avatarError ? (
                  <p
                    role="alert"
                    className="text-xs text-red-700 dark:text-red-300"
                  >
                    {avatarError}
                  </p>
                ) : null}

                <p className={HINT_CLASS}>
                  JPG, PNG, WEBP, atau GIF. Maksimal 5MB.
                </p>
              </div>

              <button
                type="submit"
                disabled={saving !== null}
                className={PRIMARY_BUTTON_CLASS}
              >
                {saving === "account" ? "Menyimpan…" : "Simpan akun"}
              </button>

              {saved === "account" ? (
                <p aria-live="polite" className={`text-center ${HINT_CLASS}`}>
                  Tersimpan.
                </p>
              ) : null}
            </div>
          </form>

          {/* Preferensi — PATCH /api/personalization */}
          <form
            data-tour="profile-preferences"
            onSubmit={handlePreferencesSubmit}
            className={`mt-4 ${SECTION_CLASS}`}
          >
            <h2 className="text-sm font-medium">Preferensi</h2>

            <div className="mt-4 space-y-5">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">
                  Yang ingin kamu perhatikan
                </legend>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  {FOCUS_AREAS.map((area) => (
                    <label key={area.value} className={CHOICE_CLASS}>
                      <input
                        type="checkbox"
                        name="focusAreas"
                        value={area.value}
                        checked={preferences.focusAreas.includes(area.value)}
                        onChange={() => toggleFocusArea(area.value)}
                        className="size-4 accent-primary"
                      />
                      {area.label}
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">
                  Frekuensi check-in
                </legend>

                <div className="space-y-2 pt-1">
                  {CHECK_IN_FREQUENCIES.map((frequency) => (
                    <label key={frequency.value} className={CHOICE_CLASS}>
                      <input
                        type="radio"
                        name="checkInFrequency"
                        value={frequency.value}
                        checked={
                          preferences.checkInFrequency === frequency.value
                        }
                        onChange={() => {
                          setSaved(null);
                          setPreferences({
                            ...preferences,
                            checkInFrequency: frequency.value,
                          });
                        }}
                        className="size-4 accent-primary"
                      />
                      {frequency.label}
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="space-y-2">
                <label
                  htmlFor="preferredCheckInTime"
                  className="text-sm font-medium"
                >
                  Waktu yang paling pas
                </label>

                <input
                  id="preferredCheckInTime"
                  name="preferredCheckInTime"
                  type="time"
                  value={preferences.preferredCheckInTime ?? ""}
                  onChange={(event) => {
                    setSaved(null);
                    setPreferences({
                      ...preferences,
                      preferredCheckInTime: event.target.value || null,
                    });
                  }}
                  className={FIELD_CLASS}
                />
              </div>

              <button
                type="submit"
                disabled={saving !== null}
                className={PRIMARY_BUTTON_CLASS}
              >
                {saving === "preferences" ? "Menyimpan…" : "Simpan preferensi"}
              </button>

              {saved === "preferences" ? (
                <p aria-live="polite" className={`text-center ${HINT_CLASS}`}>
                  Tersimpan.
                </p>
              ) : null}
            </div>
          </form>

          {/* Lencana Pencapaian — GET /api/achievements, wallet-link via
              POST /api/wallet/nonce + /api/wallet/verify, klaim via
              POST /api/achievements/claim. Badge-nya soulbound di kontrak
              (lihat HANDOFF_NEXTJS.md), jadi sengaja tidak ada UI
              transfer/kirim di sini — akan selalu revert on-chain. */}
          <section
            data-tour="profile-achievements"
            className={`mt-4 ${SECTION_CLASS}`}
          >
            <h2 className="text-sm font-medium">Lencana Pencapaian</h2>

            <p className={`mt-2 ${HINT_CLASS}`}>
              Klaim lencana NFT di BNB Smart Chain Testnet setiap kali streak
              check-in-mu menembus 7, 30, atau 90 hari.
            </p>

            {walletError ? (
              <p role="alert" className={`mt-3 ${ALERT_CLASS}`}>
                {walletError}
              </p>
            ) : null}

            {me.evmWalletAddress ? (
              <p className={`mt-4 ${HINT_CLASS}`}>
                Wallet terhubung:{" "}
                <span className="font-medium text-foreground">
                  {shortenAddress(me.evmWalletAddress)}
                </span>
              </p>
            ) : (
              <button
                type="button"
                onClick={handleConnectWallet}
                disabled={walletConnecting}
                className={`mt-4 ${OUTLINE_BUTTON_CLASS}`}
              >
                {walletConnecting ? "Menghubungkan…" : "Hubungkan wallet"}
              </button>
            )}

            {claimError ? (
              <p role="alert" className={`mt-3 ${ALERT_CLASS}`}>
                {claimError}
              </p>
            ) : null}

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {achievements.tiers.map((tierItem) => (
                <div
                  key={tierItem.tier}
                  className="rounded-xl border border-border p-4 text-center"
                >
                  <p className="text-sm font-medium">{tierItem.label}</p>

                  <p className={`mt-1 ${HINT_CLASS}`}>
                    {tierItem.status === "claimed"
                      ? "Sudah diklaim"
                      : tierItem.status === "eligible"
                        ? "Siap diklaim"
                        : `${achievements.currentStreak}/${tierItem.threshold} hari`}
                  </p>

                  {tierItem.status === "claimed" && tierItem.txHash ? (
                    <a
                      href={`https://testnet.bscscan.com/tx/${tierItem.txHash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 block text-xs font-medium text-primary hover:underline"
                    >
                      Lihat di BscScan
                    </a>
                  ) : tierItem.status === "eligible" ? (
                    <button
                      type="button"
                      onClick={() => handleClaim(tierItem.tier)}
                      disabled={!me.evmWalletAddress || claimingTier !== null}
                      className="mt-3 w-full rounded-xl bg-primary px-3 py-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {claimingTier === tierItem.tier ? "Memproses…" : "Klaim"}
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          {/* Panduan — the only way back into the walk-through once it has
              been finished or skipped, which is what keeps it from showing
              up uninvited everywhere else. */}
          <section data-tour="profile-tour" className={`mt-4 ${SECTION_CLASS}`}>
            <h2 className="text-sm font-medium">Panduan</h2>

            <p className={`mt-2 ${HINT_CLASS}`}>
              Panduan singkat akan muncul lagi di setiap bagian aplikasi saat
              kamu membukanya.
            </p>

            <button
              type="button"
              onClick={restartTours}
              className={`mt-4 ${OUTLINE_BUTTON_CLASS}`}
            >
              Ulangi panduan
            </button>
          </section>

          <button
            type="button"
            onClick={() => signOut({ redirectTo: "/auth/login" })}
            className={`mt-4 ${OUTLINE_BUTTON_CLASS}`}
          >
            Keluar
          </button>

          <p className="mt-8 text-center text-sm text-muted-foreground">
            Kembali ke{" "}
            <Link
              href="/jejak"
              className="font-medium text-primary hover:underline"
            >
              Jejak
            </Link>
          </p>
        </div>
      </main>

      <AvatarCropModal
        imageSrc={pendingCropSrc}
        onCancel={closeCropModal}
        onCropped={handleCropped}
      />

      <OnboardingTour />
    </>
  );
}
