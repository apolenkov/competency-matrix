interface Coverage {
  readonly included: boolean;
  readonly required: readonly string[];
  readonly numeric: ReadonlySet<string>;
}

/**
Issued results stay valid, but a checkpoint must still report missing marks in current sheets.
*/
export function incompleteCount(rows: readonly Coverage[]): number {
  return rows.filter(
    ({ included, required, numeric }) =>
      included && (required.length === 0 || required.some((id) => !numeric.has(id))),
  ).length;
}
