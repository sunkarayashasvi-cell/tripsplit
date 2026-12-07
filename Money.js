const Money = (() => {
  const fmt = c => (c < 0 ? "-" : "") + "₹" + (Math.abs(c) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const toCents = s => { const n = Math.round(parseFloat(s) * 100); return Number.isFinite(n) ? n : NaN; };
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  const t = d => new Date(d).getTime();

  // Equal split: leftover cents go one-by-one to the first people, so shares ALWAYS add up to total.
  function splitEqual(total, ids) {
    const out = {};
    if (!ids.length) return out;
    const base = Math.floor(total / ids.length);
    let rem = total - base * ids.length;
    ids.forEach(id => { out[id] = base + (rem > 0 ? 1 : 0); rem--; });
    return out;
  }

  // Late joiner / early leaver rule: expense date must fall inside [joined_at, left_at].
  function isEligible(m, date) {
    const x = t(date);
    return x >= t(m.joined_at) && x <= (m.left_at ? t(m.left_at) : Infinity);
  }

  // paid = what they paid out; consumed = sum of their shares; net = paid - consumed.
  // A payer's own share cancels out automatically (never "owed to themselves").
  function balances(members, expenses, shares) {
    const b = {};
    members.forEach(m => (b[m.id] = { paid: 0, consumed: 0, net: 0 }));
    expenses.forEach(e => { if (b[e.payer_id]) b[e.payer_id].paid += e.amount_cents; });
    shares.forEach(s => { if (b[s.member_id]) b[s.member_id].consumed += s.share_cents; });
    Object.values(b).forEach(x => (x.net = x.paid - x.consumed));
    return b;
  }

  // Debt simplification: match biggest debtor with biggest creditor repeatedly.
  // Collapses circular debts (A->B->C->A) into at most (people - 1) payments.
  function settle(bal) {
    const cr = [], dr = [];
    Object.entries(bal).forEach(([id, b]) => {
      if (b.net > 0) cr.push({ id, amt: b.net });
      else if (b.net < 0) dr.push({ id, amt: -b.net });
    });
    cr.sort((a, b) => b.amt - a.amt);
    dr.sort((a, b) => b.amt - a.amt);
    const out = [];
    let i = 0, j = 0;
    while (i < dr.length && j < cr.length) {
      const x = Math.min(dr[i].amt, cr[j].amt);
      out.push({ from: dr[i].id, to: cr[j].id, amt: x });
      dr[i].amt -= x; cr[j].amt -= x;
      if (!dr[i].amt) i++;
      if (!cr[j].amt) j++;
    }
    return out;
  }
  return { fmt, toCents, sum, splitEqual, isEligible, balances, settle };
})();
