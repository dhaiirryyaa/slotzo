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
    paintball: "/2.jpg",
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
    sentInvites: [],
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
  let selectedPlanId = "";
  let matchCache = {};
  let hostEl = null;
  let submitting = false;

  const notifSupported =
    window.isSecureContext && typeof Notification !== "undefined";
  const pushKey = "slotzo:plan-push";
  let pushOn =
    notifSupported &&
    Notification.permission === "granted" &&
    localStorage.getItem(pushKey) === "on";

  const api = (qs = "", body) => mobileApi("?view=plans" + qs, body);
  const clock = (h) => {
    const hr = Number(h) || 0;
    const suffix = hr >= 12 ? "PM" : "AM";
    return (hr % 12 || 12) + ":00 " + suffix;
  };
  const prettyDate = (iso) => {
    if (!iso) return "";
    const d = new Date(iso + "T12:00:00");
    return isNaN(d)
      ? iso
      : d.toLocaleDateString("en-IN", { day: "numeric", month: "long" });
  };
  const shareUrl = (code) =>
    location.origin + "/?plan=" + encodeURIComponent(code);
  const unreadCount = () => data.notifications.filter((n) => !n.read).length;
  const spotsLeft = (p) =>
    Math.max(0, Number(p.group_size || 0) - Number(p.accepted_count || 0));
  const selectedCreated = () =>
    data.created.find((x) => x.id === selectedPlanId) || data.created[0] || null;
  const findPlan = (id) =>
    [
      ...data.created,
      ...data.invited,
      ...data.joined,
      ...data.completed,
      ...data.community,
    ].find((x) => x.id === id);

  function toast(msg, isErr = false) {
    if (!hostEl) return;
    let el = hostEl.querySelector(".spToast");
    if (!el) {
      el = document.createElement("div");
      hostEl.prepend(el);
    }
    el.className = "spToast " + (isErr ? "err" : "ok");
    el.textContent = msg;
    clearTimeout(el._t);
    el._t = setTimeout(() => el.remove(), 4500);
  }

  async function load(redraw = true) {
    if (window.player?.guest) {
      if (redraw) renderGuest();
      return;
    }
    try {
      const prevUnread = unreadCount();
      data = await api();
      if (!selectedPlanId && data.created[0]) selectedPlanId = data.created[0].id;
      if (pushOn && unreadCount() > prevUnread && prevUnread >= 0) {
        const latest = data.notifications.find((n) => !n.read);
        if (latest) {
          try {
            new Notification("SlotZo Plan", {
              body: latest.message,
              tag: latest.id,
            });
          } catch {}
        }
      }
      const params = new URLSearchParams(location.search);
      const sharedCode = params.get("plan");
      if (sharedCode) {
        params.delete("plan");
        const nextUrl =
          location.pathname +
          (params.toString() ? "?" + params.toString() : "");
        history.replaceState(null, "", nextUrl);
        const res = await api("&share=" + encodeURIComponent(sharedCode)).catch(
          () => null,
        );
        if (res?.plan) openPlanDetail(res.plan, res.plan.creator === window.player?.account ? "created" : "community");
      }
      if (redraw) render();
    } catch (e) {
      if (hostEl && redraw) {
        hostEl.innerHTML =
          '<div class="spWrap"><div class="panel spEmpty"><h3>Could not load Smart Plans</h3><p class="spMuted">' +
          safe(e.message || "Please try again.") +
          '</p><button type="button" class="cta" id="spRetryBtn">Retry</button></div></div>';
        const r = hostEl.querySelector("#spRetryBtn");
        if (r) r.onclick = () => mount(hostEl);
      }
    }
  }

  function renderGuest() {
    if (!hostEl) return;
    hostEl.innerHTML = `<div class="spWrap">
      <div class="spHeroHead">
        <h2>Plan something exciting</h2>
        <p>Find people. Make plans. Go do it.</p>
      </div>
      <div class="panel spEmpty">
        <h3>Sign in to start planning</h3>
        <p class="spMuted">Create plans, invite friends by SlotZo User ID, find smart matches, and split venue costs.</p>
        <a class="spPrimaryGreen" style="display:inline-flex;justify-content:center;text-decoration:none" href="/?login=1">Sign in / Create account →</a>
      </div>
    </div>`;
  }

  function mount(container) {
    hostEl = container;
    if (window.player?.guest) {
      renderGuest();
      return;
    }
    hostEl.innerHTML =
      '<div class="spWrap"><div class="panel"><p class="spMuted">Loading Smart Plans…</p></div></div>';
    load(true);
  }

  function renderBackHeader(title) {
    return `<div class="spBackBar">
      <button type="button" class="chip" data-tab="home">← Back</button>
      <h3>${title}</h3>
    </div>`;
  }

  function renderPlanPicker() {
    if (data.created.length <= 1) return "";
    return `<label class="spPicker">Select plan
      <select id="spActivePlanSelect">
        ${data.created
          .map(
            (p) =>
              `<option value="${p.id}" ${p.id === selectedCreated()?.id ? "selected" : ""}>${safe(p.title)} · ${prettyDate(p.plan_date)}</option>`,
          )
          .join("")}
      </select>
    </label>`;
  }

  function renderHome() {
    const nearPlans = data.community.slice(0, 6);
    const invCount = data.invited.length;
    const reqCount = data.created.reduce(
      (n, p) =>
        n +
        (p.participants || []).filter(
          (m) => m.role === "requester" && m.status === "pending",
        ).length,
      0,
    );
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
          <strong>My plans${invCount + reqCount ? " (" + (invCount + reqCount) + ")" : ""}</strong>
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
              return `<article class="spNearCard" data-detail="${p.id}" data-detail-mode="${p.creator === window.player?.account ? "created" : "community"}">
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
            <p class="spMuted">No public plans nearby yet.</p>
            <button type="button" class="spPrimaryGreen" data-tab="create">Create the first plan</button>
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
    const plan = selectedCreated();
    return `
      ${renderBackHeader("Invite friends")}
      ${renderPlanPicker()}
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
        <button type="button" class="spOptionRow" id="spOptCommunity">
          <span class="spOptionIcon">${icon("globe")}</span>
          <div>
            <strong>Post in Community</strong>
            <small>${plan ? (plan.community_published ? "Already posted — tap to view or toggle visibility." : "Publish \"" + safe(plan.title) + "\" to Community so interested players can join.") : "Publish your plan to a relevant community group and let interested players join."}</small>
          </div>
        </button>
      </div>
      <div class="panel spIdBar">
        <div>
          <small>Your SlotZo User ID</small>
          <code>${safe(data.myId || "—")}</code>
        </div>
        <button type="button" class="chip" id="spCopyMyId">Copy</button>
      </div>
      ${
        !plan
          ? '<div class="panel spEmpty"><p class="spMuted">Create a plan first to invite friends.</p><button type="button" class="spPrimaryGreen" data-tab="create">Create a new plan</button></div>'
          : ""
      }
    `;
  }

  function renderMatchTab() {
    const plan = selectedCreated();
    if (!plan) {
      return `${renderBackHeader("Find players")}
        <div class="panel spEmpty">
          <p class="spMuted">Create a plan first so SLOTZO can match players by activity, budget, location and availability.</p>
          <button type="button" class="spPrimaryGreen" data-tab="create">Create a new plan</button>
        </div>`;
    }
    const cached = matchCache[plan.id];
    if (!cached) {
      setTimeout(() => loadMatchesInline(plan.id), 0);
    }
    return `${renderBackHeader("Find players")}
      ${renderPlanPicker()}
      <div class="panel">
        <p class="spMuted">Matching players for <strong>${safe(plan.title)}</strong> (${safe(plan.activity)} · ${safe(plan.location)} · ₹${plan.per_person_budget}/person)</p>
        <div id="spInlineMatches">${
          cached
            ? renderMatchRows(cached, plan.id)
            : '<p class="spMuted">Finding compatible players…</p>'
        }</div>
      </div>`;
  }

  function renderMatchRows(matches, planId) {
    if (!matches.length) {
      return '<p class="spMuted">No other matching players available yet. Share your plan link on WhatsApp to invite friends!</p>';
    }
    return matches
      .map(
        (m) => `<div class="spMatchRow">
          <div>
            <strong>${safe(m.name)}</strong> <small>${m.score}% match · ${safe(m.user_id)}</small>
            <div class="spReasons">${m.reasons.map((r) => `<span>${safe(r)}</span>`).join("")}</div>
          </div>
          <button type="button" class="chip active" data-inv-match="${m.account}" data-plan="${planId}">Invite</button>
        </div>`,
      )
      .join("");
  }

  async function loadMatchesInline(planId) {
    try {
      const res = await api("&match=" + encodeURIComponent(planId));
      matchCache[planId] = res.matches || [];
      const box = hostEl?.querySelector("#spInlineMatches");
      if (box) {
        box.innerHTML = renderMatchRows(matchCache[planId], planId);
        bindMatchButtons(box);
      }
    } catch (e) {
      const box = hostEl?.querySelector("#spInlineMatches");
      if (box)
        box.innerHTML =
          '<p class="spMuted">' + safe(e.message || "Could not load matches.") + "</p>";
    }
  }

  function bindMatchButtons(scope) {
    scope.querySelectorAll("[data-inv-match]").forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        try {
          await api("", {
            action: "invite",
            planId: b.dataset.plan,
            target: b.dataset.invMatch,
          });
          b.textContent = "Invited";
          delete matchCache[b.dataset.plan];
          toast("Invitation sent!");
          load(false);
        } catch (e) {
          b.disabled = false;
          toast(e.message, true);
        }
      };
    });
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
    const participants = p.participants || [];
    const pendingReqs = participants.filter(
      (m) => m.role === "requester" && m.status === "pending",
    );
    const acceptedList = participants.filter((m) => m.status === "accepted");
    const waText = [
      `Join my SlotZo plan: ${p.title}`,
      `${p.activity} · ${prettyDate(p.plan_date)} at ${clock(p.start_hour)} IST (${p.duration_hours}h)`,
      `Area: ${p.location} · ₹${p.per_person_budget}/person`,
      `Open plan: ${shareUrl(p.share_code)}`,
    ].join("\n");
    const alreadyIn = participants.some(
      (m) => m.account === window.player?.account,
    );
    return `<article class="spDetailCard">
      <div class="spDetailTopRow">
        <span class="spStatusPill">${p.status === "open" ? (left > 0 ? "Open to join" : "Full") : safe(p.status)}</span>
        <a class="spShareIcon" href="https://wa.me/?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener noreferrer" aria-label="Share on WhatsApp">${icon("share-2")}</a>
      </div>
      <div class="spDetailCover"><img src="${coverFor(p)}" alt="${safe(p.activity)}"></div>
      <h3>${safe(p.title)}</h3>
      <div class="spInfoRows">
        <div>${icon("calendar-days")}<span>${prettyDate(p.plan_date)} · ${clock(p.start_hour)} (${p.duration_hours}h)</span></div>
        <div>${icon("map-pin")}<span>${safe(p.location)}${p.max_distance_km ? " · Within " + p.max_distance_km + " km" : ""}</span></div>
        <div>${icon("wallet")}<span>₹${p.per_person_budget} per person · ₹${p.total_budget} total</span></div>
        <div>${icon("users")}<span>${p.accepted_count} of ${p.group_size} players confirmed</span></div>
      </div>
      ${p.preferences?.notes ? `<p class="spNotes">${safe(p.preferences.notes)}</p>` : ""}
      ${p.booking_reference ? `<div class="spLinked">Booking linked · Ref #${safe(String(p.booking_reference).slice(0, 8).toUpperCase())}</div>` : ""}
      <div class="spPlayersStrip">
        <strong>Players</strong>
        <div>
          <span class="spConfirmedTag">${p.accepted_count} confirmed</span>
          <span class="spLeftTag">${left} spots left</span>
        </div>
        ${
          acceptedList.length
            ? `<div class="spMemberList">${acceptedList
                .map(
                  (m) =>
                    `<span class="spMemberChip">${safe(m.name)}${
                      mode === "created" && m.role !== "creator"
                        ? `<button type="button" data-remove="${m.account}" data-plan="${p.id}" aria-label="Remove">×</button>`
                        : ""
                    }</span>`,
                )
                .join("")}</div>`
            : ""
        }
      </div>
      ${
        mode === "created" && pendingReqs.length
          ? `<div class="spReqBox"><small>Join requests (${pendingReqs.length})</small>${pendingReqs
              .map(
                (r) => `<div class="spReqRow">
                  <span><strong>${safe(r.name)}</strong> <small>${safe(r.user_id)}</small></span>
                  <div class="spMiniBtns">
                    <button type="button" class="chip active" data-req="accepted" data-plan="${p.id}" data-user="${r.account}">Accept</button>
                    <button type="button" class="chip" data-req="rejected" data-plan="${p.id}" data-user="${r.account}">Reject</button>
                  </div>
                </div>`,
              )
              .join("")}</div>`
          : ""
      }
      <div class="spDetailBtns">
        ${
          mode === "created"
            ? `<button type="button" class="spPrimaryGreen" data-venues="${p.id}">Find Venue &amp; Split</button>
               <button type="button" class="spOutlineBtn" data-match="${p.id}">Find matching players</button>
               <div class="spMiniBtns">
                 <button type="button" class="chip" data-chat="${p.id}">Group chat</button>
                 <button type="button" class="chip" data-invite="${p.id}">Invite ID</button>
                 <button type="button" class="chip" data-link="${p.id}">Link booking</button>
                 <button type="button" class="chip" data-edit="${p.id}">Edit</button>
                 <button type="button" class="chip" data-complete="${p.id}">Complete</button>
                 <button type="button" class="chip deskDangerBtn" data-cancel="${p.id}">Cancel</button>
               </div>`
            : mode === "invited"
              ? `<button type="button" class="spPrimaryGreen" data-respond="accepted" data-plan="${p.id}">Accept invite</button>
                 <button type="button" class="spOutlineBtn" data-respond="rejected" data-plan="${p.id}">Decline</button>`
              : mode === "community"
                ? alreadyIn
                  ? `<span class="spStatusPill" style="text-align:center">You're part of this plan</span>`
                  : `<button type="button" class="spPrimaryGreen" data-join="${p.id}">Request to join</button>
                     <a class="spOutlineBtn" href="https://wa.me/?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener noreferrer">Share to community</a>`
                : `<button type="button" class="spPrimaryGreen" data-chat="${p.id}">Open group chat</button>
                 <button type="button" class="spOutlineBtn" data-venues="${p.id}">View venues</button>`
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
      sent: (data.sentInvites || []).length,
      invited: data.invited.length,
      joined: data.joined.length,
      completed: data.completed.length,
    };
    let body = "";
    if (myFilter === "sent") {
      body = (data.sentInvites || [])
        .map(
          (s) => `<article class="panel spSentRow">
            <div>
              <strong>${safe(s.name)} <small>${safe(s.user_id)}</small></strong>
              <small>${safe(s.title)} · ${prettyDate(s.plan_date)}</small>
            </div>
            <span class="spStatusPill">${safe(s.status)}</span>
          </article>`,
        )
        .join("");
      if (!body) body = '<div class="panel spEmpty"><p class="spMuted">No invitations sent yet.</p></div>';
    } else {
      const items = data[myFilter] || [];
      body =
        items.map((p) => renderPlanDetailCard(p, myFilter)).join("") ||
        `<div class="panel spEmpty"><p class="spMuted">No plans here yet.</p><button type="button" class="spPrimaryGreen" data-tab="create">Create a plan</button></div>`;
    }
    return `${renderBackHeader("My plans")}
    <div class="spSubTabs">
      ${[
        ["created", "Created"],
        ["sent", "Invites sent"],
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
    <div class="spList">${body}</div>`;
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
      items
        .map((p) =>
          renderPlanDetailCard(
            p,
            p.creator === window.player?.account ? "created" : "community",
          ),
        )
        .join("") ||
      '<div class="panel spEmpty"><p class="spMuted">No open community plans for this category yet.</p></div>'
    }</div>`;
  }

  function renderAlerts() {
    const pr = data.privacy || {};
    return `${renderBackHeader("Alerts & privacy")}
    <div class="panel spPrivacy">
      <h3>Notifications</h3>
      ${
        notifSupported
          ? `<button type="button" class="chip ${pushOn ? "active" : ""}" id="spPushToggle">${pushOn ? "Push notifications ON" : "Enable push notifications"}</button>`
          : '<p class="spMuted">In-app notifications are active. Push notifications require HTTPS.</p>'
      }
    </div>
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
      <div class="deskBar"><h3>Recent alerts</h3><button type="button" class="chip" id="spMarkRead">Mark all read</button></div>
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

  async function openChatModal(planId) {
    popup("<h2>Group chat</h2><p class='spMuted'>Loading messages…</p>");
    try {
      const res = await api("&chat=" + encodeURIComponent(planId));
      const rows = res.messages || [];
      const meId = window.player?.account;
      popup(
        `<h2>Group chat</h2>
         <div class="spChatList" id="spChatList">${
           rows.map(m => `<div class="spChatMsg ${m.account === meId ? "mine" : ""}">
             <small>${safe(m.author)}</small>
             <p>${safe(m.body)}</p>
           </div>`).join("") || "<p class='spMuted'>No messages yet. Say hi to your squad!</p>"
         }</div>
         <form id="spChatForm" class="spSearchRow">
           <input name="body" required maxlength="400" placeholder="Write a message…">
           <button type="submit" class="chip active">Send</button>
         </form>`
      );
      const listEl = dlg.querySelector("#spChatList");
      if (listEl) listEl.scrollTop = listEl.scrollHeight;
      dlg.querySelector("#spChatForm").onsubmit = async (e) => {
        e.preventDefault();
        const input = e.target.elements.body;
        const body = input.value.trim();
        if (!body) return;
        input.disabled = true;
        try {
          await api("", { action: "sendMessage", planId, body });
          openChatModal(planId);
        } catch (err) {
          input.disabled = false;
          toast(err.message, true);
        }
      };
    } catch (e) {
      popup("<h2>Chat unavailable</h2><p class='spMuted'>" + safe(e.message) + "</p>");
    }
  }

  function openInviteModal(planId) {
    popup(
      `<h2>Invite by SlotZo User ID</h2>
       <div class="spSearchRow"><input id="spLookupInput" placeholder="SZ-A1B2C3D4 or name"><button type="button" class="chip active" id="spLookupBtn">Search</button></div>
       <div id="spLookupResults"></div>`,
    );
    const input = document.querySelector("#spLookupInput");
    const out = document.querySelector("#spLookupResults");
    const runSearch = async () => {
      out.innerHTML = "<p class='spMuted'>Searching…</p>";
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
            .join("") || "<p class='spMuted'>No eligible players found.</p>";
        out.querySelectorAll("[data-send-inv]").forEach((b) => {
          b.onclick = async () => {
            b.disabled = true;
            try {
              await api("", {
                action: "invite",
                planId,
                target: b.dataset.sendInv,
              });
              b.textContent = "Invited";
              load(false);
            } catch (e) {
              b.disabled = false;
              b.textContent = "Retry";
              toast(e.message, true);
            }
          };
        });
      } catch (e) {
        out.innerHTML = "<p class='spMuted'>" + safe(e.message) + "</p>";
      }
    };
    document.querySelector("#spLookupBtn").onclick = runSearch;
    input.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        runSearch();
      }
    };
  }

  async function openMatchesModal(planId) {
    popup("<h2>Smart Player Matches</h2><p class='spMuted'>Finding compatible players…</p>");
    try {
      const res = await api("&match=" + encodeURIComponent(planId));
      matchCache[planId] = res.matches || [];
      popup(`<h2>Smart Player Matches</h2>` + renderMatchRows(matchCache[planId], planId));
      bindMatchButtons(dlg);
    } catch (e) {
      popup("<h2>Matches unavailable</h2><p class='spMuted'>" + safe(e.message) + "</p>");
    }
  }

  async function openVenuesModal(planId) {
    popup("<h2>Recommended Venues &amp; Split</h2><p class='spMuted'>Checking matching venues…</p>");
    try {
      let gpsQs = "";
      if (window.slotzoGps) gpsQs = "&lat=" + window.slotzoGps.lat + "&lng=" + window.slotzoGps.lng;
      const res = await api("&venues=" + encodeURIComponent(planId) + gpsQs);
      popup(
        `<h2>Recommended Venues &amp; Split</h2>
         <p class="spMuted">Plan stays separate from paid bookings until checkout completes.</p>` +
          (res.venues
            .map(
              (v) => `<div class="spVenueRow">
                <div>
                  <strong>${safe(v.name)}</strong>
                  <small>${safe(v.sport)} · ${safe(v.area)}${v.distance_km !== null && v.distance_km !== undefined ? " · " + v.distance_km + " km away" : ""} · ${safe(v.hours)}</small>
                  <small>Group: <b>₹${v.group_price.toLocaleString("en-IN")}</b> · Split: <b>₹${v.per_person.toLocaleString("en-IN")}/person</b> ${v.within_budget ? "· Within budget" : ""}</small>
                </div>
                <button type="button" class="chip active" data-open-venue="${v.id}">Check slots →</button>
              </div>`,
            )
            .join("") || "<p class='spMuted'>No matching published venues found.</p>"),
      );
      dlg.querySelectorAll("[data-open-venue]").forEach((b) => {
        b.onclick = async () => {
          dlg.close();
          try {
            const rows = await directoryData.get();
            listings = rows;
            const idx = rows.findIndex((x) => x.id === b.dataset.openVenue);
            if (idx >= 0) mobileSchedule(idx);
            else toast("Venue not available.", true);
          } catch {
            toast("Could not open venue slots.", true);
          }
        };
      });
    } catch (e) {
      popup("<h2>Venues unavailable</h2><p class='spMuted'>" + safe(e.message) + "</p>");
    }
  }

  async function openLinkBookingModal(planId) {
    popup("<h2>Link a confirmed booking</h2><p class='spMuted'>Loading your bookings…</p>");
    try {
      const rows = await mobileApi("?view=calendar&mode=mine");
      const valid = (rows || []).filter((r) => r.reference);
      popup(
        `<h2>Link a confirmed booking</h2>
         <p class="spMuted">Connect this plan to a real booking and notify all confirmed participants.</p>` +
          (valid
            .map(
              (b) => `<div class="spVenueRow">
                <div><strong>${safe(b.name)}</strong><small>${safe(b.day)} · ${clock(b.hour)} · ₹${b.amount}</small></div>
                <button type="button" class="chip active" data-bind-booking="${b.reference}">Link</button>
              </div>`,
            )
            .join("") || "<p class='spMuted'>No upcoming bookings found. Book a venue first, then link it here.</p>"),
      );
      dlg.querySelectorAll("[data-bind-booking]").forEach((b) => {
        b.onclick = async () => {
          b.disabled = true;
          try {
            await api("", {
              action: "linkBooking",
              planId,
              bookingRef: b.dataset.bindBooking,
            });
            dlg.close();
            toast("Booking linked & participants notified!");
            load(true);
          } catch (err) {
            b.disabled = false;
            toast(err.message, true);
          }
        };
      });
    } catch (e) {
      popup("<h2>Bookings unavailable</h2><p class='spMuted'>" + safe(e.message) + "</p>");
    }
  }

  function openEditModal(plan) {
    const prefs = plan.preferences || {};
    popup(
      `<h2>Edit plan</h2>
       <form id="spEditForm" class="spForm">
         <div class="pair">
           <label>Category
             <select name="category">
               ${CATEGORIES.map(([v, l]) => `<option value="${v}" ${plan.category === v ? "selected" : ""}>${l}</option>`).join("")}
             </select>
           </label>
           <label>Activity<input name="activity" required maxlength="48" value="${safe(plan.activity)}"></label>
         </div>
         <label>Title<input name="title" required maxlength="80" value="${safe(plan.title)}"></label>
         <div class="pair">
           <label>Budget (₹)<input name="budget_amount" type="number" required min="1" value="${plan.budget_amount}"></label>
           <label>Basis<select name="budget_basis"><option value="per_person" ${plan.budget_basis === "per_person" ? "selected" : ""}>Per person</option><option value="total" ${plan.budget_basis === "total" ? "selected" : ""}>Total group</option></select></label>
         </div>
         <div class="pair">
           <label>Group size<input name="group_size" type="number" required min="1" max="100" value="${plan.group_size}"></label>
           <label>Duration (hrs)<input name="duration_hours" type="number" required min="1" max="24" value="${plan.duration_hours}"></label>
         </div>
         <div class="pair">
           <label>Date<input name="plan_date" type="date" required value="${safe(plan.plan_date)}"></label>
           <label>Start hour<input name="start_hour" type="number" min="0" max="23" required value="${plan.start_hour}"></label>
         </div>
         <div class="pair">
           <label>Location<input name="location" required maxlength="80" value="${safe(plan.location)}"></label>
           <label>Max km<input name="max_distance_km" type="number" min="1" max="500" value="${plan.max_distance_km ?? ""}"></label>
         </div>
         <label>Notes<input name="notes" maxlength="240" value="${safe(prefs.notes || "")}"></label>
         <label class="spCheck"><input type="checkbox" name="community_published" ${plan.community_published ? "checked" : ""}> Visible in Community</label>
         <button type="submit" class="spPrimaryGreen">Save changes</button>
       </form>`,
    );
    document.querySelector("#spEditForm").onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const body = Object.fromEntries(fd);
      body.action = "update";
      body.id = plan.id;
      body.community_published = fd.get("community_published") === "on";
      try {
        await api("", body);
        dlg.close();
        toast("Plan updated & participants notified!");
        load(true);
      } catch (err) {
        toast(err.message, true);
      }
    };
  }

  function bindPlanActions(scope) {
    scope.querySelectorAll("[data-chat]").forEach(
      (b) => (b.onclick = () => openChatModal(b.dataset.chat)),
    );
    scope.querySelectorAll("[data-invite]").forEach(
      (b) => (b.onclick = () => openInviteModal(b.dataset.invite)),
    );
    scope.querySelectorAll("[data-match]").forEach(
      (b) => (b.onclick = () => openMatchesModal(b.dataset.match)),
    );
    scope.querySelectorAll("[data-venues]").forEach(
      (b) => (b.onclick = () => openVenuesModal(b.dataset.venues)),
    );
    scope.querySelectorAll("[data-link]").forEach(
      (b) => (b.onclick = () => openLinkBookingModal(b.dataset.link)),
    );
    scope.querySelectorAll("[data-edit]").forEach((b) => {
      b.onclick = () => {
        const p = findPlan(b.dataset.edit);
        if (p) openEditModal(p);
      };
    });
    scope.querySelectorAll("[data-complete]").forEach((b) => {
      b.onclick = async () => {
        try {
          await api("", { action: "complete", id: b.dataset.complete });
          if (dlg.open) dlg.close();
          toast("Plan marked completed.");
          load(true);
        } catch (err) {
          toast(err.message, true);
        }
      };
    });
    scope.querySelectorAll("[data-cancel]").forEach((b) => {
      b.onclick = async () => {
        if (!confirm("Cancel this plan and notify participants?")) return;
        try {
          await api("", { action: "cancel", id: b.dataset.cancel });
          if (dlg.open) dlg.close();
          toast("Plan cancelled.");
          load(true);
        } catch (err) {
          toast(err.message, true);
        }
      };
    });
    scope.querySelectorAll("[data-respond]").forEach((b) => {
      b.onclick = async () => {
        try {
          await api("", {
            action: "respondInvite",
            planId: b.dataset.plan,
            decision: b.dataset.respond,
          });
          if (dlg.open) dlg.close();
          toast("Response sent!");
          load(true);
        } catch (err) {
          toast(err.message, true);
        }
      };
    });
    scope.querySelectorAll("[data-req]").forEach((b) => {
      b.onclick = async () => {
        try {
          await api("", {
            action: "manageRequest",
            planId: b.dataset.plan,
            target: b.dataset.user,
            decision: b.dataset.req,
          });
          toast("Request updated.");
          load(true);
        } catch (err) {
          toast(err.message, true);
        }
      };
    });
    scope.querySelectorAll("[data-remove]").forEach((b) => {
      b.onclick = async () => {
        if (!confirm("Remove this player from the plan?")) return;
        try {
          await api("", {
            action: "removeMember",
            planId: b.dataset.plan,
            target: b.dataset.remove,
          });
          toast("Player removed.");
          load(true);
        } catch (err) {
          toast(err.message, true);
        }
      };
    });
    scope.querySelectorAll("[data-join]").forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        try {
          await api("", { action: "requestJoin", planId: b.dataset.join });
          b.textContent = "Requested";
          toast("Join request sent!");
          load(false);
        } catch (err) {
          b.disabled = false;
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
        const p = findPlan(card.dataset.detail);
        if (p) openPlanDetail(p, card.dataset.detailMode || "community");
      };
    });

    const planSel = hostEl.querySelector("#spActivePlanSelect");
    if (planSel) {
      planSel.onchange = () => {
        selectedPlanId = planSel.value;
        render();
      };
    }

    const optUserId = hostEl.querySelector("#spOptUserId");
    if (optUserId) {
      optUserId.onclick = () => {
        const plan = selectedCreated();
        if (plan) openInviteModal(plan.id);
        else {
          activeTab = "create";
          render();
        }
      };
    }

    const optCommunity = hostEl.querySelector("#spOptCommunity");
    if (optCommunity) {
      optCommunity.onclick = async () => {
        const plan = selectedCreated();
        if (!plan) {
          activeTab = "community";
          render();
          return;
        }
        try {
          await api("", {
            action: "update",
            id: plan.id,
            community_published: !plan.community_published,
          });
          toast(
            plan.community_published
              ? "Hidden from Community."
              : "Published to Community!",
          );
          load(true);
        } catch (err) {
          toast(err.message, true);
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
        if (submitting) return;
        submitting = true;
        const btn = createForm.querySelector("[type=submit]");
        if (btn) {
          btn.disabled = true;
          btn.textContent = "Publishing…";
        }
        const fd = new FormData(createForm);
        const body = Object.fromEntries(fd);
        body.community_published = fd.get("community_published") === "on";
        body.action = "create";
        try {
          const created = await api("", body);
          selectedPlanId = created.id || "";
          activeTab = "mine";
          myFilter = "created";
          toast("Plan published!");
          await load(true);
        } catch (err) {
          toast(err.message, true);
          if (btn) {
            btn.disabled = false;
            btn.textContent = "Publish plan";
          }
        } finally {
          submitting = false;
        }
      };
    }

    const pushToggle = hostEl.querySelector("#spPushToggle");
    if (pushToggle) {
      pushToggle.onclick = async () => {
        try {
          pushOn =
            !pushOn && (await Notification.requestPermission()) === "granted";
          localStorage.setItem(pushKey, pushOn ? "on" : "off");
          render();
          toast(pushOn ? "Push notifications enabled." : "Push notifications off.");
        } catch {
          toast("Push notifications unavailable.", true);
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
          await load(true);
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    const markRead = hostEl.querySelector("#spMarkRead");
    if (markRead) {
      markRead.onclick = async () => {
        try {
          await api("", { action: "readNotifications" });
          await load(true);
        } catch (err) {
          toast(err.message, true);
        }
      };
    }

    bindPlanActions(hostEl);
  }

  return { mount };
})();
