import { installed } from "./schema.js";
export async function initProfile(q) {
  if (await installed(q, ["player_details"])) return;
  await q(`create table if not exists slotzo_private.player_details(
 account uuid primary key, google_name text, google_email text, google_photo text,
 display_name text, phone text, email text, city text, locality text, sports text, photo text)`);
  await q(
    "alter table slotzo_private.player_details enable row level security",
  );
}
export async function rememberGoogle(q, id, identity) {
  await initProfile(q);
  const photo = /^https:\/\/lh3\.googleusercontent\.com\//.test(
    identity.picture,
  )
    ? identity.picture
    : null;
  await q(
    `insert into slotzo_private.player_details(account,google_name,google_email,google_photo)
 values($1,$2,$3,$4) on conflict(account) do update set google_name=excluded.google_name,
 google_email=excluded.google_email,google_photo=excluded.google_photo`,
    [id, identity.name || null, identity.email, photo],
  );
}
export async function profile(q, { account, username }, method, b) {
  if (method === "POST") {
    const fields = [
      "display_name",
      "phone",
      "email",
      "city",
      "locality",
      "sports",
    ].map((k) => (typeof b[k] === "string" ? b[k].trim() : ""));
    const [name, phone, email] = fields;
    if (
      !name ||
      name.length > 48 ||
      fields.some((x) => x.length > 160 || /[<>\x00-\x1f]/.test(x)) ||
      (phone && !/^\+?[0-9 ()-]{7,22}$/.test(phone)) ||
      (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
      (b.photo !== undefined &&
        (typeof b.photo !== "string" ||
          b.photo.length > 180000 ||
          (b.photo &&
            !/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(b.photo))))
    )
      return [400, { error: "Check your name, contact details and photo." }];
    await q(
      `insert into slotzo_private.player_details as p(account,display_name,phone,email,city,locality,sports,photo)
 values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(account) do update set display_name=$2,phone=$3,email=$4,city=$5,locality=$6,sports=$7,photo=coalesce($8,p.photo)`,
      [account, ...fields, b.photo ?? null],
    );
  }
  const [row] = await q(
    `select coalesce(display_name,google_name) as display_name,phone,coalesce(email,google_email) as email,
 city,locality,sports,coalesce(photo,google_photo) as photo from slotzo_private.player_details where account=$1`,
    [account],
  );
  return [
    200,
    {
      ...row,
      display_name:
        row?.display_name || (!username.startsWith("google-") ? username : ""),
    },
  ];
}
