const playerDetails = (() => {
  const fields = [
    ["display_name", "Display name", "text", "Your name"],
    ["city", "City", "text", "Bengaluru"],
    ["locality", "Locality", "text", "Neighbourhood"],
    ["sports", "Favourite sports", "text", "Badminton, football"],
    ["email", "Contact email", "email", "you@example.com"],
    ["phone", "Phone", "tel", "Mobile number"],
  ];
  const api = (b) => mobileApi("?view=profile", b);
  let cached, pending, dismissed = false;
  const missing = (p) =>
    fields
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
    const done = fields.length - left.length;
    const bar = document.querySelector(".profileToast") || document.createElement("div");
    bar.className = "profileToast";
    bar.setAttribute("role", "status");
    bar.innerHTML =
      '<span class="profileToastText"><strong>Complete your profile</strong> <small>' +
      done +
      "/" +
      fields.length +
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
    card.innerHTML = '<div class="proHero"></div><div id="proStats"></div><div id="proWallet"></div><div id="proRecent"></div>';
    const hero = card.firstChild;
    root.prepend(card);
    hero.innerHTML = rally;
    function render(p) {
      cached = p;
      const initials = (p.display_name || "SZ")
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0])
        .join("")
        .toUpperCase();
      const location = [p.locality, p.city].filter(Boolean).join(", ");
      const sports = (p.sports || "").split(",").map(x=>x.trim()).filter(Boolean);
      const percent = Math.round(100*(fields.length-missing(p).length)/fields.length);
      hero.innerHTML = `
        <div class="proTools"><button aria-label="Notifications" onclick="hub.news()">${icon("bell")}</button><button aria-label="Preferences" onclick="hub.settings()">${icon("settings")}</button></div>
        <div class="proUser"><button class="proEdit" aria-label="Edit profile"><span class="face">${safe(initials)}</span><b>${icon("pencil")}</b></button>
        <div><h2>${safe(p.display_name || "Set up profile")}</h2>
        ${location?'<div>'+icon('map-pin')+' '+safe(location)+'</div>':''}
        <div class="proTags">${sports.slice(0,2).map(x=>'<span>'+safe(x)+'</span>').join('')}${sports.length>2?'<span>+'+(sports.length-2)+'</span>':''}</div></div></div>
        ${window.appAppearance?appAppearance.controls():""}
        <button class="proLevel"><strong></strong><span>Profile ${percent}% complete ›</span></button>`;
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
        img.onload = () => card.querySelector(".face").replaceChildren(img);
        img.src = p.photo;
      }
      hero.querySelectorAll(".proEdit,.proLevel").forEach(b=>b.onclick=()=>edit(p,render));
    }
    load(true)
      .then(render)
      .catch(() => {
        card.innerHTML = "<button>Retry loading profile</button>";
        card.firstChild.onclick = () => {
          card.remove();
          mount();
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
      '<output role="alert"></output><footer><button type="button">Cancel</button><button type="submit">Save changes</button></footer></form>';
    document.body.append(d);
    const f = d.querySelector("form"),
      file = f.querySelector("[type=file]"),
      save = f.querySelector("[type=submit]"),
      msg = f.querySelector("output");
    for (const [k] of fields) f.elements[k].value = p[k] || "";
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
          photo,
        });
        cached = next;
        if (isComplete(next)) removeToast();
        else showToast(next);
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
