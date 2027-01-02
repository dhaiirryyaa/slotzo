const hub = (() => {
  const invite = new URLSearchParams(location.search).get("invite") || "";
  let state = { games: [], ranking: [], notices: [] },
    prefs = { area: "", personal: true, alerts: true, interests: [] },
    loaded = false;
  const api = (data) => mobileApi("?view=hub", data);
  let refreshed = 0,
    revision = 0,
    shownGames = [],
    pending;
  let gameCache, gameTime=0, gameRequest;
  const joining=new Set();
  function readGames(){
    if(gameCache&&Date.now()-gameTime<5000)return Promise.resolve(gameCache);
    if(!gameRequest){
      const id=revision;
      gameRequest=mobileApi("?view=hub&scope=games&invite="+encodeURIComponent(invite))
        .then(result=>{
          if(id!==revision)return gameCache;
          gameTime=Date.now();
          return gameCache=result.games;
        }).finally(()=>{if(id===revision)gameRequest=undefined});
    }
    return gameRequest;
  }
  const read = (reuse = false, ttl = 30000) => {
    if (reuse && Date.now() - refreshed < ttl) return Promise.resolve();
    if (!pending) {
      const id = revision;
      pending = fetchState(id).finally(() => {
        if (id === revision) pending = undefined;
      });
    }
    return pending;
  };
  function invalidate() {
    revision++;
    gameTime=0; gameRequest=undefined;
    pending = undefined;
    refreshed = 0;
  }
  function warm() {
    read(true).catch(() => {});
  }
  const fetchState = async (id) => {
    const result = await mobileApi(
      "?view=hub&invite=" + encodeURIComponent(invite),
    );
    if (id !== revision) return;
    state = result;
    if(!gameCache){
      gameCache=result.games;
      gameTime=Date.now();
    }
    if (result.settings) prefs = result.settings;
    loaded = true;
    refreshed = Date.now();
  };
  const initial = () => (invite || new URLSearchParams(location.search).has("community") ? 7 : 0);
  const area = () => prefs.area.toLowerCase();
  const title = () => "Venues in " + safe(prefs.area || "Bengaluru");
  const topics = () => [
    ...new Set([
      ...sports,
      ...listings.map((v) => v.sport),
      "Movies",
      "Dining",
      "Events",
      "Adventure",
      "Stays",
      "Getaways",
    ]),
  ];
  const partnerTop = () =>
    !androidShell && playerPath === "/" && !window.player?.partner && !ownerLogin
      ? '<a class="chip active topPartnerBtn" href="/?owner=1">Partner<span> with us</span></a>'
      : "";
  const tools = () =>
    '<div class="tools">' + partnerTop() + '<button onclick="hub.settings()" class="locality">' +
    safe(prefs.area || "Bengaluru") +
    " ▾</button>" +
    ["bell", "calendar-days", "user-round"]
      .map(
        (name, i) =>
          '<button aria-label="' +
          ["Notifications", "Bookings", "Profile"][i] +
          '" onclick="' +
          ["hub.news()", "mobileTab(2)", "mobileTab(4)"][i] +
          '">' +
          icon(name) +
          (i === 0 &&
          prefs.alerts &&
          state.notices.some((n) => !db.readAt || n.created > db.readAt)
            ? "•"
            : "") +
          "</button>",
      )
      .join("") +
    "</div>";
  function header(i) {
    theme();
    db.savedListings ??= [];
    db.recent ??= [];
    db.hidden ??= [];
    if(player.guest){
      $(".appTop").lastElementChild.outerHTML='<div class="actions"><a class="chip" href="/?login=1">Sign in</a><a class="chip active" href="/?owner=1">Partner with us</a></div>'
      return
    }
    $("nav").innerHTML = tabsForApp
      .map((n, j) =>
        btn(
          icon(symbols[j]) + tabs[j],
          "mobileTab(" + n + ")",
          n === i ? "active" : "",
        ),
      )
      .join("");
    $(".appTop").lastElementChild.outerHTML = tools();
    paint();
  }
  const field = (label, name, value = "", attrs = "") =>
    "<label>" +
    label +
    '<input name="' +
    name +
    '" value="' +
    safe(value) +
    '" ' +
    attrs +
    "></label>";
  const select = (label, name, values, val) =>
    "<label>" +
    label +
    '<select name="' +
    name +
    '">' +
    values
      .map(
        (x) =>
          "<option " +
          (val === x ? "selected" : "") +
          ">" +
          safe(x) +
          "</option>",
      )
      .join("") +
    "</select></label>";
  const checks = (values) =>
    '<div class="choices">' +
    topics()
      .map(
        (x) =>
          '<label><input type="checkbox" name="interest" value="' +
          safe(x) +
          '" ' +
          (values.includes(x) ? "checked" : "") +
          ">" +
          safe(x) +
          "</label>",
      )
      .join("") +
    "</div>";
  const submit = (t) => '<button class="cta" type="submit">' + t + "</button>";
  function settings() {
    popup(
      '<h2>Play preferences</h2><form onsubmit="event.preventDefault();hub.preferences(this)">' +
        field(
          "Bengaluru area",
          "area",
          prefs.area,
          'placeholder="All areas" maxlength="80"',
        ) +
        "<h3>My interests</h3>" +
        checks(prefs.interests) +
        (window.appAppearance ? appAppearance.controls() : select(
          "Appearance",
          "theme",
          ["Light", "Dark", "System"],
          ["Light", "Dark", "System"][db.theme],
        )) +
        select(
          "Personalised suggestions",
          "personal",
          ["On", "Off"],
          prefs.personal ? "On" : "Off",
        ) +
        select(
          "Show notification badge",
          "alerts",
          ["On", "Off"],
          prefs.alerts ? "On" : "Off",
        ) +
        "<p>When enabled, we use your interests, saves and recent activity. Unique venue views count toward weekly trends. No GPS required.</p>" +
        submit("Save preferences") +
        "</form>",
    );
  }
  async function preferences(form) {
    const f = new FormData(form);
    try {
      const p = {
        area: f.get("area").trim(),
        personal: f.get("personal") === "On",
        alerts: f.get("alerts") === "On",
        interests: f.getAll("interest"),
      };
      await api({ action: "prefs", ...p });
      invalidate();
      prefs = p;
      if(!window.appAppearance) db.theme = form.elements.theme.selectedIndex;
      save();
      dlg.close();
      mobileTab(mobileIndex);
    } catch (e) {
      alert(e.message);
    }
  }
  function profile() {
    return (
      '<div class="actions">' +
      btn("Preferences", "hub.settings()") +
      btn("Saved venues", "mobileSaved=true;mobileTab(0)") +
      btn("Reservations", "mobileTab(2)") +
      btn("Get support", "hub.support()") +
      (player.platformAdmin ? btn("Platform admin", "hub.openAdmin()") : "") +
      "</div>"
    );
  }
  async function news() {
    try {
      const inbox=await mobileApi("?view=hub&scope=inbox");
      state.notices=inbox.notices.map(n=>({...n,created:new Date(n.created+"Z").toISOString()}));
      state.upcoming=inbox.upcoming;
      db.readAt = state.notices[0]?.created;
      save();
      if(!ownerLogin)header(mobileIndex);
      popup(
        "<h2>Notifications</h2>" +
          (navigator.userAgent.includes("PhoneAlerts/1")?'<a class="chip active" href="slotzo://alerts?account='+encodeURIComponent(window.player.account)+'">Manage Android notifications</a>':"") +
          (state.upcoming || [])
            .map(
              (b) =>
                "<p>Upcoming · " +
                safe(b.name) +
                " · " +
                b.day +
                " at " +
                b.hour +
                ":00 IST</p>",
            )
            .join("") +
          (state.notices
            .map((n) => "<p>" + safe(n.message) + "</p>")
            .join("") || "<p>No new game updates.</p>") +
          btn("View bookings", "dlg.close();mobileTab(2)"),
      );
    } catch (e) {
      alert(e.message);
    }
  }
  async function support() {
    const reason = prompt(
      "Describe your issue and include your booking ID if relevant. Never include passwords, PINs or card details.",
    );
    if (reason)
      try {
        await api({ action: "support", reason });
        alert("Request recorded");
      } catch (e) {
        alert(e.message);
      }
  }
  // Keep the public directory separate from the partner's own listing indices.
  let adminListings=[]
  async function openAdmin(){
    if(!player.platformAdmin)return
    popup('<h2>Platform admin</h2><p role="status">Checking access…</p>')
    const marker=dlg.querySelector('[role=status]')
    try{
      const [rows]=await Promise.all([mobileApi('?view=directory'),read()])
      if(!marker.isConnected||!dlg.open)return
      if(!state.reports)throw Error('Admin access unavailable. Refresh and sign in again.')
      adminListings=rows
      reports()
    }catch(e){if(marker.isConnected)marker.textContent=e.message}
  }
  function editAdminListing(i){
    dlg.close()
    ++generation
    clearTimeout(refreshTimer)
    editVenue(i,true,false,adminListings[i])
  }
  async function manage(action, i, form) {
    if (!form && !confirm("Confirm this change?")) return;
    try {
      const data = form
        ? Object.fromEntries(new FormData(form))
        : { id: (action === "unpublish" ? adminListings : state.campaigns)[i].id };
      await api({ action, ...data });
      invalidate();
      await read();
      directoryData.clear();
      ownerData.clear();
      adminListings = await directoryData.get();
      reports();
    } catch (e) {
      alert(e.message);
    }
  }
  function offers() {
    return (state.promos || [])
      .map((p) => {
        const i = listings.findIndex((v) => v.id === p.venue && local(v));
        return i < 0
          ? ""
          : btn(
              safe(p.title) +
                " · " +
                safe(listings[i].name) +
                (p.code ? " · Show " + safe(p.code) + " at venue" : "") +
                " →",
              "mobileSchedule(" + i + ")",
              "chip wideBtn",
            );
      })
      .join("");
  }
  function reports() {
    const platform="<p>" +
        Object.entries(state.stats)
          .map(([k, v]) => k + " · " + v)
          .join("<br>") +
        "<br>" +
        state.metrics.map((m) => safe(m.event) + " · " + m.hits).join("<br>") +
        "</p>"
    const venues="<h3>Published listings</h3>" +
        btn("New venue", "dlg.close();editVenue()") +
        adminListings
          .map(
            (v, i) =>
              btn(
                "Edit " + safe(v.name),
                "hub.editAdminListing(" + i + ")",
              ) +
              btn(
                "Unpublish " + safe(v.name),
                "hub.manage('unpublish'," + i + ")",
              ),
          )
          .join("")
    const offersPanel='<h3>Schedule a venue offer</h3><form onsubmit="event.preventDefault();hub.manage(\'promo\',0,this)"><label>Venue<select required name="venue">' +
        adminListings
          .map(
            (v) => '<option value="' + v.id + '">' + safe(v.name) + "</option>",
          )
          .join("") +
        "</select></label>" +
        field("Offer terms", "title", "", 'required maxlength="80"') +
        field("In-person code", "code") +
        field("Starts", "begins", day(), 'required type="date"') +
        field("Ends", "ends", day(7), 'required type="date"') +
        submit("Schedule") +
        "</form>" +
        state.campaigns
          .map((p, i) =>
            btn(
              "Remove " + safe(p.title) + " · " + p.ends,
              "hub.manage('removePromo'," + i + ")",
            ),
          )
          .join("")
    const followup="<h2>Payment follow-up</h2>" +
        ((state.payments||[]).map(p=>'<p>'+safe(p.name)+' · ₹'+p.amount+' · '+safe(p.status==='confirmed'?'Transfer '+p.transfer:'Refund '+p.status)+'<br><code>'+safe(p.id)+'</code></p>').join('')||'<p>No flagged checkouts.</p>')+
        "<h2>Account deletion requests</h2>" +
        ((state.deletions||[]).map(d=>'<p>'+safe(d.requested_at.slice(0,10))+' · <code>'+safe(d.account)+'</code></p>').join('')||'<p>No pending requests.</p>')+
        "<h2>Reports & support</h2>" +
        (state.reports
          .map(
            (r, i) =>
              "<p>" +
              safe(r.reason) +
              "</p>" +
              btn("Reply & resolve", "hub.resolve(" + i + ",true)") +
              btn("Resolve", "hub.resolve(" + i + ")"),
          )
          .join("") || "All clear")
    renderAdmin(venues,offersPanel,followup+ "<h3>Platform activity</h3>"+platform)

  }
  async function resolve(i,respond=false) {
    const reply=respond?prompt("Reply to the reporter in SlotZo notifications (up to 500 characters)")?.trim():""
    if(respond&&(!reply||reply.length>500))return
    if(!respond&&!confirm("Close this report without a reply?"))return
    try {
      await api({ action: "resolve", id: state.reports[i].id, reply });
      await read();
      reports();
    } catch (e) {
      alert(e.message);
    }
  }
  const banner = (tag, name, text, to, img) =>
    '<button class="spot" style="background-image:linear-gradient(90deg,#06181af7,#07172388 52%,#07172316),url(' +
    img +
    '.jpg)" onclick="mobileTab(' +
    to +
    ')"><small>' +
    tag +
    "</small><strong>" +
    name +
    "</strong><span>" +
    text +
    " →</span></button>";
  async function home() {
    const k = generation;
    root
      .querySelector(".search")
      .insertAdjacentHTML(
        "afterend",
        '<div class="spots">' +
          banner(
            "OUTING PLANNER",
            "Make time<br>to play.",
            "Build a plan",
            5,
            8,
          ) +
          banner("COMMUNITY", "Find your team", "Join a game", 7, 2) +
          banner(
            "EXPERIENCES",
            "Try something new",
            "Explore activities",
            8,
            4,
          ) +
          '</div><div class="spotDots">' +
          ["Plan", "Community", "Experiences"]
            .map(
              (label, i) =>
                '<button aria-label="Show ' +
                label +
                ' banner" aria-pressed="' +
                (i === 0) +
                '" onclick="hub.slide(' +
                i +
                ')"></button>',
            )
            .join("") +
          '</div><div class="sportBar">' +
          row("Pick a sport", btn("View all", "hub.allSports()", "more")) +
          '</div><div class="choices rail sportRail">' +
          [
            ...new Set([
              ...listings.map((v) => v.sport),
              ...sports,
              "Paintball",
            ]),
          ]
            .map(sportTile)
            .join("") +
          "</div>",
      );
    const slides = root.querySelector(".spots");
    const dots = root.querySelectorAll(".spotDots button");
    slides.onscroll = () => {
      const current = Math.round(
        slides.scrollLeft /
          (slides.children[1].offsetLeft - slides.children[0].offsetLeft),
      );
      dots.forEach((dot, i) =>
        dot.setAttribute("aria-pressed", String(i === current)),
      );
    };
    mobileFeed();
    if(player.guest)return;
    if (loaded && Date.now() - refreshed < 30000) return;
    try {
      await read(true);
      if (k === generation) {
        header(0);
        mobileFeed();
      }
    } catch {}
  }
  function slide(i) {
    const slides = root.querySelector(".spots");
    slides.scrollTo({
      left: slides.children[i].offsetLeft - slides.children[0].offsetLeft,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  function sportTile(name) {
    const img = images[sports.indexOf(name)];
    const art = img
      ? '<img src="/icons/' + img + '.png" alt="">'
      : '<img src="/icons/' + (name === "Paintball" ? "paintball" : name === "Box Cricket" ? "box_cricket" : "other") + '.png" alt="">';
    return btn(
      "<span>" + art + "</span>" + safe(name),
      "hub.filter(this.textContent)",
      "sportTile",
    );
  }
  function allSports() {
    popup(
      '<h2>Pick a sport</h2><div class="sportMenu">' +
        [...new Set([...listings.map((v) => v.sport), ...sports, "Paintball"])]
          .map(sportTile)
          .join("") +
        "</div>" +
        btn("All venues", "hub.filter('')", "cta"),
    );
  }
  function filter(t) {
    if (dlg.open) dlg.close();
    mobileSaved = false;
    const search = root.querySelector("input");
    search.value = search.value === t ? "" : t;
    mobileFeed();
  }
  function visit(id) {
    if (!loaded || !prefs.personal) return;
    db.recent = [id, ...db.recent.filter((x) => x !== id)].slice(0, 10);
    save();
    api({ action: "view", id }).catch(() => {});
  }
  const rank = (v) => state.ranking.find((r) => r.id === v.id) || {};
  const local = (v) => v.area.toLowerCase().includes(area());
  function cards(items, hide = false) {
    return (
      '<div class="grid">' +
      (items
        .map((v) => {
          const i = listings.indexOf(v),
            r = rank(v);
          return (
            '<article class="panel">' +
            venueGallery(v, i, true) +
            "<h3>" +
            safe([v.name,v.info?.court].filter(Boolean).join(" · ")) +
            "</h3><p>" +
            safe(v.sport) +
            " · " +
            safe(v.area) +
            " · ₹" +
            v.price +
            "/hr<br>" +
            (mobileIndex===8&&categoryIndex===1&&r.weekend
              ? "Weekend · "+safe(r.weekend.slice(0,16))+" IST"
              : r.next
              ? "Next slot " + safe(r.next.slice(0, 16)) + " IST"
              : "Check availability") +
            "</p>" +
            btn("View slots", "mobileSchedule(" + i + (mobileIndex===8&&categoryIndex===1&&r.weekend?",'"+r.weekend.slice(0,10)+"'":"") + ")", "chip active") +
            (hide ? btn("Not interested", "hub.dismiss(" + i + ")") : "") +
            "</article>"
          );
        })
        .join("") || "<p>No matching listings yet.</p>") +
      "</div>"
    );
  }
  const trending = () =>
    listings
      .filter((v) => local(v) && rank(v).views)
      .sort((a, b) => rank(b).views - rank(a).views);
  function extras(term, saved) {
    if (saved || term) return;
    const recent = db.recent
      .map((id) => listings.find((v) => v.id === id))
      .filter(Boolean);
    $("#feed").insertAdjacentHTML(
      "beforeend",
      offers() +
        (prefs.personal && recent.length
          ? row("Recently viewed") + cards(recent.slice(0, 3))
          : "") +
        (trending().length
          ? row("Trending this week") + cards(trending().slice(0, 3))
          : ""),
    );
  }
  function dismiss(i) {
    db.hidden.push(listings[i].id);
    save();
    personal();
  }
  function feature(title, symbol, action = "") {
    return (
      '<div class="featureHead">' +
      row("<span>" + icon(symbol) + "</span>" + title, action) +
      "</div>"
    );
  }
  function personal() {
    const score = (v) =>
      Number(!!rank(v).next) * 2 +
      (prefs.personal
        ? Number(prefs.interests.includes(v.sport)) * 5 +
          Number(db.savedListings.includes(v.id)) * 3 +
          Number((state.history || []).some((h) => h.sport === v.sport)) * 3 +
          Number(
            !!db.lastSearch &&
              [v.name, v.area, v.sport]
                .join(" ")
                .toLowerCase()
                .includes(db.lastSearch),
          ) *
            2 +
          Number(
            listings.some(
              (w) => db.recent.includes(w.id) && w.sport === v.sport,
            ),
          ) *
            2
        : 0);
    const matches = listings
      .filter((v) => local(v) && !db.hidden.includes(v.id))
      .sort((a, b) => score(b) - score(a) || a.price - b.price);
    root.innerHTML =
      feature("For You", "sparkles", btn("Edit interests", "hub.settings()")) +
      "<p>" +
      (prefs.personal
        ? "Based on interests, saves, recent searches, past reservations and open slots."
        : "Sorted by open slots and price.") +
      '</p><div class="choices rail">' +
      [
        "All",
        ...new Set(matches.map((v) => v.sport)),

      ]
        .map((x, i) => btn(safe(x), "hub.topic(this.textContent," + i + ")"))
        .join("") +
      '</div><section id="results">' +
      cards(matches, true) +
      "</section>" +
      (db.hidden.length
        ? btn("Restore hidden venues", "db.hidden=[];save();mobileTab(6)")
        : "") +
      (trending().length
        ? row("Popular nearby") +
          cards(trending().filter((v) => !db.hidden.includes(v.id)))
        : "") +
      row("Offers") +
      (offers() || "<p>No verified offers in this area yet.</p>");
    paint();
  }
  function topic(t, i) {
    if (!i) return personal();
    root
      .querySelectorAll(".rail button")
      .forEach((el, j) => el.classList.toggle("active", j === i));
    $("#results").innerHTML = cards(
      listings.filter(
        (v) => local(v) && v.sport === t && !db.hidden.includes(v.id),
      ),
      true,
    );
    paint();
  }
  let categoryIndex = 0;
  function experiences() {
    root.innerHTML =
      feature("Experiences", "compass") +
      offers() +
      '<div class="search">' +
      icon("search") +
      '<input type="search" placeholder="Search sports, venues or areas…" oninput="hub.results(this.value)"></div><div class="tiles">' +
      categories
        .map((x, i) =>
          btn(
            icon(["compass","calendar-days","sun","warehouse","trees","ticket"][i]) + safe(x),
            "hub.category(" + i + ")",
            categoryIndex === i ? "active" : "",
          ),
        )
        .join("") +
      '</div><section id="results"></section>';
    results("");
  }
  function category(i) {
    categoryIndex = i;
    root.querySelectorAll('.tiles button').forEach((b,n)=>b.classList.toggle('active',n===i))
    results(root.querySelector('input[type=search]').value);
  }
  function results(t) {
    const q=t.trim().toLowerCase()
    const list=listings.filter(v=>local(v)&&[v.name,v.sport,v.area,v.info?.court,...(v.info?.packages||[]).map(p=>p.name)].join(' ').toLowerCase().includes(q))
    const matches=list.filter(v=>{
      const r=rank(v)
      switch(categoryIndex){
        case 1:return !!r.weekend
        case 2:return r.next?.startsWith(day())
        case 3:return ['Indoor','Both'].includes(v.info?.setting)
        case 4:return ['Outdoor','Both'].includes(v.info?.setting)
        case 5:return v.info?.packages?.length
        default:return true
      }
    })
    $("#results").innerHTML=row(safe(categories[categoryIndex]))+(matches.length?cards(matches):
      '<p>No matching venues here. Try another area or filter.</p>'+btn('All activities',"root.querySelector('input[type=search]').value='';hub.category(0)"))
    paint()
  }
  let planPosition,
    planData,
    slots = [],
    routes = [],
    chosen = 0;
  const timing = (g) =>
    field(
      "Date",
      "date",
      g?.date || day(1),
      'type="date" required min="' + day() + '" max="' + day(365) + '"',
    ) +
    field(
      "Start hour · IST",
      "hour",
      g?.hour ?? 17,
      'type="number" required min="0" max="23"',
    );
  function planner() {
    root.innerHTML = '<div id="smartPlansRoot"></div>';
    if (typeof smartPlans !== "undefined") {
      const spEl = root.querySelector("#smartPlansRoot");
      if (spEl) smartPlans.mount(spEl);
    }
  }
  async function build(form) {
    const f = new FormData(form),
      p = Object.fromEntries(f);
    p.duration = +p.duration;
    p.total = p.budget * (p.basis === "Per person" ? p.size : 1);
    p.interests = f.getAll("interest");
    const k = generation;
    try {
      let position;
      if (p.distance) {
        if (!navigator.geolocation)
          throw Error(
            "Location unavailable. Clear distance to use manual area.",
          );
        position = (
          await new Promise((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(
              resolve,
              () =>
                reject(
                  Error(
                    "Location unavailable. Clear distance to use manual area.",
                  ),
                ),
              { timeout: 8000 },
            ),
          )
        ).coords;
      }
      const [data, venuesNow] = await Promise.all([
        api({ ...p, action: "plan" }),
        directoryData.get(),
      ]);
      if (k === generation) listings = venuesNow;
      if (k !== generation) return;
      planData = p;
      planPosition = position;
      slots = data
        .map((s) => ({ ...s, v: listings.find((v) => s.id === v.id) }))
        .filter(
          (s) => s.v && (!position || within(s.v.info, position, p.distance)),
        );
      const filtered = slots.filter(
        (s) => !p.interests.length || p.interests.includes(s.v.sport),
      );
      routes = [];
      chosen = 0;
      for (const seed of filtered) {
        let left = p.total,
          route = [];
        for (const s of [seed, ...filtered]) {
          if (
            s.hour < seed.hour ||
            s.price > left ||
            route.some((x) => x.hour === s.hour)
          )
            continue;
          route.push(s);
          left -= s.price;
          if (route.length === 3) break;
        }
        routes.push(route);
        if (routes.length === 3) break;
      }
      draw();
      $("#routes").scrollIntoView({ behavior: "smooth" });
    } catch (e) {
      alert(e.message);
    }
  }
  function draw() {
    const route = routes[chosen] || [],
      total = route.reduce((t, s) => t + s.price, 0);
    $("#routes").innerHTML =
      row("Your itinerary") +
      routes
        .map((_, i) =>
          btn(
            "Plan " + (i + 1),
            "hub.choose(" + i + ")",
            i === chosen ? "chip active" : "chip",
          ),
        )
        .join("") +
      (route.length
        ? "<h3>₹" +
          total +
          " total · ₹" +
          (total / planData.size).toFixed(2) +
          " each</h3><p>" +
          planData.date +
          " · IST · Estimates only. Confirm group capacity and travel time with each venue. Slots are not held.</p>" +
          (total > planData.total
            ? "<strong>Over budget by ₹" +
              (total - planData.total) +
              "</strong>"
            : "")
        : "<p>No matching stops. Try another date, budget or activity.</p>") +
      route
        .map(
          (s, i) =>
            '<article class="panel"><small>' +
            s.hour +
            ":00 – " +
            (s.hour + 1) +
            ":00 · ₹" +
            s.price +
            "</small><h3>" +
            safe(s.v.name) +
            "</h3><p>" +
            safe(s.v.sport) +
            " · " +
            safe(s.v.area) +
            "</p>" +
            btn("Reserve", "hub.reserve(" + i + ")", "chip active") +
            btn("Replace", "hub.pick(" + i + ")") +
            btn("Remove", "hub.remove(" + i + ")") +
            "</article>",
        )
        .join("") +
      btn("＋ Add stop", "hub.pick(-1)");
  }
  function reserve(i) {
    const s = routes[chosen][i];
    const index=listings.findIndex(v=>v.id===s.id)
    if(index<0)return popup('<p>This listing changed. Build a new plan to refresh availability.</p>')
    if(s.v.info?.court||s.v.info?.packages?.length)return mobileSchedule(index,planData.date,s.hour)
    mobileChange(
      "book",
      s.id,
      planData.date,
      s.hour,
      s.price,
      index,
    );
  }
  function choose(i) {
    chosen = i;
    draw();
  }
  function remove(i) {
    routes[chosen].splice(i, 1);
    draw();
  }
  async function pick(i) {
    const key = generation;
    popup('<p id="checkingStops">Checking open slots…</p>');
    const marker = $("#checkingStops");
    try {
      const [data, directory] = await Promise.all([
        api({ ...planData, action: "plan" }),
        mobileApi("?view=directory"),
      ]);
      if (key !== generation || !marker.isConnected || !dlg.open) return;
      listings=directory
      const route = routes[chosen] || [],
        old = route[i];
      slots = data
        .map((s) => ({ ...s, v: directory.find((v) => s.id === v.id) }))
        .filter(
          (s) =>
            s.v &&
            (!planPosition ||
              within(s.v.info, planPosition, planData.distance)) &&
            !route.some((x, k) => k !== i && x.hour === s.hour) &&
            !(
              old &&
              old.id === s.id &&
              old.hour === s.hour &&
              old.price === s.price
            ),
        );
      popup(
        "<h2>" +
          (old ? "Replace " + safe(old.v.sport) : "Add a stop") +
          "</h2>" +
          "<p>" +
          planData.date +
          " · IST · Group budget ₹" +
          planData.total +
          "</p>" +
          '<label>Activity<select id="stopSport" onchange="hub.alternatives(' +
          i +
          ')"><option value="">All activities</option>' +
          [...new Set(slots.map((s) => s.v.sport))]
            .map((x) => "<option>" + safe(x) + "</option>")
            .join("") +
          '</select></label><section id="stopOptions"></section>',
      );
      alternatives(i);
    } catch (e) {
      if (marker.isConnected && dlg.open)
        popup("<p>" + safe(e.message) + "</p>");
    }
  }
  function alternatives(i) {
    const sport = $("#stopSport").value;
    const fixed = (routes[chosen] || []).reduce(
      (sum, s, k) => sum + (i === k ? 0 : s.price),
      0,
    );
    $("#stopOptions").innerHTML =
      slots
        .map((s, j) => {
          if (sport && s.v.sport !== sport) return "";
          const total = fixed + s.price;
          return btn(
            s.hour +
              ":00 · " +
              safe(s.v.name) +
              " · " +
              safe(s.v.sport) +
              " · ₹" +
              s.price +
              "<br>New total ₹" +
              total +
              " · ₹" +
              (total / planData.size).toFixed(2) +
              " each" +
              (total > planData.total
                ? "<br>Over budget by ₹" + (total - planData.total)
                : ""),
            "hub.change(" + i + "," + j + ")",
            "chip wideBtn",
          );
        })
        .join("") || "<p>No other open slots in this window.</p>";
  }
  function change(i, j) {
    const r = (routes[chosen] ??= []);
    r[i < 0 ? r.length : i] = slots[j];
    r.sort((a, b) => a.hour - b.hour);
    dlg.close();
    draw();
  }
  function community() {
    shownGames = gameCache||[];
    root.innerHTML =
      feature(
        "Community",
        "users-round",
        btn("＋ Host", "hub.host()", "chip active"),
      ) +
      '<p class="communityRule">' +
      icon("shield-check") +
      ' Meet in public places and never send advance payments to hosts.</p><details class="filters"><summary>' +
      icon("sliders-horizontal") +
      ' Filter games <span id="filterCount"></span></summary><form class="pair gameFilters" onsubmit="event.preventDefault()" oninput="hub.games()">' +
      field("Sport or area", "q", "", 'type="search"') +
      field("Date", "date", "", 'type="date"') +
      field("From hour", "hour", "", 'type="number" min="0" max="23"') +
      field("Max ₹", "cost", "", 'type="number" min="0"') +
      select("Level", "skill", [
        "All",
        "Beginner",
        "Intermediate",
        "Advanced",
      ]) +
      select("Show", "show", ["All games", "Open spots", "My games"]) +
      '<button type="button" class="chip" onclick="this.form.reset();hub.games()">Reset filters</button><button type="button" class="chip active" onclick="this.closest(\'details\').open=false">Done</button></form></details><section id="results"></section>';
    games();
  }
  function games() {
    const f = Object.fromEntries(new FormData(root.querySelector(".gameFilters")));
    const count = [
      f.q,
      f.date,
      f.hour,
      f.cost,
      f.skill !== "All",
      f.show !== "All games",
    ].filter(Boolean).length;
    $("#filterCount").textContent = count ? " · " + count + " active" : "";
    $("#results").innerHTML =
      shownGames
        .map((g, i) => {
          if (
            ![g.sport, g.area, g.place]
              .join(" ")
              .toLowerCase()
              .includes(f.q.toLowerCase()) ||
            (f.date && g.date !== f.date) ||
            (f.hour && g.hour < +f.hour) ||
            (f.cost && g.cost > +f.cost) ||
            (f.skill !== "All" && g.skill !== f.skill && g.skill !== "All") ||
            (f.show === "Open spots" && g.count >= g.limit) ||
            (f.show === "My games" && !g.status)
          )
            return "";
          const act = (name, action, k = -1) =>
            action==="join"&&joining.has(g.id)?'<button class="chip" disabled aria-busy="true">Joining…</button>':
            btn(name, "hub.act(" + i + ",'" + action + "'," + k + ")");
          return (
            '<article class="panel"><small>' +
            safe(g.date) +
            " · " +
            g.hour +
            ":00 IST · " +
            safe(g.skill) +
            "</small><h2>" +
            safe(g.sport) +
            "</h2><p>" +
            safe(g.place) +
            " · " +
            safe(g.area) +
            "<br>Hosted by @" +
            safe(g.author) +
            " · " +
            g.count +
            "/" +
            g.limit +
            " players · " +
            safe(g.access) +
            "<br>" +
            (g.cost ? "₹" + g.cost + " each · settle in person" : "Free") +
            "</p><p>" +
            safe(g.rules) +
            "</p>" +
            (g.status === "Host"
              ? btn("Edit", "hub.host(" + i + ")") +
                btn("Invite", "hub.share(" + i + ")") +
                act("Cancel game", "cancel") +
                g.requests
                  .map(
                    (m, k) =>
                      "<p>@" +
                      safe(m.name) +
                      (m.accepted
                        ? " · Joined"
                        : act("Approve", "approve", k)) +
                      act(m.accepted ? "Remove" : "Reject", "reject", k) +
                      "</p>",
                  )
                  .join("")
              : (g.status
                  ? act(g.status + " · Leave", "leave")
                  : g.count >= g.limit
                    ? "Full"
                    : act(
                        g.access === "Approval"
                          ? "Request to join"
                          : "Join game",
                        "join",
                      )) +
                act("Report", "report") +
                act("Block host", "block")) +
            "</article>"
          );
        })
        .join("") ||
      '<div class="emptyGame"><h3>' +
        (count ? "No matching games" : "Start a game") +
        "</h3><p>" +
        (count
          ? "Try a different date or reset the filters."
          : "Choose a sport and time, then invite your team.") +
        "</p>" +
        (count
          ? btn("Show all games", "mobileTab(7)")
          : btn("Create a game", "hub.host()", "chip active")) +
        "</div>";
  }
  function host(i = -1) {
    const g = shownGames[i] || {};
    popup(
      "<h2>" +
        (g.id ? "Edit" : "Host") +
        ' a game</h2><p>Reserve listed venues first. Hosting does not book a court.</p><form onsubmit="event.preventDefault();hub.publish(this,' +
        i +
        ')">' +
        field(
          "Sport or activity",
          "sport",
          g.sport,
          'required maxlength="80"',
        ) +
        field("Venue name", "place", g.place, "required") +
        field("Area", "area", g.area || prefs.area, "required") +
        '<div class="pair">' +
        timing(g) +
        field(
          "Players incl. you",
          "limit",
          g.limit || 4,
          'type="number" required min="2" max="100"',
        ) +
        field(
          "₹ each · in person",
          "cost",
          g.cost || 0,
          'type="number" required min="0"',
        ) +
        select(
          "Level",
          "skill",
          ["All", "Beginner", "Intermediate", "Advanced"],
          g.skill,
        ) +
        select("Access", "access", ["Open", "Approval", "Invite"], g.access) +
        "</div>" +
        field("Description and rules", "rules", g.rules, 'maxlength="500"') +
        submit("Save game") +
        "</form>",
    );
  }
  function share(i) {
    popup(
      '<h2>Invite players</h2><input readonly onclick="this.select()" value="' +
        location.origin +
        "/mobile.html?invite=" +
        shownGames[i].invite +
        '"><p>Select and copy this private link.</p>',
    );
  }
  async function publish(form, i) {
    form.querySelector("button").disabled = true;
    await mutate({
      ...Object.fromEntries(new FormData(form)),
      action: "host",
      id: shownGames[i]?.id,
    });
    form.querySelector("button").disabled = false;
  }
  async function act(i, action, k) {
    const g = shownGames[i];
    if(action==="join"){
      if(joining.has(g.id))return;
      joining.add(g.id);
      games();
      try{
        const result=await api({action,id:g.id,invite});
        invalidate();
        const update={status:result.status,count:result.count};
        Object.assign(g,update);
        const cached=gameCache?.find(item=>item.id===g.id);
        if(cached)Object.assign(cached,update);
        state.notices=[result.notice,...state.notices].slice(0,40);
        header(mobileIndex);
        const accepted=result.status==="Joined";
        const title=accepted?"You joined "+g.sport:"Request sent for "+g.sport;
        if(playerPath==="/mobile.html"||androidShell||dlg.open||mobileIndex!==7){
          slotzoToast(title+(accepted?" · "+g.hour+":00 IST":" · Awaiting approval"));
        }else{
          popup('<div class="joinSuccess">'+icon(accepted?'check':'clock')+'</div><h2>'+safe(title)+'</h2><p>'+safe(g.place)+' · '+safe(g.date)+' · '+g.hour+':00 IST</p><p>'+(accepted?'Find this game under My games.':'Waiting for the host to approve your request.')+'</p>'+btn('Done','dlg.close()','cta'));
        }
      }catch(e){
        slotzoToast(e.message,true);
        gameTime=0;
      }finally{
        joining.delete(g.id);
        if(mobileIndex===7&&root.querySelector('.gameFilters')){games();paint()}
      }
      return;
    }
    const reason = action === "report" ? prompt("What happened?") : "";
    if (action === "report" && !reason) return;
    if (
      ["cancel", "block", "reject", "leave"].includes(action) &&
      !confirm("Confirm " + action + "?")
    )
      return;
    await mutate({
      action,
      id: g.id,
      key: g.requests?.[k]?.key,
      reason,
      invite,
    });
  }
  async function mutate(data) {
    const k = generation;
    try {
      await api(data);
      invalidate();
      if (k !== generation) return;
      dlg.close();
      if (data.action === "report") alert("Report submitted");
      mobileTab(7);
    } catch (e) {
      alert(e.message);
    }
  }
  async function open(i) {
    const k = generation;
    // Planning can start before the directory arrives. The plan query
    // still rechecks current prices and inventory when submitted.
    if (i === 5) {
      planner();
      paint();
      const previousPrefs = prefs;
      read(true)
        .then(() => {
          if (k !== generation) return;
          if (previousPrefs !== prefs) header(i);
        })
        .catch(() => {});
      directoryData.get().catch(() => {});
      return;
    }
    const cached = directoryData.peek();
    if (cached) listings = cached;
    if(i===7){
      community();
      if(!gameCache)$("#results").innerHTML=venueSkeleton();
      paint();
      try{
        const rows=await readGames();
        if(dlg.open&&k===generation)await new Promise(resolve=>dlg.addEventListener("close",resolve,{once:true}));
        if(k===generation&&rows&&rows===gameCache&&rows!==shownGames){
          shownGames=rows;
          games();
          paint();
        }
      }catch{
        if(k!==generation)return;
        const msg='<p>'+(gameCache?'Showing saved games.':'Could not load games.')+'</p>'+btn('Retry','mobileTab(7)');
        if(gameCache)root.insertAdjacentHTML('afterbegin',msg);
        else $("#results").innerHTML=msg;
      }
      return;
    }
    if (i === 8) experiences();
    if (i === 6) {
      personal();
      if (!cached) $("#results").innerHTML = "<p>Finding recommendations…</p>";
    }
    if (i === 8 && !cached)
      $("#results").innerHTML = "<p>Finding activities…</p>";
    const previous = state;
    try {
      const [rows] = await Promise.all([
        directoryData.get(),
        read(true),
      ]);
      if (k !== generation) return;
      if (previous !== state) header(i);
      if (cached === rows && previous === state) return;
      if (i === 8) {
        listings = rows;
        results(root.querySelector("input").value);
      } else if (!cached || !root.querySelector(".rail .active")) {
        listings = rows;
        personal();
      }
    } catch (e) {
      if (k !== generation) return;
      const msg =
        "<p>" + safe(e.message) + "</p>" + btn("Retry", "mobileTab(" + i + ")");
      if (!cached)
        $("#results").innerHTML = msg;
      else
        root.insertAdjacentHTML(
          "afterbegin",
          "<small>Showing last available data.</small>",
        );
    }
  }
  function within(info, pos, km) {
    if (!info?.lat || !info.lng) return false;
    const rad = Math.PI / 180;
    const a =
      Math.sin(((info.lat - pos.latitude) * rad) / 2) ** 2 +
      Math.cos(info.lat * rad) *
        Math.cos(pos.latitude * rad) *
        Math.sin(((info.lng - pos.longitude) * rad) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(a)) <= km;
  }
  function details(v) {
    const info = v.info || {};
    return (
      "<p>" +
      [
        info.setting,
        info.capacity ? "Up to " + info.capacity + " players" : "",
        info.facilities ? "Facilities · " + info.facilities : "",
        info.rules ? "Rules · " + info.rules : "",
        "Cancellation · " +
          (info.policy ||
            "Contact venue for terms. Paid refunds require support."),
      ]
        .filter(Boolean)
        .map(safe)
        .join("<br>") +
      "</p>"
    );
  }
  function next(v) {
    return rank(v).next
      ? "Next · " + safe(rank(v).next.slice(0, 16)) + " IST"
      : loaded
        ? "View available times"
        : "Check availability";
  }
  function record(b, owner) {
    const status = b.cancelled
      ? "Cancelled"
      : b.paid
        ? "Paid"
        : b.pending
          ? "Payment pending"
          : "Reserved · Payment due";
    return (
      '<article class="panel"><small>' +
      status +
      "</small><h3>" +
      safe(b.name) +
      "</h3><p>" +
      safe(b.day) +
      " · " +
      b.hour +
      ":00 – " +
      (b.hour + 1) +
      ":00 IST<br>" +
      (b.cancelled ? "Original price" : "Booking amount") +
      " · ₹" +
      b.amount +
      (b.reference ? "<br>Booking ID · " + safe(b.reference) : "") + "<br>Booked by @" +
      safe(b.guest) +
      "</p>" +
      (b.cancelled
        ? "<p>Cancelled on " +
          safe(b.cancelled) +
          " IST. No online charge was recorded.</p>"
        : "") +
      (b.paid && b.receipt
        ? "<p>Razorpay payment link reference<br><code>" +
          safe(b.receipt) +
          "</code></p>"
        : "") +
      (owner ? "" : "<p>For help, open Profile → Get support.</p>") +
      "</article>"
    );
  }
  async function receipt(owner, venue, date, hour) {
    const k = generation;
    try {
      const rows = await mobileApi(
        "?view=calendar&mode=" + (owner ? "owner" : "mine"),
      );
      if (k !== generation) return;
      const b = rows.find(
        (x) => x.venue === venue && x.day === date && x.hour === hour,
      );
      if (!b) return history(owner);
      popup(
        "<h2>SlotZo · " +
          (b.paid ? "Payment receipt" : "Reservation details") +
          "</h2>" +
          record(b, owner),
      );
    } catch (e) {
      alert(e.message);
    }
  }
  async function history(owner) {
    popup(
      '<h2>Booking history</h2><p id="historyLoading">Loading records…</p>',
    );
    const marker = $("#historyLoading");
    const active = () => marker.isConnected && dlg.open;
    try {
      const past = await mobileApi(
        "?view=calendar&mode=" + (owner ? "pastOwner" : "history"),
      );
      if (!active()) return;
      popup(
        '<h2>Booking history</h2><div class="choices">' +
          ["All", "Cancelled", "Paid"]
            .map((x, i) =>
              btn(
                x,
                "hub.filterHistory(" + i + ")",
                i ? "chip" : "chip active",
              ),
            )
            .join("") +
          '</div><div id="pastBookings">' +
          (past
            .map(
              (b) =>
                '<div data-state="' +
                (b.cancelled ? 1 : b.paid ? 2 : 0) +
                '">' +
                record(b, owner) +
                "</div>",
            )
            .join("") || "<p>No past reservations.</p>") +
          '</div><p id="noPast" hidden>No matching reservations.</p>',
      );
    } catch (e) {
      if (active())
        popup(
          "<h2>Booking history</h2><p>" +
            safe(e.message) +
            "</p>" +
            btn("Retry", "hub.history(" + owner + ")"),
        );
    }
  }
  function filterHistory(i) {
    const list = $("#pastBookings");
    list.previousElementSibling
      .querySelectorAll("button")
      .forEach((b, j) => b.classList.toggle("active", i === j));
    for (const row of list.children)
      row.hidden = !!i && Number(row.dataset.state) !== i;
    $("#noPast").hidden = !!list.querySelector(":scope > :not([hidden])");
  }
  return {
    filterHistory,
    receipt,
    support,
    manage,
    details,
    history,
    next,
    initial,
    header,
    warm,
    invalidate,
    open,
    home,
    profile,
    settings,
    preferences,
    area,
    title,
    news,
    openAdmin,
    editAdminListing,
    resolve,
    filter,
    allSports,
    slide,
    visit,
    extras,
    dismiss,
    topic,
    category,
    results,
    build,
    choose,
    pick,
    remove,
    alternatives,
    change,
    reserve,
    games,
    host,
    share,
    publish,
    act,
  };
})();
