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
    "pickleball",
    "paintball",
    "box_cricket",
  ];
sports.push("Pickleball", "Paintball", "Box Cricket");
const storageKey="slotzo:"+window.player.account;
const db = (()=>{
  try {const data=JSON.parse(localStorage.getItem(storageKey));if(data&&typeof data==="object"&&!Array.isArray(data))return data}catch{}
  return {theme:0}
})();
const save = () => {try{localStorage.setItem(storageKey,JSON.stringify(db))}catch{}},
  safe = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;");
const day = (plus = 0) =>
  new Date(Date.now() + 19800000 + 86400000 * plus).toISOString().slice(0, 10);
const future = (d, t) => Date.parse(d + "T" + t + ":00+05:30") > Date.now();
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
function theme() {
  if(window.appAppearance){
    db.theme=appAppearance.dark ? 1 : 0;
    return;
  }
  document.body.classList.toggle(
    "dark",
    db.theme === 1 ||
      (db.theme === 2 && matchMedia("(prefers-color-scheme:dark)").matches),
  );
}
matchMedia("(prefers-color-scheme:dark)").onchange = theme;
function toggle(key, i) {
  db[key] = db[key].includes(i)
    ? db[key].filter((x) => x !== i)
    : [...db[key], i];
  save();
}
const categories = ["Activities","This weekend","Today","Indoor","Outdoor","Packages"];
mobileTab(ownerLogin?3:hub.initial())
