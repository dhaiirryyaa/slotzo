import { installed } from "./schema.js";
export async function initProfile(q) {
  if (await installed(q, ["player_details","deletion_requests"], ["player_details.public_key","player_details.skills"])) return;
  await q("create table if not exists slotzo_private.deletion_requests(account uuid primary key,requested_at timestamptz not null default now())");
  await q("alter table slotzo_private.deletion_requests enable row level security");
  await q(`create table if not exists slotzo_private.player_details(
 account uuid primary key, google_name text, google_email text, google_photo text,
 display_name text, phone text, email text, city text, locality text, sports text, photo text)`);
  await q(`alter table slotzo_private.player_details add column if not exists public_key uuid unique,
    add column if not exists skills jsonb default '{}', add column if not exists bio text`);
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
      "bio",
    ].map((k) => (typeof b[k] === "string" ? b[k].trim() : ""));
    fields[5]=[...new Map(fields[5].split(',').map(s=>s.trim()).filter(Boolean).map(s=>[s.toLowerCase(),s])).values()].join(', ');
    const [name, phone, email] = fields;
    if(b.visible===true && (await q("select 1 from slotzo_private.deletion_requests where account=$1",[account])).length)
      return [409,{error:"Public sharing is disabled while account deletion is pending."}];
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
    const skills=b.skills ?? {};
    if(typeof skills!=="object"||Array.isArray(skills)||Object.entries(skills).some(([k,v])=>
      !fields[5].toLowerCase().split(",").some(x=>x.trim()===k)||!["Beginner","Intermediate","Advanced"].includes(v)))
      return [400,{error:"Check your sport selections."}];
    await q(
      `insert into slotzo_private.player_details as p(account,display_name,phone,email,city,locality,sports,bio,photo,skills,public_key)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::text::jsonb,case when $11 then gen_random_uuid() end) on conflict(account) do update set display_name=$2,phone=$3,email=$4,city=$5,locality=$6,sports=$7,bio=$8,photo=coalesce($9,p.photo),skills=coalesce($10::text::jsonb,p.skills),
 public_key=case when $11 is null then p.public_key when $11 then coalesce(p.public_key,excluded.public_key) end`,
      [account, ...fields, b.photo ?? null,b.skills?JSON.stringify(skills):null,typeof b.visible==="boolean"?b.visible:null],
    );
  }
  const [row] = await q(
    `select coalesce(display_name,google_name) as display_name,phone,coalesce(email,google_email) as email,
 city,locality,sports,bio,skills,public_key,coalesce(photo,google_photo) as photo from slotzo_private.player_details where account=$1`,
    [account],
  );
  // Older postgres.js writes could leave a JSON string inside the JSON column.
  if(typeof row?.skills==="string"){
    try{row.skills=JSON.parse(row.skills)}catch{row.skills={}}
  }
  return [
    200,
    {
      ...row,
      display_name:
        row?.display_name || (!username.startsWith("google-") ? username : ""),
    },
  ];
}

export async function publicCard(q,key){
  if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(key))return null
  // Strict allowlist. No account ID, address, contact, external Google URL or payment fields.
  const [card]=await q(`select display_name,city,sports,bio,photo from slotzo_private.player_details
    where public_key=$1 and not exists(select 1 from slotzo_private.deletion_requests d where d.account=player_details.account)`,[key])
  return card
}
