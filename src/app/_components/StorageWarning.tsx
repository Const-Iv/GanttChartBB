"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AlertTriangle } from "lucide-react";
import { claimStorageWarning, getStorageWarningStatus, releaseStorageWarning } from "@/lib/api";
import { buildStorageDeveloperMessage, formatStorageFreeGb, STORAGE_WARNING_POLL_MS, type StorageMeasurement, type StorageWarningClaim } from "@/lib/storageWarning";
import { Dialog } from "./ui/Dialog";

const button = "min-h-11 rounded-md border border-brand-gray px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";
const hasOtherModal = () => Boolean(document.querySelector('dialog[open], [aria-modal="true"]'));

export function StorageWarning({ principal }: { principal: string }) {
  const [warning, setWarning] = useState<StorageMeasurement | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const report = useRef<HTMLTextAreaElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const open = useRef(false);
  const normalizedPrincipal = principal.trim().toLowerCase();

  useEffect(() => {
    // Embedded comparison previews must not consume the account's real warning quota.
    if (!normalizedPrincipal || window.top !== window.self) return;
    let alive = true;
    let inFlight = false;
    let blockedByModal = false;
    let controller: AbortController | null = null;

    const check = async () => {
      if (!alive || inFlight || open.current || document.visibilityState !== "visible") return;
      if (hasOtherModal()) { blockedByModal = true; return; }
      inFlight = true;
      controller = new AbortController();
      const timeout = window.setTimeout(() => controller?.abort(), 10_000);
      let claimed: StorageWarningClaim | null = null;
      let displayed = false;
      try {
        // Read quota first, including after an unknown POST outcome; never retry a write blindly.
        const status = await getStorageWarningStatus(controller.signal);
        if (!alive || !status || status.principal !== normalizedPrincipal) return;
        if (!status.low || !status.eligible) return;
        if (hasOtherModal()) { blockedByModal = true; return; }
        if (document.visibilityState !== "visible") return;
        const started = performance.now();
        const wallStarted = Date.now();
        claimed = await claimStorageWarning(normalizedPrincipal, controller.signal);
        if (!alive || !claimed) return;
        const deadline = started + claimed.validForMs;
        const expired = () => performance.now() >= deadline || Date.now() < wallStarted || Date.now() - wallStarted >= claimed!.validForMs;
        if (expired()) return;
        if (hasOtherModal()) { blockedByModal = true; return; }
        if (document.visibilityState !== "visible") return;
        previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        open.current = true;
        // Render the measured content and enter the modal in one turn, without a modal-stacking race.
        flushSync(() => { setCopyStatus(""); setWarning(claimed); });
        if (!alive || !dialog.current || expired() || hasOtherModal()) {
          blockedByModal = hasOtherModal();
          return;
        }
        dialog.current.showModal();
        displayed = true;
      } catch {
        // An unavailable check or quota store must never become a false or repeating warning.
        if (alive && !dialog.current?.open) open.current = false;
      } finally {
        window.clearTimeout(timeout);
        if (!displayed) {
          if (alive) { open.current = false; setWarning(null); }
          // Release only a known unshown token; an unknown write outcome stays fail-closed.
          if (claimed) void releaseStorageWarning(normalizedPrincipal, claimed.claimToken).catch(() => {});
        }
        inFlight = false;
      }
    };
    const recheck = () => { void check(); };
    const observer = new MutationObserver(() => {
      if (blockedByModal && !hasOtherModal()) { blockedByModal = false; recheck(); }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open", "aria-modal", "hidden"] });
    const timer = window.setInterval(recheck, STORAGE_WARNING_POLL_MS);
    window.addEventListener("focus", recheck);
    document.addEventListener("visibilitychange", recheck);
    recheck();
    return () => {
      alive = false;
      controller?.abort();
      observer.disconnect();
      window.clearInterval(timer);
      window.removeEventListener("focus", recheck);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, [normalizedPrincipal]);

  const message = warning ? buildStorageDeveloperMessage(warning, window.location.href, process.env.NEXT_PUBLIC_BASE_PATH ?? "", Intl.DateTimeFormat().resolvedOptions().timeZone) : "";
  const selectMessage = () => { report.current?.focus(); report.current?.setSelectionRange(0, report.current.value.length); };
  const copy = async () => {
    selectMessage();
    try {
      await navigator.clipboard.writeText(message);
      if (report.current?.value !== message || !dialog.current?.open) return;
      selectMessage();
      setCopyStatus("Сообщение скопировано и выделено целиком.");
    } catch {
      if (report.current?.value !== message || !dialog.current?.open) return;
      selectMessage();
      setCopyStatus("Текст выделен целиком. Нажмите Cmd/Ctrl+C, чтобы скопировать вручную.");
    }
  };

  return <Dialog ref={dialog} aria-labelledby="server-storage-warning-title" aria-describedby="server-storage-warning-description" data-testid="server-storage-warning" className="bb-design-scope max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain" onClose={() => {
    open.current = false;
    setWarning(null);
    setCopyStatus("");
    if (previousFocus.current?.isConnected) previousFocus.current.focus();
  }}>
    {warning && <div className="p-4 sm:p-5">
      <div className="flex items-start gap-3"><AlertTriangle aria-hidden="true" className="mt-1 h-5 w-5 shrink-0 text-amber-700" /><h2 id="server-storage-warning-title" className="text-lg font-semibold leading-6">На сервере заканчивается место</h2></div>
      <p id="server-storage-warning-description" className="mt-3 text-sm leading-6">Свободно <strong>{formatStorageFreeGb(warning.freeBytes)} ГБ</strong>. Безопасный запас — не менее 10 ГБ. Если диск заполнится, изменения могут не сохраниться.</p>
      <label htmlFor="server-storage-developer-message" className="mt-3 block text-sm leading-6">Передайте разработчикам сообщение ниже.</label>
      <textarea ref={report} id="server-storage-developer-message" readOnly value={message} rows={8} className="mt-2 block w-full min-w-0 rounded border border-brand-gray p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black" style={{ color: "#000", backgroundColor: "#fff", fontSize: "14px", lineHeight: "24px" }} />
      <p role="status" data-testid="server-storage-copy-status" className="mt-2 min-h-6 text-xs leading-5">{copyStatus}</p>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => dialog.current?.close()} className={button}>Закрыть</button>
        <button type="button" onClick={() => void copy()} className={`${button} border-black bg-brand-black font-semibold text-white`}>Скопировать для разработчиков</button>
      </div>
    </div>}
  </Dialog>;
}
