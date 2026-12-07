const Api = (() => {
  const db = window.supabase.createClient(
    "https://xqrwmjwnsujsybllepkt.supabase.co",
    "sb_publishable_en7SqHRt6pARiAMwriDr5Q_7lQ2bRxA"
  );
  const uid = p => p + "_" + Math.random().toString(36).slice(2, 9);
  const ok = async q => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };

  return {
    uid,
    trips: () => ok(db.from("trips").select("*").order("created_at")),
    async load(id) {
      const [trip, members, stops, expenses] = await Promise.all([
        ok(db.from("trips").select("*").eq("id", id).single()),
        ok(db.from("trip_members").select("*").eq("trip_id", id).order("joined_at")),
        ok(db.from("route_stops").select("*").eq("trip_id", id).order("stop_order")),
        ok(db.from("expenses").select("*").eq("trip_id", id).order("expense_date", { ascending: false })),
      ]);
      const ids = expenses.map(e => e.id);
      const shares = ids.length ? await ok(db.from("expense_shares").select("*").in("expense_id", ids)) : [];
      return { trip, members, stops, expenses, shares };
    },
    async createTrip(trip, admin, stops) {
      await ok(db.from("trips").insert(trip));
      await ok(db.from("trip_members").insert(admin));
      await ok(db.from("route_stops").insert(stops));
    },
    tripByCode: code => ok(db.from("trips").select("*").eq("join_code", code).limit(1).maybeSingle()),
    addMember: m => ok(db.from("trip_members").insert(m)),
    updateMember: (id, p) => ok(db.from("trip_members").update(p).eq("id", id)),
    updateTrip: (id, p) => ok(db.from("trips").update(p).eq("id", id)),
    updateStop: (id, p) => ok(db.from("route_stops").update(p).eq("id", id)),
    saveStops: rows => (rows.length ? ok(db.from("route_stops").upsert(rows)) : null),
    deleteStop: id => ok(db.from("route_stops").delete().eq("id", id)),
    async addExpense(exp, shares) {
      await ok(db.from("expenses").insert(exp));
      try { await ok(db.from("expense_shares").insert(shares)); }
      catch (e) { await db.from("expenses").delete().eq("id", exp.id); throw e; }
    },
    deleteExpense: id => ok(db.from("expenses").delete().eq("id", id)),
  };
})();
