export const TABLE_PAGE_SIZE = 50;
export const SEARCH_DEBOUNCE_MS = 250;

export function paginateRows<T>(rows: readonly T[], page: number, pageSize = TABLE_PAGE_SIZE): T[] {
  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
  const start = (safePage - 1) * pageSize;
  return rows.slice(start, start + pageSize);
}

export function pageCount(total: number, pageSize = TABLE_PAGE_SIZE): number {
  if (total <= 0) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}
