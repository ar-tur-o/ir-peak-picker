// Solving small systems of linear equations (the 8x8 one behind a homography).

/**
 * Solve A x = b by Gaussian elimination with partial pivoting.
 * Returns null when A is singular (or close enough that the answer would be meaningless).
 */
export function solveLinear(A: readonly (readonly number[])[], b: readonly number[]): number[] | null {
  const n = b.length;
  const rows = A.map((row, i) => [...row, b[i]]);
  const scale = Math.max(...rows.flatMap((row) => row.slice(0, n).map(Math.abs)), 1e-300);

  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
    }
    if (Math.abs(rows[pivot][column]) < scale * 1e-12) return null;
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    for (let row = column + 1; row < n; row++) {
      const factor = rows[row][column] / rows[column][column];
      if (factor === 0) continue;
      for (let k = column; k <= n; k++) rows[row][k] -= factor * rows[column][k];
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let sum = rows[row][n];
    for (let k = row + 1; k < n; k++) sum -= rows[row][k] * x[k];
    x[row] = sum / rows[row][row];
  }
  return x;
}
