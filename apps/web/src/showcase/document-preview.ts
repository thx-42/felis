import type { DocumentDetail } from "@felis/shared";

const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => entities[char] ?? char);
}

/** A readable page in place of the raw PDF the demo cannot store. */
export function documentPreview(
  doc: DocumentDetail,
  language: string,
): Response {
  const type = doc.type === null ? "" : escapeHtml(doc.type);
  const summary = escapeHtml(doc.summary ?? doc.text ?? "");
  const rows = doc.data
    .map(
      (item) =>
        `<div class="row"><dt>${escapeHtml(item.key)}</dt><dd>${escapeHtml(item.value)}</dd><small>${escapeHtml(item.where)}</small></div>`,
    )
    .join("");
  const html = `<!doctype html>
<html lang="${escapeHtml(language)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(doc.name)}</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#e9e6df;color:#1b1b1f;font:14px/1.55 system-ui,sans-serif}
main{width:min(100% - 24px,560px);margin:16px auto;padding:28px 30px;background:#fff;border-radius:2px;box-shadow:0 1px 4px rgb(0 0 0 / .2)}
.type{margin:0 0 6px;color:#62626c;font-size:11px;font-weight:600;letter-spacing:.12em;text-transform:uppercase}
h1{margin:0 0 18px;font-size:20px;line-height:1.25}
p{margin:0 0 20px}
dl{margin:0;border-top:1px solid #e2e2e6}
.row{display:flex;align-items:baseline;gap:10px;padding:9px 0;border-bottom:1px solid #e2e2e6}
dt{width:96px;flex:none;color:#62626c;font-size:12px}
dd{margin:0;flex:1}
small{color:#85858e;font-size:11px}
</style>
</head>
<body>
<main>
${type === "" ? "" : `<p class="type">${type}</p>`}
<h1>${escapeHtml(doc.name)}</h1>
${summary === "" ? "" : `<p>${summary}</p>`}
${rows === "" ? "" : `<dl>${rows}</dl>`}
</main>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
    },
  });
}
