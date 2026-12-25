// 改ページの割り付けを多数の組み合わせで確かめる。
import { expect, test } from "vitest";

import { fillText, paginate } from "@/lib/render";

test("明細は漏れも重複もなく並び、紙からはみ出さない", () => {
  for (const paper of ["portrait", "landscape"] as const) for (const y of [20, 90, 130]) for (const rows of [1, 5, 8])
    for (const rowH of [5, 8.5]) for (const tailH of [0, 30, 60]) for (let n = 0; n <= 90; n++) {
      const H = paper === "portrait" ? 297 : 210, bottom = y + 8 + rows * rowH;
      if (bottom + 2 + tailH > H) continue;
      const head = { type: "text" as const, x: 0, y: 5, w: 10, h: 10 };
      const table = { type: "table" as const, x: 0, y, w: 100, h: 8 + rows * rowH, rows, rowH, headH: 8 };
      const tail = { type: "text" as const, x: 0, y: bottom + 2, w: 10, h: tailH };
      const pages = paginate({ paper, elements: [head, table, tail] }, n), label = JSON.stringify({ paper, y, rows, rowH, tailH, n });
      let next = 0;
      pages.forEach((p, i) => {
        expect(p.rows!.from, label).toBe(next);
        expect(p.rows!.count >= (i ? 1 : 0), label).toBe(true);
        next += p.rows!.count;
        expect(p.tableY! + 8 + p.rows!.count * rowH <= H + 0.01, label).toBe(true);
        expect(p.show.includes(0), label).toBe(i === 0);
        expect(p.show.includes(2), label).toBe(i === pages.length - 1);
      });
      expect(next, label).toBe(Math.max(rows, n));
      expect(tail.y + pages.at(-1)!.shift + tailH <= H + 0.01, label).toBe(true);
    }
});

test("値が空の行は添え字ごと消え、下の行が詰まる", () => {
  expect(fillText("{{宛先}} 御中\n{{担当者}} 様\n以上", { 宛先: "A社" })).toBe("A社 御中\n以上");
  expect(fillText("上\n\n下", {})).toBe("上\n\n下"); // 差し込み欄のない空行は、そのまま
  expect(fillText("{{a}}/{{b}}", { a: "{{b}}", b: "$&" })).toBe("{{b}}/$&");
});
