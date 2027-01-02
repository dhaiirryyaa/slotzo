function renderAdmin(venues, offers, operations) {
  const tabs = ["Overview", "Users", "Listings", "Offers", "Operations"];
  const money = (value) =>
    "₹" +
    (value / 100).toLocaleString("en-IN", {
      minimumFractionDigits: value % 100 ? 2 : 0,
    });
  const number = (n) => Number(n || 0).toLocaleString("en-IN");
  const roleLabel = (r) =>
    ({ player: "Player", partner: "Partner", staff: "Staff", admin: "Admin" })[
      r
    ] || r;
  popup(`<div class="szAdmin">
   <header><button class="admClose" aria-label="Close dashboard" onclick="dlg.close()">✕</button><small>SLOTZO / ADMIN</small><h2>Platform overview</h2></header>
   <div class="adminTabs">${tabs.map((name, i) => `<button data-tab="${i}" aria-pressed="${i === 0}">${name}</button>`).join("")}</div>
   <section>
     <div class="adminBar"><label>Play dates · IST <select id="admPeriod"><option value="all">All dates</option><option value="today">Today</option><option value="week">Last 7 days</option><option value="month">Last 30 days</option></select></label>
       <button id="admRefresh" class="chip">↻ Refresh</button></div>
     <div id="admSummary" aria-live="polite"></div>
     <div id="admBreakdown" hidden>
       <div class="adminBar"><h3>Venue performance</h3><button class="chip" id="admExport">Export CSV ↓</button></div>
       <div class="adminFilters"><input type="search" aria-label="Search venues" placeholder="Search venue, area or sport"><select aria-label="Sort venues"><option value="earned">Top commission</option><option value="revenue">Top revenue</option><option value="bookings">Most bookings</option><option value="name">Name A–Z</option></select></div>
       <div id="admRows"></div>
       <p class="admNote">Bookings include unpaid reservations. Revenue includes verified paid bookings only. Commission is the booking price less the venue share for transfers recorded as processed, before fees and taxes. Pending transfers and payments without a split are excluded.</p>
     </div>
   </section>
   <section hidden>
     <div class="adminBar">
       <h3>Users &amp; roles</h3>
       <div class="admUserActions">
         <button id="admUsersRefresh" class="chip">↻ Refresh</button>
         <button id="admUsersExport" class="chip" disabled>Export CSV ↓</button>
       </div>
     </div>
     <div id="admUserStatus" class="admUserStatus" hidden role="status"></div>
     <div id="admUserCards" aria-live="polite"></div>
     <div class="admUsersBox">
       <div class="adminFilters">
         <input id="admUserSearch" type="search" aria-label="Search users" placeholder="Search by name, email, phone or User ID">
         <select id="admRoleFilter" aria-label="Filter by role">
           <option value="all">All roles</option>
           <option value="player">Players</option>
           <option value="partner">Partners</option>
           <option value="staff">Staff</option>
           <option value="admin">Admins</option>
         </select>
       </div>
       <div id="admUserRows"></div>
     </div>
   </section>
   ${[venues, offers, operations].map((html) => '<section class="admTools" hidden>' + html + "</section>").join("")}
 </div>`);
  const panel = dlg.querySelector(".szAdmin");
  const find = (s) => panel.querySelector(s);
  const period = find("#admPeriod"),
    summary = find("#admSummary"),
    breakdown = find("#admBreakdown");
  const search = find("section:first-of-type [type=search]"),
    sort = find("section:first-of-type .adminFilters select");
  const userCards = find("#admUserCards"),
    userRows = find("#admUserRows"),
    userSearch = find("#admUserSearch"),
    roleFilter = find("#admRoleFilter"),
    userStatus = find("#admUserStatus");
  let data,
    visible = [],
    version = 0,
    userData = null,
    visibleUsers = [],
    usersLoaded = false,
    usersVersion = 0,
    statusTimer;

  function showTab(idx) {
    panel
      .querySelectorAll("[data-tab]")
      .forEach((b) => b.setAttribute("aria-pressed", Number(b.dataset.tab) === idx));
    panel
      .querySelectorAll(":scope > section")
      .forEach((section, i) => (section.hidden = i !== idx));
    if (idx === 1 && !usersLoaded) refreshUsers();
  }
  panel
    .querySelectorAll("[data-tab]")
    .forEach((button) => (button.onclick = () => showTab(Number(button.dataset.tab))));

  function showUserStatus(msg, isErr = false) {
    clearTimeout(statusTimer);
    if (!msg) {
      userStatus.hidden = true;
      userStatus.textContent = "";
      return;
    }
    userStatus.hidden = false;
    userStatus.className = "admUserStatus " + (isErr ? "err" : "ok");
    userStatus.textContent = msg;
    statusTimer = setTimeout(() => showUserStatus(""), 4000);
  }

  function draw() {
    const term = search.value.trim().toLowerCase();
    visible = data.rows
      .filter((v) => [v.name, v.area, v.sport].join(" ").toLowerCase().includes(term))
      .sort(
        (a, b) =>
          (sort.value === "name" ? 0 : b[sort.value] - a[sort.value]) ||
          a.name.localeCompare(b.name),
      );
    const peak = Math.max(1, ...visible.map((v) => v.revenue));
    find("#admRows").innerHTML = visible.length
      ? `<div class="admLine admHead"><span>Venue</span><span>Bookings</span><span>Revenue</span><span>Pending</span><span>Commission</span></div>` +
        visible
          .map(
            (v) => `<div class="admLine">
       <div><strong>${safe(v.name)}</strong><small>${safe(v.area)} · ${safe(v.sport)}${v.courts > 1 ? " · " + v.courts + " courts" : ""}${v.published ? "" : " · Unpublished"}</small>
       ${v.unallocated ? "<small>" + v.unallocated + " paid without a split</small>" : ""}${v.flagged ? "<small>" + v.flagged + " transfers to review</small>" : ""}</div>
       <span data-label="Bookings">${number(v.bookings)}<small>${v.paid} paid</small></span>
       <span data-label="Revenue">${money(v.revenue)}<meter min="0" max="${peak}" value="${v.revenue}" aria-label="Relative revenue"></meter></span>
       <span data-label="Pending">${money(v.pending)}</span>
       <span data-label="Commission"><b>${money(v.earned)}</b></span></div>`,
          )
          .join("")
      : "<p>No matching venues.</p>";
    find("#admExport").disabled = !visible.length;
  }

  function drawUsers() {
    if (!userData) return;
    const c = userData.counts;
    const rf = roleFilter.value;
    userCards.innerHTML =
      '<div class="admCards">' +
      [
        ["Total users", c.total, "All accounts", "users-round", "all"],
        ["Players", c.player, "Standard users", "user-round", "player"],
        ["Partners", c.partner, "Venue owners", "store", "partner"],
        ["Staff & Admins", c.staff + c.admin, c.admin + " admin · " + c.staff + " staff", "shield", "admin"],
      ]
        .map(
          ([label, n, cap, sym, filterKey]) =>
            `<article class="admFilterCard" data-role-card="${filterKey}" aria-pressed="${rf === filterKey}">${icon(sym)}<span>${label}</span><strong>${number(n)}</strong><small>${cap}</small></article>`,
        )
        .join("") +
      "</div>";
    userCards.querySelectorAll("[data-role-card]").forEach((card) => {
      card.onclick = () => {
        roleFilter.value = card.dataset.roleCard;
        drawUsers();
      };
    });

    const term = userSearch.value.trim().toLowerCase();
    visibleUsers = userData.users.filter((u) => {
      if (rf !== "all" && u.role !== rf) return false;
      return [u.name, u.email, u.phone, u.user_id, u.area, u.role]
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
    find("#admUsersExport").disabled = !visibleUsers.length;
    userRows.innerHTML = visibleUsers.length
      ? `<div class="admLine admUserLine admHead"><span>User</span><span>Activity</span><span>Role</span><span>Manage</span></div>` +
        visibleUsers
          .map(
            (u) => `<div class="admLine admUserLine" data-uid="${u.id}">
              <div>
                <strong>${safe(u.name)} <span class="admProv">${safe(u.provider)}</span></strong>
                <small>${safe(u.user_id)}${u.email ? " · " + safe(u.email) : ""}${u.phone ? " · " + safe(u.phone) : ""}${u.area ? " · " + safe(u.area) : ""}</small>
              </div>
              <span data-label="Activity">${u.venues} venue${u.venues === 1 ? "" : "s"}<small>${u.bookings} booking${u.bookings === 1 ? "" : "s"}</small></span>
              <span data-label="Role"><span class="admRoleBadge role-${safe(u.role)}">${safe(roleLabel(u.role))}</span></span>
              <div class="admRoleCtrl">
                ${
                  u.primaryAdmin
                    ? '<span class="admPrimaryLock">Primary admin</span>'
                    : `<select aria-label="Role for ${safe(u.name)}" data-role-select="${u.id}">
                        ${["player", "partner", "staff", "admin"].map((r) => `<option value="${r}" ${u.role === r ? "selected" : ""}>${roleLabel(r)}</option>`).join("")}
                      </select>
                      <button type="button" class="chip active" data-save-role="${u.id}">Save</button>`
                }
              </div>
            </div>`,
          )
          .join("")
      : "<p>No matching users.</p>";

    userRows.querySelectorAll("[data-save-role]").forEach((btnEl) => {
      btnEl.onclick = async () => {
        const target = btnEl.dataset.saveRole;
        const sel = userRows.querySelector(`[data-role-select="${target}"]`);
        const nextRole = sel.value;
        btnEl.disabled = true;
        btnEl.textContent = "Saving…";
        try {
          await mobileApi("?view=adminUsers", { target, role: nextRole });
          showUserStatus("Role updated to " + roleLabel(nextRole) + ".");
          await refreshUsers();
        } catch (err) {
          showUserStatus(err.message || "Could not update role.", true);
          btnEl.disabled = false;
          btnEl.textContent = "Save";
        }
      };
    });
    paint();
  }

  async function refreshUsers() {
    const current = ++usersVersion;
    userRows.textContent = "Loading users…";
    try {
      const result = await mobileApi("?view=adminUsers");
      if (current !== usersVersion || !panel.isConnected) return;
      userData = result;
      usersLoaded = true;
      drawUsers();
    } catch (err) {
      if (current === usersVersion) {
        userRows.textContent = err.message || "Could not load users.";
      }
    }
  }

  async function refresh() {
    const current = ++version;
    breakdown.hidden = true;
    summary.textContent = "Updating totals…";
    try {
      const result = await mobileApi("?view=overview&period=" + period.value);
      if (version !== current || !panel.isConnected) return;
      data = result;
      const sum = (k) => data.rows.reduce((total, v) => total + v[k], 0);
      const cards = [
        ["Total users", number(data.users), "Tap to manage roles →", "users-round"],
        ["Bookings", number(sum("bookings")), number(sum("paid")) + " paid", "calendar-days"],
        ["Gross revenue", money(sum("revenue")), "Verified payments", "wallet"],
        ["Commission earned", money(sum("earned")), money(sum("pending")) + " pending", "trending-up"],
      ];
      summary.innerHTML =
        '<div class="admCards">' +
        cards
          .map(
            ([label, n, caption, symbol], i) =>
              `<article${i === 0 ? ' class="admClickableCard" id="admJumpUsers"' : ""}>${icon(symbol)}<span>${label}</span><strong>${n}</strong><small>${caption}</small></article>`,
          )
          .join("") +
        "</div>";
      const jump = find("#admJumpUsers");
      if (jump) jump.onclick = () => showTab(1);
      breakdown.hidden = false;
      draw();
      paint();
    } catch {
      if (current === version)
        summary.textContent = "Could not retrieve totals. Refresh to retry.";
    }
  }

  find("#admExport").onclick = () => {
    const cell = (x) =>
      '"' + String(x).replace(/^([\s]*[=+@-])/, "'$1").replaceAll('"', '""') + '"';
    const csv = [
      ["Venue", "Area", "Sport", "Bookings", "Paid", "Gross INR", "Pending INR", "Commission INR", "Paid without split", "Review"],
      ...visible.map((v) => [
        v.name,
        v.area,
        v.sport,
        v.bookings,
        v.paid,
        v.revenue / 100,
        v.pending / 100,
        v.earned / 100,
        v.unallocated,
        v.flagged,
      ]),
    ]
      .map((row) => row.map(cell).join(","))
      .join("\r\n");
    const a = document.createElement("a");
    a.download = "slotzo-" + data.period + "-" + data.today + ".csv";
    a.href = URL.createObjectURL(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  find("#admUsersExport").onclick = () => {
    const cell = (x) =>
      '"' + String(x ?? "").replace(/^([\s]*[=+@-])/, "'$1").replaceAll('"', '""') + '"';
    const csv = [
      ["User ID", "Name", "Role", "Provider", "Email", "Phone", "Area", "Venues", "Bookings"],
      ...visibleUsers.map((u) => [
        u.user_id,
        u.name,
        u.role,
        u.provider,
        u.email,
        u.phone,
        u.area,
        u.venues,
        u.bookings,
      ]),
    ]
      .map((row) => row.map(cell).join(","))
      .join("\r\n");
    const a = document.createElement("a");
    a.download = "slotzo-users.csv";
    a.href = URL.createObjectURL(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  search.oninput = sort.onchange = draw;
  userSearch.oninput = roleFilter.onchange = drawUsers;
  period.onchange = find("#admRefresh").onclick = refresh;
  find("#admUsersRefresh").onclick = refreshUsers;
  refresh();
}
