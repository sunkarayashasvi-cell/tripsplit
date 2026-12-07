const MODES = { car_cab: ["🚗", "Car / Cab"], bus: ["🚌", "Bus"], train: ["🚆", "Train"], flight: ["✈️", "Flight"], bike: ["🏍️", "Bike"], walking: ["🚶", "Walking"] };
const modeOpts = sel => Object.entries(MODES).map(([k, v]) => `<option value="${k}" ${k === sel ? "selected" : ""}>${v[0]} ${v[1]}</option>`).join("");

Views.route = () => {
  const n = S.stops.length;
  return `<div class="row between"><h2>Route</h2><button data-act="openStop" data-after="${n - 1}">+ Add stop</button></div>
  ${n ? S.stops.map((s, i) => `<div class="card"><div class="stop"><div class="badge">${i + 1}</div><div style="flex:1">
      <b>${esc(s.location_name)}</b> <span class="chip">${esc(s.stop_type)}</span>
      <div class="muted small">${s.arrival_at ? "Arrive " + fmtDT(s.arrival_at) : ""}${s.departure_at ? " · Leave " + fmtDT(s.departure_at) : ""}${s.stay_duration ? " · Stay " + esc(s.stay_duration) : ""}</div>
      ${s.notes ? `<div class="small">📝 ${esc(s.notes)}</div>` : ""}
      <div class="stop-tools"><button data-act="moveStop" data-id="${esc(s.id)}" data-dir="-1">↑</button><button data-act="moveStop" data-id="${esc(s.id)}" data-dir="1">↓</button><button data-act="openStop" data-id="${esc(s.id)}">✏️</button><button data-act="openStop" data-after="${i}">＋ after</button><button data-act="removeStop" data-id="${esc(s.id)}">✕</button></div>
    </div></div></div>
    ${i < n - 1 ? `<div class="conn">↓ <select data-change="setMode" data-id="${esc(s.id)}">${modeOpts(s.travel_mode_to_next)}</select></div>` : ""}`).join("") : '<div class="empty">No stops yet.</div>'}`;
};

async function commitStops(list) {
  list.forEach((s, i) => {
    s.stop_order = i + 1;
    s.stop_type = i === 0 ? "origin" : i === list.length - 1 ? "destination" : "stop";
    s.travel_mode_to_next = i === list.length - 1 ? null : s.travel_mode_to_next || "car_cab";
  });
  const old = Object.fromEntries(S.stops.map(s => [s.id, JSON.stringify(s)]));
  await Api.saveStops(list.filter(s => old[s.id] !== JSON.stringify(s))); // only changed rows are written
  await refresh();
}

Actions.setMode = el => run(async () => { await Api.updateStop(el.dataset.id, { travel_mode_to_next: el.value }); await refresh(); toast("Travel mode saved"); });

Actions.moveStop = el => run(async () => {
  const list = S.stops.map(s => ({ ...s })), i = list.findIndex(s => s.id === el.dataset.id), j = i + Number(el.dataset.dir);
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await commitStops(list);
});

Actions.removeStop = el => {
  if (S.stops.length <= 2) return toast("Keep at least an origin and destination", true);
  if (!confirm("Remove this stop?")) return;
  run(async () => { await Api.deleteStop(el.dataset.id); await commitStops(S.stops.filter(s => s.id !== el.dataset.id).map(s => ({ ...s }))); });
};

Actions.openStop = el => {
  const s = el.dataset.id ? S.stops.find(x => x.id === el.dataset.id) : {};
  openSheet(`<h3>${el.dataset.id ? "Edit stop" : "Add stop"}</h3>
    <label>Place</label><input id="s_loc" value="${esc(s.location_name || "")}">
    <label>Arrival (optional)</label><input id="s_arr" type="datetime-local" value="${s.arrival_at ? toInput(s.arrival_at) : ""}">
    <label>Departure (optional)</label><input id="s_dep" type="datetime-local" value="${s.departure_at ? toInput(s.departure_at) : ""}">
    <label>Stay duration</label><input id="s_stay" placeholder="e.g. 2 Nights" value="${esc(s.stay_duration || "")}">
    <label>Travel mode to next stop</label><select id="s_mode">${modeOpts(s.travel_mode_to_next || "car_cab")}</select>
    <label>Notes</label><textarea id="s_notes" rows="2">${esc(s.notes || "")}</textarea>
    <button data-act="saveStop" data-id="${esc(el.dataset.id || "")}" data-after="${esc(el.dataset.after ?? "")}">Save stop</button>`);
};

Actions.saveStop = el => run(async () => {
  const loc = $("#s_loc").value.trim(); if (!loc) throw new Error("Enter a place");
  const f = { location_name: loc, arrival_at: fromInput($("#s_arr").value), departure_at: fromInput($("#s_dep").value), stay_duration: $("#s_stay").value.trim() || null, notes: $("#s_notes").value.trim() || null, travel_mode_to_next: $("#s_mode").value };
  const list = S.stops.map(s => ({ ...s }));
  if (el.dataset.id) Object.assign(list.find(x => x.id === el.dataset.id), f);
  else list.splice(Number(el.dataset.after) + 1, 0, { id: Api.uid("stop"), trip_id: S.tripId, stop_order: 0, stop_type: "stop", ...f });
  closeSheet(); await commitStops(list); toast("Route updated");
});
