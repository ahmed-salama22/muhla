"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DocumentClause } from "@/lib/documents/queries";
import { clauseBoxes } from "@/lib/pdf/highlight";
import type { Word } from "@/lib/pdf/text-layer";

const A4_RATIO = 841.89 / 595.28;

interface Props {
  url: string;
  pageCount: number;
  /** Width of a rendered page in CSS px. */
  width: number;
  clauses: DocumentClause[];
  pageWords: Map<number, Word[] | null>;
  highlight: string[];
}

interface Rendered {
  /** Page widths in PDF points (scale = width / pt). */
  sizes: { w: number; h: number }[];
}

// The document as pdf.js renders it, one canvas per page, with the highlighted clauses painted on top.
// Each clause is painted from its recorded boxes (every language); word positions are only a fallback.
export function PdfPages({ url, pageCount, width, clauses, pageWords, highlight }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [rendered, setRendered] = useState<Rendered | null>(null);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | null = null;
    (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      const task = pdfjs.getDocument({ url });
      destroy = () => void task.destroy();
      const pdf = await task.promise;
      const sizes: Rendered["sizes"] = [];
      const ratio = window.devicePixelRatio || 1;
      for (let n = 1; n <= pdf.numPages; n++) {
        if (cancelled) return;
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        sizes.push({ w: base.width, h: base.height });
        const canvas = holder.current?.querySelector<HTMLCanvasElement>(`canvas[data-page="${n}"]`);
        if (!canvas) continue;
        const vp = page.getViewport({ scale: (width / base.width) * ratio });
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp })
          .promise;
      }
      if (!cancelled) {
        setRendered({ sizes });
        setState("ready");
      }
    })().catch((err) => {
      console.error("pdf.js could not render the document", err);
      if (!cancelled) setState("error");
    });
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [url, width]);

  // Rectangles per page for the highlighted clauses.
  const boxes = useMemo(() => {
    const out = new Map<
      number,
      {
        key: string;
        clause: string;
        x: number;
        y: number;
        w: number;
        h: number;
        lang: string;
        from: string;
      }[]
    >();
    for (const id of highlight) {
      const c = clauses.find((x) => x.id === id);
      if (!c) continue;
      const { boxes: list, from } = clauseBoxes(c, (p) => pageWords.get(p) ?? null);
      list.forEach((b, i) => {
        const arr = out.get(b.page) ?? [];
        arr.push({ key: `${id}-${i}`, ...b, clause: id, lang: c.lang, from });
        out.set(b.page, arr);
      });
    }
    return out;
  }, [highlight, clauses, pageWords]);

  // Bring the first highlighted rectangle into view once the pages are drawn.
  useEffect(() => {
    if (state !== "ready" || !highlight.length) return;
    const el = holder.current?.querySelector(".pg-hl");
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [state, highlight, boxes]);

  if (state === "error")
    return (
      <div className="page" style={{ minHeight: 200 }}>
        <p className="muted">
          Could not load the original file. The text Mohla read is shown instead.
        </p>
      </div>
    );

  return (
    <div ref={holder} className="pdfcol" data-state={state}>
      {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => {
        const size = rendered?.sizes[n - 1];
        const k = size ? width / size.w : width / 595.28;
        const height = size ? size.h * k : width * A4_RATIO;
        return (
          <div
            key={n}
            className="pdfpage"
            data-testid="pdf-page"
            data-page={n}
            style={{ width, height }}
          >
            <canvas data-page={n} />
            {state === "ready" &&
              (boxes.get(n) ?? []).map((b) => (
                <div
                  key={b.key}
                  className={`pg-hl ${b.lang === "ar" ? "rtl" : ""}`}
                  data-testid="hl-box"
                  data-lang={b.lang}
                  data-clause={b.clause}
                  data-from={b.from}
                  style={{
                    left: b.x * k - 4,
                    top: b.y * k - 3,
                    width: b.w * k + 8,
                    height: b.h * k + 6,
                  }}
                />
              ))}
          </div>
        );
      })}
    </div>
  );
}
