const $ = (s) => document.querySelector(s),
  main = $("main"),
  dlg = $("#contentDialog"),
  icon = (n) => '<i data-lucide="' + n + '"></i>',
  paint = () => lucide.createIcons();
const tabs = ["Home", "Plan", "For You", "Community", "Experiences"],
  symbols = ["house", "calendar-days", "sparkles", "users-round", "compass"];
const sports = [
    "Badminton",
    "Football",
    "Cricket",
    "Tennis",
    "Basketball",
    "Swimming",
    "Volleyball",
    "Table Tennis",
  ],
  images = [
    "badminton",
    "soccer_ball",
    "cricket_game",
    "tennis",
    "basketball",
    "goggles",
    "volleyball",
    "ping_pong",
  ];
const areasList = [
  "Bengaluru",
  "Indiranagar",
  "HSR Layout",
  "Whitefield",
  "Koramangala",
];
const venues = [
  "Shuttle House",
  "Five-a-side Arena",
  "Boundary Park",
  "Baseline Club",
  "Hoops Arena",
  "Blue Lane Pool",
  "Sunset Courts",
  "Spin Studio",
  "Rally Club",
].map((name, i) => ({
  name,
  id: i,
  s: sports[i % 8],
  area: areasList[(i % 4) + 1],
  cost: [400, 1200, 900, 600, 550, 250, 700, 300, 350][i],
  img: [6, 2, 3, 7, 4, 5, 8, 9, 1][i],
}));
const storageKey="slotzo:"+window.player.account;
const db = JSON.parse(localStorage[storageKey] || "null") || {
  area: 0,
  liked: [],
  interests: [],
  bookings: [],
  games: [],
  joined: [],
  theme: 0,
  name: "",
};
const save = () => (localStorage[storageKey] = JSON.stringify(db)),
  safe = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;");
let tab = 0,
  slide = 0,
  q = "",
  sport = -1,
  all = false,
  plan = null;
const day = (plus = 0) =>
  new Date(Date.now() + 19800000 + 86400000 * plus).toISOString().slice(0, 10);
const times = ["07:00", "09:00", "15:00", "17:00", "19:00", "21:00"],
  future = (d, t) => Date.parse(d + "T" + t + ":00+05:30") > Date.now();
const btn = (label, action, cls = "chip") =>
  `<button class="${cls}" onclick="${action}">${label}</button>`;
const row = (title, action = "") =>
  `<div class="bar"><h2>${title}</h2>${action}</div>`;
function popup(html) {
  dlg.querySelector("section").innerHTML = html;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  paint();
}
function go(i) {
  tab = i;
  q = "";
  sport = -1;
  all = false;
  plan = null;
  dlg.close();
  render();
  scrollTo(0, 0);
}
function theme() {
  document.body.classList.toggle(
    "dark",
    db.theme === 1 ||
      (db.theme === 2 && matchMedia("(prefers-color-scheme:dark)").matches),
  );
}
matchMedia("(prefers-color-scheme:dark)").onchange = theme;
function render() {
  theme();
  $("nav").innerHTML = tabs
    .map((t, i) =>
      btn(icon(symbols[i]) + t, "go(" + i + ")", i === tab ? "active" : ""),
    )
    .join("");
  $("#locationBtn").innerHTML =
    icon("map-pin") + areasList[db.area] + icon("chevron-down");
  main.innerHTML =
    [home, planner, personal, community, experiences][tab]() +
    '<small class="note">Slotzo preview · Sample listings and prices · Bookings saved to your account</small>';
  paint();
}
function areas() {
  popup(
    '<h2>Choose your area</h2><div class="actions">' +
      areasList
        .map((a, i) =>
          btn(
            i ? a : "All Bengaluru",
            "db.area=" + i + ";save();go(0)",
            db.area === i ? "chip active" : "chip",
          ),
        )
        .join("") +
      "</div>",
  );
}
function profile() {
  popup(
    `<h2>My profile</h2><label>Display name<input maxlength="35" value="${safe(db.name)}" onchange="db.name=this.value;save()"></label><label>Appearance<select onchange="db.theme=this.selectedIndex;theme();save()">${options(["Light", "Dark", "System"], db.theme)}</select></label><div class="actions">${btn("My bookings", "historyView()")}${btn("Saved venues", "saved()")}</div><div class="installCard"><b>Take Slotzo with you</b><p>Install the faster app-like version on your phone.</p>${btn("Install Slotzo", "slotzoInstall()", "cta")}</div><p>Signed in as @${safe(window.player.username)}</p><button onclick="signOut(this)">Sign out</button><p>Preferences stay on this device.</p>${btn("Done", "dlg.close()", "cta")}`,
  );
}
function options(list, k = 0) {
  return list
    .map((s, i) => `<option ${i === k ? "selected" : ""}>${s}</option>`)
    .join("");
}
function toggle(key, i) {
  db[key] = db[key].includes(i)
    ? db[key].filter((x) => x !== i)
    : [...db[key], i];
  save();
}
function saved() {
  popup(
    "<h2>Saved venues</h2>" +
      (db.liked.length
        ? db.liked
            .map((i) => `<p>${btn(venues[i].name, "details(" + i + ")")}</p>`)
            .join("")
        : "<p>Tap the heart on a venue to save it here.</p>"),
  );
}
function banner() {
  const [i, a, b] = [
    [0, "Play more.", "Pay less."],
    [1, "Bring your", "squad."],
    [3, "Find your", "serve."],
  ][slide];
  return `<div class="hero" ontouchstart="this.x=event.touches[0].clientX" ontouchend="if(Math.abs(event.changedTouches[0].clientX-this.x)>45)rotate(event.changedTouches[0].clientX<this.x?1:-1)"><img src="${[6, 2, 7][slide]}.jpg" alt=""><div class="tag">${sports[i]} &nbsp; / &nbsp; Bengaluru</div><h1>${a}<br><em>${b}</em></h1>${slide === 0 ? '<div class="discount"><b>Flat 20% OFF</b> on your next demo booking</div>' + btn("Book now →", "claim()", "cta") : btn("Explore " + sports[i].toLowerCase() + icon("arrow-right"), "chooseSport(" + i + ")", "cta")}<div class="controls"><button aria-label="Previous" onclick="rotate(-1)">${icon("chevron-left")}</button><button aria-label="Next" onclick="rotate(1)">${icon("chevron-right")}</button></div><div class="dots">${[0, 1, 2].map((n) => `<button aria-label="Slide ${n + 1}" class="${slide === n ? "on" : ""}" onclick="slide=${n};render()"></button>`).join("")}</div></div>`;
}
function rotate(n) {
  slide = (slide + n + 3) % 3;
  render();
}
function chooseSport(i) {
  sport = sport === i ? -1 : i;
  q = "";
  all = true;
  render();
  $("#results").scrollIntoView({ behavior: "smooth" });
}
function sportGrid(interests = false) {
  return (
    '<div class="sports">' +
    [0, 1, 10, 8, 6, 2, 3, 4, 5, 7, 9]
      .slice(0, interests || expanded.has("sports") ? 11 : 5)
      .map((i) =>
        btn(
          `${i === 8 ? pic("paddle") : i === 10 ? pic("cricket") : i === 9 ? icon("crosshair") : '<img src="icons/' + images[i] + '.png" alt="">'}${sports[i]}`,
          interests ? `toggle('interests',${i});render()` : `chooseSport(${i})`,
          (interests ? db.interests.includes(i) : i === sport)
            ? "selected"
            : "",
        ),
      )
      .join("") +
    "</div>"
  );
}
function results() {
  const list = venues.filter(
    (v) =>
      (!db.area || v.area === areasList[db.area]) &&
      (sport < 0 || v.s === sports[sport]) &&
      [v.s, v.name, v.area, "Bengaluru"]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  return (
    row(
      q ? "Search results" : sports[sport] || "Venues near you",
      q || sport >= 0 || db.area
        ? btn("Clear filters", "db.area=0;save();go(0)", "")
        : btn(
            (all ? "Show less" : "View all") + icon("arrow-right"),
            "all=!all;render()",
            "",
          ),
    ) +
    '<small class="sample">Demo · 2.3 km away · Sample prices, ratings and slots</small>' +
    cards(all || q ? list : list.slice(0, 3))
  );
}
function home() {
  return `<div class="search">${icon("search")}<input type="search" aria-label="Search venues" placeholder="Search sports, venues or areas" value="${safe(q)}" oninput="q=this.value;$('#intro').hidden=!!q;$('#results').innerHTML=results();paint()"><button aria-label="Filter area" onclick="areas()">${icon("sliders-horizontal")}<span>Filters</span></button></div><div id="intro" ${q ? "hidden" : ""}>${banner()}${row("Games by sports", more("sports"))}${sportGrid()}</div><div id="results">${results()}</div>`;
}
function dateField(d = day(1)) {
  return `<label>Date<input type="date" name="date" required min="${day()}" value="${d}"></label>`;
}
function free(id, d, t) {
  return (
    future(d, t) &&
    !db.bookings.some((b) => b.id === id && b.d === d && b.t === t)
  );
}
async function bookingRequest(path='',method='GET',data){
  const res=await fetch('/api/bookings'+path,{method,headers:{'Content-Type':'application/json','X-Slotzo':'1'},body:JSON.stringify(data)})
  if(res.status===401){location.reload();throw Error('Sign in again.')}
  const result=await res.json()
  if(res.status===503 && result.mode==='local')return null
  if(!res.ok)throw new Error(res.status===409?'That slot was just taken. Choose another time.':'Could not update bookings. Check My bookings and try again.')
  return result
}
function problem(err){popup('<h2>Booking unavailable</h2><p>'+safe(err.message)+'</p>'+btn('My bookings','historyView()'))}
let cloud=false
async function details(id, d = day(1), time = "") {
  popup('<p>Checking availability…</p>')
  const marker=dlg.querySelector('section').firstChild
  let busy
  try{
    busy=await bookingRequest('?id='+id+'&d='+encodeURIComponent(d))
  }catch(e){if(marker.isConnected && dlg.open)problem(e);return}
  if(!marker.isConnected||!dlg.open)return
  cloud=busy!==null
  const v = venues[id];
  popup(
    `<h2>${v.name}</h2>${pic(v.img)}<h3>${v.s} · ${v.area}</h3><p>Sample venue · Changing rooms and drinking water. Bring your own gear. One-hour slots, Bengaluru time.</p><div class="actions date-pills">${[0,1,2].map((n)=>btn(n===0?'Today':n===1?'Tomorrow':new Date(day(2)).toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'}),`details(${id},'${day(n)}')`,d===day(n)?'chip active':'chip')).join('')}</div>${dateField(d)}<div class="actions">${times.map((t) => (free(id, d, t) && !busy?.includes(t) ? btn(t, `review(${id},'${d}','${t}')`, time === t ? "chip active" : "chip") : `<button class="chip" disabled>${t}</button>`)).join("")}</div><p>Choose a demo slot · ${price(v)} · Instant confirmation</p>`,
  );
  dlg.querySelector("input").onchange = (e) => {
    if (e.target.validity.valid) details(id, e.target.value);
  };
}
function review(id, d, t) {
  const v = venues[id];
  popup(
    `<h2>Review booking</h2><h3>${v.name}</h3><p>${v.area} · ${d} at ${t} IST<br>60 minutes · Total ${money(db.offer ? v.cost * 0.8 : v.cost)} ${db.offer ? "(20% off)" : ""}</p><p>Demo only. No payment or real reservation. Cancel from My bookings before the start time.</p><div class="actions">${btn("Back", `details(${id},'${d}')`)}${btn("Confirm demo", `book(${id},'${d}','${t}')`, "cta")}</div>`,
  );
}
async function book(id, d, t) {
  if(cloud){
    popup('<p>Reserving demo slot…</p>')
    try{
      if(!await bookingRequest('','POST',{id,d,t,offer:!!db.offer}))throw new Error('Booking service unavailable.')
      db.offer=false
      save()
      return historyView(true)
    }catch(e){return problem(e)}
  }
  db.bookings = JSON.parse(localStorage[storageKey] || "{}").bookings || [];
  if (!free(id, d, t)) return details(id, d);
  db.bookings.unshift({
    id,
    d,
    t,
    total: venues[id].cost * (db.offer ? 0.8 : 1),
  });
  db.offer = false;
  save();
  historyView(true);
}
let shown=[]
async function cancelBooking(i){
  const entry=shown[i]
  if(entry.remote){
    try{
      if(!await bookingRequest('','DELETE',entry))throw new Error('Booking service unavailable.')
    }catch(e){return problem(e)}
  }else{
    db.bookings=db.bookings.filter(b=>b!==entry)
    save()
  }
  historyView()
}
async function historyView(done = false) {
  popup('<p>Loading bookings…</p>')
  const marker=dlg.querySelector('section').firstChild
  try{
    const remote=await bookingRequest()
    if(!marker.isConnected||!dlg.open)return
    shown=[...(remote||[]).map(b=>({...b,remote:true})),...db.bookings]
  }catch(e){return problem(e)}
  popup(
    row(done ? "Demo confirmed" : "My bookings") +
      db.rsvps
        .map((i) => btn(events[i][0], "eventDetails(" + i + ")"))
        .join(" ") +
      (shown
        .map(
          ({ id, d, t, total }, i) =>
            `<div class="panel"><h3>${venues[id].name}</h3><p>${d} · ${t} IST · ₹${total ?? venues[id].cost} · Demo</p>${future(d, t) ? btn("Cancel booking", `cancelBooking(${i})`) : "Past booking"}</div>`,
        )
        .join("") || "<p>No sports bookings yet.</p>"),
  );
}
function host() {
  popup(
    `<h2>Host a game</h2><form onsubmit="event.preventDefault();db.games.push({id:this.elements.place.selectedIndex,d:this.elements.date.value,t:this.elements.time.value,n:+this.elements.spots.value});save();dlg.close();render()"><label>Venue<select name="place">${options(venues.map((v) => v.s + " · " + v.name))}</select></label>${dateField().replace('min="' + day() + '"', 'min="' + day(1) + '"')}<label>Time<select name="time">${options(times)}</select></label><label>Open spots<input required name="spots" type="number" min="1" max="30" value="3"></label><button class="cta">Create demo game</button></form>`,
  );
}
const art = {
  court: [2, 64, 474, 110, 76],
  turf: [2, 64, 570, 110, 72],
  paint: [5, 227, 271, 106, 79],
  pickle: [5, 48, 478, 149, 61],
  field: [5, 225, 478, 143, 60],
  cinema: [4, 32, 386, 73, 49],
  hotel: [4, 149, 386, 76, 49],
  kart: [4, 269, 386, 76, 49],
  concert: [4, 239, 247, 129, 91],
  team: [1, 566, 107, 143, 127],
  five: [3, 557, 102, 139, 126],
  target: [5, 685, 91, 88, 82],
  paddle: [2, 252, 353, 52, 49],
  cricket: [2, 194, 353, 52, 49],
  game: [3, 219, 360, 120, 33],
};
function pic(key) {
  if (typeof key === "number")
    return `<img class="photo" src="${key}.jpg" alt="">`;
  const [n, x, y, w, h] = art[key],
    W = [0, 733, 800, 731, 800, 800][n],
    H = n === 1 || n === 3 ? 800 : 731;
  return `<span class="photo sprite" style="background-image:url(ref${n}.jpg);background-size:${(100 * W) / w}% ${(100 * H) / h}%;background-position:${(100 * x) / (W - w)}% ${(100 * y) / (H - h)}%"></span>`;
}
const extras = [
  [
    "Pickleball Arena",
    "Pickleball",
    "Whitefield",
    400,
    "pickle",
    "4.5 · 1.2k reviews",
  ],
  [
    "BattleGrid Paintball",
    "Paintball",
    "RR Nagar",
    499,
    "paint",
    "4.7 · 1.5k reviews",
  ],
  ["Football Turf", "Football", "Sarjapur", 700, "field", "4.4 · 900 reviews"],
  ["Box Cricket Club", "Box Cricket", "Indiranagar", 800, 3],
  ["Whitefield Badminton", "Badminton", "Whitefield", 400, "court"],
];
sports.push("Pickleball", "Paintball", "Box Cricket");
areasList.push("RR Nagar", "Sarjapur");
extras.forEach(([name, s, area, cost, img, rating]) =>
  venues.push({ id: venues.length, name, s, area, cost, img, rating }),
);
Object.assign(venues[0], {
  name: "PlayArena Sports Hub",
  area: "Koramangala",
  cost: 600,
  img: "court",
  rating: "4.6 · 2.1k reviews",
});
Object.assign(venues[1], {
  name: "KickZone Football Turf",
  img: "turf",
  rating: "4.5 · 1.8k reviews",
});
db.groups ??= [];
db.gameFav ??= [];
db.ideas ??= [];
db.rsvps ??= [];
const note =
  '<small class="sample">Demo listings · Example ratings, distances, prices and availability</small>';
const money = (n) => "₹" + n.toLocaleString("en-IN");
const price = (v) => money(v.cost) + (v.id === 10 ? " / person" : " / hr");
function heart(key, i) {
  return `<button aria-label="Save favourite" aria-pressed="${db[key].includes(i)}" class="heart ${db[key].includes(i) ? "saved" : ""}" onclick="toggle('${key}',${i});this.classList.toggle('saved');this.setAttribute('aria-pressed',db.${key}.includes(${i}))">${icon("heart")}</button>`;
}
const expanded = new Set();
function more(k) {
  return btn(
    (expanded.has(k) ? "Show less" : "See all") + icon("arrow-right"),
    `expanded.has('${k}')?expanded.delete('${k}'):expanded.add('${k}');render()`,
    "more",
  );
}
function cards(list, compact = false) {
  return list.length
    ? `<div class="grid ${compact ? "pairs" : "venues"}">${list.map((v) => `<article class="card"><button onclick="details(${v.id})">${pic(v.img)}<div class="info">${compact && [0, 10].includes(v.id) ? '<small class="pill">' + (v.id === 0 ? "🔥 Trending" : "Popular") + "</small>" : ""}<h3>${v.name}</h3>${v.rating ? "<small>★ " + v.rating + "</small>" : ""}<p>${v.area} · ${v.s}</p><div class="row">${price(v)}<small class="pill">${v.id === 10 ? "Limited slots" : compact ? "Fast booking" : "Slots available"}</small></div></div></button>${heart("liked", v.id)}</article>`).join("")}</div>`
    : "<p>No matching venues. Try another sport or area.</p>";
}
function claim() {
  db.offer = true;
  save();
  popup(
    "<h2>20% off claimed</h2><p>Your next demo sports booking will include the discount. No real payment is required.</p>" +
      btn("Explore venues", "go(0);chooseSport(-1)", "cta"),
  );
}
function offer() {
  return `<div class="strip">${icon("gift")}<div><b>Special offer just for you!</b><br>Get 20% off your next booking</div>${btn(db.offer ? "Book now" : "Claim offer", "claim()", "cta")}</div>`;
}
function intro(title, text, img) {
  return `<div class="intro"><div><h1>${title}</h1><p>${text}</p></div>${pic(img)}</div>`;
}
const interests = [
    "Sports",
    "Food",
    "Movies",
    "Events",
    "Stays",
    "Adventure",
    "Travel",
    "Others",
  ],
  glyphs = [
    "trophy",
    "utensils",
    "clapperboard",
    "ticket",
    "bed",
    "mountain",
    "plane",
    "ellipsis",
  ];
let topic = 0,
  category = -1,
  query = "",
  promo = 0;
function personal() {
  const choices = venues.filter(
    (v) =>
      db.interests.includes(sports.indexOf(v.s)) || db.liked.includes(v.id),
  );
  const local = venues.filter((v) => !db.area || areasList[db.area] === v.area);
  const picks = [...new Set([...choices, venues[9], venues[11], ...venues])];
  return (
    intro(
      "Made for You ✦",
      "Personalised recommendations based on your interests.",
      "target",
    ) +
    '<div class="actions">' +
    interests
      .slice(0, expanded.has("topics") ? 8 : 4)
      .map((t, i) =>
        btn(
          icon(glyphs[i]) + t,
          "topic=" + i + ";render()",
          topic === i ? "chip active" : "chip",
        ),
      )
      .join("") +
    btn(
      expanded.has("topics") ? "Less" : "+ More",
      "expanded.has('topics')?expanded.delete('topics'):expanded.add('topics');render()",
    ) +
    "</div>" +
    note +
    row("🔥 Trending near you", more("hot")) +
    (topic
      ? experienceList([0, 4, 0, 6, 1, 2, 5, 3][topic])
      : cards(
          (db.area
            ? local
            : [venues[0], venues[10], ...venues.slice(1, 9)]
          ).slice(0, expanded.has("hot") ? 10 : 2),
          true,
        )) +
    row("Based on your interests", more("picks")) +
    cards(picks.slice(0, expanded.has("picks") ? picks.length : 2), true) +
    offer() +
    row("Your sports", btn("Saved venues", "saved()")) +
    sportGrid(true)
  );
}
const prefs = new Set([0]);
function planner() {
  return (
    intro(
      "Make your <em>plan</em>",
      "Tell us your budget, group size and interests. We’ll plan the day.",
      "team",
    ) +
    `<form class="panel" onsubmit="buildPlan(event)"><h3>${icon("wallet")} Your plan details</h3><div class="form"><label>Budget per person <output id="cash">₹1,000</output><input type="range" name="budget" min="500" max="5000" step="100" value="1000" oninput="$('#cash').value=money(+this.value)"><small>₹500 – ₹5,000</small></label><label>Group size<div class="step"><button type="button" aria-label="Remove player" onclick="this.nextElementSibling.stepDown()">−</button><input name="people" type="number" min="1" max="30" required value="4"><button type="button" aria-label="Add player" onclick="this.previousElementSibling.stepUp()">+</button></div></label>${dateField()}<label>Sport<select name="sport">${options(sports)}</select></label><label>Area<select name="area">${options(areasList, db.area)}</select></label><label>Start time (IST)<select name="time">${options(times, 3)}</select></label></div><h3>Choose your interests</h3><div class="sports choices">${interests.map((t, i) => `<button type="button" class="${prefs.has(i) ? "selected" : ""}" onclick="prefs.has(${i})?prefs.delete(${i}):prefs.add(${i});this.classList.toggle('selected')">${icon(glyphs[i])}${t}</button>`).join("")}</div><button class="cta wide">${icon("sparkles")} Get my plan →</button></form>` +
    row("Suggested plans for you", btn("See all →", "showPlans()", "more")) +
    '<div id="output">' +
    suggested(false) +
    "</div>"
  );
}
function suggested(full) {
  return [
    [
      0,
      "Sports + Chill Plan",
      "Badminton, lunch & movie",
      "3–5 hrs · 5 people · ₹1,200 pp",
    ],
    [9, "Weekend Rally", "Pickleball & lunch", "2 hrs · 4 people · ₹350 pp"],
  ]
    .slice(0, full ? 2 : 1)
    .map(
      ([id, n, t, meta]) =>
        `<button class="suggest panel" onclick="details(${id})">${pic(venues[id].img)}<div><small class="pill">★ Best match</small><h3>${n}</h3>${t}<br><small>${meta} · Demo</small></div>${icon("chevron-right")}</button>`,
    )
    .join("");
}
function showPlans() {
  $("#output").innerHTML = suggested(true);
  paint();
}
function buildPlan(e) {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target)),
    n = +f.people;
  const extras = [...prefs].filter(Boolean).map(
    (i) =>
      [
        ["", 0],
        ["Lunch", 250],
        ["Movie", 300],
        ["Live event", 450],
        ["Overnight stay", 1500],
        ["Adventure trail", 350],
        ["Local travel", 150],
        ["Park walk", 0],
      ][i],
  );
  const list = prefs.has(0)
    ? venues.filter(
        (v) =>
          v.s === f.sport &&
          (f.area === "Bengaluru" || v.area === f.area) &&
          free(v.id, f.date, f.time),
      )
    : [null];
  $("#output").innerHTML =
    (!prefs.size || !future(f.date, f.time)
      ? ""
      : list
          .map((v) => {
            const base = v ? v.cost * (v.id === 10 ? n : 1) : 0,
              total = base + n * extras.reduce((a, b) => a + b[1], 0);
            if (total > f.budget * n) return "";
            return `<article class="panel"><h3>${v ? v.name : f.area} · ${f.date} at ${f.time}</h3><p>${[v && f.sport + " · " + money(base), ...extras.map(([t, c]) => t + " · " + money(c * n))].filter(Boolean).join("<br>")}</p><h3>${money(total)} total · ${money(Math.ceil(total / n))} per person</h3><p>Demo estimate for ${n} people. ${money(f.budget * n - total)} left over.</p>${v ? btn("Review one sports slot", `review(${v.id},'${f.date}','${f.time}')`, "cta") : btn("Explore experiences", "go(4)")}</article>`;
          })
          .join("")) ||
    "<p>Choose an interest and a future time. Try a higher budget or another area if no plan fits.</p>";
  $("#output").scrollIntoView({ behavior: "smooth" });
}
function weekend(offset = 0) {
  return day(((6 - new Date(day()).getUTCDay() + 6) % 7) + 1 + offset);
}
function community() {
  const games = [
    { id: 13, d: weekend(), t: "18:00", n: 3, c: 200 },
    { id: 10, d: weekend(), t: "19:00", n: 2, c: 450 },
    { id: 11, d: weekend(1), t: "17:00", n: 4, c: 150 },
    ...db.games,
  ];
  return (
    intro(
      "Host or join <em>a game</em>",
      "Play together. Make it happen!",
      "five",
    ) +
    `<div class="actions split">${btn(icon("plus") + "Host a game", "host()", "cta")}${btn(icon("users") + "Join a game", "$('#games').scrollIntoView()")}</div><small>Demo games and groups · Only visible on this device</small><section id="games">${row("🔥 Trending games", more("games"))}<div class="grid pairs">${games
      .map(({ id, d, t, n, c }, i) => {
        if (i === 2 && !expanded.has("games")) return "";
        const v = venues[id],
          left = n - Number(db.joined.includes(i));
        return `<article class="card">${pic(v.img)}${i < 3 ? heart("gameFav", i) : ""}<div class="info"><small class="pill">${left} spots left</small><h3>${v.s} – ${v.area}</h3><p>${d} · ${t} IST ${c ? "<br>" + (8 - left) + "/8 players · ₹" + c + " / person" : ""}</p>${i < 3 ? btn(db.joined.includes(i) ? "Leave game" : "Join game", `toggle('joined',${i});render()`, "cta wide") : btn("Remove my game", `db.games.splice(${i - 3},1);save();render()`)}</div></article>`;
      })
      .join("")}</div></section>` +
    row("Join a community group", more("groups")) +
    ["Weekly football game", "Saturday badminton"]
      .slice(0, expanded.has("groups") ? 2 : 1)
      .map(
        (g, i) =>
          `<div class="suggest panel">${pic(i ? "court" : 2)}<div><b>${g}</b><br><small>${i ? "Saturday · 6 PM · Whitefield" : "Every Sunday · 7 PM · Koramangala"}</small></div>${btn(db.groups.includes(i) ? "Leave group" : "Join group →", `toggle('groups',${i});render()`, "cta")}</div>`,
      )
      .join("") +
    `<div class="strip">${icon("trophy")}<div><b>Create a game and bring your squad!</b><br>Form a group, set the details and start playing.</div>${btn("Host now", "host()", "cta")}</div>`
  );
}
const categories = [
  "Movies",
  "Hotels & Stays",
  "Events",
  "Dining",
  "Activities",
  "Getaways",
];
const events = [
  ["PVR Orion Mall", 0, "Bengaluru", 300, "cinema", "4.6 (12k+)"],
  ["The Leela Palace", 1, "Bengaluru", 12000, "hotel", "4.7 (8k+)"],
  ["Go-Karting Arena", 4, "Sarjapur", 700, "kart", "4.5 (3k+)"],
  ["Paintball Tournament", 2, "RR Nagar · This Sunday", 499, "paint"],
  ["Café on 12th Main", 3, "Indiranagar", 350, null],
  ["Nandi Hills sunrise", 5, "Weekend getaway", 750, null],
  ["Live music night", 2, "Koramangala", 450, "concert"],
];
function eventCard(i) {
  const [title, k, area, c, img, r] = events[i];
  return `<article class="card"><button onclick="eventDetails(${i})">${img ? pic(img) : '<span class="placeholder">' + icon(k === 3 ? "coffee" : "mountain") + "</span>"}<div class="info"><h3>${title}</h3><p>${categories[k]} · ${area}</p>${r ? "<small>★ " + r + "</small><br>" : ""}From ${money(c)}</div></button>${heart("ideas", i)}</article>`;
}
function eventDetails(i) {
  const [name, k, area, c, img] = events[i];
  popup(
    `<h2>${name}</h2>${img ? pic(img) : ""}<p>${categories[k]} · ${area}<br>${money(i === 0 && db.movie ? c * 0.8 : c)} · Demo price</p><p>This is a preview. No payment, ticket or real reservation.</p>${btn(db.rsvps.includes(i) ? "Cancel demo booking" : "Book demo", `toggle('rsvps',${i});eventDetails(${i})`, "cta")}${db.rsvps.includes(i) ? "<p>Demo booking saved.</p>" : ""}`,
  );
}
function experienceList(i) {
  return (
    '<div class="grid">' +
    events
      .map((v, j) => (j === i || expanded.has("hot") ? eventCard(j) : ""))
      .join("") +
    "</div>"
  );
}
function eventResults() {
  const list = events
    .map((v, i) => i)
    .filter(
      (i) =>
        (category < 0 || events[i][1] === category) &&
        [...events[i], categories[events[i][1]]]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    );
  return (
    row(
      "★ Popular experiences",
      category >= 0 || query
        ? btn("Clear", "category=-1;query='';render()", "more")
        : more("popular"),
    ) +
    '<div class="grid">' +
    (list
      .slice(0, expanded.has("popular") || query || category >= 0 ? 20 : 3)
      .map(eventCard)
      .join("") || "<p>No matching experiences.</p>") +
    "</div>"
  );
}
function movieDeal() {
  db.movie = true;
  save();
  eventDetails(0);
}
function experiences() {
  const [title, k, img] = [
    ["Live the experience", 2, "concert"],
    ["Movie nights", 0, "cinema"],
    ["Take a break", 1, "hotel"],
  ][promo];
  return `<h1>Experiences</h1><p>More than sports. Discover unique experiences!</p><div class="search">${icon("search")}<input type="search" placeholder="Search movies, hotels, events…" value="${safe(query)}" oninput="query=this.value;$('#popular').innerHTML=eventResults();paint()"></div><div class="categories">${categories.map((t, i) => btn(icon(["clapperboard", "bed", "calendar-days", "utensils", "trees", "plane"][i]) + t, `category=category===${i}?-1:${i};render()`, category === i ? "chip active" : "chip")).join("")}</div><div class="intro event"> <div><h1>${title}</h1><p>Concerts, events & more</p>${btn("Explore " + categories[k] + " →", `category=${k};query='';render();$('#popular').scrollIntoView()`, "cta")}</div>${pic(img)}</div><div class="pages">${[0, 1, 2].map((i) => `<button aria-label="Promotion ${i + 1}" class="${promo === i ? "active" : ""}" onclick="promo=${i};render()"></button>`).join("")}</div>${note}<section id="popular">${eventResults()}</section>${row("🔥 Trending this weekend", more("weekend"))}<div class="strip">${pic("paint")}<div><b>Paintball Tournament</b><br>This Sunday · RR Nagar<br>₹499 / person</div>${btn("Book now", "eventDetails(3)", "cta")}</div>${expanded.has("weekend") ? experienceList(6) : ""}${row("Exclusive deals for you", more("deals"))}<div class="strip deal">${icon("ticket")}<div><b>20% OFF on movie tickets</b><br>Use code SPORTX20</div>${btn("Book now", "movieDeal()", "cta")}</div>${expanded.has("deals") ? offer() : ""}`;
}
render();
