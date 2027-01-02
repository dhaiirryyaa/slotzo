const matchSurvey = (() => {
  const api = (data) => mobileApi("?view=surveys", data);
  const skill = ["Beginner", "Intermediate", "Advanced", "Expert"];
  const conduct = ["Needs improvement", "Good", "Excellent"];
  let data, loading, timer;
  const key = (r) => "survey:" + player.account + r.id + r.target;
  const panel = () => document.getElementById("playCard");
  const dateLabel=value=>new Date(value).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST';
  function events(rows,badges){
    return rows.map(row=>{
      const badge=badges.find(b=>'badge:'+b.id===row.token);
      const title=badge?'Unlocked '+badge.title:[row.reason,row.sport,row.name].filter(Boolean).join(' · ');
      return `<div class="proEvent">${icon(badge?'trophy':'activity')}<span>${safe(title)}<br><small>${dateLabel(row.stamp)}${row.amount?' · +'+row.amount+' XP':''}</small></span></div>`;
    }).join('');
  }
  function history(rows,badges,offset=0){
    popup('<h2>Player activity</h2>'+events(rows.slice(0,10),badges)+
      (offset?'<button data-page="-10" class="chip">Newer</button>':'')+
      (rows.length>10?'<button data-page="10" class="chip">Older</button>':'')+'<p role="status"></p>');
    dlg.querySelectorAll('[data-page]').forEach(b=>b.onclick=async()=>{
      const next=offset+Number(b.dataset.page);
      b.disabled=true;
      try{
        const page=await mobileApi('?view=surveys&activity='+next);
        if(dlg.open&&b.isConnected)history(page,badges,next);
      }catch{
        if(b.isConnected){b.disabled=false;dlg.querySelector('[role=status]').textContent='Could not load activity. Please retry.'}
      }
    });
    paint();
  }
  function dashboard(){
    const card=root.querySelector('.szPro');
    if(!card||!data||!card.dataset.sports)return;
    if(!data.record?.badges||!data.steps){
      card.querySelector('#proStats').innerHTML='<button onclick="matchSurvey.refresh()">Refresh statistics</button>';
      return;
    }
    const {stats,xp,record:r,steps,ranks}=data;
    const i=Math.max(0,steps.filter(x=>x<=xp).length-1);
    const max=i===steps.length-1;
    const percent=max?100:Math.max(0,Math.min(100,100*(xp-steps[i])/(steps[i+1]-steps[i])));
    const selected=JSON.parse(card.dataset.sports).map(s=>s.toLowerCase());
    const skills=JSON.parse(card.dataset.skills);
    const sports=[...new Set([...selected,...stats.map(s=>s.sport.toLowerCase())])];
    const medals=r.badges;
    const handle=card.querySelector('.proHandle');
    if(!handle.textContent)handle.textContent='@player-'+data.code.toLowerCase();
    card.querySelector('.proLevel strong').innerHTML=icon('hexagon')+' Level '+(i+1)+' · '+ranks[i];
    const metrics=[['gamepad-2',r.games,'Games played'],['trophy',stats.length,'Sports explored'],['users',r.mates,'Playmates'],['flame',r.streak,'Week streak'],['clock',r.games+'h','Est. play time'],['map-pin',r.venues,'Venues visited']];
    const symbols=['🏸','⚽','🏏','🎾','🏀','🏊','🏐','🏓','🎾','🎯'];
    const breakdown=stats.map(s=>{
      const share=s.games*100/r.games;
      return `<div class="sportShare"><b>${safe(s.sport)}</b><span>${s.games} · ${+share.toFixed(1)}%</span><progress aria-label="${safe(s.sport)} share" max="100" value="${share}"></progress></div>`;
    });
    card.querySelector('#proStats').innerHTML=`
      <div class="proXP"><div><strong>${xp} XP</strong><br>${max?'Maximum level reached':steps[i+1]-xp+' XP to '+ranks[i+1]}</div>
      <div>${icon('shield')}<span>${max?'Current':'Next'} level<br><b>${ranks[i+1]||ranks[i]}</b></span></div>
      <progress aria-label="Lifetime XP level progress" value="${percent}" max="100"></progress></div>
      <h3>${icon('activity')} Player statistics<button class="showStats">View all →</button></h3>
      <div class="proGrid six">${metrics.map(([img,n,title])=>`<div>${icon(img)}<b>${n}</b>${title}</div>`).join('')}</div>
      <h3>${icon('chart-column')} Sports breakdown${stats.length>4?'<button class="showStats">View all →</button>':''}</h3>
      ${breakdown.slice(0,4).join('')||'<p>Your sport mix starts with your first verified game.</p><button class="chip" onclick="mobileTab(0)">Find a venue →</button>'}
      <h3>${icon('trophy')} Achievements<button id="proAll">View all →</button></h3>
      <div class="proGrid medals">${medals.slice(0,5).map(b=>`<div><i style="--tone:${b.earned?b.color:'#80838a'}">${icon(b.earned?b.icon:'lock')}</i>${safe(b.title)}<small>${b.earned?'Earned':b.progress+'/'+b.goal}</small></div>`).join('')}</div>
      <h3>${icon('activity')} My sports<button id="proSports">Edit →</button></h3>
      ${!selected.length?'<p>Add your favourite sports to your profile.</p>':''}
      <div class="proGrid skillList">${sports.map(name=>{
        const stat=stats.find(s=>s.sport.toLowerCase()===name);
        const peer=skill[Math.round(Number(stat?.score))-1];
        return `<div><strong>${symbols[sportsList.findIndex(s=>s.toLowerCase()===name)]||'🏅'} ${safe(name)}</strong><small>${stat?'Played · '+stat.games:'Interested in'}</small><span>Self · ${safe(skills[name]||'Unset')}</span><span>Peers · ${peer||'Unrated'}</span></div>`;
      }).join('')}</div>`;
    card.querySelector('#proSports').onclick=()=>card.querySelector('.proEdit').click();
    card.querySelectorAll('.showStats').forEach(b=>b.onclick=()=>{
      const details=[...metrics.map(([,n,title])=>[title,n]),['This month',r.this_month],['Attendance',r.attendance==null?'—':r.attendance+'%'],['Favourite sport',stats[0]?.sport],['Most active day',r.busiest],['Most active time',r.band],['Best week',r.best_week],['Best month',r.best_month]];
      popup('<h2>Player statistics</h2>'+details.map(([k,v])=>'<div class="statLine">'+k+'<b>'+safe(v??'—')+'</b></div>').join('')+breakdown.join('')+
        '<p>Play time uses one hour per verified game. Attendance covers ended, confirmed sessions including missed games, excluding cancellations. Weeks start Monday in India. A streak stays active through the current week. Tied sports are alphabetical. Day and time insights start at three games.</p>');
    });
    card.querySelector('#proAll').onclick=()=>popup('<h2>Achievements</h2>'+medals.map(b=>'<p><b>'+(b.earned?'✓ ':'')+safe(b.title)+'</b><br>'+b.goal+' '+safe(b.unit)+' · '+(b.earned?dateLabel(b.earned):b.progress+'/'+b.goal)+'</p>').join(''));
    const rows=r.activity;
    card.querySelector('#proRecent').innerHTML='<h3>'+icon('activity')+' Recent activity'+(rows.length>3?'<button>See all →</button>':'')+'</h3>'+(events(rows.slice(0,3),medals)||'<p>Verified games and XP awards will appear here.</p>');
    if(rows.length>3)card.querySelector('#proRecent button').onclick=()=>history(rows,medals);
    paint();
  }
  function render() {
    dashboard();
    const el = panel();
    if (!el || !data) return;
    const { stats, games, code } = data;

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
    const inbox=el.closest('.ratingInbox');
    if(inbox){
      const count=games.filter(g=>g.pending).length;
      inbox.querySelector('summary').textContent='Playmate ratings'+(count?' · '+count+' waiting':'');
    }
    el.innerHTML =
      (ownerLogin
        ? "<h2>Attendance</h2><p>Confirm only players who attended. This action is final.</p>"
        : "<small>PLAY ID · " +
          code +
          "</small>" +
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
      const next=await (loading ??= api().finally(() => (loading = null)));
      if(next!==data&&!ownerLogin&&next.record?.badges){
        const delta=data?next.xp-data.xp:0;
        const rank=n=>next.steps.filter(x=>x<=n).length-1;
        const notices=[];
        if(delta>0)notices.push('+'+delta+' XP');
        if(delta>0&&rank(next.xp)>rank(data.xp))notices.push('Level up · '+next.ranks[rank(next.xp)]);
        if(next.record.badges.some(b=>b.earned&&!b.notified)){
          api({action:'claimBadges'}).then(ids=>{
            if(!Array.isArray(ids)||!ids.length)return;
            const titles=next.record.badges.filter(b=>ids.includes(b.id)).map(b=>b.title);
            slotzoToast(titles.length>1?titles.length+' achievements unlocked':'Unlocked '+titles[0]);
          }).catch(()=>{});
        }
        if(notices.length)slotzoToast(notices.join(' · '));
      }
      data=next;
      root.querySelector('#statsWarning')?.remove();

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
      const stats=root.querySelector('#proStats');
      if(stats&&data&&!root.querySelector('#statsWarning')){
        stats.insertAdjacentHTML('beforebegin','<p role="status" id="statsWarning">Showing saved stats. <button onclick="matchSurvey.refresh(false)">Retry refresh</button></p>');
      }
      if(stats&&!data)stats.innerHTML='<button onclick="matchSurvey.refresh()">Retry statistics</button>';
      if (panel() && !data)
        panel().innerHTML =
          'Unable to sync. <button onclick="matchSurvey.refresh()">Retry</button>';
    }
  }
  function start() {
    if (!timer) {
      timer = setInterval(refresh, 60000);
      if(!panel()&&!root.querySelector(".szPro")) refresh();
    }
    if (panel() || root.querySelector(".szPro")) {
      render();
      refresh();
    }
  }
  return { start, refresh, dashboard };
})();
