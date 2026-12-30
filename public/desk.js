function ownerDesk(index, date) {
  const venue = listings[index],
    id = venue.id,
    key = ++generation;
  clearTimeout(refreshTimer);
  const clock = (h) => String(h).padStart(2, "0") + ":00";
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const first = hours.find((h) => future(date, clock(h)));
  const states = ["All", "Pending", "Booked", "Open", "Blocked", "Cancelled"];
  let rows = [],
    filter = "All",
    visible = [],
    revision = 0,
    busy = false;
  root.innerHTML = `<div class="desk">
 <div class="deskBar"><button class="chip" id="deskBack">← My listings</button><button class="chip" id="deskEdit">Edit pricing & photos</button></div>
 <section class="deskHero"><small>VENUE CALENDAR · IST</small><h2>${safe([venue.name,venue.info?.court].filter(Boolean).join(" · "))}</h2>
 <span>${safe(venue.sport)} · ${venue.info?.packages?.length?"From ":""}₹${venue.price} / hour · ${safe(venue.hours)}</span>
 <div id="deskStats"></div></section>
 <div class="deskDate"><button class="chip" id="deskToday">Today</button><button class="chip" id="deskTomorrow">Tomorrow</button><input aria-label="Calendar date" type="date" min="${day(-365)}" max="${day(365)}" value="${date}"></div>
 <div class="deskLayout"><section class="deskEditor"><h3>Manage hours</h3>
 ${
   first === undefined
     ? "<p>No future hours left on this date. Choose a later day.</p>"
     : `
 <label>Action<select id="deskMode"><option value="range">Open for reservations</option><option value="Walk-in">Block · booked offline</option><option>Maintenance</option><option>Private event</option></select></label>
 <div class="pair"><label>From<select id="deskStart"></select></label><label>Until<select id="deskEnd"></select></label></div>
 <button class="cta" id="deskApply">Open slots</button><p id="deskHint"></p>`
 }
 <div class="deskBar"><button class="chip" id="deskBookings">All bookings</button><button class="chip" id="deskStatsLink">Analytics</button></div>
 </section><section class="deskList"><div class="deskBar"><h3>Daily schedule</h3><button class="chip" id="deskCSV" disabled>Export CSV</button></div>
 <input type="search" aria-label="Search daily schedule" placeholder="Search by time, reason or booking ID">
 <div id="deskFilters"></div><div id="deskRows">${rally}</div></section></div>
 <aside role="status" id="deskStatus"></aside></div>`;
  const el = (s) => root.querySelector(s);
  const notice = el("#deskStatus"),
    list = el("#deskRows"),
    search = el("[type=search]");
  const show = (d) => ownerDesk(index, d);
  el("#deskToday").onclick = () => show(day());
  el("#deskTomorrow").onclick = () => show(day(1));
  el("[type=date]").onchange = (e) => {
    if (e.target.validity.valid && e.target.value) show(e.target.value);
  };
  el("#deskBack").onclick = () => mobileTab(3);
  el("#deskEdit").onclick = () => {
    ++generation;
    clearTimeout(refreshTimer);
    editVenue(index);
  };
  el("#deskBookings").onclick = () => mobileTab(2);
  el("#deskStatsLink").onclick = () => mobileTab(9);
  const fields = (r) => [
    date,
    clock(r.hour),
    r.state,
    r.reason || "",
    r.reference || "",
    r.amount ?? "",
    r.state === "Booked"
      ? r.paid
        ? "Paid online"
        : "No verified online payment"
      : "",
  ];
  function draw() {
    const booked = rows.filter((r) => r.state === "Booked");
    el("#deskStats").innerHTML = [
      ["Bookings", booked.length],
      [
        "Open hours",
        rows.filter((r) => r.state === "Open" && future(date, clock(r.hour)))
          .length,
      ],
      [
        "Booked value",
        "₹" + booked.reduce((n, r) => n + r.amount, 0).toLocaleString("en-IN"),
      ],
    ]
      .map(([label, n]) => "<div><strong>" + n + "</strong>" + label + "</div>")
      .join("");
    el("#deskFilters").innerHTML = states
      .map(
        (s) =>
          '<button class="chip" aria-pressed="' +
          (filter === s) +
          '">' +
          s +
          " · " +
          rows.filter((r) => s === "All" || r.state === s).length +
          "</button>",
      )
      .join("");
    visible = rows.filter(
      (r) =>
        (filter === "All" || r.state === filter) &&
        fields(r)
          .join(" ")
          .toLowerCase()
          .includes(search.value.trim().toLowerCase()),
    );
    el("#deskCSV").disabled = !visible.length;
    list.innerHTML =
      visible
        .map((r, i) => {
          const act = (a, t) =>
            '<button class="chip" data-action="' +
            a +
            '" data-index="' +
            i +
            '">' +
            t +
            "</button>";
          const controls = !future(date, clock(r.hour))
            ? ""
            : r.state === "Open"
              ? act("close", "Close")
              : r.state === "Blocked"
                ? act("release", "Reopen")
                : r.state === "Pending"
                  ? act("approve", "Approve") + act("decline", "Decline")
                  : "";
          return (
            "<article><b>" +
            clock(r.hour) +
            '</b><div><strong data-state="' +
            r.state +
            '">' +
            r.state +
            "</strong> " +
            safe(r.reason || "") +
            (r.amount ? " · ₹" + r.amount : "") +
            (r.reference ? "<small>" + safe(r.reference) + "</small>" : "") +
            "</div>" +
            controls +
            "</article>"
          );
        })
        .join("") ||
      "<p>" +
        (rows.length
          ? "No matching entries."
          : "No slots scheduled for this date.") +
        "</p>";
  }
  search.oninput = draw;
  el("#deskFilters").onclick = (e) => {
    if (e.target.matches("button")) {
      filter = e.target.textContent.split(" · ")[0];
      draw();
    }
  };
  el("#deskCSV").onclick = () => {
    const csv = [
      [
        "Date",
        "Time IST",
        "Status",
        "Reason",
        "Reference",
        "Amount INR",
        "Payment",
      ],
      ...visible.map(fields),
    ]
      .map((row) => row.join(","))
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "slotzo-" + date + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  async function refresh() {
    clearTimeout(refreshTimer);
    const rev = ++revision;
    try {
      const next = await mobileApi(
        "?view=calendar&mode=desk&venue=" + id + "&day=" + date,
      );
      if (key !== generation || rev !== revision) return;
      rows = next;
      draw();
    } catch {
      if (key === generation)
        notice.textContent = "Unable to refresh the schedule. Retrying…";
    }
    if (key === generation && rev === revision)
      refreshTimer = setTimeout(refresh, 15000);
  }
  async function change(payload, message) {
    if (busy || !confirm(message)) return;
    busy = true;
    try {
      const result = await mobileApi("?view=calendar", {
        venue: id,
        day: date,
        ...payload,
      });
      analyticsData.clear();
      hub.invalidate();
      if (key !== generation) return;
      notice.textContent = result.opened
        ? result.opened + " hour(s) updated. Existing bookings were preserved."
        : "Schedule updated.";
      filter = "All";
      search.value = "";
    } catch (err) {
      notice.textContent = err.message;
    } finally {
      busy = false;
      if (key === generation) refresh();
    }
  }
  list.onclick = (e) => {
    const { index, action } = e.target.dataset;
    if (!action) return;
    const r = visible[index];
    change(
      { action, hour: r.hour, requestId: r.reference },
      {
        release: "Open this hour for instant reservations",
        close:
          "Remove instant availability (players may still request this time)",
        approve: "Approve booking",
        decline: "Decline request",
      }[action] +
        " · " +
        date +
        " " +
        clock(r.hour) +
        " IST?",
    );
  };
  if (first !== undefined) {
    const start = el("#deskStart"),
      end = el("#deskEnd"),
      mode = el("#deskMode");
    const options = (values) =>
      values
        .map((h) => '<option value="' + h + '">' + clock(h) + "</option>")
        .join("");
    start.innerHTML = options(hours.slice(first));
    const update = () => {
      const opening = mode.value === "range";
      el("#deskApply").textContent = opening ? "Open slots" : "Block hours";
      el("#deskHint").textContent = opening
        ? "Only unscheduled hours will open."
        : "Blocks new reservations and declines pending requests for these hours. Confirmed bookings stay intact.";
    };
    start.onchange = () => {
      end.innerHTML = options([...hours, 24].filter((h) => h > +start.value));
    };
    start.onchange();
    mode.onchange = update;
    update();
    import("/hours.js?v=" + currentBuild).then(({ requestHours }) => {
      const h = requestHours(venue.hours, date).find((h) => h >= first);
      if (
        h !== undefined &&
        start.value === String(first) &&
        +end.value === first + 1
      ) {
        start.value = h;
        start.onchange();
      }
    });
    el("#deskApply").onclick = () => {
      if (!future(date, clock(+start.value))) {
        show(date);
        return;
      }
      change(
        {
          action: mode.value === "range" ? "range" : "block",
          reason: mode.value,
          hour: +start.value,
          endHour: +end.value,
        },
        el("#deskApply").textContent +
          " · " +
          date +
          " " +
          clock(+start.value) +
          " – " +
          clock(+end.value) +
          " IST? " +
          el("#deskHint").textContent,
      );
    };
  }
  refresh();
}
