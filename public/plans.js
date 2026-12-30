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
    sports: ["Badminton", "Football", "Cricket", "Tennis", "Basketball", "Pickleball", "Padel", "Volleyball", "Table Tennis", "Swimming", "Paintball"],
    movies: ["IMAX Movie", "Late Show", "Weekend Premiere"],
    dining: ["Group Dinner", "Cafe Meetup", "Brunch"],
    events: ["Live Concert", "Comedy Show", "Workshop"],
    adventure: ["Trekking", "Go-Karting", "Bowling"],
    stays: ["Weekend Resort", "Villa Stay", "Farmstay"],
  };
  let data = {
    myId: "",
    created: [],
    invited: [],
    joined: [],
    completed: [],
    community: [],
    notifications: [],
    privacy: { allow_invites: true, show_in_matching: true, invite_scope: "everyone" },
  };
  let activeTab = "create";
  let myFilter = "created";
  let communityCat = "";
  let hostEl = null;

  const api = (qs = "", body) => mobileApi("?view=plans" + qs, body);
  const clock = (h) => String(h).padStart(2, "0") + ":00";
  const shareUrl = (code) => location.origin + "/?plan=" + encodeURIComponent(code);
  const unreadCount = () => data.notifications.filter((n) => !n.read).length;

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
        const res = await api("&share=" + encodeURIComponent(sharedCode)).catch(() => null);
        if (res?.plan) openSharedPlan(res.plan);
      }
      render();
    } catch (e) {
      if (hostEl) hostEl.innerHTML = '<div class="panel"><p>Could not load Smart Plans.</p></div>';
    }
  }

  function mount(container) {
    hostEl = container;
    hostEl.innerHTML = '<div class="spWrap"><p class="spMuted">Loading Smart Plans…</p></div>';
    load();
  }

  function renderTabs() {
    const unread = unreadCount();
    const invCount = data.invited.length;
    return `<div class="spTabs">
      <button type="button" class="chip" data-tab="create" aria-pressed="${activeTab === "create"}">Create Plan</button>
      <button type="button" class="chip" data-tab="mine" aria-pressed="${activeTab === "mine"}">My Plans${invCount ? " (" + invCount + ")" : ""}</button>
      <button type="button" class="chip" data-tab="community" aria-pressed="${activeTab === "community"}">Community</button>
      <button type="button" class="chip" data-tab="alerts" aria-pressed="${activeTab === "alerts"}">Alerts${unread ? " · " + unread : ""}</button>
    </div>`;
  }

  function renderCreate() {
    const today = day();
    return `<form class="panel spForm" id="spCreateForm">
      <div class="spIdBar">
        <small>Your SlotZo User ID</small>
        <code>${safe(data.myId || "—")}</code>
        <button type="button" class="chip" id="spCopyMyId">Copy</button>
      </div>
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
        <label>Title (optional)<input name="title" maxlength="80" placeholder="Weekend doubles"></label>
      </div>
      <div class="pair">
        <label>Budget (₹)<input name="budget_amount" type="number" required min="1" max="1000000" value="400"></label>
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
        <label>Start hour (IST)<input name="start_hour" type="number" required min="0" max="23" value="18"></label>
      </div>
      <div class="pair">
        <label>Location / Area<input name="location" required maxlength="80" placeholder="RR Nagar, Bengaluru" value="Bengaluru"></label>
        <label>Max travel (km)<input name="max_distance_km" type="number" min="1" max="500" placeholder="10"></label>
      </div>
      <div class="pair">
        <label>Setting
          <select name="setting"><option>Any</option><option>Indoor</option><option>Outdoor</option></select>
        </label>
        <label>Skill / Group vibe
          <select name="skill"><option>Any level</option><option>Beginner</option><option>Intermediate</option><option>Competitive</option></select>
        </label>
      </div>
      <label>Notes / Preferences<input name="notes" maxlength="240" placeholder="Extra rackets available, split shuttle cost"></label>
      <label class="spCheck"><input type="checkbox" name="community_published" checked> Publish to Community so players can request to join</label>
      <button type="submit" class="cta">Create Smart Plan →</button>
    </form>`;
  }

  function planCard(p, mode) {
    const waText = [
      `Join my SlotZo plan: ${p.title}`,
      `${p.activity} · ${p.plan_date} at ${clock(p.start_hour)} IST (${p.duration_hours}h)`,
      `Area: ${p.location} · ₹${p.per_person_budget}/person`,
      `Open plan: ${shareUrl(p.share_code)}`,
    ].join("\n");
    const pendingReqs = (p.participants || []).filter((m) => m.status === "pending" && m.role === "requester");
    const acceptedList = (p.participants || []).filter((m) => m.status === "accepted");
    return `<article class="panel spCard">
      <div class="spCardTop">
        <span class="spBadge">${safe(p.category)}</span>
        <span class="spStatus ${p.status}">${safe(p.status)}</span>
      </div>
      <h3>${safe(p.title)}</h3>
      <p class="spMeta">
        ${safe(p.activity)} · ${safe(p.plan_date)} at ${clock(p.start_hour)} IST · ${p.duration_hours}h<br>
        ${safe(p.location)}${p.max_distance_km ? " (≤" + p.max_distance_km + " km)" : ""} · Group: ${p.accepted_count}/${p.group_size}<br>
        Budget: ₹${p.per_person_budget}/person (₹${p.total_budget} total)
      </p>
      ${p.preferences?.notes ? `<p class="spNotes">${safe(p.preferences.notes)}</p>` : ""}
      ${p.booking_reference ? `<div class="spLinked">Booking linked · Ref #${safe(String(p.booking_reference).slice(0, 8).toUpperCase())}</div>` : ""}
      ${
        mode === "created" && pendingReqs.length
          ? `<div class="spReqBox"><small>Join requests (${pendingReqs.length})</small>${pendingReqs
              .map(
                (r) => `<div class="spReqRow"><span>${safe(r.name)} <small>${safe(r.user_id)}</small></span>
                  <div>
                    <button type="button" class="chip active" data-req="accepted" data-plan="${p.id}" data-user="${r.account}">Accept</button>
                    <button type="button" class="chip" data-req="rejected" data-plan="${p.id}" data-user="${r.account}">Reject</button>
                  </div></div>`,
              )
              .join("")}</div>`
          : ""
      }
      <div class="spMembers">
        ${acceptedList.map((m) => `<span class="spMember">${safe(m.name)}</span>`).join("")}
      </div>
      <div class="spActions">
        <a class="chip" href="https://wa.me/?text=${encodeURIComponent(waText)}" target="_blank" rel="noopener noreferrer">Share WhatsApp</a>
        ${
          mode === "created"
            ? `<button type="button" class="chip" data-invite="${p.id}">Invite by ID</button>
               <button type="button" class="chip" data-match="${p.id}">Smart Matches</button>
               <button type="button" class="chip active" data-venues="${p.id}">Find Venue &amp; Split</button>
               <button type="button" class="chip" data-edit="${p.id}">Edit</button>
               <button type="button" class="chip" data-complete="${p.id}">Complete</button>
               <button type="button" class="chip deskDangerBtn" data-cancel="${p.id}">Cancel</button>`
            : mode === "invited"
              ? `<button type="button" class="chip active" data-respond="accepted" data-plan="${p.id}">Accept</button>
                 <button type="button" class="chip" data-respond="rejected" data-plan="${p.id}">Decline</button>`
              : mode === "community"
                ? `<button type="button" class="chip active" data-join="${p.id}">Request to join</button>`
                : mode === "joined"
                  ? `<button type="button" class="chip" data-venues="${p.id}">View Venues</button>`
                  : ""
        }
      </div>
    </article>`;
  }

  function renderMine() {
    const counts = {
      created: data.created.length,
      invited: data.invited.length,
      joined: data.joined.length,
      completed: data.completed.length,
    };
    const items = data[myFilter] || [];
    return `<div class="spSubTabs">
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
      items.map((p) => planCard(p, myFilter)).join("") ||
      `<div class="panel spEmpty"><p>No plans in ${myFilter} yet.</p></div>`
    }</div>`;
  }

  function renderCommunity() {
    const items = data.community.filter(
      (p) => !communityCat || p.category === communityCat,
    );
    return `<div class="spSubTabs">
      <button type="button" class="chip" data-ccat="" aria-pressed="${!communityCat}">All</button>
      ${CATEGORIES.map(
        ([k, l]) =>
          `<button type="button" class="chip" data-ccat="${k}" aria-pressed="${communityCat === k}">${l}</button>`,
      ).join("")}
    </div>
    <div class="spList">${
      items.map((p) => planCard(p, "community")).join("") ||
      '<div class="panel spEmpty"><p>No open community plans for this category yet.</p></div>'
    }</div>`;
  }

  function renderAlerts() {
    const pr = data.privacy || {};
    return `<div class="panel spPrivacy">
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
        <button type="submit" class="chip active">Save privacy settings</button>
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

  function openSharedPlan(plan) {
    popup(
      `<h2>Shared Plan</h2>
       <p><strong>${safe(plan.title)}</strong></p>
       <p>${safe(plan.activity)} · ${safe(plan.plan_date)} at ${clock(plan.start_hour)} IST (${plan.duration_hours}h)<br>
       ${safe(plan.location)} · ₹${plan.per_person_budget}/person</p>
       <button type="button" class="cta" id="spJoinShared">Request to join</button>`,
    );
    const btn = document.querySelector("#spJoinShared");
    if (btn) {
      btn.onclick = async () => {
        try {
          await api("", { action: "requestJoin", planId: plan.id });
          dlg.close();
          toast("Join request sent!");
          load();
        } catch (e) {
          toast(e.message, true);
        }
      };
    }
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
              await api("", { action: "invite", planId, target: b.dataset.sendInv });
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
            .join("") || "<p>No player matches available yet. Share your plan link on WhatsApp!</p>"),
      );
      document.querySelectorAll("[data-inv-match]").forEach((b) => {
        b.onclick = async () => {
          try {
            await api("", { action: "invite", planId, target: b.dataset.invMatch });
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
         <button type="submit" class="cta">Save changes</button>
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

  function render() {
    if (!hostEl) return;
    hostEl.innerHTML = `<div class="spWrap">
      ${renderTabs()}
      ${
        activeTab === "create"
          ? renderCreate()
          : activeTab === "mine"
            ? renderMine()
            : activeTab === "community"
              ? renderCommunity()
              : renderAlerts()
      }
    </div>`;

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
          toast("Smart Plan created!");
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

    hostEl.querySelectorAll("[data-invite]").forEach((b) => (b.onclick = () => openInviteModal(b.dataset.invite)));
    hostEl.querySelectorAll("[data-match]").forEach((b) => (b.onclick = () => openMatchesModal(b.dataset.match)));
    hostEl.querySelectorAll("[data-venues]").forEach((b) => (b.onclick = () => openVenuesModal(b.dataset.venues)));
    hostEl.querySelectorAll("[data-edit]").forEach((b) => {
      b.onclick = () => {
        const p = data.created.find((x) => x.id === b.dataset.edit);
        if (p) openEditModal(p);
      };
    });
    hostEl.querySelectorAll("[data-complete]").forEach((b) => {
      b.onclick = async () => {
        await api("", { action: "complete", id: b.dataset.complete });
        toast("Plan marked completed.");
        load();
      };
    });
    hostEl.querySelectorAll("[data-cancel]").forEach((b) => {
      b.onclick = async () => {
        if (!confirm("Cancel this plan and notify participants?")) return;
        await api("", { action: "cancel", id: b.dataset.cancel });
        toast("Plan cancelled.");
        load();
      };
    });
    hostEl.querySelectorAll("[data-respond]").forEach((b) => {
      b.onclick = async () => {
        await api("", { action: "respondInvite", planId: b.dataset.plan, decision: b.dataset.respond });
        toast("Response sent!");
        load();
      };
    });
    hostEl.querySelectorAll("[data-req]").forEach((b) => {
      b.onclick = async () => {
        await api("", { action: "manageRequest", planId: b.dataset.plan, target: b.dataset.user, decision: b.dataset.req });
        toast("Request updated.");
        load();
      };
    });
    hostEl.querySelectorAll("[data-join]").forEach((b) => {
      b.onclick = async () => {
        try {
          await api("", { action: "requestJoin", planId: b.dataset.join });
          b.textContent = "Requested";
          b.disabled = true;
          toast("Join request sent to creator!");
        } catch (err) {
          toast(err.message, true);
        }
      };
    });
  }

  return { mount };
})();
