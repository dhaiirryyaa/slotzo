const smartPlans = (() => {
  const CATEGORIES = [
    ["sports", "Sports"],
    ["movies", "Movies"],
    ["dining", "Dining"],
    ["events", "Events"],
    ["adventure", "Adventure"],
    ["stays", "Stays"],
  ];
  const ACTIVITY_PRESETS = {
    sports: [
      "Badminton",
      "Football",
      "Cricket",
      "Tennis",
      "Basketball",
      "Pickleball",
      "Padel",
      "Volleyball",
      "Table Tennis",
      "Swimming",
      "Paintball",
    ],
    movies: ["IMAX Movie", "Late Show", "Weekend Premiere"],
    dining: ["Group Dinner", "Cafe Meetup", "Brunch"],
    events: ["Live Concert", "Comedy Show", "Workshop"],
    adventure: ["Trekking", "Go-Karting", "Bowling"],
    stays: ["Weekend Resort", "Villa Stay", "Farmstay"],
  };
  const COVER_BY_ACTIVITY = {
    badminton: "/6.jpg",
    football: "/7.jpg",
    cricket: "/2.jpg",
    tennis: "/3.jpg",
    basketball: "/4.jpg",
    volleyball: "/8.jpg",
    swimming: "/5.jpg",
    dining: "/1.jpg",
    movies: "/9.jpg",
  };
  const coverFor = (p) => {
    const key = String(p.activity || "").toLowerCase();
    for (const [k, url] of Object.entries(COVER_BY_ACTIVITY)) {
      if (key.includes(k)) return url;
    }
    return COVER_BY_ACTIVITY[p.category] || "/7.jpg";
  };

  let data = {
    myId: "",
    created: [],
    invited: [],
    joined: [],
    completed: [],
    community: [],
    notifications: [],
    privacy: {
      allow_invites: true,
      show_in_matching: true,
      invite_scope: "everyone",
    },
  };
  let activeTab = "home";
  let myFilter = "created";
  let communityCat = "";
  let hostEl = null;

  const api = (qs = "", body) => mobileApi("?view=plans" + qs, body);
  const clock = (h) => {
    const hr = Number(h) || 0;
    const suffix = hr >= 12 ? "PM" : "AM";
    const h12 = hr % 12 || 12;
    return h12 + ":00 " + suffix;
  };
  const prettyDate = (iso) => {
    if (!iso) return "";
    const d = new Date(iso + "T12:00:00");
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "long" });
  };
  const shareUrl = (code) =>
    location.origin + "/?plan=" + encodeURIComponent(code);
  const unreadCount = () => data.notifications.filter((n) => !n.read).length;
  const spotsLeft = (p) => Math.max(0, (p.group_size || 0) - (p.accepted_count || 0));

  function toast(msg, isErr = false) {
    if (!hostEl) return;
    let el = hostEl.querySelector(".spToast");
    if (!el) {
      el = document.createElement("div");
      el.className = "spToast";
      hostEl.prepend(el);
    }
    el.className = "spToast " + (isErr ? "err" : "ok");
    el.textContent = msg;
    clearTimeout(el._t);
    el._t = setTimeout(() => el.remove(), 4000);
  }

  async function load() {
    try {
      data = await api();
      const sharedCode = new URLSearchParams(location.search).get("plan");
      if (sharedCode) {
        const res = await api("&share=" + encodeURIComponent(sharedCode)).catch(
          () => null,
        );
        if (res?.plan) openPlanDetail(res.plan, "community");
      }
      render();
    } catch {
      if (hostEl)
        hostEl.innerHTML =
          '<div class="panel"><p>Could not load Smart Plans.</p></div>';
    }
  }

  function mount(container) {
    hostEl = container;
    hostEl.innerHTML =
      '<div class="spWrap"><p class="spMuted">Loading Smart Plans…</p></div>';
    load();
  }

  function renderHome() {
    const nearPlans = data.community.slice(0, 4);
    const invCount = data.invited.length;
    const unread = unreadCount();
    return `
      <div class="spHeroHead">
        <h2>Plan something exciting</h2>
        <p>Find people. Make plans. Go do it.</p>
      </div>
      <button type="button" class="spCreateBanner" data-tab="create">
        <span class="spBannerIcon">${icon("calendar-plus")}</span>
        <span class="spBannerText">
          <strong>Create a new plan</strong>
          <small>Set your budget, activity, date and preferences.</small>
        </span>
        <span class="spBannerArrow">→</span>
      </button>
      <div class="spSectionHead"><h3>Your planning space</h3></div>
      <div class="spSpaceGrid">
        <button type="button" class="spSpaceCard" data-tab="match">
          ${icon("users")}
          <strong>Find players</strong>
          <small>Match with others</small>
        </button>
        <button type="button" class="spSpaceCard" data-tab="invite">
          ${icon("user-plus")}
          <strong>Invite friends</strong>
          <small>Build your group</small>
        </button>
        <button type="button" class="spSpaceCard" data-tab="community">
          ${icon("messages-square")}
          <strong>Community plans</strong>
          <small>Join public plans</small>
        </button>
        <button type="button" class="spSpaceCard" data-tab="mine">
          ${icon("clipboard-list")}
          <strong>My plans${invCount ? " (" + invCount + ")" : ""}</strong>
          <small>Manage activities</small>
        </button>
      </div>
      <div class="spSectionHead">
        <h3>Plans near you</h3>
        <button type="button" class="spLinkBtn" data-tab="community">See all →</button>
      </div>
      <div class="spNearList">
        ${
          nearPlans
            .map((p) => {
              const left = spotsLeft(p);
              return `<article class="spNearCard" data-detail="${p.id}" data-detail-mode="community">
                <div class="spNearImgWrap">
                  <img src="${coverFor(p)}" alt="${safe(p.activity)}">
                  <span class="spNearPill">${left > 0 ? "Looking for players" : "Full"}</span>
                </div>
                <div class="spNearBody">
                  <strong>${safe(p.title)}${left > 0 ? " – " + left + " more needed" : ""}</strong>
                  <small>${safe(p.location)} · ${prettyDate(p.plan_date)} · ₹${p.per_person_budget}/person</small>
                </div>
              </article>`;
            })
            .join("") ||
          `<div class="panel spEmpty">
            <p>No public plans nearby yet.</p>
            <button type="button" class="cta" data-tab="create">Create the first plan →</button>
          </div>`
        }
      </div>
      <button type="button" class="spAlertsBar" data-tab="alerts">
        <span>${icon("bell")} Notifications &amp; Privacy</span>
        <span class="spAlertsCount">${unread ? unread + " unread" : "Manage →"}</span>
      </button>
    `;
  }

  function renderInviteHub() {
    const firstPlan = data.created[0];
    return `
      <div class="spBackBar"><button type="button" class="chip" data-tab="home">← Plan home</button></div>
      <div class="spOptionList">
        <button type="button" class="spOptionRow" id="spOptUserId">
          <span class="spOptionIcon">${icon("user-plus")}</span>
          <div>
            <strong>Invite specific players</strong>
            <small>Enter SLOTZO User ID or select friends from your connections.</small>
          </div>
        </button>
        <button type="button" class="spOptionRow" data-tab="match">
          <span class="spOptionIcon">${icon("users")}</span>
          <div>
            <strong>Find players</strong>
            <small>Let SLOTZO match you with people who share your activity, budget, location and availability.</small>
          </div>
        </button>
        <button type="button" class="spOptionRow" data-tab="community">
          <span class="spOptionIcon">${icon("globe")}</span>
          <div>
            <strong>Post in Community</strong>
            <small>Publish your plan to a relevant community group and let interested players join.</small>
          </div>
        </button>
      </div>
      <div class="panel spIdBar">
        <small>Your SlotZo User ID</small>
        <code>${safe(data.myId || "—")}</code>
        <button type="button" class="chip" id="spCopyMyId">Copy</button>
      </div>
      ${
        !firstPlan
          ? '<div class="panel spEmpty"><p>Create a plan first to send invites.</p><button type="button" class="cta" data-tab="create">Create a plan</button></div>'
          : ""
      }
    `;
  }

  function renderBackHeader(title) {
    return `<div class="spBackBar">
      <button type="button" class="chip" data-tab="home">← Back</button>
      <h3>${title}</h3>
    </div>`;
  }

  function renderCreate() {
    const today = day();
    return `${renderBackHeader("Create a new plan")}
    <form class="panel spForm" id="spCreateForm">
      <label>Category
        <select name="category" id="spCat">
          ${CATEGORIES.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}
        </select>
      </label>
      <div class="pair">
        <label>Activity / Sport
          <input name="activity" id="spActivity" list="spActList" required maxlength="48" placeholder="Badminton" value="Badminton">
          <datalist id="spActList">${ACTIVITY_PRESETS.sports.map((x) => `<option value="${x}">`).join("")}</datalist>
        </label>
        <label>Plan title<input name="title" maxlength="80" placeholder="Badminton evening!"></label>
      </div>
      <div class="pair">
        <label>Budget (₹)<input name="budget_amount" type="number" required min="1" max="1000000" value="500"></label>
        <label>Budget basis
          <select name="budget_basis">
            <option value="per_person">Per person</option>
            <option value="total">Total group</option>
          </select>
        </label>
      </div>
      <div class="pair">
        <label>Group size<input name="group_size" type="number" required min="1" max="100" value="4"></label>
        <label>Duration (hours)<input name="duration_hours" type="number" required min="1" max="24" value="2"></label>
      </div>
      <div class="pair">
        <label>Date<input name="plan_date" type="date" required min="${today}" value="${today}"></label>
        <label>Start hour (IST)<input name="start_hour" type="number" required min="0" max="23" value="17"></label>
      </div>
      <div class="pair">
        <label>Location / Area<input name="location" required maxlength="80" placeholder="Bengaluru" value="Bengaluru"></label>
        <label>Max travel (km)<input name="max_distance_km" type="number" min="1" max="500" placeholder="5" value="5"></label>
      </div>
      <div class="pair">
        <label>Setting
          <select name="setting"><option>Any</option><option>Indoor</option><option>Outdoor</option></select>
        </label>
        <label>Skill / vibe
          <select name="skill"><option>Any level</option><option>Beginner</option><option>Intermediate</option><option>Competitive</option></select>
        </label>
      </div>
      <label>Notes / Preferences<input name="notes" maxlength="240" placeholder="Extra rackets available, split shuttle cost"></label>
      <label class="spCheck"><input type="checkbox" name="community_published" checked> Post in Community so players can join</label>
      <button type="submit" class="spPrimaryGreen">Publish plan</button>
    </form>`;
  }

  function renderPlanDetailCard(p, mode) {
    const left = spotsLeft(p);
    const waText = [
      `Join my SlotZo plan: ${p.title}`,
      `${p.activity} · ${prettyDate(p.plan_date)} at ${clock(p.start_hour)} IST (${p.duration_hours}h)`,
      `Area: ${p.location} · ₹${p.per_person_budget}/person`,
      `Open plan: ${shareUrl(p.share_code)}`,
    ].join("\n");
    return `<article class="spDetailCard">
      <div class="spDetailTopRow">
        <span class="spStatusPill">${left > 0 ? "Open to join" : safe(p.status)}</span>
        <a class="spShareIcon" href="https://wa.me/?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener noreferrer" aria-label="Share">${icon("share-2")}</a>
      </div>
      <div class="spDetailCover"><img src="${coverFor(p)}" alt="${safe(p.activity)}"></div>
      <h3>${safe(p.title)}</h3>
      <div class="spInfoRows">
        <div>${icon("calendar-days")}<span>${prettyDate(p.plan_date)} · ${clock(p.start_hour)}</span></div>
        <div>${icon("map-pin")}<span>${safe(p.location)}${p.max_distance_km ? " · Within " + p.max_distance_km + " km" : ""}</span></div>
        <div>${icon("wallet")}<span>₹${p.per_person_budget} per person</span></div>
        <div>${icon("users")}<span>${p.accepted_count} of ${p.group_size} players confirmed</span></div>
      </div>
      <div class="spPlayersStrip">
        <strong>Players</strong>
        <div>
          <span class="spConfirmedTag">${p.accepted_count} confirmed</span>
          <span class="spLeftTag">${left} spots left</span>
        </div>
      </div>
      <div class="spDetailBtns">
        ${
          mode === "created"
            ? `<button type="button" class="spPrimaryGreen" data-venues="${p.id}">Find Venue &amp; Split</button>
               <button type="button" class="spOutlineBtn" data-match="${p.id}">Find matching players</button>
               <div class="spMiniBtns">
                 <button type="button" class="chip" data-invite="${p.id}">Invite ID</button>
                 <button type="button" class="chip" data-edit="${p.id}">Edit</button>
                 <button type="button" class="chip" data-complete="${p.id}">Complete</button>
                 <button type="button" class="chip deskDangerBtn" data-cancel="${p.id}">Cancel</button>
               </div>`
            : mode === "invited"
              ? `<button type="button" class="spPrimaryGreen" data-respond="accepted" data-plan="${p.id}">Accept invite</button>
                 <button type="button" class="spOutlineBtn" data-respond="rejected" data-plan="${p.id}">Decline</button>`
              : mode === "community"
                ? `<button type="button" class="spPrimaryGreen" data-join="${p.id}">Request to join</button>
                   <a class="spOutlineBtn" href="https://wa.me/?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener noreferrer">Share to community</a>`
                : `<button type="button" class="spOutlineBtn" data-venues="${p.id}">View venues</button>`
        }
      </div>
    </article>`;
  }

  function openPlanDetail(p, mode) {
    popup(renderPlanDetailCard(p, mode));
    paint();
    bindPlanActions(dlg);
  }

  function renderMine() {
    const counts = {
      created: data.created.length,
      invited: data.invited.length,
      joined: data.joined.length,
      completed: data.completed.length,
    };
    const items = data[myFilter] || [];
    return `${renderBackHeader("My plans")}
    <div class="spSubTabs">
      ${[
        ["created", "Created"],
        ["invited", "Invitations"],
        ["joined", "Joined"],
        ["completed", "Completed"],
      ]
        .map(
          ([k, l]) =>
            `<button type="button" class="chip" data-my="${k}" aria-pressed="${myFilter === k}">${l} · ${counts[k]}</button>`,
        )
        .join("")}
    </div>
    <div class="spList">${
      items.map((p) => renderPlanDetailCard(p, myFilter)).join("") ||
      `<div class="panel spEmpty"><p>No plans in ${myFilter} yet.</p><button type="button" class="cta" data-tab="create">Create a plan</button></div>`
    }</div>`;
  }

  function renderCommunity() {
    const items = data.community.filter(
      (p) => !communityCat || p.category === communityCat,
    );
    return `${renderBackHeader("Community plans")}
    <div class="spSubTabs">
      <button type="button" class="chip" data-ccat="" aria-pressed="${!communityCat}">All</button>
      ${CATEGORIES.map(
        ([k, l]) =>
          `<button type="button" class="chip" data-ccat="${k}" aria-pressed="${communityCat === k}">${l}</button>`,
      ).join("")}
    </div>
    <div class="spList">${
      items.map((p) => renderPlanDetailCard(p, "community")).join("") ||
      '<div class="panel spEmpty"><p>No open community plans yet.</p></div>'
    }</div>`;
  }

  function renderMatchTab() {
    const firstPlan = data.created[0];
    return `${renderBackHeader("Find players")}
      ${
        firstPlan
          ? `<div class="panel">
              <p class="spMuted">Showing smart matches for <strong>${safe(firstPlan.title)}</strong> (${safe(firstPlan.activity)} · ${safe(firstPlan.location)})</p>
              <button type="button" class="spPrimaryGreen" data-match="${firstPlan.id}">Load matching players</button>
            </div>`
          : `<div class="panel spEmpty"><p>Create a plan first so SLOTZO can match players by activity, budget, location &amp; schedule.</p><button type="button" class="cta" data-tab="create">Create a plan</button></div>`
      }`;
  }

  function renderAlerts() {
    const pr = data.privacy || {};
    return `${renderBackHeader("Alerts & privacy")}
    <div class="panel spPrivacy">
      <h3>Privacy &amp; Invitations</h3>
      <form id="spPrivacyForm" class="spForm">
        <label class="spCheck"><input type="checkbox" name="allow_invites" ${pr.allow_invites ? "checked" : ""}> Allow other players to invite me</label>
        <label class="spCheck"><input type="checkbox" name="show_in_matching" ${pr.show_in_matching ? "checked" : ""}> Show me in Smart Player Matching</label>
        <label>Who can invite me
          <select name="invite_scope">
            <option value="everyone" ${pr.invite_scope === "everyone" ? "selected" : ""}>Everyone on SlotZo</option>
            <option value="same_area" ${pr.invite_scope === "same_area" ? "selected" : ""}>Players in my area</option>
            <option value="nobody" ${pr.invite_scope === "nobody" ? "selected" : ""}>Nobody</option>
          </select>
        </label>
        <button type="submit" class="spPrimaryGreen">Save privacy settings</button>
      </form>
    </div>
    <div class="panel">
      <div class="deskBar"><h3>Notifications</h3><button type="button" class="chip" id="spMarkRead">Mark all read</button></div>
      <div class="spNotifList">${
        data.notifications
          .map(
            (n) => `<div class="spNotif ${n.read ? "" : "unread"}">
              <span class="spNotifKind">${safe(n.kind.replaceAll("_", " "))}</span>
              <p>${safe(n.message)}</p>
            </div>`,
          )
          .join("") || '<p class="spMuted">No notifications yet.</p>'
      }</div>
    </div>`;
  }

  function openInviteModal(planId) {
    popup(
      `<h2>Invite by SlotZo User ID</h2>
       <div class="spSearchRow"><input id="spLookupInput" placeholder="e.g. SZ-A1B2C3D4 or name"><button type="button" class="chip active" id="spLookupBtn">Search</button></div>
       <div id="spLookupResults"></div>`,
    );
    const input = document.querySelector("#spLookupInput");
    const out = document.querySelector("#spLookupResults");
    document.querySelector("#spLookupBtn").onclick = async () => {
      out.innerHTML = "<p>Searching…</p>";
      try {
        const res = await api("&lookup=" + encodeURIComponent(input.value));
        out.innerHTML =
          res.users
            .map(
              (u) => `<div class="spMatchRow">
                <div><strong>${safe(u.name)}</strong><small>${safe(u.user_id)}${u.area ? " · " + safe(u.area) : ""}</small></div>
                <button type="button" class="chip active" data-send-inv="${u.account}">Invite</button>
              </div>`,
            )
            .join("") || "<p>No eligible players found.</p>";
        out.querySelectorAll("[data-send-inv]").forEach((b) => {
          b.onclick = async () => {
            try {
              await api("", {
                action: "invite",
                planId,
                target: b.dataset.sendInv,
              });
              b.textContent = "Invited";
              b.disabled = true;
              load();
            } catch (e) {
              b.textContent = e.message;
            }
          };
        });
      } catch (e) {
        out.innerHTML = "<p>" + safe(e.message) + "</p>";
      }
    };
  }

  async function openMatchesModal(planId) {
    popup("<h2>Smart Player Matches</h2><p>Finding compatible players…</p>");
    try {
      const res = await api("&match=" + encodeURIComponent(planId));
      popup(
        `<h2>Smart Player Matches</h2>` +
          (res.matches
            .map(
              (m) => `<div class="spMatchRow">
                <div>
                  <strong>${safe(m.name)}</strong> <small>${m.score}% match · ${safe(m.user_id)}</small>
                  <div class="spReasons">${m.reasons.map((r) => `<span>${safe(r)}</span>`).join("")}</div>
                </div>
                <button type="button" class="chip active" data-inv-match="${m.account}">Invite</button>
              </div>`,
            )
            .join("") ||
            "<p>No matches yet. Share your plan link on WhatsApp!</p>"),
      );
      document.querySelectorAll("[data-inv-match]").forEach((b) => {
        b.onclick = async () => {
          try {
            await api("", {
              action: "invite",
              planId,
              target: b.dataset.invMatch,
            });
            b.textContent = "Invited";
            b.disabled = true;
            load();
          } catch (e) {
            b.textContent = e.message;
          }
        };
      });
    } catch (e) {
      popup("<h2>Matches unavailable</h2><p>" + safe(e.message) + "</p>");
    }
  }

  async function openVenuesModal(planId) {
    popup("<h2>Recommended Venues &amp; Split</h2><p>Checking matching venues…</p>");
    try {
      const res = await api("&venues=" + encodeURIComponent(planId));
      popup(
        `<h2>Recommended Venues &amp; Split</h2>
         <p class="spMuted">Plan stays separate from paid bookings until checkout completes.</p>` +
          (res.venues
            .map(
              (v) => `<div class="spVenueRow">
                <div>
                  <strong>${safe(v.name)}</strong>
                  <small>${safe(v.sport)} · ${safe(v.area)} · ${safe(v.hours)}</small>
                  <small>Group total: <b>₹${v.group_price.toLocaleString("en-IN")}</b> · Split: <b>₹${v.per_person.toLocaleString("en-IN")}/person</b> ${v.within_budget ? "· Within budget" : ""}</small>
                </div>
                <button type="button" class="chip active" data-open-venue="${v.id}">Check slots →</button>
              </div>`,
            )
            .join("") || "<p>No matching published venues found.</p>"),
      );
      document.querySelectorAll("[data-open-venue]").forEach((b) => {
        b.onclick = () => {
          dlg.close();
          openNativeVenue(b.dataset.openVenue);
        };
      });
    } catch (e) {
      popup("<h2>Venues unavailable</h2><p>" + safe(e.message) + "</p>");
    }
  }

  function openEditModal(plan) {
    popup(
      `<h2>Edit plan</h2>
       <form id="spEditForm" class="spForm">
         <label>Title<input name="title" required maxlength="80" value="${safe(plan.title)}"></label>
         <div class="pair">
           <label>Date<input name="plan_date" type="date" required value="${safe(plan.plan_date)}"></label>
           <label>Start hour<input name="start_hour" type="number" min="0" max="23" required value="${plan.start_hour}"></label>
         </div>
         <label class="spCheck"><input type="checkbox" name="community_published" ${plan.community_published ? "checked" : ""}> Visible in Community</label>
         <button type="submit" class="spPrimaryGreen">Save changes</button>
       </form>`,
    );
    document.querySelector("#spEditForm").onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api("", {
          action: "update",
          id: plan.id,
          title: fd.get("title"),
          plan_date: fd.get("plan_date"),
          start_hour: Number(fd.get("start_hour")),
          community_published: fd.get("community_published") === "on",
        });
        dlg.close();
        toast("Plan updated!");
        load();
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  function bindPlanActions(scope) {
    scope.querySelectorAll("[data-invite]").forEach(
      (b) => (b.onclick = () => openInviteModal(b.dataset.invite)),
    );
    scope.querySelectorAll("[data-match]").forEach(
      (b) => (b.onclick = () => openMatchesModal(b.dataset.match)),
    );
    scope.querySelectorAll("[data-venues]").forEach(
      (b) => (b.onclick = () => openVenuesModal(b.dataset.venues)),
    );
    scope.querySelectorAll("[data-edit]").forEach((b) => {
      b.onclick = () => {
        const p = data.created.find((x) => x.id === b.dataset.edit);
        if (p) openEditModal(p);
      };
    });
    scope.querySelectorAll("[data-complete]").forEach((b) => {
      b.onclick = async () => {
        await api("", { action: "complete", id: b.dataset.complete });
        if (dlg.open) dlg.close();
        toast("Plan marked completed.");
        load();
      };
    });
    scope.querySelectorAll("[data-cancel]").forEach((b) => {
      b.onclick = async () => {
        if (!confirm("Cancel this plan and notify participants?")) return;
        await api("", { action: "cancel", id: b.dataset.cancel });
        if (dlg.open) dlg.close();
        toast("Plan cancelled.");
        load();
      };
    });
    scope.querySelectorAll("[data-respond]").forEach((b) => {
      b.onclick = async () => {
        await api("", {
          action: "respondInvite",
          planId: b.dataset.plan,
          decision: b.dataset.respond,
        });
        if (dlg.open) dlg.close();
        toast("Response sent!");
        load();
      };
    });
    scope.querySelectorAll("[data-join]").forEach((b) => {
      b.onclick = async () => {
        try {
          await api("", { action: "requestJoin", planId: b.dataset.join });
          b.textContent = "Requested";
          b.disabled = true;
          toast("Join request sent!");
        } catch (err) {
          toast(err.message, true);
        }
      };
    });
  }

  function render() {
    if (!hostEl) return;
    hostEl.innerHTML = `<div class="spWrap">
      ${
        activeTab === "home"
          ? renderHome()
          : activeTab === "create"
            ? renderCreate()
            : activeTab === "invite"
              ? renderInviteHub()
              : activeTab === "match"
                ? renderMatchTab()
                : activeTab === "mine"
                  ? renderMine()
                  : activeTab === "community"
                    ? renderCommunity()
                    : renderAlerts()
      }
    </div>`;
    paint();

    hostEl.querySelectorAll("[data-tab]").forEach((b) => {
      b.onclick = () => {
        activeTab = b.dataset.tab;
        render();
      };
    });
    hostEl.querySelectorAll("[data-my]").forEach((b) => {
      b.onclick = () => {
        myFilter = b.dataset.my;
        render();
      };
    });
    hostEl.querySelectorAll("[data-ccat]").forEach((b) => {
      b.onclick = () => {
        communityCat = b.dataset.ccat;
        render();
      };
    });
    hostEl.querySelectorAll("[data-detail]").forEach((card) => {
      card.onclick = () => {
        const p = data.community.find((x) => x.id === card.dataset.detail);
        if (p) openPlanDetail(p, card.dataset.detailMode || "community");
      };
    });

    const optUserId = hostEl.querySelector("#spOptUserId");
    if (optUserId) {
      optUserId.onclick = () => {
        const firstPlan = data.created[0];
        if (firstPlan) openInviteModal(firstPlan.id);
        else {
          activeTab = "create";
          render();
        }
      };
    }

    const copyId = hostEl.querySelector("#spCopyMyId");
    if (copyId) {
      copyId.onclick = async () => {
        try {
          await navigator.clipboard.writeText(data.myId);
          copyId.textContent = "Copied!";
        } catch {}
      };
    }

    const catSel = hostEl.querySelector("#spCat");
    if (catSel) {
      catSel.onchange = () => {
        const list = ACTIVITY_PRESETS[catSel.value] || [];
        hostEl.querySelector("#spActList").innerHTML = list
          .map((x) => `<option value="${x}">`)
          .join("");
        if (list[0]) hostEl.querySelector("#spActivity").value = list[0];
      };
    }

    const createForm = hostEl.querySelector("#spCreateForm");
    if (createForm) {
      createForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(createForm);
        const body = Object.fromEntries(fd);
        body.community_published = fd.get("community_published") === "on";
        body.action = "create";
        try {
          await api("", body);
          activeTab = "mine";
          myFilter = "created";
          toast("Plan published!");
          await load();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    const privForm = hostEl.querySelector("#spPrivacyForm");
    if (privForm) {
      privForm.onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(privForm);
        try {
          await api("", {
            action: "privacy",
            allow_invites: fd.get("allow_invites") === "on",
            show_in_matching: fd.get("show_in_matching") === "on",
            invite_scope: fd.get("invite_scope"),
          });
          toast("Privacy settings saved.");
          await load();
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    const markRead = hostEl.querySelector("#spMarkRead");
    if (markRead) {
      markRead.onclick = async () => {
        await api("", { action: "readNotifications" });
        await load();
      };
    }

    bindPlanActions(hostEl);
  }

  return { mount };
})();
