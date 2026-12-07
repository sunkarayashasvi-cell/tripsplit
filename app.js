const CONFIG = {
  supabaseUrl: "https://xqrwmjwnsujsybllepkt.supabase.co",
  supabasePublishableKey: "sb_publishable_en7SqHRt6pARiAMwriDr5Q_7lQ2bRxA"
};

const hasSupabaseConfig =
  CONFIG.supabaseUrl &&
  !CONFIG.supabaseUrl.startsWith("YOUR_") &&
  CONFIG.supabasePublishableKey &&
  !CONFIG.supabasePublishableKey.startsWith("YOUR_");

const sb =
  hasSupabaseConfig && window.supabase
    ? window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabasePublishableKey)
    : null;

let state = {
  trips: [],
  activeTripId: null,
  members: [],
  stops: [],
  expenses: [],
  shares: [],
  selectedMemberId: null
};

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.style.display = "block";
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => {
    el.style.display = "none";
  }, 2600);
}

function toCents(amount) {
  return Math.round(Number(amount || 0) * 100);
}
function fromCents(cents) {
  return (Number(cents || 0) / 100).toFixed(2);
}
function formatMoney(cents, currency = "INR") {
  return `${currency} ${fromCents(cents)}`;
}

function getEligibleMembers(members, expense) {
  const expTime = new Date(expense.expense_date || expense.created_at || Date.now()).getTime();
  return members.filter((m) => {
    if (expense.admin_override) return true;
    const joinedOk = !m.joined_at || new Date(m.joined_at).getTime() <= expTime;
    const leftOk = !m.left_at || new Date(m.left_at).getTime() >= expTime;
    return joinedOk && leftOk;
  });
}

function splitEqualCents(totalCents, memberIds) {
  const map = {};
  if (!memberIds.length) return map;
  const base = Math.floor(totalCents / memberIds.length);
  let rem = totalCents - base * memberIds.length;
  for (const id of memberIds) {
    map[id] = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
  }
  return map;
}

function computeBalancesAndSettlement(members, expenses, shares) {
  const paidMap = {};
  const consumedMap = {};
  const netMap = {};
  members.forEach((m) => {
    paidMap[m.id] = 0;
    consumedMap[m.id] = 0;
    netMap[m.id] = 0;
  });

  const sharesByExp = {};
  shares.forEach((s) => {
    if (!sharesByExp[s.expense_id]) sharesByExp[s.expense_id] = [];
    sharesByExp[s.expense_id].push(s);
  });

  expenses.forEach((exp) => {
    const total = Number(exp.amount_cents || 0);
    if (paidMap[exp.payer_id] !== undefined) {
      paidMap[exp.payer_id] += total;
      netMap[exp.payer_id] += total;
    }
    (sharesByExp[exp.id] || []).forEach((sh) => {
      if (consumedMap[sh.member_id] !== undefined) {
        consumedMap[sh.member_id] += Number(sh.share_cents || 0);
        netMap[sh.member_id] -= Number(sh.share_cents || 0);
      }
    });
  });

  const debtors = [];
  const creditors = [];
  Object.entries(netMap).forEach(([id, bal]) => {
    if (bal < 0) debtors.push({ id, amt: -bal });
    else if (bal > 0) creditors.push({ id, amt: bal });
  });
  debtors.sort((a, b) => b.amt - a.amt);
  creditors.sort((a, b) => b.amt - a.amt);

  const transfers = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amt, creditors[j].amt);
    if (pay > 0) transfers.push({ from: debtors[i].id, to: creditors[j].id, cents: pay });
    debtors[i].amt -= pay;
    creditors[j].amt -= pay;
    if (debtors[i].amt === 0) i++;
    if (creditors[j].amt === 0) j++;
  }
  return { paidMap, consumedMap, netMap, transfers };
}

function seedLocalFallback() {
  state.trips = [{
    id: "trip_raj_demo", name: "Rajasthan Trip", origin: "Delhi", destination: "Udaipur",
    currency: "INR", status: "active", join_code: "RAJ2026"
  }];
  state.activeTripId = "trip_raj_demo";
  state.members = [
    { id: "mem_aman", trip_id: "trip_raj_demo", name: "Aman", avatar: "🧔🏻", role: "admin", joined_at: "2026-12-01T08:00:00Z", left_at: null, is_active: true },
    { id: "mem_riya", trip_id: "trip_raj_demo", name: "Riya", avatar: "👩🏻", role: "member", joined_at: "2026-12-01T08:00:00Z", left_at: null, is_active: true },
    { id: "mem_karan", trip_id: "trip_raj_demo", name: "Karan", avatar: "🧑🏽", role: "member", joined_at: "2026-12-01T08:00:00Z", left_at: null, is_active: true },
    { id: "mem_neha", trip_id: "trip_raj_demo", name: "Neha", avatar: "👩🏽‍🦱", role: "member", joined_at: "2026-12-04T09:00:00Z", left_at: null, is_active: true }
  ];
  state.stops = [
    { id: "stop_1", trip_id: "trip_raj_demo", stop_order: 1, location_name: "Delhi", stop_type: "origin", travel_mode_to_next: "train", stay_duration: "Start", notes: "Morning train" },
    { id: "stop_2", trip_id: "trip_raj_demo", stop_order: 2, location_name: "Jaipur", stop_type: "stop", travel_mode_to_next: "car_cab", stay_duration: "2 Nights", notes: "Pink City" },
    { id: "stop_3", trip_id: "trip_raj_demo", stop_order: 3, location_name: "Ajmer", stop_type: "stop", travel_mode_to_next: "car_cab", stay_duration: "3.5 Hours", notes: "Mid-route stop" },
    { id: "stop_4", trip_id: "trip_raj_demo", stop_order: 4, location_name: "Pushkar", stop_type: "stop", travel_mode_to_next: "bus", stay_duration: "1 Night", notes: "Neha joins Day 4" },
    { id: "stop_5", trip_id: "trip_raj_demo", stop_order: 5, location_name: "Udaipur", stop_type: "destination", travel_mode_to_next: null, stay_duration: "2 Nights", notes: "Lake Pichola" }
  ];
  state.expenses = [
    { id: "exp_1", trip_id: "trip_raj_demo", title: "Jaipur Heritage Hotel (Fixed)", amount_cents: 900000, category: "stay", expense_date: "2026-12-01T14:00:00Z", payer_id: "mem_aman", payment_mode: "online", receipt_ref: "UPI-4091827364", is_fixed_cost: true, admin_override: false },
    { id: "exp_2", trip_id: "trip_raj_demo", title: "Jaipur Rooftop Dinner", amount_cents: 240000, category: "food", expense_date: "2026-12-02T21:00:00Z", payer_id: "mem_riya", payment_mode: "online", receipt_ref: "GPAY-8827164501", is_fixed_cost: false, admin_override: false },
    { id: "exp_3", trip_id: "trip_raj_demo", title: "Pushkar Scooter Rental", amount_cents: 120000, category: "transport", expense_date: "2026-12-04T11:30:00Z", payer_id: "mem_karan", payment_mode: "cash", receipt_ref: "CASH-001", is_fixed_cost: false, admin_override: false }
  ];
  state.shares = [
    { id: "s1", expense_id: "exp_1", member_id: "mem_aman", share_cents: 300000 },
    { id: "s2", expense_id: "exp_1", member_id: "mem_riya", share_cents: 300000 },
    { id: "s3", expense_id: "exp_1", member_id: "mem_karan", share_cents: 300000 },
    { id: "s4", expense_id: "exp_2", member_id: "mem_aman", share_cents: 80000 },
    { id: "s5", expense_id: "exp_2", member_id: "mem_riya", share_cents: 80000 },
    { id: "s6", expense_id: "exp_2", member_id: "mem_karan", share_cents: 80000 },
    { id: "s7", expense_id: "exp_3", member_id: "mem_aman", share_cents: 30000 },
    { id: "s8", expense_id: "exp_3", member_id: "mem_riya", share_cents: 30000 },
    { id: "s9", expense_id: "exp_3", member_id: "mem_karan", share_cents: 30000 },
    { id: "s10", expense_id: "exp_3", member_id: "mem_neha", share_cents: 30000 }
  ];
}

async function refreshAll() {
  const statusEl = document.getElementById("syncStatus");
  if (!sb) {
    statusEl.textContent = "Local Demo Mode";
    if (!state.trips.length) seedLocalFallback();
    renderAll();
    return;
  }
  statusEl.textContent = "Syncing...";
  const { data: trips, error } = await sb.from("trips").select("*").order("created_at", { ascending: true });
  if (error) {
    statusEl.textContent = "DB Error (Fallback)";
    if (!state.trips.length) seedLocalFallback();
    renderAll();
    return;
  }
  state.trips = trips || [];
  if (!state.activeTripId && state.trips.length) state.activeTripId = state.trips[0].id;
  if (state.activeTripId) {
    const tid = state.activeTripId;
    const [mRes, stRes, eRes] = await Promise.all([
      sb.from("trip_members").select("*").eq("trip_id", tid).order("joined_at", { ascending: true }),
      sb.from("route_stops").select("*").eq("trip_id", tid).order("stop_order", { ascending: true }),
      sb.from("expenses").select("*").eq("trip_id", tid).order("expense_date", { ascending: false })
    ]);
    state.members = mRes.data || [];
    state.stops = stRes.data || [];
    state.expenses = eRes.data || [];
    const expIds = state.expenses.map((e) => e.id);
    if (expIds.length) {
      const shRes = await sb.from("expense_shares").select("*").in("expense_id", expIds);
      state.shares = shRes.data || [];
    } else {
      state.shares = [];
    }
  }
  statusEl.textContent = "Supabase Live";
  renderAll();
}

function currentTrip() {
  return state.trips.find((t) => t.id === state.activeTripId) || {
    id: "local", name: "TripSplit", origin: "Origin", destination: "Destination", currency: "INR", status: "active", join_code: "DEMO"
  };
}

async function switchTrip(tripId) {
  state.activeTripId = tripId;
  state.selectedMemberId = null;
  await refreshAll();
}

async function createTrip() {
  const name = document.getElementById("newTripName").value.trim();
  const origin = document.getElementById("newTripOrigin").value.trim() || "Origin";
  const destination = document.getElementById("newTripDest").value.trim() || "Destination";
  const currency = (document.getElementById("newTripCurrency").value.trim() || "INR").toUpperCase();
  if (!name) return showToast("Enter a trip name first");
  const id = "trip_" + Date.now();
  const join_code = "TRIP" + Math.floor(1000 + Math.random() * 9000);
  const newTrip = { id, name, origin, destination, currency, status: "active", join_code };
  if (sb) {
    const { error } = await sb.from("trips").insert(newTrip);
    if (error) return showToast("Could not create trip");
  } else {
    state.trips.push(newTrip);
  }
  state.activeTripId = id;
  document.getElementById("newTripName").value = "";
  showToast("Trip created");
  await refreshAll();
}

async function toggleTripStatus() {
  const trip = currentTrip();
  const nextStatus = trip.status === "closed" ? "active" : "closed";
  if (sb && trip.id !== "local") await sb.from("trips").update({ status: nextStatus }).eq("id", trip.id);
  trip.status = nextStatus;
  showToast(`Trip marked ${nextStatus}`);
  renderTripHeader();
}

async function addMember() {
  const name = document.getElementById("memberName").value.trim();
  const avatar = document.getElementById("memberAvatar").value.trim() || "🧭";
  const role = document.getElementById("memberRole").value;
  const joinedRaw = document.getElementById("memberJoinedAt").value;
  if (!name) return showToast("Enter member name");
  const member = {
    id: "mem_" + Date.now(), trip_id: state.activeTripId, name, avatar, role,
    joined_at: joinedRaw ? new Date(joinedRaw).toISOString() : new Date().toISOString(),
    left_at: null, is_active: true
  };
  if (sb) {
    const { error } = await sb.from("trip_members").insert(member);
    if (error) return showToast("Failed to add member");
  } else {
    state.members.push(member);
  }
  document.getElementById("memberName").value = "";
  showToast(`${name} joined`);
  await refreshAll();
}

async function markMemberLeft(memberId) {
  const leftAt = new Date().toISOString();
  if (sb) await sb.from("trip_members").update({ is_active: false, left_at: leftAt }).eq("id", memberId);
  const m = state.members.find((x) => x.id === memberId);
  if (m) { m.is_active = false; m.left_at = leftAt; }
  showToast("Member marked left/inactive");
  renderAll();
}

async function removeMember(memberId) {
  if (sb) {
    const { error } = await sb.from("trip_members").delete().eq("id", memberId);
    if (error) return showToast("Remove linked expenses first");
  }
  state.members = state.members.filter((m) => m.id !== memberId);
  if (state.selectedMemberId === memberId) state.selectedMemberId = null;
  showToast("Member removed");
  renderAll();
}

function openMemberProfile(memberId) {
  state.selectedMemberId = memberId;
  renderAvatarsAndProfile();
}

async function addCashPurchaseFromProfile(memberId) {
  const title = (document.getElementById("cashTitleInput").value || "").trim() || "Cash Purchase";
  const cents = toCents(document.getElementById("cashAmtInput").value);
  if (cents <= 0) return showToast("Enter a valid cash amount");
  const participantIds = state.members.filter((m) => m.is_active !== false).map((m) => m.id);
  const expId = "exp_" + Date.now();
  const expRow = {
    id: expId, trip_id: state.activeTripId, title, amount_cents: cents, category: "other",
    expense_date: new Date().toISOString(), payer_id: memberId, payment_mode: "cash",
    receipt_ref: "CASH-" + String(Date.now()).slice(-4), is_fixed_cost: false, admin_override: false
  };
  const shareRows = Object.entries(splitEqualCents(cents, participantIds)).map(([mid, sc], idx) => ({
    id: `shr_${Date.now()}_${idx}`, expense_id: expId, member_id: mid, share_cents: sc
  }));
  if (sb) {
    await sb.from("expenses").insert(expRow);
    if (shareRows.length) await sb.from("expense_shares").insert(shareRows);
  } else {
    state.expenses.unshift(expRow);
    state.shares.push(...shareRows);
  }
  showToast("Cash purchase logged");
  await refreshAll();
  openMemberProfile(memberId);
}

async function addRouteStop() {
  const location_name = document.getElementById("stopLocation").value.trim();
  const stop_type = document.getElementById("stopType").value;
  const travel_mode_to_next = document.getElementById("stopTravelMode").value || null;
  const orderVal = parseInt(document.getElementById("stopOrderInput").value, 10);
  const stay_duration = document.getElementById("stopDuration").value.trim() || null;
  const notes = document.getElementById("stopNotes").value.trim() || null;
  if (!location_name) return showToast("Enter a location name");

  const sorted = [...state.stops].sort((a, b) => a.stop_order - b.stop_order);
  const insertOrder = Number.isInteger(orderVal) && orderVal >= 1 && orderVal <= sorted.length + 1
    ? orderVal : sorted.length + 1;
  sorted.forEach((s) => { if (s.stop_order >= insertOrder) s.stop_order += 1; });

  const newStop = {
    id: "stop_" + Date.now(), trip_id: state.activeTripId, stop_order: insertOrder,
    location_name, stop_type, travel_mode_to_next, stay_duration, notes
  };
  sorted.push(newStop);
  sorted.sort((a, b) => a.stop_order - b.stop_order);

  if (sb) {
    for (const s of sorted) {
      if (s.id === newStop.id) await sb.from("route_stops").insert(s);
      else await sb.from("route_stops").update({ stop_order: s.stop_order }).eq("id", s.id);
    }
  } else {
    state.stops = sorted;
  }
  document.getElementById("stopLocation").value = "";
  document.getElementById("stopOrderInput").value = "";
  showToast("Stop saved");
  await refreshAll();
}

async function updateStopMode(stopId, mode) {
  const val = mode || null;
  if (sb) await sb.from("route_stops").update({ travel_mode_to_next: val }).eq("id", stopId);
  const st = state.stops.find((s) => s.id === stopId);
  if (st) st.travel_mode_to_next = val;
  showToast("Travel mode updated");
  renderRoute();
}

async function deleteStop(stopId) {
  if (sb) await sb.from("route_stops").delete().eq("id", stopId);
  state.stops = state.stops.filter((s) => s.id !== stopId);
  showToast("Stop removed");
  renderRoute();
}

async function addQuickExpense() {
  const title = document.getElementById("quickTitle").value.trim();
  const amountCents = toCents(document.getElementById("quickAmount").value);
  const payer_id = document.getElementById("quickPayer").value;
  const category = document.getElementById("quickCategory").value;
  const payment_mode = document.getElementById("quickPayMode").value;
  const receipt_ref = document.getElementById("quickReceiptRef").value.trim() || null;
  const receipt_url = document.getElementById("quickReceiptUrl").value.trim() || null;
  const is_fixed_cost = document.getElementById("quickFixed").checked;
  const admin_override = document.getElementById("quickOverride").checked;
  const checkedIds = [...document.querySelectorAll("#quickParticipants input:checked")].map((el) => el.value);

  if (!title) return showToast("Enter expense title");
  if (amountCents <= 0) return showToast("Enter amount greater than 0");
  if (!checkedIds.length) return showToast("Select at least one person");

  const expId = "exp_" + Date.now();
  const expRow = {
    id: expId, trip_id: state.activeTripId, title, amount_cents: amountCents, category,
    expense_date: new Date().toISOString(), payer_id, payment_mode, receipt_ref,
    receipt_url, is_fixed_cost, admin_override
  };
  const eligible = getEligibleMembers(state.members.filter((m) => checkedIds.includes(m.id)), expRow);
  const finalIds = eligible.length ? eligible.map((m) => m.id) : checkedIds;
  const shareRows = Object.entries(splitEqualCents(amountCents, finalIds)).map(([mid, sc], idx) => ({
    id: `shr_${Date.now()}_${idx}`, expense_id: expId, member_id: mid, share_cents: sc
  }));

  if (sb) {
    const { error } = await sb.from("expenses").insert(expRow);
    if (error) return showToast("Could not save expense");
    if (shareRows.length) await sb.from("expense_shares").insert(shareRows);
  } else {
    state.expenses.unshift(expRow);
    state.shares.push(...shareRows);
  }
  document.getElementById("quickTitle").value = "";
  document.getElementById("quickAmount").value = "";
  document.getElementById("quickReceiptRef").value = "";
  document.getElementById("quickReceiptUrl").value = "";
  showToast("Expense split & recorded");
  await refreshAll();
}

function renderTripHeader() {
  document.getElementById("tripSelector").innerHTML = state.trips.map((t) =>
    `<option value="${t.id}" ${t.id === state.activeTripId ? "selected" : ""}>${t.name} (${t.origin} → ${t.destination})</option>`
  ).join("");
  const trip = currentTrip();
  document.getElementById("tripMetaText").textContent =
    `Join Code: ${trip.join_code || "DEMO"} • Currency: ${trip.currency} • Status: ${String(trip.status || "active").toUpperCase()}`;
}

function renderAvatarsAndProfile() {
  const trip = currentTrip();
  document.getElementById("avatarStrip").innerHTML = state.members.map((m) => `
    <div class="avatar-card ${state.selectedMemberId === m.id ? "selected" : ""}" onclick="openMemberProfile('${m.id}')">
      <div class="avatar-emoji">${m.avatar || "🧭"}</div>
      <div style="font-weight:700; margin-top:4px;">${m.name}</div>
      <div class="muted">${m.is_active === false ? "Left" : m.role}</div>
    </div>
  `).join("") || `<p class="muted">No members yet.</p>`;

  const drawer = document.getElementById("memberProfileDrawer");
  const member = state.members.find((m) => m.id === state.selectedMemberId);
  if (!member) return drawer.classList.add("hidden");
  drawer.classList.remove("hidden");
  const memberPaid = state.expenses.filter((e) => e.payer_id === member.id);

  const CONFIG = {
  supabaseUrl: "https://xqrwmjwnsujsybllepkt.supabase.co",
  supabasePublishableKey: "sb_publishable_en7SqHRt6pARiAMwriDr5Q_7lQ2bRxA"
};

const hasSupabaseConfig =
  CONFIG.supabaseUrl &&
  !CONFIG.supabaseUrl.startsWith("YOUR_") &&
  CONFIG.supabasePublishableKey &&
  !CONFIG.supabasePublishableKey.startsWith("YOUR_");

const sb =
  hasSupabaseConfig && window.supabase
    ? window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabasePublishableKey)
    : null;

let state = {
  trips: [],
  activeTripId: null,
  members: [],
  stops: [],
  expenses: [],
  shares: [],
  selectedMemberId: null
};

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.style.display = "block";
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => {
    el.style.display = "none";
  }, 2600);
}

function toCents(amount) {
  return Math.round(Number(amount || 0) * 100);
}
function fromCents(cents) {
  return (Number(cents || 0) / 100).toFixed(2);
}
function formatMoney(cents, currency = "INR") {
  return `${currency} ${fromCents(cents)}`;
}

function getEligibleMembers(members, expense) {
  const expTime = new Date(expense.expense_date || expense.created_at || Date.now()).getTime();
  return members.filter((m) => {
    if (expense.admin_override) return true;
    const joinedOk = !m.joined_at || new Date(m.joined_at).getTime() <= expTime;
    const leftOk = !m.left_at || new Date(m.left_at).getTime() >= expTime;
    return joinedOk && leftOk;
  });
}

function splitEqualCents(totalCents, memberIds) {
  const map = {};
  if (!memberIds.length) return map;
  const base = Math.floor(totalCents / memberIds.length);
  let rem = totalCents - base * memberIds.length;
  for (const id of memberIds) {
    map[id] = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
  }
  return map;
}

function computeBalancesAndSettlement(members, expenses, shares) {
  const paidMap = {};
  const consumedMap = {};
  const netMap = {};
  members.forEach((m) => {
    paidMap[m.id] = 0;
    consumedMap[m.id] = 0;
    netMap[m.id] = 0;
  });

  const sharesByExp = {};
  shares.forEach((s) => {
    if (!sharesByExp[s.expense_id]) sharesByExp[s.expense_id] = [];
    sharesByExp[s.expense_id].push(s);
  });

  expenses.forEach((exp) => {
    const total = Number(exp.amount_cents || 0);
    if (paidMap[exp.payer_id] !== undefined) {
      paidMap[exp.payer_id] += total;
      netMap[exp.payer_id] += total;
    }
    (sharesByExp[exp.id] || []).forEach((sh) => {
      if (consumedMap[sh.member_id] !== undefined) {
        consumedMap[sh.member_id] += Number(sh.share_cents || 0);
        netMap[sh.member_id] -= Number(sh.share_cents || 0);
      }
    });
  });

  const debtors = [];
  const creditors = [];
  Object.entries(netMap).forEach(([id, bal]) => {
    if (bal < 0) debtors.push({ id, amt: -bal });
    else if (bal > 0) creditors.push({ id, amt: bal });
  });
  debtors.sort((a, b) => b.amt - a.amt);
  creditors.sort((a, b) => b.amt - a.amt);

  const transfers = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amt, creditors[j].amt);
    if (pay > 0) transfers.push({ from: debtors[i].id, to: creditors[j].id, cents: pay });
    debtors[i].amt -= pay;
    creditors[j].amt -= pay;
    if (debtors[i].amt === 0) i++;
    if (creditors[j].amt === 0) j++;
  }
  return { paidMap, consumedMap, netMap, transfers };
}

function seedLocalFallback() {
  state.trips = [{
    id: "trip_raj_demo", name: "Rajasthan Trip", origin: "Delhi", destination: "Udaipur",
    currency: "INR", status: "active", join_code: "RAJ2026"
  }];
  state.activeTripId = "trip_raj_demo";
  state.members = [
    { id: "mem_aman", trip_id: "trip_raj_demo", name: "Aman", avatar: "🧔🏻", role: "admin", joined_at: "2026-12-01T08:00:00Z", left_at: null, is_active: true },
    { id: "mem_riya", trip_id: "trip_raj_demo", name: "Riya", avatar: "👩🏻", role: "member", joined_at: "2026-12-01T08:00:00Z", left_at: null, is_active: true },
    { id: "mem_karan", trip_id: "trip_raj_demo", name: "Karan", avatar: "🧑🏽", role: "member", joined_at: "2026-12-01T08:00:00Z", left_at: null, is_active: true },
    { id: "mem_neha", trip_id: "trip_raj_demo", name: "Neha", avatar: "👩🏽‍🦱", role: "member", joined_at: "2026-12-04T09:00:00Z", left_at: null, is_active: true }
  ];
  state.stops = [
    { id: "stop_1", trip_id: "trip_raj_demo", stop_order: 1, location_name: "Delhi", stop_type: "origin", travel_mode_to_next: "train", stay_duration: "Start", notes: "Morning train" },
    { id: "stop_2", trip_id: "trip_raj_demo", stop_order: 2, location_name: "Jaipur", stop_type: "stop", travel_mode_to_next: "car_cab", stay_duration: "2 Nights", notes: "Pink City" },
    { id: "stop_3", trip_id: "trip_raj_demo", stop_order: 3, location_name: "Ajmer", stop_type: "stop", travel_mode_to_next: "car_cab", stay_duration: "3.5 Hours", notes: "Mid-route stop" },
    { id: "stop_4", trip_id: "trip_raj_demo", stop_order: 4, location_name: "Pushkar", stop_type: "stop", travel_mode_to_next: "bus", stay_duration: "1 Night", notes: "Neha joins Day 4" },
    { id: "stop_5", trip_id: "trip_raj_demo", stop_order: 5, location_name: "Udaipur", stop_type: "destination", travel_mode_to_next: null, stay_duration: "2 Nights", notes: "Lake Pichola" }
  ];
  state.expenses = [
    { id: "exp_1", trip_id: "trip_raj_demo", title: "Jaipur Heritage Hotel (Fixed)", amount_cents: 900000, category: "stay", expense_date: "2026-12-01T14:00:00Z", payer_id: "mem_aman", payment_mode: "online", receipt_ref: "UPI-4091827364", is_fixed_cost: true, admin_override: false },
    { id: "exp_2", trip_id: "trip_raj_demo", title: "Jaipur Rooftop Dinner", amount_cents: 240000, category: "food", expense_date: "2026-12-02T21:00:00Z", payer_id: "mem_riya", payment_mode: "online", receipt_ref: "GPAY-8827164501", is_fixed_cost: false, admin_override: false },
    { id: "exp_3", trip_id: "trip_raj_demo", title: "Pushkar Scooter Rental", amount_cents: 120000, category: "transport", expense_date: "2026-12-04T11:30:00Z", payer_id: "mem_karan", payment_mode: "cash", receipt_ref: "CASH-001", is_fixed_cost: false, admin_override: false }
  ];
  state.shares = [
    { id: "s1", expense_id: "exp_1", member_id: "mem_aman", share_cents: 300000 },
    { id: "s2", expense_id: "exp_1", member_id: "mem_riya", share_cents: 300000 },
    { id: "s3", expense_id: "exp_1", member_id: "mem_karan", share_cents: 300000 },
    { id: "s4", expense_id: "exp_2", member_id: "mem_aman", share_cents: 80000 },
    { id: "s5", expense_id: "exp_2", member_id: "mem_riya", share_cents: 80000 },
    { id: "s6", expense_id: "exp_2", member_id: "mem_karan", share_cents: 80000 },
    { id: "s7", expense_id: "exp_3", member_id: "mem_aman", share_cents: 30000 },
    { id: "s8", expense_id: "exp_3", member_id: "mem_riya", share_cents: 30000 },
    { id: "s9", expense_id: "exp_3", member_id: "mem_karan", share_cents: 30000 },
    { id: "s10", expense_id: "exp_3", member_id: "mem_neha", share_cents: 30000 }
  ];
}

async function refreshAll() {
  const statusEl = document.getElementById("syncStatus");
  if (!sb) {
    statusEl.textContent = "Local Demo Mode";
    if (!state.trips.length) seedLocalFallback();
    renderAll();
    return;
  }
  statusEl.textContent = "Syncing...";
  const { data: trips, error } = await sb.from("trips").select("*").order("created_at", { ascending: true });
  if (error) {
    statusEl.textContent = "DB Error (Fallback)";
    if (!state.trips.length) seedLocalFallback();
    renderAll();
    return;
  }
  state.trips = trips || [];
  if (!state.activeTripId && state.trips.length) state.activeTripId = state.trips[0].id;
  if (state.activeTripId) {
    const tid = state.activeTripId;
    const [mRes, stRes, eRes] = await Promise.all([
      sb.from("trip_members").select("*").eq("trip_id", tid).order("joined_at", { ascending: true }),
      sb.from("route_stops").select("*").eq("trip_id", tid).order("stop_order", { ascending: true }),
      sb.from("expenses").select("*").eq("trip_id", tid).order("expense_date", { ascending: false })
    ]);
    state.members = mRes.data || [];
    state.stops = stRes.data || [];
    state.expenses = eRes.data || [];
    const expIds = state.expenses.map((e) => e.id);
    if (expIds.length) {
      const shRes = await sb.from("expense_shares").select("*").in("expense_id", expIds);
      state.shares = shRes.data || [];
    } else {
      state.shares = [];
    }
  }
  statusEl.textContent = "Supabase Live";
  renderAll();
}

function currentTrip() {
  return state.trips.find((t) => t.id === state.activeTripId) || {
    id: "local", name: "TripSplit", origin: "Origin", destination: "Destination", currency: "INR", status: "active", join_code: "DEMO"
  };
}

async function switchTrip(tripId) {
  state.activeTripId = tripId;
  state.selectedMemberId = null;
  await refreshAll();
}

async function createTrip() {
  const name = document.getElementById("newTripName").value.trim();
  const origin = document.getElementById("newTripOrigin").value.trim() || "Origin";
  const destination = document.getElementById("newTripDest").value.trim() || "Destination";
  const currency = (document.getElementById("newTripCurrency").value.trim() || "INR").toUpperCase();
  if (!name) return showToast("Enter a trip name first");
  const id = "trip_" + Date.now();
  const join_code = "TRIP" + Math.floor(1000 + Math.random() * 9000);
  const newTrip = { id, name, origin, destination, currency, status: "active", join_code };
  if (sb) {
    const { error } = await sb.from("trips").insert(newTrip);
    if (error) return showToast("Could not create trip");
  } else {
    state.trips.push(newTrip);
  }
  state.activeTripId = id;
  document.getElementById("newTripName").value = "";
  showToast("Trip created");
  await refreshAll();
}

async function toggleTripStatus() {
  const trip = currentTrip();
  const nextStatus = trip.status === "closed" ? "active" : "closed";
  if (sb && trip.id !== "local") await sb.from("trips").update({ status: nextStatus }).eq("id", trip.id);
  trip.status = nextStatus;
  showToast(`Trip marked ${nextStatus}`);
  renderTripHeader();
}

async function addMember() {
  const name = document.getElementById("memberName").value.trim();
  const avatar = document.getElementById("memberAvatar").value.trim() || "🧭";
  const role = document.getElementById("memberRole").value;
  const joinedRaw = document.getElementById("memberJoinedAt").value;
  if (!name) return showToast("Enter member name");
  const member = {
    id: "mem_" + Date.now(), trip_id: state.activeTripId, name, avatar, role,
    joined_at: joinedRaw ? new Date(joinedRaw).toISOString() : new Date().toISOString(),
    left_at: null, is_active: true
  };
  if (sb) {
    const { error } = await sb.from("trip_members").insert(member);
    if (error) return showToast("Failed to add member");
  } else {
    state.members.push(member);
  }
  document.getElementById("memberName").value = "";
  showToast(`${name} joined`);
  await refreshAll();
}

async function markMemberLeft(memberId) {
  const leftAt = new Date().toISOString();
  if (sb) await sb.from("trip_members").update({ is_active: false, left_at: leftAt }).eq("id", memberId);
  const m = state.members.find((x) => x.id === memberId);
  if (m) { m.is_active = false; m.left_at = leftAt; }
  showToast("Member marked left/inactive");
  renderAll();
}

async function removeMember(memberId) {
  if (sb) {
    const { error } = await sb.from("trip_members").delete().eq("id", memberId);
    if (error) return showToast("Remove linked expenses first");
  }
  state.members = state.members.filter((m) => m.id !== memberId);
  if (state.selectedMemberId === memberId) state.selectedMemberId = null;
  showToast("Member removed");
  renderAll();
}

function openMemberProfile(memberId) {
  state.selectedMemberId = memberId;
  renderAvatarsAndProfile();
}

async function addCashPurchaseFromProfile(memberId) {
  const title = (document.getElementById("cashTitleInput").value || "").trim() || "Cash Purchase";
  const cents = toCents(document.getElementById("cashAmtInput").value);
  if (cents <= 0) return showToast("Enter a valid cash amount");
  const participantIds = state.members.filter((m) => m.is_active !== false).map((m) => m.id);
  const expId = "exp_" + Date.now();
  const expRow = {
    id: expId, trip_id: state.activeTripId, title, amount_cents: cents, category: "other",
    expense_date: new Date().toISOString(), payer_id: memberId, payment_mode: "cash",
    receipt_ref: "CASH-" + String(Date.now()).slice(-4), is_fixed_cost: false, admin_override: false
  };
  const shareRows = Object.entries(splitEqualCents(cents, participantIds)).map(([mid, sc], idx) => ({
    id: `shr_${Date.now()}_${idx}`, expense_id: expId, member_id: mid, share_cents: sc
  }));
  if (sb) {
    await sb.from("expenses").insert(expRow);
    if (shareRows.length) await sb.from("expense_shares").insert(shareRows);
  } else {
    state.expenses.unshift(expRow);
    state.shares.push(...shareRows);
  }
  showToast("Cash purchase logged");
  await refreshAll();
  openMemberProfile(memberId);
}

async function addRouteStop() {
  const location_name = document.getElementById("stopLocation").value.trim();
  const stop_type = document.getElementById("stopType").value;
  const travel_mode_to_next = document.getElementById("stopTravelMode").value || null;
  const orderVal = parseInt(document.getElementById("stopOrderInput").value, 10);
  const stay_duration = document.getElementById("stopDuration").value.trim() || null;
  const notes = document.getElementById("stopNotes").value.trim() || null;
  if (!location_name) return showToast("Enter a location name");

  const sorted = [...state.stops].sort((a, b) => a.stop_order - b.stop_order);
  const insertOrder = Number.isInteger(orderVal) && orderVal >= 1 && orderVal <= sorted.length + 1
    ? orderVal : sorted.length + 1;
  sorted.forEach((s) => { if (s.stop_order >= insertOrder) s.stop_order += 1; });

  const newStop = {
    id: "stop_" + Date.now(), trip_id: state.activeTripId, stop_order: insertOrder,
    location_name, stop_type, travel_mode_to_next, stay_duration, notes
  };
  sorted.push(newStop);
  sorted.sort((a, b) => a.stop_order - b.stop_order);

  if (sb) {
    for (const s of sorted) {
      if (s.id === newStop.id) await sb.from("route_stops").insert(s);
      else await sb.from("route_stops").update({ stop_order: s.stop_order }).eq("id", s.id);
    }
  } else {
    state.stops = sorted;
  }
  document.getElementById("stopLocation").value = "";
  document.getElementById("stopOrderInput").value = "";
  showToast("Stop saved");
  await refreshAll();
}

async function updateStopMode(stopId, mode) {
  const val = mode || null;
  if (sb) await sb.from("route_stops").update({ travel_mode_to_next: val }).eq("id", stopId);
  const st = state.stops.find((s) => s.id === stopId);
  if (st) st.travel_mode_to_next = val;
  showToast("Travel mode updated");
  renderRoute();
}

async function deleteStop(stopId) {
  if (sb) await sb.from("route_stops").delete().eq("id", stopId);
  state.stops = state.stops.filter((s) => s.id !== stopId);
  showToast("Stop removed");
  renderRoute();
}

async function addQuickExpense() {
  const title = document.getElementById("quickTitle").value.trim();
  const amountCents = toCents(document.getElementById("quickAmount").value);
  const payer_id = document.getElementById("quickPayer").value;
  const category = document.getElementById("quickCategory").value;
  const payment_mode = document.getElementById("quickPayMode").value;
  const receipt_ref = document.getElementById("quickReceiptRef").value.trim() || null;
  const receipt_url = document.getElementById("quickReceiptUrl").value.trim() || null;
  const is_fixed_cost = document.getElementById("quickFixed").checked;
  const admin_override = document.getElementById("quickOverride").checked;
  const checkedIds = [...document.querySelectorAll("#quickParticipants input:checked")].map((el) => el.value);

  if (!title) return showToast("Enter expense title");
  if (amountCents <= 0) return showToast("Enter amount greater than 0");
  if (!checkedIds.length) return showToast("Select at least one person");

  const expId = "exp_" + Date.now();
  const expRow = {
    id: expId, trip_id: state.activeTripId, title, amount_cents: amountCents, category,
    expense_date: new Date().toISOString(), payer_id, payment_mode, receipt_ref,
    receipt_url, is_fixed_cost, admin_override
  };
  const eligible = getEligibleMembers(state.members.filter((m) => checkedIds.includes(m.id)), expRow);
  const finalIds = eligible.length ? eligible.map((m) => m.id) : checkedIds;
  const shareRows = Object.entries(splitEqualCents(amountCents, finalIds)).map(([mid, sc], idx) => ({
    id: `shr_${Date.now()}_${idx}`, expense_id: expId, member_id: mid, share_cents: sc
  }));

  if (sb) {
    const { error } = await sb.from("expenses").insert(expRow);
    if (error) return showToast("Could not save expense");
    if (shareRows.length) await sb.from("expense_shares").insert(shareRows);
  } else {
    state.expenses.unshift(expRow);
    state.shares.push(...shareRows);
  }
  document.getElementById("quickTitle").value = "";
  document.getElementById("quickAmount").value = "";
  document.getElementById("quickReceiptRef").value = "";
  document.getElementById("quickReceiptUrl").value = "";
  showToast("Expense split & recorded");
  await refreshAll();
}

function renderTripHeader() {
  document.getElementById("tripSelector").innerHTML = state.trips.map((t) =>
    `<option value="${t.id}" ${t.id === state.activeTripId ? "selected" : ""}>${t.name} (${t.origin} → ${t.destination})</option>`
  ).join("");
  const trip = currentTrip();
  document.getElementById("tripMetaText").textContent =
    `Join Code: ${trip.join_code || "DEMO"} • Currency: ${trip.currency} • Status: ${String(trip.status || "active").toUpperCase()}`;
}

function renderAvatarsAndProfile() {
  const trip = currentTrip();
  document.getElementById("avatarStrip").innerHTML = state.members.map((m) => `
    <div class="avatar-card ${state.selectedMemberId === m.id ? "selected" : ""}" onclick="openMemberProfile('${m.id}')">
      <div class="avatar-emoji">${m.avatar || "🧭"}</div>
      <div style="font-weight:700; margin-top:4px;">${m.name}</div>
      <div class="muted">${m.is_active === false ? "Left" : m.role}</div>
    </div>
  `).join("") || `<p class="muted">No members yet.</p>`;

  const drawer = document.getElementById("memberProfileDrawer");
  const member = state.members.find((m) => m.id === state.selectedMemberId);
  if (!member) return drawer.classList.add("hidden");
  drawer.classList.remove("hidden");
  const memberPaid = state.expenses.filter((e) => e.payer_id === member.id);

  drawer.innerHTML = `
    <div class="flex-between">
      <div>
        <strong>${member.avatar || "🧭"} ${member.name}</strong>
        <span class="badge">${member.role}</span>
        <div class="muted">Joined: ${new Date(member.joined_at).toLocaleString()}</div>
      </div>
      <div class="flex-between">
        ${member.is_active !== false ? `<button class="secondary small" onclick="markMemberLeft('${member.id}')">Mark Left</button>` : ""}
        <button class="danger small" onclick="removeMember('${member.id}')">Delete</button>
      </div>
    </div>
    <div style="margin-top:12px;">
      <strong>Quick Cash / Paper Money Entry</strong>
      <div class="row two" style="margin-top:6px;">
        <input id="cashTitleInput" placeholder="e.g. Tea & snacks" />
        <input id="cashAmtInput" type="number" step="0.01" placeholder="Amount (${trip.currency})" />
      </div>
      <button class="small" style="margin-top:8px;" onclick="addCashPurchaseFromProfile('${member.id}')">Record Cash Purchase</button>
    </div>
    <div style="margin-top:14px;">
      <strong>GPay-Style Payment Receipts (${memberPaid.length})</strong>
      ${memberPaid.map((exp) => `
        <div class="list-item" style="margin-top:8px;">
          <div class="flex-between">
            <strong>${exp.title}</strong>
            <span class="pos">${formatMoney(exp.amount_cents, trip.currency)}</span>
          </div>
          <div class="muted">${String(exp.payment_mode || "online").toUpperCase()} • ${new Date(exp.expense_date).toLocaleString()} ${exp.receipt_ref ? `• Ref: ${exp.receipt_ref}` : ""}</div>
          ${exp.receipt_url ? `<div class="muted"><a href="${exp.receipt_url}" target="_blank" style="color:var(--accent);">View Receipt Attachment</a></div>` : ""}
        </div>
      `).join("") || `<p class="muted">No direct payments recorded yet.</p>`}
    </div>
  `;
}

function renderRoute() {
  const modes = ["", "car_cab", "bus", "train", "flight", "bike", "walking"];
  const labels = { "": "None", car_cab: "Car / Cab", bus: "Bus", train: "Train", flight: "Flight", bike: "Bike / Two-Wheeler", walking: "Walking" };
  document.getElementById("routeList").innerHTML = state.stops.map((st) => `
    <div class="list-item">
      <div class="flex-between">
        <div><span class="badge">#${st.stop_order} • ${st.stop_type}</span> <strong style="margin-left:6px;">${st.location_name}</strong></div>
        <button class="danger small" onclick="deleteStop('${st.id}')">Remove</button>
      </div>
      <div class="muted" style="margin-top:4px;">${st.stay_duration ? `Stay: ${st.stay_duration}` : ""} ${st.notes ? `• ${st.notes}` : ""}</div>
      <div style="margin-top:8px; max-width:260px;">
        <label>Travel Mode to Next Stop</label>
        <select onchange="updateStopMode('${st.id}', this.value)">
          ${modes.map((m) => `<option value="${m}" ${st.travel_mode_to_next === m ? "selected" : ""}>${labels[m]}</option>`).join("")}
        </select>
      </div>
    </div>
  `).join("") || `<p class="muted">No stops added yet.</p>`;
}

function renderExpenseFormAndList() {
  const trip = currentTrip();
  document.getElementById("quickPayer").innerHTML = state.members.map((m) => `<option value="${m.id}">${m.avatar || ""} ${m.name}</option>`).join("");
  document.getElementById("quickParticipants").innerHTML = state.members.map((m) => `
    <label class="chip-check"><input type="checkbox" value="${m.id}" ${m.is_active !== false ? "checked" : ""} /><span>${m.avatar || ""} ${m.name}</span></label>
  `).join("");

  const memberMap = Object.fromEntries(state.members.map((m) => [m.id, m]));
  document.getElementById("expenseList").innerHTML = state.expenses.map((exp) => {
    const payer = memberMap[exp.payer_id]?.name || "Someone";
    const splitText = state.shares.filter((s) => s.expense_id === exp.id)
      .map((s) => `${memberMap[s.member_id]?.name || s.member_id}: ${formatMoney(s.share_cents, trip.currency)}`).join(", ");
    return `
      <div class="list-item">
        <div class="flex-between"><strong>${exp.title}</strong><strong>${formatMoney(exp.amount_cents, trip.currency)}</strong></div>
        <div class="muted">Paid by <strong>${payer}</strong> • ${exp.category} • ${String(exp.payment_mode || "online").toUpperCase()} ${exp.is_fixed_cost ? "• Fixed Cost" : ""} ${exp.receipt_ref ? `• Receipt: ${exp.receipt_ref}` : ""}</div>
        <div class="muted" style="margin-top:4px;">Split: ${splitText || "Equal"}</div>
      </div>
    `;
  }).join("") || `<p class="muted">No expenses logged yet.</p>`;
}

function renderSettlementAndAnalytics() {
  const trip = currentTrip();
  const memberMap = Object.fromEntries(state.members.map((m) => [m.id, m]));
  const { paidMap, consumedMap, netMap, transfers } = computeBalancesAndSettlement(state.members, state.expenses, state.shares);

  document.getElementById("balancesList").innerHTML = state.members.map((m) => {
    const net = netMap[m.id] || 0;
    const cls = net > 0 ? "pos" : net < 0 ? "neg" : "muted";
    const label = net > 0 ? `Gets back ${formatMoney(net, trip.currency)}` : net < 0 ? `Owes ${formatMoney(-net, trip.currency)}` : "Settled";
    return `<div class="list-item flex-between"><strong>${m.avatar || ""} ${m.name}</strong><span class="${cls}">${label}</span></div>`;
  }).join("") || `<p class="muted">No members yet.</p>`;

  const totalCents = state.expenses.reduce((acc, e) => acc + Number(e.amount_cents || 0), 0);
  const byCat = {};
  state.expenses.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + Number(e.amount_cents || 0); });

  document.getElementById("analyticsBox").innerHTML = `
    <div style="font-size:1.1rem; font-weight:700; margin-bottom:10px;">Total Trip Spend: ${formatMoney(totalCents, trip.currency)}</div>
    ${Object.entries(byCat).map(([cat, cents]) => {
      const pct = totalCents ? Math.round((cents / totalCents) * 100) : 0;
      return `<div class="bar-wrap"><div class="flex-between"><span>${cat}</span><span>${formatMoney(cents, trip.currency)} (${pct}%)</span></div><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div></div>`;
    }).join("") || `<p class="muted">No category data yet.</p>`}
    <div style="margin-top:12px;">${state.members.map((m) => `<div class="muted"><strong>${m.name}</strong>: Paid ${formatMoney(paidMap[m.id] || 0, trip.currency)} vs Consumed ${formatMoney(consumedMap[m.id] || 0, trip.currency)}</div>`).join("")}</div>
  `;

  document.getElementById("settlementList").innerHTML = transfers.length
    ? transfers.map((t) => `<div class="list-item flex-between"><div><strong>${memberMap[t.from]?.name || t.from}</strong> → <strong>${memberMap[t.to]?.name || t.to}</strong></div><span class="pos">${formatMoney(t.cents, trip.currency)}</span></div>`).join("")
    : `<p class="muted">All balances are settled.</p>`;
}

function renderAll() {
  renderTripHeader();
  renderAvatarsAndProfile();
  renderRoute();
  renderExpenseFormAndList();
  renderSettlementAndAnalytics();
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const target = btn.dataset.tab;
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("hidden", panel.id !== `tab-${target}`);
    });
  });
});

refreshAll();
