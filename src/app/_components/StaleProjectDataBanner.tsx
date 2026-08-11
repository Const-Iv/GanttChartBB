"use client";

import { Download, Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";

type Props = {
  onDownloadLocalCopy: () => Promise<void> | void;
  onLoadLatest: () => void;
  showDownload?: boolean;
};

const actionClassName =
  "min-h-10 rounded-md border bg-white px-3 py-2 text-left text-[10px] text-brand-black transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60";

export default function StaleProjectDataBanner({ onDownloadLocalCopy, onLoadLatest, showDownload = true }: Props) {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const download = async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      await onDownloadLocalCopy();
    } catch {
      setDownloadError("Не удалось скачать локальную копию. Повторите попытку.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section
      role="alert"
      aria-live="assertive"
      data-testid="stale-project-data-banner"
      className="flex min-w-0 flex-col gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-900 xl:flex-row xl:items-center"
    >
      <div className="min-w-0 xl:mr-auto">
        <div className="text-[11px] font-semibold">Данные устарели</div>
        <p className="text-[9px] leading-4 text-red-900/75">Сначала сохраните работу этой вкладки или загрузите последнюю версию сервера.</p>
        {downloadError && <p className="text-[9px] font-medium text-red-700">{downloadError}</p>}
      </div>
      <div className={`grid min-w-0 gap-2 ${showDownload ? "sm:grid-cols-2 xl:w-[620px]" : "xl:w-[310px]"}`}>
        {showDownload && (
        <button type="button" onClick={() => void download()} disabled={downloading} className={actionClassName}>
          <span className="flex items-center gap-1.5 font-semibold text-red-800">
            {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Download className="h-3.5 w-3.5" aria-hidden="true" />}
            Скачать локальную копию
          </span>
          <span className="mt-0.5 block leading-4 text-brand-black/60">Сохраняет состояние этой вкладки с локальными изменениями. Сервер и конфликт не изменяются.</span>
        </button>
        )}
        <button type="button" onClick={onLoadLatest} disabled={downloading} className={actionClassName}>
          <span className="flex items-center gap-1.5 font-semibold text-red-800"><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />Загрузить актуальную версию</span>
          <span className="mt-0.5 block leading-4 text-brand-black/60">Заменяет данные вкладки последней версией сервера. Локальные несохранённые изменения будут отброшены.</span>
        </button>
      </div>
    </section>
  );
}
