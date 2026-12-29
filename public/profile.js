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
  function mount() {
    const card = document.createElement("section");
    card.className = "playerIdentity";
    root.prepend(card);
    card.textContent = "Loading profile…";
    function render(p) {
      const initials = (p.display_name || "SZ")
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0])
        .join("")
        .toUpperCase();
      const location = [p.locality, p.city].filter(Boolean).join(", ");
      card.innerHTML =
        '<div class="identityTop"><div class="face">' +
        safe(initials) +
        "</div><div><small>PLAYER PROFILE</small><h2>" +
        safe(p.display_name || "Set up your profile") +
        "</h2><span>" +
        safe(location || "") +
        '</span></div><button class="editIdentity">' +
        (p.display_name ? "Edit profile" : "Add details") +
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
      card.querySelector("button").onclick = () => edit(p, render);
    }
    api()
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
  return { mount };
})();
