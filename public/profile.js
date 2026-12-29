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
  let cached, pending;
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
  function updateHomeBanner(p) {
    const existing = root.querySelector(".profilePrompt");
    if (isComplete(p)) {
      if (existing) existing.remove();
      return;
    }
    const left = missing(p);
    const done = fields.length - left.length;
    const card = existing || document.createElement("section");
    card.className = "profilePrompt";
    card.innerHTML =
      '<div class="profilePromptHead"><div><small>PROFILE INCOMPLETE · ' +
      done +
      "/" +
      fields.length +
      '</small><h3>Complete your profile</h3><p>Add ' +
      safe(left.join(", ")) +
      ' to finish setting up your SlotZo account.</p></div><button type="button" class="cta">Complete now</button></div><progress value="' +
      done +
      '" max="' +
      fields.length +
      '"></progress>';
    card.querySelector("button").onclick = () =>
      edit(p, (next) => {
        cached = next;
        updateHomeBanner(next);
      }, { required: true });
    if (!existing) {
      const search = root.querySelector(".search");
      if (search) search.insertAdjacentElement("afterend", card);
      else root.prepend(card);
    }
  }
  function ensureHome() {
    if (ownerLogin || !window.player) return;
    load()
      .then((p) => {
        if (mobileIndex !== 0 || ownerLogin) return;
        updateHomeBanner(p);
        if (!isComplete(p) && !document.querySelector("dialog.identityEditor[open]")) {
          edit(
            p,
            (next) => {
              cached = next;
              updateHomeBanner(next);
            },
            { required: true },
          );
        }
      })
      .catch(() => {});
  }
  function mount() {
    const card = document.createElement("section");
    card.className = "playerIdentity";
    root.prepend(card);
    card.textContent = "Loading profile…";
    function render(p) {
      cached = p;
      const initials = (p.display_name || "SZ")
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0])
        .join("")
        .toUpperCase();
      const location = [p.locality, p.city].filter(Boolean).join(", ");
      const incomplete = !isComplete(p);
      card.innerHTML =
        '<div class="identityTop"><div class="face">' +
        safe(initials) +
        "</div><div><small>PLAYER PROFILE</small><h2>" +
        safe(p.display_name || "Set up your profile") +
        "</h2><span>" +
        safe(location || "") +
        '</span></div><button class="editIdentity">' +
        (incomplete ? "Complete profile" : "Edit profile") +
        "</button></div>" +
        (p.sports
          ? '<div class="sportTags">' +
            p.sports
              .split(",")
              .map((x) => x.trim())
              .filter(Boolean)
              .map((x) => "<span>" + safe(x) + "</span>")
              .join("") +
            "</div>"
          : "") +
        "<details><summary>Contact details · Only you</summary><div>Email · " +
        safe(p.email || "Not added") +
        "</div><div>Phone · " +
        safe(p.phone || "Not added") +
        "</div></details>";
      if (p.photo) {
        const img = new Image();
        img.referrerPolicy = "no-referrer";
        img.alt = "Profile photo";
        img.onload = () => card.querySelector(".face").replaceChildren(img);
        img.src = p.photo;
      }
      card.querySelector("button").onclick = () =>
        edit(p, render, { required: incomplete });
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
  function edit(p, render, opts = {}) {
    if (document.querySelector("dialog.identityEditor[open]")) return;
    const mustComplete = !!opts.required && !isComplete(p);
    const d = document.createElement("dialog");
    d.className = "identityEditor";
    d.innerHTML =
      '<form><h2>' +
      (mustComplete ? "Complete your profile" : "Edit profile") +
      '</h2><p>' +
      (mustComplete
        ? "Please fill in all your details once to continue using SlotZo. Contact details stay private."
        : "Your display name appears in rating requests. Contact details stay private.") +
      '</p><div class="photoEdit"><label>Choose photo<input hidden type="file" accept="image/jpeg,image/png,image/webp"></label><button type="button">Remove photo</button></div>' +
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
            (mustComplete || key === "display_name" ? "required " : "") +
            (key === "display_name" ? 'maxlength="48"' : 'maxlength="160"') +
            "></label>",
        )
        .join("") +
      '<output role="alert"></output><footer>' +
      (mustComplete ? "" : '<button type="button">Cancel</button>') +
      '<button type="submit">' +
      (mustComplete ? "Save & continue" : "Save changes") +
      "</button></footer></form>";
    document.body.append(d);
    const f = d.querySelector("form"),
      file = f.querySelector("[type=file]"),
      save = f.querySelector("[type=submit]"),
      msg = f.querySelector("output");
    for (const [k] of fields) f.elements[k].value = p[k] || "";
    let photo;
    let completedSave = false;
    if (mustComplete) {
      d.addEventListener("cancel", (e) => e.preventDefault());
    }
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
    const cancelBtn = f.querySelector("footer button[type=button]");
    if (cancelBtn) cancelBtn.onclick = () => d.close();
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (mustComplete) {
        const values = Object.fromEntries(new FormData(f));
        const left = missing(values);
        if (left.length) {
          msg.textContent = "Please fill in: " + left.join(", ");
          return;
        }
      }
      save.disabled = true;
      try {
        const next = await api({
          ...Object.fromEntries(new FormData(f)),
          photo,
        });
        cached = next;
        render(next);
        if (mustComplete && !isComplete(next)) {
          msg.textContent = "Please fill in all fields to continue.";
          save.disabled = false;
          return;
        }
        completedSave = true;
        d.close();
        matchSurvey.refresh(false);
      } catch (err) {
        msg.textContent = err.message;
        save.disabled = false;
      }
    };
    d.onclose = () => {
      d.remove();
      if (mustComplete && !completedSave && !isComplete(cached || p)) {
        edit(cached || p, render, opts);
      }
    };
    d.showModal();
  }
  return { mount, ensureHome, isComplete };
})();
