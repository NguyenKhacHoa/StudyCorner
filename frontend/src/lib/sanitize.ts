export const MAX_SEARCH_KEYWORD_LENGTH = 100;

const SQL_COMMENT_RE = /(--|\/\*|\*\/)/g;
const POSTGREST_CONTROL_CHAR_RE = /[,()."'\\_%*;]/g;
const MULTI_WHITESPACE_RE = /\s+/g;

/**
 * Làm sạch từ khóa tìm kiếm trước khi đưa vào PostgREST `.or()` / `.ilike()` / `.filter()`
 * hoặc gửi lên API tìm kiếm:
 * - Giới hạn độ dài tối đa `maxLength` ký tự (mặc định 100).
 * - Loại bỏ các ký tự điều khiển cú pháp PostgREST (`,`, `(`, `)`, `.`, `"`, `'`, `\`, `%`, `_`, `*`, `;`)
 *   và chuỗi comment SQL (`--`, block comments).
 * - Gom khoảng trắng thừa và trim.
 */
export function sanitizePostgrestSearch(
  keyword: string | null | undefined,
  maxLength: number = MAX_SEARCH_KEYWORD_LENGTH,
): string {
  if (!keyword) {
    return "";
  }

  let cleaned = keyword.trim();
  cleaned = cleaned.replace(SQL_COMMENT_RE, " ");
  cleaned = cleaned.replace(POSTGREST_CONTROL_CHAR_RE, "");
  cleaned = cleaned.replace(MULTI_WHITESPACE_RE, " ").trim();

  if (cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength).trim();
  }

  return cleaned;
}
