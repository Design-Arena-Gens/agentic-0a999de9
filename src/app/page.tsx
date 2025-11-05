"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import confetti from "canvas-confetti";

type HistoryEntry = {
  id: string;
  maskedCode: string;
  amountUsdt: number;
  timestamp: number;
};

const CODE_REGEX = /^[A-Z0-9]{12,32}$/i;

export default function Home() {
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [error, setError] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [showSuccess, setShowSuccess] = useState(false);
  const [successAmount, setSuccessAmount] = useState(0);
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [biometricRequired, setBiometricRequired] = useState(true);
  const [biometricReady, setBiometricReady] = useState(false);
  const [biometricVerified, setBiometricVerified] = useState(false);
  const successFocusRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("claimedHistory");
      if (raw) setHistory(JSON.parse(raw));
    } catch {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("claimedHistory", JSON.stringify(history));
    } catch {}
  }, [history]);

  useEffect(() => {
    // Check platform authenticator availability
    if (typeof window !== "undefined" && (window as any).PublicKeyCredential) {
      // isUserVerifyingPlatformAuthenticatorAvailable not in older types
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (PublicKeyCredential as any)
        .isUserVerifyingPlatformAuthenticatorAvailable?.()
        .then((available: boolean) => setBiometricSupported(!!available))
        .catch(() => setBiometricSupported(false));
    }
  }, []);

  useEffect(() => {
    try {
      const encoded = localStorage.getItem("biometricCredentialRawId");
      if (encoded) setBiometricReady(true);
    } catch {}
  }, []);

  useEffect(() => {
    if (showSuccess && successFocusRef.current) {
      successFocusRef.current.focus();
    }
  }, [showSuccess]);

  const codeStatus = useMemo(() => {
    if (!code) return { valid: false, message: "Enter your redeem code" };
    if (!CODE_REGEX.test(code))
      return {
        valid: false,
        message: "Code must be 12-32 letters or numbers",
      };
    return { valid: true, message: "Code looks good" };
  }, [code]);

  function maskCode(c: string) {
    if (!c) return "";
    const visible = c.slice(-4).toUpperCase();
    return `${"?".repeat(Math.max(0, c.length - 4))}${visible}`;
  }

  function toBase64Url(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let str = "";
    for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
    return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function fromBase64Url(s: string): Uint8Array {
    const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
    const base64 = s.replace(/-/g, "+").replace(/_/g, "/") + pad;
    const raw = atob(base64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  async function setupBiometrics() {
    try {
      const rpId = window.location.hostname;
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const userId = crypto.getRandomValues(new Uint8Array(16));
      const cred = (await navigator.credentials.create({
        publicKey: {
          rp: { name: "Red Packet", id: rpId },
          user: { id: userId, name: "local-user", displayName: "Local User" },
          pubKeyCredParams: [{ alg: -7, type: "public-key" }],
          authenticatorSelection: {
            authenticatorAttachment: "platform",
            userVerification: "required",
            residentKey: "preferred",
          },
          timeout: 60000,
          challenge,
        },
      })) as PublicKeyCredential | null;

      if (!cred) throw new Error("Registration cancelled");
      const rawId = (cred as any).rawId as ArrayBuffer;
      const encoded = toBase64Url(rawId);
      localStorage.setItem("biometricCredentialRawId", encoded);
      setBiometricReady(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Biometric setup failed. Try again."
      );
    }
  }

  async function verifyBiometrics() {
    try {
      const encoded = localStorage.getItem("biometricCredentialRawId");
      if (!encoded) {
        setError("Please set up biometrics first");
        return;
      }
      const rawIdBytes = fromBase64Url(encoded);
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge,
          timeout: 60000,
          userVerification: "required",
          allowCredentials: [
            { id: (rawIdBytes as unknown as ArrayBuffer), type: "public-key" },
          ],
        },
      })) as PublicKeyCredential | null;
      if (!assertion) throw new Error("Verification cancelled");
      setBiometricVerified(true);
      setError("");
    } catch (e) {
      setBiometricVerified(false);
      setError(
        e instanceof Error ? e.message : "Biometric verification failed"
      );
    }
  }

  async function onRedeem(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!codeStatus.valid) {
      setError(codeStatus.message);
      return;
    }
    if (biometricRequired && biometricSupported && !biometricVerified) {
      setError("Please verify with biometrics first");
      return;
    }
    setIsSubmitting(true);
    try {
      // Simulate redemption latency and result
      await new Promise((r) => setTimeout(r, 800));

      // Generate a deterministic amount based on code for stability across refreshes
      const amt = (hashString(code) % 5000) / 100 + 0.5; // 0.5 - 50.49

      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          maskedCode: maskCode(code),
          amountUsdt: Math.round(amt * 100) / 100,
          timestamp: Date.now(),
        },
        ...prev,
      ]);

      setSuccessAmount(Math.round(amt * 100) / 100);
      setShowSuccess(true);
      setCode("");
      setBiometricVerified(false);

      // Confetti burst
      confetti({
        particleCount: 120,
        spread: 70,
        origin: { y: 0.6 },
        colors: ["#F0B90B", "#000000", "#F0B90B"],
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function hashString(s: string): number {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }

  return (
    <div className="min-h-svh bg-black text-white">
      <header className="sticky top-0 z-10 flex items-center justify-center gap-3 border-b border-white/10 bg-black/80 px-4 py-3 backdrop-blur">
        <div className="h-6 w-6 rounded-sm bg-binance" aria-hidden="true" />
        <h1 className="text-base font-semibold tracking-wide">Binance Red Packet</h1>
      </header>

      <main className="mx-auto max-w-md px-4 pb-24 pt-8">
        <section className="rounded-2xl border border-white/10 bg-zinc-900/40 p-4 shadow-lg">
          <h2 className="sr-only">Redeem</h2>

          <form onSubmit={onRedeem} className="flex flex-col gap-4" aria-describedby="formHint">
            <p id="formHint" className="sr-only">
              Enter your redeem code and press Redeem now.
            </p>
            <label htmlFor="code" className="text-sm font-medium">
              Redeem code
            </label>
            <div className="flex items-stretch gap-2">
              <input
                id="code"
                name="code"
                inputMode="text"
                autoComplete="one-time-code"
                type={showCode ? "text" : "password"}
                placeholder="Enter code from Telegram"
                className="w-full rounded-xl border border-white/15 bg-black px-4 py-3 text-base tracking-widest placeholder:text-white/40 focus-visible:outline-binance"
                value={code}
                onChange={(e) => setCode(e.target.value.trim())}
                aria-invalid={!codeStatus.valid}
                aria-describedby="codeHelp"
              />
              <button
                type="button"
                onClick={() => setShowCode((s) => !s)}
                className="rounded-xl border border-white/15 px-3 text-sm text-white/80 hover:bg-white/5"
                aria-pressed={showCode}
                aria-label={showCode ? "Hide code" : "Show code"}
              >
                {showCode ? "Hide" : "Show"}
              </button>
            </div>

            <p id="codeHelp" className="text-xs text-white/60">
              Letters and numbers only. No spaces. 12-32 characters.
            </p>

            <div className="flex items-center justify-between">
              <span className="text-sm">Biometric verification</span>
              <div className="flex items-center gap-2">
                {biometricSupported ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setBiometricRequired((v) => !v)}
                      className={`rounded-full px-3 py-1 text-xs font-medium ${
                        biometricRequired ? "bg-binance text-black" : "bg-white/10"
                      }`}
                      aria-pressed={biometricRequired}
                    >
                      {biometricRequired ? "Required" : "Off"}
                    </button>
                    {!biometricReady ? (
                      <button
                        type="button"
                        onClick={setupBiometrics}
                        className="rounded-full border border-white/15 px-3 py-1 text-xs hover:bg-white/5"
                      >
                        Set up
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={verifyBiometrics}
                        className={`rounded-full px-3 py-1 text-xs font-medium ${
                          biometricVerified
                            ? "bg-emerald-500 text-black"
                            : "bg-white/10"
                        }`}
                        aria-pressed={biometricVerified}
                      >
                        {biometricVerified ? "Verified" : "Verify"}
                      </button>
                    )}
                  </>
                ) : (
                  <span className="text-xs text-white/50">Not available on this device</span>
                )}
              </div>
            </div>

            <div aria-live="polite" className="min-h-5 text-sm">
              {error ? (
                <span className="text-red-400">{error}</span>
              ) : code ? (
                <span className={codeStatus.valid ? "text-emerald-400" : "text-white/60"}>
                  {codeStatus.message}
                </span>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={
                isSubmitting || !codeStatus.valid || (biometricSupported && biometricRequired && !biometricVerified)
              }
              className="mt-1 inline-flex items-center justify-center rounded-xl bg-binance px-5 py-3 text-base font-semibold text-black transition active:translate-y-px disabled:opacity-50"
            >
              {isSubmitting ? "Redeeming..." : "Redeem now"}
            </button>
          </form>
        </section>

        <section id="history" className="mt-6">
          <h2 className="mb-2 text-sm font-semibold text-white/80">History</h2>
          <ul className="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10">
            {history.length === 0 ? (
              <li className="p-4 text-sm text-white/50">No red packets claimed yet.</li>) : (
              history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-3 bg-zinc-900/40 px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{h.maskedCode}</div>
                    <div className="text-xs text-white/60">{new Date(h.timestamp).toLocaleString()}</div>
                  </div>
                  <div className="text-right text-sm font-semibold text-binance">
                    {h.amountUsdt.toFixed(2)} USDT
                  </div>
                </li>
              ))
            )}
          </ul>
        </section>
      </main>

      {showSuccess && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
        >
          <div className="w-full max-w-sm animate-[pop_.35s_ease-out] rounded-3xl border border-white/10 bg-zinc-950 p-6 text-center shadow-2xl">
            <div className="mx-auto mb-4 h-12 w-12 rounded-2xl bg-binance" aria-hidden="true" />
            <h3 className="text-lg font-semibold">Redemption successful</h3>
            <p className="mt-1 text-sm text-white/70">You received</p>
            <div className="mt-3 text-4xl font-extrabold tracking-tight text-binance">
              {successAmount.toFixed(2)} USDT
            </div>
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                ref={successFocusRef}
                className="rounded-xl bg-binance px-4 py-2 text-sm font-semibold text-black"
                onClick={() => setShowSuccess(false)}
              >
                Done
              </button>
              <a
                href="#history"
                onClick={() => setShowSuccess(false)}
                className="rounded-xl border border-white/15 px-4 py-2 text-sm hover:bg-white/5"
              >
                View history
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
