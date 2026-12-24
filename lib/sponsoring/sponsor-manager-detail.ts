/**
 * Collect only the manager detail reads after the route has authorized the
 * tenant and resolved an existing sponsor. The event lookup intentionally
 * remains dependent on a successful engagement-schema read.
 */
export async function loadSponsorManagerDetail<TDeal, TEvent>(input: {
  canManage: boolean;
  resolveCanCampaign: () => Promise<boolean>;
  readDeals: () => Promise<TDeal[] | null>;
  eventChoices: () => Promise<TEvent[]>;
}): Promise<{ canCampaign: boolean; deals: TDeal[] | null; events: TEvent[] }> {
  if (!input.canManage) return { canCampaign: false, deals: null, events: [] };

  const [canCampaign, engagement] = await Promise.all([
    input.resolveCanCampaign(),
    input.readDeals().then(async (deals) => ({
      deals,
      events: deals === null ? [] : await input.eventChoices(),
    })),
  ]);

  return { canCampaign, ...engagement };
}
