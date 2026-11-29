// 선택된 필드들을 최종 복사용 텍스트로 조립합니다.
// 기본값은 요구사항대로 "마크다운 없는 순수 텍스트"이며, emoji 옵션을 켜면
// 스크린샷 예시처럼 라벨 앞에 이모지를 붙여줍니다.
function formatSelected(fields, values, selectedKeys, { emoji }) {
  const lines = [];
  fields.forEach((f) => {
    if (!selectedKeys.has(f.key)) return;
    const value = values[f.key];
    if (!value) return;
    const label = emoji ? `${f.emoji} ${f.label}` : f.label;
    lines.push(`${label}\n${value}`);
  });
  return lines.join("\n\n");
}

function formatSelectedTable(fields, values, selectedKeys, { emoji }) {
  const rows = fields.filter((f) => selectedKeys.has(f.key) && values[f.key]);
  if (!rows.length) return "";
  const escapeCell = (value) => stripEmoji(value, emoji).replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
  return [
    "| 항목 | 정보 |",
    "| --- | --- |",
    ...rows.map((f) => `| ${escapeCell(emoji ? `${f.emoji} ${f.label}` : f.label)} | ${escapeCell(values[f.key])} |`),
  ].join("\n");
}

function stripEmoji(value, includeEmoji) {
  const text = String(value);
  return includeEmoji ? text : text.replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u{1F3FB}-\u{1F3FF}]/gu, "").trim();
}

function formatSelectedTableHtml(fields, values, selectedKeys, { emoji }) {
  const escapeHtml = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const rows = fields.filter((f) => selectedKeys.has(f.key) && values[f.key]);
  if (!rows.length) return "";
  return `<table><thead><tr><th>항목</th><th>정보</th></tr></thead><tbody>${rows.map((f) => `<tr><th>${escapeHtml(stripEmoji(emoji ? `${f.emoji} ${f.label}` : f.label, emoji))}</th><td>${escapeHtml(stripEmoji(values[f.key], emoji)).replace(/\r?\n/g, "<br>")}</td></tr>`).join("")}</tbody></table>`;
}

self.formatSelected = formatSelected;
self.formatSelectedTable = formatSelectedTable;
self.formatSelectedTableHtml = formatSelectedTableHtml;
