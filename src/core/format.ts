import type { Format, Segment } from "./types";

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function render(segs: Segment[], format: Format): string {
  return segs
    .map((s) => {
      if (!s.ruby) return format === "html" ? escapeHtml(s.text).replace(/\n/g, "<br>\n") : s.text;
      switch (format) {
        case "html":
          return `<ruby>${escapeHtml(s.text)}<rp>(</rp><rt>${escapeHtml(s.ruby)}</rt><rp>)</rp></ruby>`;
        case "markdown":
          return `{${s.text}|${s.ruby}}`;
        case "plain":
          return `${s.text}(${s.ruby})`;
      }
    })
    .join("");
}
