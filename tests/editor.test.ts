import { describe, expect, test } from "vitest";

import { editorReducer, fieldPart, initialState, moveTo, PARTS, setPaper, setWidth, type EditorState } from "@/lib/editor";
import { emptyLayout, parseLayout, type TableElement, type TextElement } from "@/lib/layout";

const start = () => initialState(emptyLayout());
const add = (state: EditorState, part: string) => editorReducer(state, {
  type: "change", apply: (layout, picked) => { layout.elements.push(PARTS[part](layout, layout.elements[picked[0]])); return [layout.elements.length - 1]; },
});

describe("体裁の編集", () => {
  test("部品は保存できる形式で作られ、選択中の部品のすぐ下に置かれる", () => {
    let state = add(start(), "文字");
    state = add(state, "明細表");
    state = add(state, "合計欄");
    state = editorReducer(state, { type: "change", apply: layout => { layout.elements.push(fieldPart("宛先")(layout), fieldPart("合計")(layout)); } });
    expect(() => parseLayout(state.layout)).not.toThrow();
    const [text, table, totals, customer, total] = state.layout.elements;
    expect(table.y).toBe(text.y + text.h + 1);
    expect(totals.y).toBe(table.y + table.h + 1);
    expect((customer as TextElement).text).toBe("{{宛先}} {{敬称}}");
    expect((total as TextElement).text).toBe("合計：¥{{合計}}");
    expect(state.selection).toEqual([2]);
  });

  test("続けた同じ種類の変更は 1 回で元に戻り、間が空くと別々になる", () => {
    let state = add(start(), "文字");
    const type = (text: string) => editorReducer(state, { type: "change", key: "0.text", apply: l => { (l.elements[0] as TextElement).text = text; } });
    state = type("a");
    state = type("ab");
    state = editorReducer(state, { type: "settle" });
    state = type("abc");
    expect(state.past).toHaveLength(3);
    state = editorReducer(state, { type: "undo" });
    expect((state.layout.elements[0] as TextElement).text).toBe("ab");
    state = editorReducer(state, { type: "undo" });
    expect((state.layout.elements[0] as TextElement).text).toBe("文字を入力");
    state = editorReducer(state, { type: "redo" });
    state = editorReducer(state, { type: "redo" });
    expect((state.layout.elements[0] as TextElement).text).toBe("abc");
    expect(state.future).toHaveLength(0);
  });

  test("ドラッグは、終わったときに 1 回分の履歴になる", () => {
    let state = add(start(), "文字");
    const before = JSON.stringify(state.layout), moved = JSON.parse(before);
    moveTo(moved, moved.elements[0], 50, 60);
    state = editorReducer(state, { type: "drag", layout: moved });
    state = editorReducer(state, { type: "commit", before });
    expect(state.layout.elements[0]).toMatchObject({ x: 50, y: 60 });
    expect(editorReducer(state, { type: "undo" }).layout.elements[0]).toMatchObject({ x: 20, y: 15 });
  });

  test("紙の外には出ない。表の幅は列の比率を保って変わる", () => {
    const state = add(start(), "明細表"), layout = state.layout, table = layout.elements[0] as TableElement;
    moveTo(layout, table, 500, -10);
    expect([table.x, table.y]).toEqual([40, 0]);
    setWidth(layout, table, 85);
    expect(table.w).toBeCloseTo(85, 0);
    expect(table.columns[1].w).toBeCloseTo(35, 0); // 品名 70mm の半分
    setPaper(layout, "landscape");
    setPaper(layout, "portrait");
    expect(table.x + table.w).toBeLessThanOrEqual(210);
  });
});
