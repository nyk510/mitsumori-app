import type { AuthError } from "@supabase/supabase-js";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "メールアドレスかパスワードが違います。",
  email_not_confirmed: "メールアドレスの確認が済んでいません。届いたメールのリンクを開いてください。",
  user_already_exists: "このメールアドレスはすでに登録されています。",
  email_exists: "このメールアドレスはすでに登録されています。",
  weak_password: "パスワードが短すぎるか、単純すぎます。",
  same_password: "いまと同じパスワードには変更できません。",
  email_address_invalid: "メールアドレスの形式が正しくありません。",
  validation_failed: "入力内容が正しくありません。",
  signup_disabled: "現在、新しい登録を受け付けていません。",
  over_request_rate_limit: "操作が続いたため一時的に制限されています。しばらく待ってからお試しください。",
  over_email_send_rate_limit: "メールの送信回数が上限に達しました。しばらく待ってからお試しください。",
  session_not_found: "ログインの有効期限が切れました。もう一度ログインしてください。",
};

export function authMessage(error: AuthError): string {
  if (error.code && MESSAGES[error.code]) return MESSAGES[error.code];
  if (/fetch|network/i.test(error.message)) return "サーバーに接続できません。通信の状態を確認してください。";
  return "処理に失敗しました。時間をおいてもう一度お試しください。";
}

export const MIN_PASSWORD = 8;
