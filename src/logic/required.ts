// The value that must exist here; an absent one means broken data or a broken workbook.
export function required<T>(value: T | null | undefined, what = "значение"): T {
  if (value === null || value === undefined) throw new Error(`Нет обязательного значения: ${what}`);
  return value;
}
