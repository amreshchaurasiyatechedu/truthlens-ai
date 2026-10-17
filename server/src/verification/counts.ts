import type { ClaimResult } from "./report.js";

export function evidenceCounts(assessments: ClaimResult[]) {
  const counts = { supporting: 0, contradicting: 0, other: 0 };
  for (const result of assessments) {
    for (const item of result.sourceAssessments) counts[item.position] += 1;
  }
  return counts;
}
