import { FormEvent, useEffect, useMemo, useState } from "react";

import {
  clearGuestToken,
  guestPairPin,
  guestPairReady,
  hideGuestPairSecret,
  postGuestPair,
  readGuestPairSecret,
  readGuestToken,
} from "@/pm-chat/guestPair";
import { setLocale, t } from "@/pm-chat/i18n.js";
import { usePmChatStore } from "@/pm-chat/pmChatStore";

export function GuestPairPage() {
  const locale = usePmChatStore((s) => s.locale);
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;

  const pin = useMemo(() => guestPairPin(), []);
  const [secret, setSecret] = useState(() => readGuestPairSecret());
  const [name, setName] = useState(() => t("pairNameDefault"));
  const [error, setError] = useState(() =>
    guestPairReady(guestPairPin(), readGuestPairSecret()) ? "" : t("pairMissing"),
  );
  const [busy, setBusy] = useState(false);
  const ready = guestPairReady(pin, secret);

  useEffect(() => {
    setLocale(locale);
    document.title = t("pairTitle");
  }, [locale, i18nRev]);

  useEffect(() => {
    hideGuestPairSecret(pin);
    if (secret) clearGuestToken();
    else if (readGuestToken()) location.replace("/");
  }, [pin, secret]);

  useEffect(() => {
    const onHash = () => {
      const next = readGuestPairSecret();
      if (!next) return;
      setSecret(next);
      hideGuestPairSecret(pin);
      clearGuestToken();
      setError("");
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [pin]);

  useEffect(() => {
    if (!ready) setError(t("pairMissing"));
    else setError((current: string) => (current === t("pairMissing") ? "" : current));
  }, [ready, locale, i18nRev]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const latest = readGuestPairSecret();
    const nextSecret = latest || secret;
    if (latest) {
      setSecret(latest);
      hideGuestPairSecret(pin);
    }
    if (!guestPairReady(pin, nextSecret) || busy) return;
    setBusy(true);
    setError("");
    const result = await postGuestPair({
      secret: nextSecret,
      pin,
      deviceName: name,
      failed: t("pairFailed"),
      pinMismatch: t("pairPinMismatch"),
      unreachable: t("pairUnreachable"),
    });
    if (!result.ok) {
      setError(result.error);
      setBusy(false);
      return;
    }
    location.replace("/");
  }

  return (
    <section className="guest-pair">
      <form className="panel guest-pair-card" onSubmit={(event) => void onSubmit(event)}>
        <h1>{t("pairTitle")}</h1>
        <p className="muted">{t("pairBody")}</p>
        <p className="guest-pair-pin-label">{t("pairPin")}</p>
        <p className="guest-pair-pin">{pin || t("pairPinMissing")}</p>
        <label htmlFor="guest-pair-name">{t("pairName")}</label>
        <input
          id="guest-pair-name"
          maxLength={80}
          value={name}
          autoComplete="nickname"
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <button className="btn guest-pair-submit" type="submit" disabled={!ready || busy}>
          {busy ? t("pairBusy") : t("pairSubmit")}
        </button>
        {error ? (
          <p className="guest-pair-error" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </section>
  );
}
