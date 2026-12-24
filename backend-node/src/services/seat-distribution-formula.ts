export interface DistrictCountInput {
  districtId: number;
  districtName: string;
  count: number;
}

export interface DistrictQuotaRow {
  districtId: number;
  districtName: string;
  applicantCount: number;
  sharePercent: number;
  rawSeats: number;
  roundedSeats: number;
  adjustment: number;
  finalSeats: number;
}

export interface DistrictQuotaResult {
  capacity: number;
  totalApplicants: number;
  rows: DistrictQuotaRow[];
  totalQuotaSeats: number;
  openPoolSeats: number;
}

/**
 * Pure, DB-free quota calculation using proportional share, 0.5-up rounding,
 * largest-remainder reconciliation, and per-district applicant cap.
 */
export function calculateDistrictQuotas(
  capacity: number,
  districtCounts: DistrictCountInput[]
): DistrictQuotaResult {
  const safeCap = Math.max(0, Math.floor(capacity));
  const valid = (districtCounts || [])
    .filter((d) => d.count > 0)
    .map((d) => ({
      districtId: d.districtId,
      districtName: d.districtName,
      count: Math.floor(d.count),
    }));

  const N = valid.reduce((sum, d) => sum + d.count, 0);
  if (N === 0 || safeCap === 0) {
    return {
      capacity: safeCap,
      totalApplicants: N,
      rows: [],
      totalQuotaSeats: 0,
      openPoolSeats: safeCap,
    };
  }

  interface WorkingRow {
    districtId: number;
    districtName: string;
    applicantCount: number;
    sharePercent: number;
    exactRaw: number;
    rawSeats: number;
    frac: number;
    roundedSeats: number;
    adjustment: number;
    finalSeats: number;
  }

  const working: WorkingRow[] = valid.map((d) => {
    const share = d.count / N;
    const exactRaw = share * safeCap;
    const roundedSeats = Math.floor(exactRaw + 0.5); // 0.5 rounds up
    return {
      districtId: d.districtId,
      districtName: d.districtName,
      applicantCount: d.count,
      sharePercent: Math.round(share * 10000) / 100,
      exactRaw,
      rawSeats: Math.round(exactRaw * 100) / 100,
      frac: exactRaw - Math.floor(exactRaw),
      roundedSeats,
      adjustment: 0,
      finalSeats: roundedSeats,
    };
  });

  // Rounding reconciliation (largest-remainder rule)
  let sumRounded = working.reduce((s, r) => s + r.roundedSeats, 0);

  if (sumRounded < safeCap) {
    const deficit = safeCap - sumRounded;
    // Rounded down: frac < 0.5 (strictly > 0 preferred, fallback to any)
    const roundedDown = working
      .filter((r) => r.roundedSeats < r.exactRaw)
      .sort((a, b) => {
        if (b.frac !== a.frac) return b.frac - a.frac; // largest fractional part
        if (b.applicantCount !== a.applicantCount) return b.applicantCount - a.applicantCount;
        return a.districtName.localeCompare(b.districtName);
      });

    for (let i = 0; i < deficit && i < roundedDown.length; i++) {
      roundedDown[i].adjustment += 1;
    }
  } else if (sumRounded > safeCap) {
    const excess = sumRounded - safeCap;
    // Rounded up: frac >= 0.5 and roundedSeats > 0
    const roundedUp = working
      .filter((r) => r.roundedSeats > r.exactRaw && r.roundedSeats > 0)
      .sort((a, b) => {
        if (a.frac !== b.frac) return a.frac - b.frac; // smallest fractional part
        if (b.applicantCount !== a.applicantCount) return b.applicantCount - a.applicantCount;
        return a.districtName.localeCompare(b.districtName);
      });

    for (let i = 0; i < excess && i < roundedUp.length; i++) {
      roundedUp[i].adjustment -= 1;
    }
  }

  // Apply cap rule: quota never exceeds district applicant count, never negative
  for (const r of working) {
    const reconciled = Math.max(0, r.roundedSeats + r.adjustment);
    r.finalSeats = Math.min(reconciled, r.applicantCount);
  }

  const totalQuotaSeats = working.reduce((s, r) => s + r.finalSeats, 0);
  const openPoolSeats = Math.max(0, safeCap - totalQuotaSeats);

  const rows: DistrictQuotaRow[] = working
    .sort((a, b) => b.applicantCount - a.applicantCount || a.districtName.localeCompare(b.districtName))
    .map((r) => ({
      districtId: r.districtId,
      districtName: r.districtName,
      applicantCount: r.applicantCount,
      sharePercent: r.sharePercent,
      rawSeats: r.rawSeats,
      roundedSeats: r.roundedSeats,
      adjustment: r.adjustment,
      finalSeats: r.finalSeats,
    }));

  return {
    capacity: safeCap,
    totalApplicants: N,
    rows,
    totalQuotaSeats,
    openPoolSeats,
  };
}
