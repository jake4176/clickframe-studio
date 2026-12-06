// Server-authoritative pricing catalog for ClickFrame AI.
// The client only sends { tier, billing, provider } — never a price or amount.
export const TIERS = {
  free: {
    id: 'free',
    name: 'Free',
    credits: 3,
    monthlyUsd: 0,
    annualMonthlyUsd: 0,
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    credits: 60,
    monthlyUsd: 19,
    annualMonthlyUsd: 15,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    credits: 150,
    monthlyUsd: 39,
    annualMonthlyUsd: 31,
  },
  team: {
    id: 'team',
    name: 'Team',
    credits: 400,
    monthlyUsd: 79,
    annualMonthlyUsd: 63,
  },
};

export const CURRENCY_RATES = {
  USD: 1,
  KRW: 1380,
  JPY: 152,
  EUR: 0.92,
  CNY: 7.25,
  TWD: 32,
  BRL: 5.7,
  INR: 84,
  IDR: 15800,
  VND: 25400,
};

function convertFromUsd(usd, currency) {
  const rate = CURRENCY_RATES[currency] || 1;
  const raw = Math.round(usd * rate);
  if (currency === 'IDR' || currency === 'VND') {
    return raw >= 10000 ? Math.round(raw / 1000) * 1000 : raw;
  }
  if (currency === 'KRW' || currency === 'JPY') {
    return raw >= 1000 ? Math.round(raw / 100) * 100 : raw;
  }
  return raw;
}

export const PLANS = [];
for (const tierKey of ['starter', 'pro', 'team']) {
  const t = TIERS[tierKey];
  for (const billing of ['monthly', 'annual']) {
    const usdAmount = billing === 'annual' ? t.annualMonthlyUsd * 12 : t.monthlyUsd;
    const id = `${tierKey}_${billing}`;
    const price = {};
    for (const cur of Object.keys(CURRENCY_RATES)) {
      price[cur] = convertFromUsd(usdAmount, cur);
    }
    PLANS.push({
      id,
      tier: tierKey,
      billing,
      name: `ClickFrame ${t.name} (${billing === 'annual' ? '연간' : '월간'})`,
      credits: t.credits,
      price,
    });
  }
}

export function currencyFor(providerId, env = process.env, preferred = '') {
  if (providerId === 'toss' || providerId === 'portone') return 'KRW';
  if (['paypal', 'polar', 'paddle', 'lemonsqueezy'].includes(providerId)) return 'USD';
  const pref = String(preferred || '').toUpperCase();
  if (pref && CURRENCY_RATES[pref]) return pref;
  return (env.CURRENCY || 'KRW').toUpperCase();
}

export function resolvePlanId(tier, billing = 'annual') {
  const t = String(tier || '').trim().toLowerCase();
  if (PLANS.some((x) => x.id === t)) return t;
  const b = String(billing || 'annual').trim().toLowerCase() === 'monthly' ? 'monthly' : 'annual';
  return `${t}_${b}`;
}

export function priceOf(planId, currency) {
  const p = PLANS.find((x) => x.id === planId);
  if (!p) throw new Error(`unknown plan "${planId}"`);
  const cur = String(currency || 'KRW').toUpperCase();
  const amount = p.price[cur];
  if (amount === undefined) throw new Error(`plan ${planId} has no ${cur} price`);
  return { plan: p, amount, currency: cur };
}
