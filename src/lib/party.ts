// 自社情報と取引先。書類の差し込み欄 (「自社名」「宛先」など) との対応もここで決める。
import { z } from "zod";

const text = (max: number, label: string) => z.string().trim().max(max, `${label}は ${max} 文字までで入力してください。`);

export const companySchema = z.object({
  name: text(200, "会社名").default(""),
  postal_code: text(20, "郵便番号").default(""),
  address: text(500, "住所").default(""),
  tel: text(50, "電話番号").default(""),
  fax: text(50, "FAX").default(""),
  email: text(200, "メールアドレス").default(""),
  registration_number: text(50, "登録番号").default(""),
  bank_account: text(500, "振込先").default(""),
});
export type Company = z.infer<typeof companySchema>;
export const emptyCompany = (): Company => companySchema.parse({});

/** 体裁に置ける自社情報の欄と、登録内容との対応。 */
const COMPANY_TAGS: Record<string, keyof Company> = {
  自社名: "name", 自社郵便番号: "postal_code", 自社住所: "address", 自社電話番号: "tel", 自社FAX: "fax", 自社メール: "email", 登録番号: "registration_number", 振込先: "bank_account",
};
export const COMPANY_FIELDS = Object.keys(COMPANY_TAGS);
/** 郵便番号は「〒」を付けて差し込む (登録のときに付けても付けなくてもよい)。 */
export const postal = (code: string) => {
  const digits = code.trim().replace(/^〒\s*/, "");
  return digits ? `〒${digits}` : "";
};
/** 書類に写して持たせる形 (差し込み欄の名前 → 値)。 */
export const companyFields = (company: Company): Record<string, string> =>
  Object.fromEntries(COMPANY_FIELDS.map(tag => [tag, tag === "自社郵便番号" ? postal(company.postal_code) : company[COMPANY_TAGS[tag]]]));
/** tags を渡すと、その欄だけを比べる (体裁に置いていない欄の違いは、紙面に関係しない)。 */
export const sameCompany = (a: Record<string, string> | undefined, b: Record<string, string>, tags: string[] = COMPANY_FIELDS) =>
  tags.every(tag => (a?.[tag] ?? "") === (b[tag] ?? ""));
export const isBlankCompany = (fields: Record<string, string> | undefined) => COMPANY_FIELDS.every(tag => !(fields?.[tag] ?? "").trim());

export const HONORIFICS = ["御中", "様", "殿"];
export const customerSchema = z.object({
  name: text(200, "名前").min(1, "名前を入力してください。"),
  honorific: text(10, "敬称").default("御中"),
  contact: text(200, "担当者").default(""),
  postal_code: text(20, "郵便番号").default(""),
  address: text(500, "住所").default(""),
  note: text(2000, "メモ").default(""),
});
export type CustomerInput = z.infer<typeof customerSchema>;
export type Customer = CustomerInput & { id: string };
export const emptyCustomer = (): CustomerInput => ({ name: "", honorific: "御中", contact: "", postal_code: "", address: "", note: "" });

/** 取引先から決まる、書類の入力欄。 */
export const CUSTOMER_FIELDS = ["宛先", "敬称", "担当者", "宛先郵便番号", "宛先住所"];
/** 取引先を選んだときに、書類の入力欄へ入れる値。 */
export const customerFields = (c: CustomerInput): Record<string, string> => ({
  宛先: c.name, 敬称: c.honorific, 担当者: c.contact, 宛先郵便番号: postal(c.postal_code), 宛先住所: c.address,
});
/** 書類の入力欄から、取引先として登録する内容を作る。 */
export const customerFromFields = (fields: Record<string, string>): CustomerInput => ({
  name: (fields["宛先"] ?? "").trim(), honorific: (fields["敬称"] ?? "").trim() || "御中", contact: (fields["担当者"] ?? "").trim(),
  postal_code: (fields["宛先郵便番号"] ?? "").trim(), address: (fields["宛先住所"] ?? "").trim(), note: "",
});

/** 入力の誤りを、画面に出す 1 文にする。 */
export function parseWith<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new Error(result.error.issues[0]?.message ?? "入力内容を確認してください。");
  return result.data;
}
