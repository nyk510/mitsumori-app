// 一覧を CSV にして保存する。Excel でそのまま開けるよう、先頭に BOM を付ける。

const cell = (value: string | number | null) => {
  let s = value === null ? "" : String(value);
  // 表計算ソフトが式として実行しないよう、式の始まりに見える文字の前に ' を置く (負の数はそのまま)
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s) && !/^-?\d[\d,.]*$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export function toCsv(header: string[], rows: (string | number | null)[][]): string {
  return [header, ...rows].map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
