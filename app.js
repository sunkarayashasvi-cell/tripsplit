const S = { trips: [], tripId: null, trip: null, members: [], stops: [], expenses: [], shares: [], tab: "trip", me: null };
const Views = {}, Actions = {};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDT = d => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—");
const toInput = d => { const x = d ? new Date(d) : new Date(); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const fromInput = v => (v ? new Date(v).toISOString() : null);
const memberById = id => S.members.find(m => m.id === id);
const nameOf = id => memberById(id)?.name || "?";
const isAdmin = () => memberById(S.me)?.role === "admin";
const isClosed = () => S.trip?.status === "closed";
const AVATARS = ["🧔🏻", "👩🏻", "🧑🏽", "👩🏽‍🦱", "🧑🏻‍🎓", "👨🏾", "👩🏾", "🧕", "🧑‍🎤", "🧭"];
const avatarPick = id => `<select id="${id}">${AVATARS.map(a => `<option>${a}</option>`).join("")}</select>`;

function toast(msg, bad) {
  const t = $("#toast"); t.textContent = msg; t.className = "show" + (bad ? " bad" : "");
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.className = ""), 2800);
}
async function run(fn) { try { await fn(); } catch (e) { console.error(e); toast(e.message || "Something went wrong", true); } }
function openSheet(html) { $("#sheet").innerHTML = html; $("#sheetWrap").hidden = false; }
function closeSheet() { $("#sheetWrap").hidden = true; $("#sheet").innerHTML = ""; }
const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };

async function refresh() {
  try {
    S.trips = await Api.trips();
    const saved = read("ts_trip");
    if (!S.trips.some(t => t.id === S.tripId)) S.tripId = S.trips.some(t => t.id === saved) ? saved : S.trips[0]?.id || null;
    if (S.tripId) Object.assign(S, await Api.load(S.tripId));
    else Object.assign(S, { trip: null, members: [], stops: [], expenses: [], shares: [] });
    if (!memberById(S.me)) {
      const sm = read("ts_me_" + S.tripId);
      S.me = memberById(sm)?.id || S.members.find(m => m.role === "admin")?.id || S.members[0]?.id || null;
    }
    $("#status").textContent = "● Live"; $("#status").style.color = "#7dffb0";
  } catch (e) {
    $("#status").textContent = "Offline"; $("#status").style.color = "#ff9aa8";
    throw e;
  }
  render();
}

function render() {
  document.querySelectorAll("nav button").forEach(b => b.classList.toggle("on", b.dataset.tab === S.tab));
  if (!S.trip) {
    $("#view").innerHTML = `<div class="empty"><p>No trip yet.</p><div class="row"><button data-act="openCreate">+ New trip</button><button class="ghost" data-act="openJoin">Join with code</button></div></div>`;
    return;
  }
  $("#view").innerHTML = (Views[S.tab] || Views.trip)();
}

/* ---------- Trip tab ---------- */
Views.trip = () => {
  const t = S.trip;
  return `
  <section class="card">
    <label>Active trip</label>
    <select data-change="switchTrip">${S.trips.map(x => `<option value="${esc(x.id)}" ${x.id === t.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>
    <h2>${esc(t.name)} <span class="chip ${esc(t.status)}">${esc(t.status)}</span></h2>
    <p class="muted">${esc(t.origin)} → ${esc(t.destination)} · ${esc(t.start_date || "")} to ${esc(t.end_date || "")} · ${esc(t.currency)}</p>
    <p>Join code: <b class="code">${esc(t.join_code)}</b></p>
    <div class="row"><button class="ghost" data-act="copyCode">Copy code</button><button class="ghost" data-act="openJoin">Join with code</button><button data-act="openCreate">+ New</button></div>
    ${isAdmin() ? `<div class="row"><button class="${isClosed() ? "ghost" : "danger"}" data-act="toggleClose">${isClosed() ? "Reopen trip" : "Close trip"}</button></div>` : ""}
  </section>
  <section class="card">
    <label>Viewing as</label>
    <select data-change="setMe">${S.members.map(m => `<option value="${esc(m.id)}" ${m.id === S.me ? "selected" : ""}>${m.avatar} ${esc(m.name)} (${esc(m.role)})</option>`).join("")}</select>
    <h3>Members</h3>
    <div class="avatars">${S.members.map(m => `<div class="av ${m.id === S.me ? "me" : ""} ${m.left_at ? "gone" : ""}" data-act="profile" data-id="${esc(m.id)}"><span>${m.avatar}</span>${esc(m.name)}</div>`).join("")}</div>
    ${S.members.map(m => `<div class="member" data-act="profile" data-id="${esc(m.id)}"><span class="big">${m.avatar}</span><div style="flex:1"><b>${esc(m.name)}</b><span class="chip">${esc(m.role)}</span><div class="muted small">Joined ${fmtDT(m.joined_at)}${m.left_at ? " · Left " + fmtDT(m.left_at) : ""}</div></div><span class="chip ${m.left_at ? "closed" : "active"}">${m.left_at ? "left" : "active"}</span></div>`).join("")}
  </section>`;
};

Actions.switchTrip = el => run(async () => { S.tripId = el.value; S.me = null; save("ts_trip", S.tripId); await refresh(); });
Actions.setMe = el => { S.me = el.value; save("ts_me_" + S.tripId, S.me); render(); };
Actions.copyCode = () => { navigator.clipboard?.writeText(S.trip.join_code).then(() => toast("Code copied"), () => toast(S.trip.join_code)); };
Actions.tab = el => { S.tab = el.dataset.tab; render(); window.scrollTo(0, 0); };
Actions.refresh = () => run(() => refresh());
Actions.closeSheet = closeSheet;
Actions.toggleClose = () => run(async () => {
  if (!isAdmin()) throw new Error("Only an admin can do this");
  await Api.updateTrip(S.tripId, { status: isClosed() ? "active" : "closed" });
  await refresh(); toast(isClosed() ? "Trip closed. See Balances." : "Trip reopened");
});

Actions.openCreate = () => openSheet(`<h3>New trip</h3>
  <input id="c_name" placeholder="Trip name"><label></label><input id="c_from" placeholder="Origin"><label></label><input id="c_to" placeholder="Destination">
  <div class="row"><input id="c_s" type="date"><input id="c_e" type="date"></div>
  <label>Base currency</label><input id="c_cur" value="INR" maxlength="3">
  <label>Your name (you become Admin)</label><input id="c_me">
  <label>Your avatar</label>${avatarPick("c_av")}
  <button data-act="createTrip">Create trip</button>`);

Actions.createTrip = () => run(async () => {
  const v = id => $("#" + id).value.trim();
  if (!v("c_name") || !v("c_from") || !v("c_to") || !v("c_me")) throw new Error("Fill name, origin, destination and your name");
  const tid = Api.uid("trip"), mid = Api.uid("mem");
  const trip = { id: tid, name: v("c_name"), origin: v("c_from"), destination: v("c_to"), start_date: v("c_s") || null, end_date: v("c_e") || null, currency: (v("c_cur") || "INR").toUpperCase(), status: "active", join_code: Math.random().toString(36).slice(2, 8).toUpperCase() };
  const admin = { id: mid, trip_id: tid, name: v("c_me"), avatar: $("#c_av").value, role: "admin", joined_at: new Date().toISOString(), is_active: true };
  const mk = (n, loc, type, mode) => ({ id: Api.uid("stop"), trip_id: tid, stop_order: n, location_name: loc, stop_type: type, travel_mode_to_next: mode, arrival_at: null, departure_at: null, stay_duration: null, notes: null });
  await Api.createTrip(trip, admin, [mk(1, trip.origin, "origin", "car_cab"), mk(2, trip.destination, "destination", null)]);
  S.tripId = tid; S.me = mid; save("ts_trip", tid); save("ts_me_" + tid, mid);
  closeSheet(); await refresh(); toast("Trip created. Share the join code!");
});

Actions.openJoin = () => openSheet(`<h3>Join a trip</h3>
  <label>Join code</label><input id="j_code" placeholder="e.g. RAJ2026" autocapitalize="characters">
  <label>Your name</label><input id="j_name">
  <label>Your avatar</label>${avatarPick("j_av")}
  <button data-act="doJoin">Join trip</button>`);

Actions.doJoin = () => run(async () => {
  const code = $("#j_code").value.trim().toUpperCase(), name = $("#j_name").value.trim();
  if (!code || !name) throw new Error("Enter the code and your name");
  const trip = await Api.tripByCode(code);
  if (!trip) throw new Error("No trip with that code");
  if (trip.status === "closed") throw new Error("That trip is closed");
  const m = { id: Api.uid("mem"), trip_id: trip.id, name, avatar: $("#j_av").value, role: "member", joined_at: new Date().toISOString(), is_active: true };
  await Api.addMember(m); // joined_at = the moment they joined; drives the late-joiner rule
  S.tripId = trip.id; S.me = m.id; save("ts_trip", trip.id); save("ts_me_" + trip.id, m.id);
  closeSheet(); await refresh(); toast("Joined " + trip.name);
});

/* ---------- Member profile drawer ---------- */
Actions.profile = el => {
  const m = memberById(el.dataset.id); if (!m) return;
  const b = Money.balances(S.members, S.expenses, S.shares)[m.id];
  const paid = S.expenses.filter(e => e.payer_id === m.id);
  openSheet(`<div style="text-align:center"><div style="font-size:56px">${m.avatar}</div><h3>${esc(m.name)} <span class="chip">${esc(m.role)}</span></h3>
    <p class="muted small">Joined ${fmtDT(m.joined_at)}${m.left_at ? "<br>Left " + fmtDT(m.left_at) : ""}</p></div>
    <div class="bal"><span>Paid</span><b>${Money.fmt(b.paid)}</b></div>
    <div class="bal"><span>Consumed</span><b>${Money.fmt(b.consumed)}</b></div>
    <div class="bal"><span>Net</span><b class="${b.net >= 0 ? "pos" : "neg"}">${b.net >= 0 ? "gets back " : "owes "}${Money.fmt(Math.abs(b.net))}</b></div>
    ${isClosed() ? "" : `<button data-act="quickCash" data-id="${esc(m.id)}">💵 Quick cash purchase</button>`}
    ${isAdmin() ? (m.left_at ? `<button class="ghost" data-act="rejoin" data-id="${esc(m.id)}">Mark active again</button>` : `<button class="ghost" data-act="markLeft" data-id="${esc(m.id)}">Mark as left (stop charging from now)</button>`) : ""}
    <h3>Payments by ${esc(m.name)}</h3>${paid.length ? paid.map(receiptCard).join("") : '<p class="muted">No payments yet.</p>'}
    <button class="ghost" data-act="closeSheet">Close</button>`);
};
Actions.markLeft = el => run(async () => { await Api.updateMember(el.dataset.id, { left_at: new Date().toISOString(), is_active: false }); closeSheet(); await refresh(); toast("Marked as left"); });
Actions.rejoin = el => run(async () => { await Api.updateMember(el.dataset.id, { left_at: null, is_active: true }); closeSheet(); await refresh(); toast("Member active again"); });

/* ---------- Balances + settlement ---------- */
Views.balances = () => {
  const bal = Money.balances(S.members, S.expenses, S.shares);
  const plan = Money.settle(bal);
  const total = S.expenses.reduce((a, e) => a + e.amount_cents, 0);
  return `<section class="card"><h2>Total spend ${Money.fmt(total)}</h2>${isClosed() ? '<span class="chip closed">Trip closed: final</span>' : '<span class="muted small">Live: updates as expenses are added</span>'}</section>
  <section class="card"><h3>Who paid vs who consumed</h3>
  ${S.members.map(m => { const b = bal[m.id]; return `<div class="bal"><span>${m.avatar} <b>${esc(m.name)}</b><div class="muted small">Paid ${Money.fmt(b.paid)} · Consumed ${Money.fmt(b.consumed)}</div></span><span class="${b.net >= 0 ? "pos" : "neg"}">${b.net >= 0 ? "gets " : "owes "}${Money.fmt(Math.abs(b.net))}</span></div>`; }).join("")}</section>
  <section class="card"><h3>Settlement plan (${plan.length} payment${plan.length === 1 ? "" : "s"})</h3>
  ${plan.length ? plan.map(p => `<div class="pay"><b>${esc(nameOf(p.from))}</b> pays <b>${esc(nameOf(p.to))}</b> <b class="pos">${Money.fmt(p.amt)}</b></div>`).join("") : '<p class="muted">All settled. Nothing to pay 🎉</p>'}</section>`;
};

document.addEventListener("click", e => { const el = e.target.closest("[data-act]"); if (el) Actions[el.dataset.act]?.(el); });
document.addEventListener("change", e => { const el = e.target.closest("[data-change]"); if (el) Actions[el.dataset.change]?.(el); });
window.addEventListener("DOMContentLoaded", () => {
  run(() => refresh());
  setInterval(() => { if ($("#sheetWrap").hidden) refresh().catch(() => {}); }, 20000); // refresh-based sync
});
