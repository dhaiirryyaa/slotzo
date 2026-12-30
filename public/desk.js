function ownerDesk(index, date) {
  const venue = listings[index],
    id = venue.id,
    key = ++generation;
  clearTimeout(refreshTimer);
  const clock = (h) => String(h).padStart(2, "0") + ":00";
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const first = hours.find((h) => future(date, clock(h)));
  const states = ["All", "Checkout", "Booked", "Open", "Blocked", "Cancelled"];
  const notifSupported =
    window.isSecureContext && typeof Notification !== "undefined";
  const alertKey = "slotzo:owner-alerts";
  const seenKey = "slotzo:seen-refs:" + id;
  let alertsOn =
    notifSupported &&
    Notification.permission === "granted" &&
    localStorage.getItem(alertKey) === "on";
  const readSeen = () => {
    try {
      return new Set(JSON.parse(localStorage.getItem(seenKey) || "[]"));
    } catch {
      return new Set();
    }
  };
  const writeSeen = (set) => {
    try {
      localStorage.setItem(seenKey, JSON.stringify([...set].slice(-200)));
    } catch {}
  };
  const shiftDay = (base, delta) => {
    const dt = new Date(Date.parse(base + "T12:00:00Z") + delta * 86400000);
    return dt.toISOString().slice(0, 10);
  };
  const shortRef = (ref) =>
    ref ? "#" + String(ref).slice(0, 8).toUpperCase() : "";
  const csvCell = (v) => {
    const s = String(v ?? "");
    return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
  };
  const baseTitle = document.title.replace(/^\(\d+\)\s*/, "");
  let rows = [],
    filter = "All",
    visible = [],
    view = "grid",
    revision = 0,
    busy = false,
    statusTimer,
    newBookingCount = 0,
    latestNew = null,
    initializedSeen = false;
  const isToday = date === day(),
    isTomorrow = date === day(1);
  const venueOptions =
    listings.length > 1
      ? '<select id="deskVenueSwitch" aria-label="Switch venue">' +
        listings
          .map(
            (v, i) =>
              '<option value="' +
              i +
              '" ' +
              (i === index ? "selected" : "") +
              ">" +
              safe([v.name, v.info?.court].filter(Boolean).join(" · ")) +
              "</option>",
          )
          .join("") +
        "</select>"
      : "";
  root.innerHTML = `<div class="desk">
 <div class="deskBar">
   <button class="chip" id="deskBack">← My listings</button>
   <div class="deskBarActions">
     ${venueOptions}
     <button class="chip" id="deskEdit">Edit venue &amp; prices</button>
   </div>
 </div>
 <section class="deskHero">
   <div class="deskHeroTop">
     <div>
       <small>ARENA DASHBOARD · IST</small>
       <h2>${safe([venue.name, venue.info?.court].filter(Boolean).join(" · "))}</h2>
       <span>${safe(venue.sport)} · ${venue.info?.packages?.length ? "From " : ""}₹${venue.price} / hour · ${safe(venue.hours)}</span>
     </div>
     <div class="deskAlertTools">
       ${
         notifSupported
           ? '<button class="chip deskAlertBtn" id="deskAlertToggle" aria-pressed="' +
             alertsOn +
             '">' +
             (alertsOn ? "Alerts on" : "Enable alerts") +
             "</button>"
           : ""
       }
     </div>
   </div>
   <div id="deskStats"></div>
 </section>
 <div id="deskAlertBanner" hidden></div>
 <div class="deskTabs">
   <button class="chip" data-view="grid" aria-pressed="true">Slot grid (Walk-ins)</button>
   <button class="chip" data-view="schedule" aria-pressed="false">Daily schedule</button>
   <button class="chip" id="deskBookings">All bookings</button>
   <button class="chip" id="deskStatsLink">Analytics</button>
 </div>
 <div class="deskDate">
   <div class="deskDateNav">
     <button class="chip iconBtn" id="deskPrev" aria-label="Previous day">‹</button>
     <button class="chip" id="deskToday" aria-pressed="${isToday}">Today</button>
     <button class="chip" id="deskTomorrow" aria-pressed="${isTomorrow}">Tomorrow</button>
     <button class="chip iconBtn" id="deskNext" aria-label="Next day">›</button>
   </div>
   <input aria-label="Calendar date" type="date" min="${day(-365)}" max="${day(365)}" value="${date}">
 </div>
 <aside role="status" id="deskStatus" hidden></aside>
 <div class="deskLayout">
   <section class="deskEditor">
     <h3>Manage hours</h3>
     ${
       first === undefined
         ? "<p class='deskMuted'>No future hours left on this date. Pick a later day.</p>"
         : `
     <label>Reason / action
       <select id="deskMode">
         <option value="Walk-in">Block · Walk-in / offline</option>
         <option value="Maintenance">Block · Maintenance</option>
         <option value="Private event">Block · Private event</option>
       </select>
     </label>
     <div class="deskPresets" id="deskPresets">
       <button type="button" class="chip" data-start="6" data-end="12">Morning</button>
       <button type="button" class="chip" data-start="12" data-end="17">Afternoon</button>
       <button type="button" class="chip" data-start="17" data-end="22">Evening</button>
       <button type="button" class="chip" data-start="0" data-end="24">Full day</button>
     </div>
     <div class="pair">
       <label>From<select id="deskStart"></select></label>
       <label>Until<select id="deskEnd"></select></label>
     </div>
     <button class="cta" id="deskApply">Block selected hours</button>
     <button class="chip deskDangerBtn" id="deskUnblockAll" hidden>Unblock all hours</button>
     <p class="deskMuted" id="deskHint"></p>`
     }
   </section>
   <section class="deskList">
     <div class="deskBar">
       <div>
         <h3 id="deskPanelTitle">Walk-in slot grid</h3>
         <small id="deskUpdated" class="deskMuted">Loading…</small>
       </div>
       <div class="deskBarActions">
         <button class="chip" id="deskRefresh" aria-label="Refresh schedule">↻ Refresh</button>
         <button class="chip" id="deskCSV" disabled>Export CSV</button>
       </div>
     </div>
     <div id="deskGridWrap">
       <p class="deskMuted">Tap an open slot to block it for a walk-in. Tap a blocked slot to release it. Confirmed bookings open details.</p>
       <div id="deskSlotGrid" class="slotGrid">${rally}</div>
     </div>
     <div id="deskListWrap" hidden>
       <div class="deskSearchWrap">
         <input type="search" aria-label="Search daily schedule" placeholder="Search time, reason, or ref #">
       </div>
       <div id="deskFilters"></div>
       <div id="deskRows">${rally}</div>
     </div>
   </section>
 </div>
</div>`;
  const el = (s) => root.querySelector(s);
  const notice = el("#deskStatus"),
    list = el("#deskRows"),
    slotGrid = el("#deskSlotGrid"),
    search = el("[type=search]"),
    updated = el("#deskUpdated"),
    alertBanner = el("#deskAlertBanner");
  const show = (d) => ownerDesk(index, d);
  function showStatus(text, isError = false) {
    clearTimeout(statusTimer);
    if (!text) {
      notice.hidden = true;
      notice.innerHTML = "";
      return;
    }
    notice.hidden = false;
    notice.className = isError ? "deskStatusErr" : "deskStatusOk";
    notice.innerHTML =
      "<span>" +
      safe(text) +
      '</span><button type="button" aria-label="Dismiss">✕</button>';
    notice.querySelector("button").onclick = () => showStatus("");
    statusTimer = setTimeout(() => showStatus(""), 5000);
  }
  function renderAlertBanner() {
    document.title =
      (newBookingCount ? "(" + newBookingCount + ") " : "") + baseTitle;
    if (!newBookingCount || !latestNew) {
      alertBanner.hidden = true;
      alertBanner.innerHTML = "";
      return;
    }
    alertBanner.hidden = false;
    alertBanner.className = "deskBookingAlert";
    alertBanner.innerHTML =
      "<div><strong>" +
      newBookingCount +
      " new booking" +
      (newBookingCount === 1 ? "" : "s") +
      "</strong><small>" +
      safe(date) +
      " · " +
      clock(latestNew.hour) +
      " IST" +
      (latestNew.amount ? " · ₹" + latestNew.amount.toLocaleString("en-IN") : "") +
      '</small></div><button type="button" class="cta" id="deskReviewAlert">Review</button>';
    alertBanner.querySelector("#deskReviewAlert").onclick = () => {
      const seen = readSeen();
      rows.forEach((r) => {
        if (r.state === "Booked" && r.reference) seen.add(r.reference);
      });
      writeSeen(seen);
      newBookingCount = 0;
      latestNew = null;
      filter = "Booked";
      setView("schedule");
      renderAlertBanner();
      draw();
    };
  }
  function setView(nextView) {
    view = nextView;
    root.querySelectorAll(".deskTabs button[data-view]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.view === view));
    });
    el("#deskGridWrap").hidden = view !== "grid";
    el("#deskListWrap").hidden = view !== "schedule";
    el("#deskPanelTitle").textContent =
      view === "grid" ? "Walk-in slot grid" : "Daily schedule";
  }
  root.querySelectorAll(".deskTabs button[data-view]").forEach((b) => {
    b.onclick = () => setView(b.dataset.view);
  });
  function openDetails(r) {
    const payLabel =
      r.state === "Booked"
        ? r.paid
          ? "Paid online (verified)"
          : "Offline / unpaid"
        : "—";
    const waText = [
      venue.name + " · Booking details",
      "Date: " + date + " at " + clock(r.hour) + " IST",
      r.reference ? "Ref: " + shortRef(r.reference) : "",
      r.amount ? "Amount: ₹" + r.amount.toLocaleString("en-IN") : "",
      r.state === "Booked"
        ? r.paid
          ? "Payment: Verified online"
          : "Payment: Pending / pay at venue"
        : "",
      "Please arrive 15 minutes early.",
    ]
      .filter(Boolean)
      .join("\n");
    const waHref =
      "https://wa.me/?text=" + encodeURIComponent(waText);
    popup(
      "<h2>Slot details</h2>" +
        '<div class="deskDetailGrid">' +
        "<div><small>Date</small><strong>" +
        safe(date) +
        "</strong></div>" +
        "<div><small>Time (IST)</small><strong>" +
        clock(r.hour) +
        " – " +
        clock(r.hour + 1) +
        "</strong></div>" +
        "<div><small>Status</small><strong>" +
        safe(r.state) +
        "</strong></div>" +
        "<div><small>Amount</small><strong>" +
        (r.amount ? "₹" + r.amount.toLocaleString("en-IN") : "—") +
        "</strong></div>" +
        "<div><small>Payment</small><strong>" +
        safe(payLabel) +
        "</strong></div>" +
        (r.reason
          ? "<div><small>Note / Package</small><strong>" +
            safe(r.reason) +
            "</strong></div>"
          : "") +
        "</div>" +
        (r.reference
          ? '<div class="deskRefBox"><small>Booking reference</small><code>' +
            safe(r.reference) +
            '</code><button type="button" class="chip" id="copyRefBtn">Copy ID</button></div>'
          : "") +
        (r.state === "Booked"
          ? '<div class="deskModalActions"><a class="chip active" href="' +
            safe(waHref) +
            '" target="_blank" rel="noopener noreferrer">Share WhatsApp confirmation ↗</a></div>'
          : ""),
    );
    const copyBtn = document.querySelector("#copyRefBtn");
    if (copyBtn) {
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(r.reference);
          copyBtn.textContent = "Copied!";
        } catch {
          copyBtn.textContent = "Copy failed";
        }
      };
    }
  }
  const venueSwitch = el("#deskVenueSwitch");
  if (venueSwitch) {
    venueSwitch.onchange = (e) => ownerDesk(Number(e.target.value), date);
  }
  const alertToggle = el("#deskAlertToggle");
  if (alertToggle) {
    alertToggle.onclick = async () => {
      try {
        const nextOn =
          !alertsOn && (await Notification.requestPermission()) === "granted";
        alertsOn = nextOn;
        localStorage.setItem(alertKey, alertsOn ? "on" : "off");
        alertToggle.setAttribute("aria-pressed", String(alertsOn));
        alertToggle.textContent = alertsOn ? "Alerts on" : "Enable alerts";
        showStatus(
          alertsOn
            ? "Browser alerts enabled for new bookings."
            : "Browser alerts disabled.",
        );
      } catch {
        showStatus("Browser alerts are unavailable on this device.", true);
      }
    };
  }
  el("#deskPrev").onclick = () => show(shiftDay(date, -1));
  el("#deskNext").onclick = () => show(shiftDay(date, 1));
  el("#deskToday").onclick = () => show(day());
  el("#deskTomorrow").onclick = () => show(day(1));
  el("[type=date]").onchange = (e) => {
    if (e.target.validity.valid && e.target.value) show(e.target.value);
  };
  el("#deskBack").onclick = () => {
    document.title = baseTitle;
    mobileTab(3);
  };
  el("#deskEdit").onclick = () => {
    ++generation;
    clearTimeout(refreshTimer);
    document.title = baseTitle;
    editVenue(index);
  };
  el("#deskBookings").onclick = () => {
    document.title = baseTitle;
    mobileTab(2);
  };
  el("#deskStatsLink").onclick = () => {
    document.title = baseTitle;
    mobileTab(9);
  };
  el("#deskRefresh").onclick = () => {
    updated.textContent = "Refreshing…";
    refresh();
  };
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
        : "Offline / unpaid"
      : "",
  ];
  function draw() {
    const booked = rows.filter((r) => r.state === "Booked");
    const openCount = rows.filter(
      (r) => r.state === "Open" && future(date, clock(r.hour)),
    ).length;
    const blockedFuture = rows.filter(
      (r) => r.state === "Blocked" && future(date, clock(r.hour)),
    );
    const blockedCount = rows.filter((r) => r.state === "Blocked").length;
    const paidTotal = booked
      .filter((r) => r.paid)
      .reduce((n, r) => n + (r.amount || 0), 0);
    const totalValue = booked.reduce((n, r) => n + (r.amount || 0), 0);
    el("#deskStats").innerHTML = [
      ["Bookings", booked.length],
      ["Open hours", openCount],
      ["Blocked", blockedCount],
      ["Booked value", "₹" + totalValue.toLocaleString("en-IN")],
      ["Paid online", "₹" + paidTotal.toLocaleString("en-IN")],
    ]
      .map(([label, n]) => "<div><strong>" + n + "</strong>" + label + "</div>")
      .join("");
    const unblockAll = el("#deskUnblockAll");
    if (unblockAll) {
      unblockAll.hidden = !blockedFuture.length;
      unblockAll.textContent =
        "Unblock all (" +
        blockedFuture.length +
        " hr" +
        (blockedFuture.length === 1 ? "" : "s") +
        ")";
    }
    slotGrid.innerHTML =
      rows
        .map((r, i) => {
          const isFuture = future(date, clock(r.hour));
          const sub =
            r.state === "Booked"
              ? (r.paid ? "Paid" : "Booked") +
                (r.amount ? " · ₹" + r.amount : "")
              : r.state === "Blocked"
                ? (r.reason || "Blocked") + (isFuture ? " · tap" : "")
                : r.state === "Open"
                  ? isFuture
                    ? "Open · tap"
                    : "Passed"
                  : r.state;
          const disabled =
            !isFuture && r.state !== "Booked" && !r.reference ? "disabled" : "";
          return (
            '<button type="button" class="slotTile" data-state="' +
            r.state +
            '" data-row="' +
            i +
            '" ' +
            disabled +
            "><b>" +
            clock(r.hour) +
            "</b><small>" +
            safe(sub) +
            "</small></button>"
          );
        })
        .join("") || '<p class="deskEmpty">No slots scheduled for this date.</p>';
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
    const term = search.value.trim().toLowerCase();
    visible = rows.filter(
      (r) =>
        (filter === "All" || r.state === filter) &&
        fields(r).join(" ").toLowerCase().includes(term),
    );
    el("#deskCSV").disabled = !visible.length;
    list.innerHTML =
      visible
        .map((r, i) => {
          const act = (a, t, cls = "chip") =>
            '<button class="' +
            cls +
            '" data-action="' +
            a +
            '" data-index="' +
            i +
            '">' +
            t +
            "</button>";
          const isFuture = future(date, clock(r.hour));
          const actionBtns = [
            r.reference ? act("details", "Details") : "",
            isFuture && r.state === "Open" ? act("block", "Block") : "",
            isFuture && r.state === "Blocked" ? act("release", "Unblock") : "",
          ]
            .filter(Boolean)
            .join("");
          const payBadge =
            r.state === "Booked"
              ? r.paid
                ? '<span class="payTag paid">Paid online</span>'
                : '<span class="payTag unpaid">Offline / unpaid</span>'
              : "";
          return (
            "<article><b>" +
            clock(r.hour) +
            '</b><div class="deskRowInfo"><div class="deskRowTop"><strong data-state="' +
            r.state +
            '">' +
            r.state +
            "</strong>" +
            (r.amount
              ? '<span class="deskAmt">₹' +
                r.amount.toLocaleString("en-IN") +
                "</span>"
              : "") +
            payBadge +
            "</div>" +
            (r.reason || r.reference
              ? '<small class="deskRowSub">' +
                [
                  r.reason ? safe(r.reason) : "",
                  r.reference ? "Ref " + safe(shortRef(r.reference)) : "",
                ]
                  .filter(Boolean)
                  .join(" · ") +
                "</small>"
              : "") +
            '</div><div class="deskRowBtns">' +
            actionBtns +
            "</div></article>"
          );
        })
        .join("") ||
      '<p class="deskEmpty">' +
        (rows.length
          ? "No matching entries for this filter."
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
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "slotzo-" + date + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  function detectNewBookings(nextRows) {
    const bookedRefs = nextRows.filter(
      (r) => r.state === "Booked" && r.reference,
    );
    const seen = readSeen();
    if (!initializedSeen) {
      bookedRefs.forEach((r) => seen.add(r.reference));
      writeSeen(seen);
      initializedSeen = true;
      return;
    }
    const fresh = bookedRefs.filter((r) => !seen.has(r.reference));
    if (!fresh.length) return;
    newBookingCount += fresh.length;
    latestNew = fresh[0];
    renderAlertBanner();
    if (alertsOn) {
      try {
        const n = new Notification("New SlotZo booking", {
          body:
            venue.name +
            " · " +
            date +
            " at " +
            clock(latestNew.hour) +
            " IST",
          tag: latestNew.reference,
        });
        n.onclick = () => {
          window.focus();
          n.close();
        };
      } catch {}
    }
  }
  async function refresh() {
    clearTimeout(refreshTimer);
    const rev = ++revision;
    try {
      const next = await mobileApi(
        "?view=calendar&mode=desk&venue=" + id + "&day=" + date,
      );
      if (key !== generation || rev !== revision) return;
      detectNewBookings(next);
      rows = next;
      draw();
      updated.textContent =
        "Updated " +
        new Date().toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
        });
    } catch {
      if (key === generation) {
        updated.textContent = "Sync paused";
        showStatus("Unable to refresh schedule. Retrying…", true);
      }
    }
    if (key === generation && rev === revision)
      refreshTimer = setTimeout(refresh, 15000);
  }
  async function change(payload, confirmMsg) {
    if (busy) return;
    if (confirmMsg && !confirm(confirmMsg)) return;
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
      showStatus(
        result.opened
          ? result.opened + " hour(s) updated. Bookings preserved."
          : "Schedule updated.",
      );
      if (payload.endHour - payload.hour > 1) {
        filter = "All";
        search.value = "";
      }
    } catch (err) {
      showStatus(err.message, true);
    } finally {
      busy = false;
      if (key === generation) refresh();
    }
  }
  slotGrid.onclick = (e) => {
    const tile = e.target.closest("button[data-row]");
    if (!tile) return;
    const r = rows[Number(tile.dataset.row)];
    if (!r) return;
    if (r.state === "Booked" || (r.reference && r.state !== "Open")) {
      return openDetails(r);
    }
    if (!future(date, clock(r.hour))) return;
    const modeEl = el("#deskMode");
    const reason = (modeEl && modeEl.value) || "Walk-in";
    if (r.state === "Open") {
      change({ action: "block", hour: r.hour, endHour: r.hour + 1, reason });
    } else if (r.state === "Blocked") {
      change({ action: "release", hour: r.hour, endHour: r.hour + 1, reason });
    }
  };
  list.onclick = (e) => {
    const btnEl = e.target.closest("button[data-action]");
    if (!btnEl) return;
    const { index: idx, action } = btnEl.dataset;
    const r = visible[idx];
    if (!r) return;
    if (action === "details") return openDetails(r);
    const modeEl = el("#deskMode");
    const reason = (modeEl && modeEl.value) || "Walk-in";
    change({
      action,
      hour: r.hour,
      endHour: r.hour + 1,
      reason,
    });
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
    el("#deskHint").textContent =
      "Tap any slot in the grid or block a range above. Confirmed bookings are never overwritten.";
    start.onchange = () => {
      end.innerHTML = options([...hours, 24].filter((h) => h > +start.value));
    };
    start.onchange();

    const presets = el("#deskPresets");
    if (presets) {
      presets.onclick = (e) => {
        const b = e.target.closest("button[data-start]");
        if (!b) return;
        const s = Math.max(first, +b.dataset.start);
        const en = Math.max(s + 1, +b.dataset.end);
        if (s > 23) return;
        start.value = String(s);
        start.onchange();
        end.value = String(Math.min(24, en));
      };
    }

    const unblockAll = el("#deskUnblockAll");
    if (unblockAll) {
      unblockAll.onclick = async () => {
        const blocked = rows.filter(
          (r) => r.state === "Blocked" && future(date, clock(r.hour)),
        );
        if (!blocked.length) return;
        if (
          !confirm(
            "Remove all " +
              blocked.length +
              " block(s) on " +
              date +
              "? Confirmed bookings stay safe.",
          )
        )
          return;
        busy = true;
        try {
          for (const r of blocked) {
            await mobileApi("?view=calendar", {
              venue: id,
              day: date,
              action: "release",
              hour: r.hour,
              endHour: r.hour + 1,
            });
          }
          analyticsData.clear();
          hub.invalidate();
          showStatus("Removed " + blocked.length + " block(s).");
        } catch (err) {
          showStatus(err.message, true);
        } finally {
          busy = false;
          if (key === generation) refresh();
        }
      };
    }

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
      const count = +end.value - +start.value;
      change(
        {
          action: "block",
          reason: mode.value,
          hour: +start.value,
          endHour: +end.value,
        },
        count > 1
          ? "Block " +
              count +
              " hours (" +
              clock(+start.value) +
              " – " +
              clock(+end.value) +
              " IST) as " +
              mode.value +
              "?"
          : "",
      );
    };
  }
  refresh();
}
