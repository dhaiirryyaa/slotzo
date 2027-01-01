const matchSurvey = (() => {
  const api = (data) => mobileApi("?view=surveys", data);
  const levels = [
    "Newcomer",
    "Starter",
    "Regular",
    "Active",
    "Competitor",
    "Advanced",
    "Expert",
    "Elite",
    "Champion",
    "Legend",
  ];
  const steps = [0, 100, 250, 500, 800, 1200, 1700, 2300, 3000, 4000];
  const skill = ["Beginner", "Intermediate", "Advanced", "Expert"];
  const conduct = ["Needs improvement", "Good", "Excellent"];
  let data, loading, timer;
  const key = (r) => "survey:" + player.account + r.id + r.target;
  const panel = () => document.getElementById("playCard");
  function dashboard(){
    const card=root.querySelector('.szPro');
    if(!card||!data||!card.dataset.sports)return;
    const {stats,xp,record:r={}}=data;
    const i=steps.filter(x=>x<=xp).length-1;
    const count=stats.reduce((n,s)=>n+s.games,0);
    const sports=[...new Set([...JSON.parse(card.dataset.sports),...stats.map(s=>s.sport)].map(x=>x.toLowerCase()))];
    const medals=[
      ['First game','star',count>=1,'#c1fc40','Play one verified game'],
      ['Weekend warrior','flame',r.weekend,'#ffab4e','Play on Saturday or Sunday'],
      ['Multi-sport','medal',stats.length>=2,'#da9aff','Play two different sports'],
      ['Social player','users',r.mates>0,'#69bdff','Play with a verified playmate'],
      ['10 games','trophy',count>=10,'#ffdb62','Complete ten verified games']
    ];
    card.querySelector('.proLevel strong').innerHTML=icon('hexagon')+' Level '+(i+1)+' · '+levels[i];
    const metrics=[['gamepad-2',count,'Games played'],['trophy',stats.length,'Sports explored'],['users',r.mates||0,'Playmates'],['flame',r.streak||0,'Week streak']];
    const symbols=['🏸','⚽','🏏','🎾','🏀','🏊','🏐','🏓','🎾','🎯'];
    card.querySelector('#proStats').innerHTML=`
      <div class="proXP"><div><strong>${xp} XP</strong><br>${steps[i+1]?steps[i+1]-xp+' XP to '+levels[i+1]:'Highest level reached'}</div>
      <div>${icon('shield')}<span>${i===9?'Current':'Next'} level<br><b>${levels[i+1]||levels[i]}</b></span></div>
      <progress aria-label="Level progress" value="${i===9?1:xp-steps[i]}" max="${i===9?1:steps[i+1]-steps[i]}"></progress></div>
      <div class="proGrid">${metrics.map(([img,n,title])=>`<div>${icon(img)}<b>${n}</b>${title}</div>`).join('')}</div>
      <h3>${icon('trophy')} Achievements<button id="proAll">View all →</button></h3>
      <div class="proGrid medals">${medals.map(([title,img,done,color])=>`<div><i style="--tone:${done?color:'#80838a'}">${icon(done?img:'lock')}</i>${title}</div>`).join('')}</div>
      <h3>${icon('activity')} My sports<button id="proSports">Edit →</button></h3>
      ${sports.length?'<div class="proGrid sports">'+sports.map(name=>{
        const score=stats.find(s=>s.sport.toLowerCase()===name)?.score;
        const rank=Math.round(Number(score));
        return `<div><b>${symbols[sportsList.findIndex(s=>s.toLowerCase()===name)]||'🏅'}</b><strong>${safe(name)}</strong>${skill[rank-1]||'Unrated'}<progress aria-label="Skill level" max="4" value="${rank||0}"></progress></div>`;
      }).join('')+'</div>':'<p>Add your favourite sports to track your skill levels.</p>'}`;
    card.querySelector('#proSports').onclick=()=>card.querySelector('.proEdit').click();
    card.querySelector('#proAll').onclick=()=>popup('<h2>Achievements</h2>'+medals.map(([name,,done,,goal])=>'<p><b>'+(done?'✓ ':'')+name+'</b><br>'+goal+'</p>').join(''));
    const rows=(r.activity||[]).map(a=>'<div class="proEvent">'+icon('activity')+'<span>'+safe(a.sport)+(a.name?' at '+safe(a.name):'')+'<br><small>'+safe(a.day)+' · '+a.hour+':00 IST · +10 base XP</small></span></div>');
    card.querySelector('#proRecent').innerHTML='<h3>'+icon('activity')+' Recent activity'+(rows.length>1?'<button>See more →</button>':'')+'</h3>'+(rows[0]||'<p>Verified games will appear here.</p>');
    if(rows.length>1)card.querySelector('#proRecent button').onclick=()=>{popup('<h2>Last ten games</h2>'+rows.join(''));paint()};
    paint();
  }
  function render() {
    dashboard();
    const el = panel();
    if (!el || !data) return;
    const { stats, xp, games, code } = data;
    const i = steps.filter((x) => x <= xp).length - 1;
    const matches = [...new Set(games.map((g) => g.id))]
      .map((id) => {
        const rows = games.filter((g) => g.id === id),
          r = rows[0];
        return (
          "<section><b>" +
          safe(r.name) +
          " · " +
          safe(r.sport) +
          "</b><small>" +
          r.day +
          " · " +
          r.hour +
          ":00 IST</small>" +
          rows
            .map((g) => {
              const n = games.indexOf(g);
              const action =
                r.owner && !g.present
                  ? '<button data-verify="' + n + '">Verify attendance</button>'
                  : g.pending
                    ? '<button data-rate="' + n + '">Rate player</button>'
                    : "<small>" +
                      (g.present ? "Verified" : "Awaiting venue") +
                      "</small>";
              return (
                '<div class="pcRow"><span>' +
                safe(g.nickname) +
                (g.me ? " (you)" : "") +
                "</span>" +
                action +
                "</div>"
              );
            })
            .join("") +
          (r.host
            ? '<form data-ask="' +
              id +
              '"><label>Played with someone else?</label><input required maxlength="12" placeholder="Their Play ID" aria-label="Their Play ID"><button>Request rating</button></form>'
            : "") +
          "</section>"
        );
      })
      .join("");
    el.innerHTML =
      (ownerLogin
        ? "<h2>Attendance</h2><p>Confirm only players who attended. This action is final.</p>"
        : "<small>PLAY ID · " +
          code +
          "</small>" +
          stats
            .map(
              (s) =>
                '<div class="pcRow"><span>' +
                safe(s.sport) +
                " · " +
                s.games +
                " games</span><b>" +
                (s.score == null
                  ? "Not rated"
                  : skill[Math.round(Number(s.score)) - 1]) +
                "</b></div>",
            )
            .join("") +
          (data.cred
            ? "<small>PlayCred · " +
              data.cred.teamwork +
              "% positive teamwork · " +
              data.cred.fair +
              "% positive fair play</small>"
            : "<small>PlayCred unlocks after feedback from three playmates.</small>") +
          "<details><summary>How you level up</summary>Earn 10 XP per verified game, 25 for your first in each sport, 20 for three games in a week and 5 for giving feedback once per game. Peer scores update your sport skill separately.</details><h3>After the game</h3>") +
      (matches ||
        "<p>Completed bookings appear here for 72 hours after the game.</p>") +
      (!ownerLogin
        ? "<small>Share your Play ID with your booker. The venue confirms attendance before ratings open.</small>"
        : "") +
      "<button data-refresh>Refresh</button>";
    el.onclick = async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.hasAttribute("data-refresh")) return refresh(false);
      if (b.dataset.rate) return show(games[b.dataset.rate]);
      if (b.dataset.verify) {
        const r = games[b.dataset.verify];
        if (
          !confirm(
            "Confirm " +
              r.nickname +
              " attended " +
              r.name +
              " at " +
              r.hour +
              ":00?",
          )
        )
          return;
        b.disabled = true;
        try {
          await api({ action: "confirm", game: r.id, target: r.target });
          await refresh(false);
        } catch (err) {
          alert(err.message);
          b.disabled = false;
        }
      }
    };
    el.onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        await api({
          action: "ask",
          game: f.dataset.ask,
          code: f.querySelector("input").value,
        });
        await refresh(false);
        alert("Playmate added. Both players need venue confirmation.");
      } catch (err) {
        alert(err.message);
      }
    };
  }
  function show(r) {
    if (document.querySelector("dialog[open]")) return;
    const d = document.createElement("dialog");
    d.className = "rateSheet";
    const field = (title, name, options) =>
      "<fieldset><legend>" +
      title +
      "</legend>" +
      options
        .map(
          (x, i) =>
            '<label><input required type="radio" name="' +
            name +
            '" value="' +
            (i + 1) +
            '">' +
            x +
            "</label>",
        )
        .join("") +
      "</fieldset>";
    d.innerHTML =
      '<form><div class="pcRow"><h2>Rate your playmate</h2><small>After match</small></div><div class="pcPeer"><span>' +
      safe(r.nickname.slice(0, 1).toUpperCase()) +
      "</span><div><b>" +
      safe(r.nickname) +
      "</b><small>" +
      safe(r.sport) +
      " · Completed match</small></div></div><p>How would you rate this player?</p>" +
      field("Playing skill", "skill", skill) +
      field("Teamwork", "teamwork", conduct) +
      field("Fair play", "fair", conduct) +
      '<small>Private feedback · Earn 5 XP once per game. Ratings are final.</small><output role="status"></output><button>Submit rating</button><button type="button">Later</button></form>';
    document.body.append(d);
    d.onclose = () => {
      sessionStorage.setItem(key(r), "later");
      d.remove();
    };
    d.querySelector("[type=button]").onclick = () => d.close();
    d.querySelector("form").onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target,
        b = f.querySelector("button");
      b.disabled = true;
      try {
        const fields = Object.fromEntries(
          [...new FormData(f)].map(([k, v]) => [k, Number(v)]),
        );
        const before = data.xp;
        await api({ action: "rate", game: r.id, target: r.target, ...fields });
        await refresh(false);
        f.innerHTML =
          "<h2>Thanks for rating!</h2><p>" +
          (data.xp > before ? "Feedback bonus · +5 XP" : "Feedback submitted") +
          '</p><button type="button">Done</button>';
        f.querySelector("button").onclick = () => d.close();
      } catch (err) {
        f.querySelector("output").textContent = err.message;
        b.disabled = false;
      }
    };
    d.showModal();
  }
  async function refresh(auto = true) {
    if (!window.player || document.hidden) return;
    try {
      data = await (loading ??= api().finally(() => (loading = null)));
      if (!panel()?.contains(document.activeElement) || !auto) render();
      const row = data.games.find(
        (r) => r.pending && !sessionStorage.getItem(key(r)),
      );
      if (
        auto &&
        !ownerLogin &&
        row &&
        !document.querySelector("dialog[open],form:focus-within")
      )
        show(row);
    } catch {
      if (panel() && !data)
        panel().innerHTML =
          'Unable to sync. <button onclick="matchSurvey.refresh()">Retry</button>';
    }
  }
  function start() {
    if (!timer) {
      timer = setInterval(refresh, 60000);
      refresh();
    }
    if (panel() || root.querySelector(".szPro")) {
      render();
      refresh();
    }
  }
  return { start, refresh, dashboard };
})();
