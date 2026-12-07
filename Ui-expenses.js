const CATS = ["stay", "food", "transport", "activities", "shopping", "other"];
const CAT_ICON = { stay: "🏨", food: "🍽️", transport: "🚗", activities: "🎟️", shopping: "🛍️", other: "📦" };
let F = null;

function receiptCard(e) {
  const n = S.shares.filter(s => s.expense_id === e.id).length;
  return `<div class="receipt" data-act="openReceipt" data-id="${esc(e.id)}">
    <div class="r-top"><span class="r-ic">${CAT_ICON[e.category] || "📦"}</span><div><b>${esc(e.title)}</b><div class="muted small">${fmtDT(e.expense_date)}</div></div><div class="r-amt">${Money.fmt(e.amount_cents)}</div></div>
    <div class="r-meta"><span class="chip ${esc(e.payment_mode)}">${e.payment_mode === "cash" ? "💵 Cash" : "📲 Online"}</span> Paid by <b>${esc(nameOf(e.payer_id))}</b> · ${n} sharing${e.is_fixed_cost ? ' <span class="chip">Fixed</span>' : ""}${e.admin_override ? ' <span class="chip">Override</span>' : ""}</div>
    <div class="muted small">✅ Recorded${e.receipt_ref ? " · Ref " + esc(e.receipt_ref) : ""}</div></div>`;
}

Views.expenses = () => `<div class="row between"><h2>Expenses</h2><button data-act="openExpense">+ Add</button></div>
  ${isClosed() ? '<div class="note">Trip is closed. Reopen it to add expenses.</div>' : ""}
  ${S.expenses.length ? S.expenses.map(receiptCard).join("") : '<div class="empty">No expenses yet.<br>Tap “+ Add” to log the first one.</div>'}`;

Actions.openReceipt = el => {
  const e = S.expenses.find(x => x.id === el.dataset.id); if (!e) return;
  const sh = S.shares.filter(s => s.expense_id === e.id);
  const url = /^https?:\/\//.test(e.receipt_url || "") ? e.receipt_url : null;
  openSheet(`<div style="text-align:center"><div style="font-size:44px">✅</div><div class="muted">Payment recorded</div>
    <div style="font-size:34px;font-weight:800">${Money.fmt(e.amount_cents)}</div><b>${esc(e.title)}</b></div>
    <div class="bal"><span>Paid by</span><b>${esc(nameOf(e.payer_id))}</b></div>
    <div class="bal"><span>Mode</span><b>${e.payment_mode === "cash" ? "💵 Cash" : "📲 Online"}</b></div>
    <div class="bal"><span>Time</span><b>${fmtDT(e.expense_date)}</b></div>
    <div class="bal"><span>Category</span><b>${CAT_ICON[e.category] || ""} ${esc(e.category)}</b></div>
    <div class="bal"><span>Reference</span><b>${esc(e.receipt_ref || "—")}</b></div>
    ${url ? `<p><a href="${esc(url)}" target="_blank" rel="noopener">View attached receipt</a></p><img src="${esc(url)}" style="max-width:100%;border-radius:10px" onerror="this.remove()">` : ""}
    <h3>Split (${e.split_type})</h3>${sh.map(s => `<div class="bal"><span>${esc(nameOf(s.member_id))}</span><b>${Money.fmt(s.share_cents)}</b></div>`).join("")}
    ${isAdmin() ? `<button class="danger" data-act="delExpense" data-id="${esc(e.id)}">Delete expense</button>` : ""}
    <button class="ghost" data-act="closeSheet">Close</button>`);
};
Actions.delExpense = el => { if (!confirm("Delete this expense?")) return; run(async () => { await Api.deleteExpense(el.dataset.id); closeSheet(); await refresh(); toast("Deleted"); }); };

/* Payer-first form */
Actions.openExpense = () => openForm({});
Actions.quickCash = el => { closeSheet(); openForm({ payer: el.dataset.id, mode: "cash" }); };

function openForm(o) {
  if (isClosed()) return toast("Trip is closed. Reopen it first.", true);
  F = { checked: new Set(), dis: new Set(), init: false };
  const payer = o.payer || S.me;
  openSheet(`<h3>${o.mode === "cash" ? "💵 Quick cash entry" : "Add expense"}</h3>
    <label>Who paid?</label><select id="e_payer">${S.members.map(m => `<option value="${esc(m.id)}" ${m.id === payer ? "selected" : ""}>${m.avatar} ${esc(m.name)}</option>`).join("")}</select>
    <label>Amount (${esc(S.trip.currency)})</label><input id="e_amt" type="text" inputmode="decimal" placeholder="0.00">
    <label>What for?</label><input id="e_title" placeholder="Dinner, cab, tickets…">
    <div class="row"><select id="e_cat">${CATS.map(c => `<option value="${c}">${CAT_ICON[c]} ${c}</option>`).join("")}</select>
    <select id="e_mode"><option value="online">📲 Online</option><option value="cash" ${o.mode === "cash" ? "selected" : ""}>💵 Cash</option></select></div>
    <label>Date & time</label><input id="e_date" type="datetime-local" value="${toInput()}" data-change="formChange">
    <label>Split type</label><select id="e_split" data-change="formChange"><option value="equal">Equal</option><option value="exact">Exact amounts</option></select>
    <label class="chk"><input id="e_fixed" type="checkbox"> Fixed / pre-booked cost</label>
    ${isAdmin() ? `<label class="chk"><input id="e_ovr" type="checkbox" data-change="formChange"> Admin override: include people outside their join/leave window</label>` : ""}
    <label>Split among</label><div id="e_parts"></div>
    <details><summary class="muted">Receipt details (optional)</summary><label>UPI / receipt reference</label><input id="e_ref"><label>Receipt image URL</label><input id="e_url" placeholder="https://…"></details>
    <button data-act="saveExpense">Save expense</button>`);
  Actions.formChange();
}

Actions.formChange = () => {
  if (!F || !$("#e_date")) return;
  const date = fromInput($("#e_date").value) || new Date().toISOString();
  const ovr = !!$("#e_ovr")?.checked, split = $("#e_split").value;
  const exact = {}; document.querySelectorAll("[data-exact]").forEach(i => (exact[i.dataset.exact] = i.value));
  const dis = new Set();
  S.members.forEach(m => {
    const el = Money.isEligible(m, date), d = !el && !ovr;
    if (d) { dis.add(m.id); F.checked.delete(m.id); }
    else if (!F.init || (F.dis.has(m.id) && el)) F.checked.add(m.id);
  });
  F.dis = dis; F.init = true;
  $("#e_parts").innerHTML = S.members.map(m => {
    const d = dis.has(m.id), c = F.checked.has(m.id), el = Money.isEligible(m, date);
    return `<div class="part ${d ? "dim" : ""}"><label class="chk" style="flex:1"><input type="checkbox" data-change="partToggle" data-id="${esc(m.id)}" ${c ? "checked" : ""} ${d ? "disabled" : ""}> ${m.avatar} ${esc(m.name)}${!el ? ' <span class="chip">outside window</span>' : ""}</label>${split === "exact" && c ? `<input class="ex" data-exact="${esc(m.id)}" inputmode="decimal" placeholder="0.00" value="${esc(exact[m.id] || "")}">` : ""}</div>`;
  }).join("");
};
Actions.partToggle = el => { el.checked ? F.checked.add(el.dataset.id) : F.checked.delete(el.dataset.id); Actions.formChange(); };

Actions.saveExpense = () => run(async () => {
  const amount = Money.toCents($("#e_amt").value), title = $("#e_title").value.trim();
  if (!(amount > 0)) throw new Error("Enter a valid amount");
  if (!title) throw new Error("Add a title");
  const ids = S.members.filter(m => F.checked.has(m.id)).map(m => m.id);
  if (!ids.length) throw new Error("Pick at least one person");
  const date = fromInput($("#e_date").value) || new Date().toISOString();
  const ovr = !!$("#e_ovr")?.checked;
  const outside = ids.filter(id => !Money.isEligible(memberById(id), date));
  if (outside.length && !ovr) throw new Error("Someone is outside their join/leave window");
  let map;
  if ($("#e_split").value === "exact") {
    map = {};
    ids.forEach(id => { const v = Money.toCents(document.querySelector(`[data-exact="${id}"]`)?.value); map[id] = Number.isFinite(v) ? v : 0; });
    const diff = amount - Money.sum(map);
    if (diff !== 0) throw new Error("Exact amounts are off by " + Money.fmt(diff));
  } else map = Money.splitEqual(amount, ids);
  const mode = $("#e_mode").value, id = Api.uid("exp");
  const exp = { id, trip_id: S.tripId, title, amount_cents: amount, category: $("#e_cat").value, expense_date: date, payer_id: $("#e_payer").value,
    split_type: $("#e_split").value, payment_mode: mode, receipt_ref: $("#e_ref").value.trim() || (mode === "cash" ? "CASH-" : "UPI-") + Date.now().toString().slice(-8),
    receipt_url: $("#e_url").value.trim() || null, is_fixed_cost: $("#e_fixed").checked, admin_override: ovr && outside.length > 0 };
  await Api.addExpense(exp, ids.map(m => ({ id: Api.uid("shr"), expense_id: id, member_id: m, share_cents: map[m] })));
  F = null; closeSheet(); await refresh(); toast("Expense saved ✓");
});
