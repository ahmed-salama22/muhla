"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { MAX_FILES } from "@/lib/ingest/uploads";
import { fileMime, refuse, resultBadge, stepFor, stepWidth, TERMINAL, type Badge, type StepLabel } from "@/lib/ingest/progress";
import { DrawerHead } from "../DrawerHead";
import { useShell } from "../shell/ShellContext";

// The prototype's uploadModal (01 §4.4). Drop zone + Browse; Drive/OneDrive are simulated. Each file goes
// Uploading → Reading → Classifying → Extracting → Checking → Ready, one API call per step, then a result
// badge. Retry from Pending review opens the same list for one document, starting at Reading.

interface Item {
  key: string;
  name: string;
  step: StepLabel;
  badge: Badge | null;
}

export interface RetryTarget {
  id: string;
  name: string;
}

const SIMULATED = "Connect in Integrations (simulated in this demo)";

async function errorText(res: Response | null): Promise<string> {
  if (!res) return "the connection dropped";
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return body?.error?.message ?? "something went wrong";
}

export function UploadModal({ retry }: { retry?: RetryTarget }) {
  const shell = useShell();
  const router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  const patch = (key: string, p: Partial<Item>) => setItems((list) => list?.map((it) => (it.key === key ? { ...it, ...p } : it)) ?? null);

  /** Advance one document until its status is final; each call runs one step on the server. */
  async function advanceAll(key: string, documentId: string, status: string) {
    let current = status;
    for (let guard = 0; guard < 10; guard++) {
      patch(key, { step: stepFor(current) });
      const res = await fetch(`/api/documents/${documentId}/advance`, { method: "POST" }).catch(() => null);
      if (!res?.ok) return patch(key, { badge: { text: `Failed: ${await errorText(res)}`, cls: "b-err" } });
      const r = (await res.json()) as { status: string; reason?: string | null; valuesFound?: number; groupedWith?: string | null };
      current = r.status;
      if (TERMINAL.includes(r.status)) return patch(key, { step: "Ready", badge: resultBadge(r) });
    }
    patch(key, { badge: { text: "Failed: this file took too many steps", cls: "b-err" } });
  }

  async function start(files: File[]) {
    if (started.current || !files.length) return;
    started.current = true;
    const list: Item[] = files.map((f, i) => ({ key: `${i}-${f.name}`, name: f.name, step: "Uploading", badge: null }));
    setItems(list);
    const ok: { item: Item; file: File; mime: string }[] = [];
    files.forEach((f, i) => {
      const why = i >= MAX_FILES ? `up to ${MAX_FILES} files per upload` : refuse(f);
      if (why) list[i]!.badge = { text: `Failed: ${why}`, cls: "b-err" };
      else ok.push({ item: list[i]!, file: f, mime: fileMime(f.name, f.type)! });
    });
    setItems([...list]);
    if (!ok.length) return;

    const res = await fetch("/api/uploads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ files: ok.map((o) => ({ name: o.file.name, mime: o.mime, size: o.file.size })) }),
    }).catch(() => null);
    if (!res?.ok) {
      const text = `Failed: ${await errorText(res)}`;
      return ok.forEach((o) => patch(o.item.key, { badge: { text, cls: "b-err" } }));
    }
    const slots = (await res.json()) as { documentId: string; uploadUrl: string }[];
    await Promise.all(
      ok.map(async (o, i) => {
        const slot = slots[i]!;
        const put = await fetch(slot.uploadUrl, { method: "PUT", headers: { "content-type": o.mime, "x-upsert": "true" }, body: o.file }).catch(() => null);
        if (!put?.ok) return patch(o.item.key, { badge: { text: "Failed: the upload did not finish", cls: "b-err" } });
        await advanceAll(o.item.key, slot.documentId, "uploaded");
      }),
    );
    router.refresh();
  }

  useEffect(() => {
    if (!retry || started.current) return;
    started.current = true;
    const key = `retry-${retry.id}`;
    // Deferred so the first render shows the row before the first request.
    const t = setTimeout(async () => {
      setItems([{ key, name: retry.name, step: "Reading", badge: null }]);
      const res = await fetch(`/api/documents/${retry.id}/retry`, { method: "POST" }).catch(() => null);
      if (!res?.ok) patch(key, { badge: { text: `Failed: ${await errorText(res)}`, cls: "b-err" } });
      else await advanceAll(key, retry.id, "uploaded");
      router.refresh();
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onDrop(e: DragEvent) {
    e.preventDefault();
    void start([...e.dataTransfer.files]);
  }

  const done = !!items && items.every((it) => it.badge);
  return (
    <>
      <DrawerHead title={retry ? "Read again" : "Upload contracts"} sub="Mohla reads each file and groups amendments with their contract" />
      <div className="db">
        {items ? (
          <>
            <p className="muted" style={{ marginBottom: 8 }}>
              {retry ? "From Pending review · 1 file" : `From your computer · ${items.length} ${items.length === 1 ? "file" : "files"}`}
            </p>
            <div id="uplist">
              {items.map((it) => (
                <div className="up" key={it.key} data-testid="upload-row">
                  <i className="fa-regular fa-file-pdf muted" />
                  <span className="nm">{it.name}</span>
                  {it.badge ? (
                    <span className={`badge ${it.badge.cls}`} data-testid="upload-result">
                      {it.badge.text}
                    </span>
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className="muted sm" data-testid="upload-step">
                        {it.step}
                      </span>
                      <div className="prog">
                        <div style={{ width: `${stepWidth(it.step)}%` }} />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
              <div>
                <i className="fa-solid fa-cloud-arrow-up" />
              </div>
              <b>Drop PDF, Word or scanned files here</b>
              <p className="muted" style={{ marginTop: 4 }}>
                Arabic and English. Up to {MAX_FILES} files at once, 20 MB each.
              </p>
            </div>
            <div className="srcs">
              <button className="src" onClick={() => input.current?.click()}>
                <i className="fa-regular fa-folder-open" />
                Browse files
              </button>
              <button className="src" onClick={() => shell.toast(SIMULATED)}>
                <i className="fa-brands fa-google-drive" />
                Google Drive
              </button>
              <button className="src" onClick={() => shell.toast(SIMULATED)}>
                <i className="fa-brands fa-microsoft" />
                OneDrive
              </button>
            </div>
            <p className="muted sm" style={{ marginTop: 12 }}>
              Contracts signed on Signit arrive by themselves.
            </p>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              data-testid="upload-input"
              accept=".pdf,.docx,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(e) => void start([...(e.target.files ?? [])])}
            />
          </>
        )}
      </div>
      <div className="df">
        <button className="btn btn-outline" onClick={shell.closeAll}>
          Close
        </button>
        {items ? (
          <button
            className="btn btn-primary"
            disabled={!done}
            onClick={() => {
              shell.closeAll();
              router.push("/contracts");
              router.refresh();
            }}
          >
            Go to contracts
          </button>
        ) : null}
      </div>
    </>
  );
}
