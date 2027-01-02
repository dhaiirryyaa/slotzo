const playerDetails = (() => {
  const fields = [
    ["display_name", "Display name", "text", "Your name"],
    ["city", "City", "text", "Bengaluru"],
    ["locality", "Locality", "text", "Neighbourhood"],
    ["sports", "Favourite sports", "text", "Badminton, football"],
    ["bio","Short bio","text","What do you love to play?"],
    ["email", "Contact email", "email", "you@example.com"],
    ["phone", "Phone", "tel", "Mobile number"],
  ];
  const api = (b) => mobileApi("?view=profile", b);
  let cached, pending, dismissed = false;
  const checklist=[["photo","Profile photo"],...fields.filter(([k])=>["display_name","city","sports","bio"].includes(k))];
  const missing = (p) =>
    checklist
      .filter(([key]) => !String(p?.[key] || "").trim())
      .map(([, title]) => title);
  const isComplete = (p) => missing(p).length === 0;
  function load(force = false) {
    if (!force && cached) return Promise.resolve(cached);
    if (!pending) {
      pending = api()
        .then((p) => {
          cached = p;
          return p;
        })
        .finally(() => {
          pending = undefined;
        });
    }
    return pending;
  }
  function removeToast() {
    const old = document.querySelector(".profileToast");
    if (old) old.remove();
  }
  function showToast(p) {
    if (isComplete(p) || dismissed) {
      removeToast();
      return;
    }
    const left = missing(p);
    const done = checklist.length - left.length;
    const bar = document.querySelector(".profileToast") || document.createElement("div");
    bar.className = "profileToast";
    bar.setAttribute("role", "status");
    bar.innerHTML =
      '<span class="profileToastText"><strong>Complete your profile</strong> <small>' +
      done +
      "/" +
      checklist.length +
      '</small></span><button type="button" class="profileToastBtn">Complete</button><button type="button" class="profileToastClose" aria-label="Dismiss">✕</button>';
    bar.querySelector(".profileToastBtn").onclick = () => {
      if (ownerLogin) {
        edit(p, (next) => {
          cached = next;
          showToast(next);
        });
      } else {
        removeToast();
        mobileTab(4);
      }
    };
    bar.querySelector(".profileToastClose").onclick = () => {
      dismissed = true;
      bar.remove();
    };
    if (!bar.isConnected) {
      const top = document.querySelector(".appTop");
      if (top) top.insertAdjacentElement("afterend", bar);
      else document.body.prepend(bar);
    }
  }
  function checkBanner() {
    if (!window.player || window.player.guest) return;
    if (!ownerLogin && mobileIndex === 4) {
      removeToast();
      return;
    }
    load()
      .then((p) => {
        if (!ownerLogin && mobileIndex === 4) return removeToast();
        showToast(p);
      })
      .catch(() => {});
  }
  function ensureHome() {
    checkBanner();
  }
  function openEditor() {
    load(true)
      .then((p) =>
        edit(p, (next) => {
          cached = next;
          showToast(next);
        }),
      )
      .catch(() => {});
  }
  function mount() {
    removeToast();
    const card = document.createElement("section");
    card.className = "playerIdentity szPro";
    card.innerHTML = '<div class="proHero"></div><div id="proStats"></div><div id="proRecent"></div><div id="proWallet"></div>';
    const hero = card.firstChild;
    root.prepend(card);
    hero.innerHTML = rally;
    card.querySelector('#proStats').innerHTML='<div class="statSkeleton" aria-label="Fetching statistics"></div>';
    function render(p) {
      if(!card.isConnected)return;
      cached = p;
      const initials = (p.display_name || "SZ")
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0])
        .join("")
        .toUpperCase();
      const location = p.city || p.locality;
      const sports = (p.sports || "").split(",").map(x=>x.trim()).filter(Boolean);
      const percent = Math.round(100*(checklist.length-missing(p).length)/checklist.length);
      hero.innerHTML = `
        <div class="proTools"><button id="sharePlayer" aria-label="Share profile">${icon(p.public_key?'share-2':'lock')}</button><button aria-label="Notifications" onclick="hub.news()">${icon("bell")}</button><button aria-label="Preferences" onclick="hub.settings()">${icon("settings")}</button></div>
        <div class="proUser"><button class="proEdit" aria-label="Edit profile"><span class="face">${safe(initials)}</span><b>${icon("pencil")}</b></button>
        <div><h2>${safe(p.display_name || "Set up profile")}</h2>
        <small class="proHandle">${player.username&&!player.username.startsWith('google-')?'@'+safe(player.username):''}</small>
        ${location?'<div>'+icon('map-pin')+' '+safe(location)+'</div>':''}
        <div class="proTags">${sports.slice(0,2).map(x=>'<span>'+safe(x)+'</span>').join('')}${sports.length>2?'<span>+'+(sports.length-2)+'</span>':''}</div></div></div>
        ${p.bio?'<p>'+safe(p.bio)+'</p>':''}
        ${window.appAppearance?appAppearance.controls():""}
        <button class="proLevel"><strong></strong><span>Profile ${percent}% complete ›</span></button>`;
      card.dataset.skills=JSON.stringify(p.skills||{});
      card.dataset.sports=JSON.stringify(sports);
      matchSurvey.dashboard();
      paint();
      let contact=root.querySelector('#proContact');
      if(!contact){
        contact=document.createElement('details');
        contact.id='proContact';
        card.after(contact);
      }
      contact.innerHTML='<summary>Private contact details</summary><p>Email · '+safe(p.email||'Not added')+'</p><p>Phone · '+safe(p.phone||'Not added')+'</p>';
      if (p.photo) {
        const img = new Image();
        img.referrerPolicy = "no-referrer";
        img.alt = "Profile photo";
        const face=card.querySelector(".face");
        img.onload = () => face.replaceChildren(img);
        img.src = p.photo;
      }
      hero.querySelector(".proEdit").onclick=()=>edit(p,render);
      function editFromDialog(){
        dlg.querySelector('#editCard').onclick=()=>{dlg.close();edit(p,render)};
      }
      hero.querySelector(".proLevel").onclick=()=>{
        popup('<h2>Profile completion · '+percent+'%</h2>'+checklist.map(([,title])=>'<p>'+(missing(p).includes(title)?'○ ':'✓ ')+title+'</p>').join('')+'<button class="cta" id="editCard">Edit profile</button>');
        editFromDialog();
      };
      hero.querySelector('#sharePlayer').onclick=async()=>{
        if(!p.public_key){
          popup('<h2>Private profile</h2><p>Enable a public card in Edit profile to share it.</p><button id="editCard" class="cta">Edit profile</button>');
          return editFromDialog();
        }
        const url='https://slotzo.in/player.html#'+p.public_key;
        try{
          if(navigator.share)return await navigator.share({title:'SlotZo player',url});
          await navigator.clipboard.writeText(url);
          slotzoToast('Profile link copied');
        }catch(e){if(e.name!=='AbortError')popup('<h2>Share profile</h2><input aria-label="Profile link" readonly onclick="this.select()" value="'+safe(url)+'">')}
      };
    }
    load(true)
      .then(render)
      .catch(() => {
        card.querySelector("#proStats").replaceChildren();
        hero.innerHTML = "<button>Retry loading profile</button>";
        hero.firstChild.onclick = () => {
          mobileTab(4);
        };
      });
  }
  function edit(p, render) {
    if (document.querySelector("dialog.identityEditor[open]")) return;
    const d = document.createElement("dialog");
    d.className = "identityEditor";
    d.innerHTML =
      '<form><h2>Edit profile</h2><p>Your display name appears in rating requests. Contact details stay private.</p><div class="photoEdit"><label>Choose photo<input hidden type="file" accept="image/jpeg,image/png,image/webp"></label><button type="button">Remove photo</button></div>' +
      fields
        .map(
          ([key, title, type, hint]) =>
            "<label>" +
            title +
            '<input type="' +
            type +
            '" name="' +
            key +
            '" placeholder="' +
            hint +
            '" ' +
            (key === "display_name"
              ? 'required maxlength="48"'
              : 'maxlength="160"') +
            "></label>",
        )
        .join("") +
      '<label><input type="checkbox" name="visible" style="width:auto"> Enable public player card</label><p>Anyone with the link can see your display name, uploaded photo, city, sports and bio. Keep contact information out of these fields. Switching this off revokes the link.</p><output role="alert"></output><footer><button type="button">Cancel</button><button type="submit">Save changes</button></footer></form>';
    document.body.append(d);
    const f = d.querySelector("form"),
      file = f.querySelector("[type=file]"),
      save = f.querySelector("[type=submit]"),
      msg = f.querySelector("output");
    for (const [k] of fields) f.elements[k].value = p[k] || "";
    const options=document.createElement('div');
    options.className='sportChoices';
    f.elements.sports.after(options);
    const skills={...p.skills};
    function sportOptions(){
      const names=[...new Set(f.elements.sports.value.split(',').map(x=>x.trim().toLowerCase()).filter(Boolean))];
      options.replaceChildren();
      const menu=document.createElement('select');
      menu.innerHTML='<option value="">Add a sport…</option>'+sportsList.filter(x=>!names.includes(x.toLowerCase())).map(x=>'<option>'+safe(x)+'</option>').join('');
      options.append(menu);
      menu.onchange=()=>{
        if(!menu.value)return;
        f.elements.sports.value=[...names,menu.value].join(', ');
        sportOptions();
      };
      for(const name of names){
        const label=document.createElement('label');
        label.textContent=name+' · self assessment';
        const select=document.createElement('select');
        select.innerHTML='<option value="">Unspecified</option><option>Beginner</option><option>Intermediate</option><option>Advanced</option>';
        select.value=skills[name]||'';
        select.onchange=()=>{skills[name]=select.value};
        label.append(select);
        options.append(label);
      }
      return names;
    }
    sportOptions();
    f.elements.sports.onchange=sportOptions;
    f.elements.visible.checked=!!p.public_key;
    let photo;
    file.onchange = async () => {
      const selected = file.files[0];
      if (!selected) return;
      save.disabled = true;
      try {
        if (selected.size > 10000000) throw Error();
        const image = await createImageBitmap(selected);
        const canvas = document.createElement("canvas"),
          side = Math.min(image.width, image.height);
        canvas.width = canvas.height = 320;
        canvas
          .getContext("2d")
          .drawImage(
            image,
            (image.width - side) / 2,
            (image.height - side) / 2,
            side,
            side,
            0,
            0,
            320,
            320,
          );
        image.close();
        photo = canvas.toDataURL("image/jpeg", 0.84);
        msg.textContent = "Photo ready to save";
      } catch {
        msg.textContent = "Choose a JPG, PNG or WebP under 10 MB.";
      } finally {
        save.disabled = false;
      }
    };
    f.querySelector(".photoEdit button").onclick = () => {
      photo = "";
      file.value = "";
      msg.textContent = "Photo will be removed";
    };
    f.querySelector("footer button").onclick = () => d.close();
    f.onsubmit = async (e) => {
      e.preventDefault();
      save.disabled = true;
      try {
        const next = await api({
          ...Object.fromEntries(new FormData(f)),
          skills:Object.fromEntries(sportOptions().filter(k=>skills[k]).map(k=>[k,skills[k]])),
          visible:f.elements.visible.checked,
          photo,
        });
        cached = next;
        if (isComplete(next)) removeToast();
        else checkBanner();
        render(next);
        d.close();
        matchSurvey.refresh(false);
      } catch (err) {
        msg.textContent = err.message;
        save.disabled = false;
      }
    };
    d.onclose = () => d.remove();
    d.showModal();
  }
  return { mount, ensureHome, checkBanner, openEditor, isComplete };
})();
