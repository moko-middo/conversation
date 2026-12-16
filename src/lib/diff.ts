// 単語単位で比べて、直したところに印をつける
export type Piece = { text: string; changed: boolean }

export function markChanges(before: string, after: string): Piece[] {
  const norm = (w: string) => w.toLowerCase().replace(/[.,!?;:"'“”’]/g, '')
  const a = before.split(/\s+/).filter(Boolean)
  const b = after.split(/\s+/).filter(Boolean)
  const n = a.length, m = b.length
  const dp = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = norm(a[i]) === norm(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out: Piece[] = []
  let i = 0, j = 0
  while (j < m) {
    if (i < n && norm(a[i]) === norm(b[j])) { out.push({ text: b[j], changed: false }); i++; j++ }
    else if (i < n && dp[i + 1][j] >= dp[i][j + 1]) i++
    else { out.push({ text: b[j], changed: true }); j++ }
  }
  return out
}
