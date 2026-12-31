import {randomUUID} from "node:crypto";
import { installed } from "./schema.js";

export async function initArena(q) {
  if (
    await installed(q, [
      "venue_offers",
      "venue_media",
      "booking_archive",
    ], ["venue_media.content"])
  )
    return;
  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.venue_offers(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue uuid NOT NULL REFERENCES slotzo_private.venues(id) ON DELETE CASCADE,
    owner uuid NOT NULL,
    kind text NOT NULL CHECK(kind IN ('Offer','Tournament','Event')),
    title text NOT NULL,
    details text NOT NULL DEFAULT '',
    start_date date NOT NULL,
    end_date date NOT NULL,
    code text,
    percent smallint,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await q("ALTER TABLE slotzo_private.venue_offers ENABLE ROW LEVEL SECURITY");

  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.venue_media(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    venue uuid NOT NULL REFERENCES slotzo_private.venues(id) ON DELETE CASCADE,
    owner uuid NOT NULL,
    kind text NOT NULL CHECK(kind IN ('image','video')),
    title text NOT NULL,
    category text NOT NULL DEFAULT 'Highlights',
    url text NOT NULL,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await q("ALTER TABLE slotzo_private.venue_media ADD COLUMN IF NOT EXISTS content bytea");
  await q("ALTER TABLE slotzo_private.venue_media ENABLE ROW LEVEL SECURITY");

  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.booking_archive(
    booking_id uuid PRIMARY KEY,
    owner uuid NOT NULL,
    archived_at timestamptz NOT NULL DEFAULT now()
  )`);
  await q(
    "ALTER TABLE slotzo_private.booking_archive ENABLE ROW LEVEL SECURITY",
  );
}

const isUuid = (v) =>
  typeof v === "string" &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
const isDate = (v) =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v));

function safeHttps(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

export async function arena(q, account, method, input = {}) {
  const venue = input.venue;
  if (!isUuid(venue)) return [400, { error: "Invalid venue ID." }];
  const [v] = await q(
    "SELECT owner FROM slotzo_private.venues WHERE id=$1",
    [venue],
  );
  if (!v) return [404, { error: "Venue not found." }];
  if (v.owner !== account) return [403, { error: "Owner access required." }];

  if (method === "GET") {
    const [offers, media, archived] = await Promise.all([
      q(
        `SELECT id, kind, title, details, start_date::text AS start, end_date::text AS "end",
           code, percent, active
         FROM slotzo_private.venue_offers
         WHERE venue=$1 AND owner=$2
         ORDER BY created_at DESC`,
        [venue, account],
      ),
      q(
        `SELECT id, kind, title, category, url, active
         FROM slotzo_private.venue_media
         WHERE venue=$1 AND owner=$2
         ORDER BY created_at DESC`,
        [venue, account],
      ),
      q(
        `SELECT a.booking_id AS reference, a.archived_at::text AS archived_at,
           c.day::text AS day, c.hour, c.amount, c.paid, c.guest, c.selection
         FROM slotzo_private.booking_archive a
         JOIN slotzo_private.calendar c ON c.booking_id=a.booking_id AND c.venue=$1 AND c.paid
         WHERE a.owner=$2
         ORDER BY a.archived_at DESC`,
        [venue, account],
      ),
    ]);
    return [
      200,
      {
        offers,
        media,
        archived,
      },
    ];
  }

  const { action } = input;
  if (action === "saveOffer") {
    const kind = ["Offer", "Tournament", "Event"].includes(input.kind)
      ? input.kind
      : "Offer";
    const title = String(input.title || "").trim().slice(0, 75);
    const details = String(input.details || "").trim().slice(0, 350);
    const start = input.start;
    const end = input.end;
    if (!title || !isDate(start) || !isDate(end) || end < start) {
      return [400, { error: "Enter a title and valid date range." }];
    }
    let code = null,
      percent = null;
    if (kind === "Offer") {
      code = String(input.code || "").trim().toUpperCase();
      percent = Number(input.percent);
      if (
        (code && !/^[A-Z0-9_-]{3,24}$/.test(code)) ||
        !Number.isInteger(percent) ||
        percent < 1 ||
        percent > 99
      ) {
        return [
          400,
          { error: "Coupon code must be 3–24 chars and discount 1–99%." },
        ];
      }
      code = code || null;
    }
    const [row] = await q(
      `INSERT INTO slotzo_private.venue_offers(venue,owner,kind,title,details,start_date,end_date,code,percent,active)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true)
       RETURNING id, kind, title, details, start_date::text AS start, end_date::text AS "end", code, percent, active`,
      [venue, account, kind, title, details, start, end, code, percent],
    );
    return [200, row];
  }

  if (action === "toggleOffer") {
    if (!isUuid(input.id)) return [400, { error: "Invalid offer ID." }];
    const [row] = await q(
      `UPDATE slotzo_private.venue_offers SET active=NOT active
       WHERE id=$1 AND venue=$2 AND owner=$3
       RETURNING id, active`,
      [input.id, venue, account],
    );
    if (!row) return [404, { error: "Offer not found." }];
    return [200, row];
  }

  if (action === "deleteOffer") {
    if (!isUuid(input.id)) return [400, { error: "Invalid offer ID." }];
    await q(
      "DELETE FROM slotzo_private.venue_offers WHERE id=$1 AND venue=$2 AND owner=$3",
      [input.id, venue, account],
    );
    return [200, { deleted: true }];
  }

  if (action === "addMedia") {
    const kind = input.kind === "video" ? "video" : "image";
    const title = String(input.title || "").trim().slice(0, 80);
    const category =
      String(input.category || "Highlights").trim().slice(0, 40) ||
      "Highlights";
    const id = randomUUID();
    let content = null;
    let url = safeHttps(input.url);
    if (input.upload !== undefined) {
      const raw = input.upload;
      if (typeof raw !== "string" || raw.length > 4000000)
        return [400, {error:"Choose a smaller file."}];
      content = Buffer.from(raw, "base64");
      const valid = kind === "image"
        ? content.length <= 360000 && content.toString("hex",0,3)==="ffd8ff" && content.subarray(-2).toString("hex")==="ffd9"
        : content.length >= 24 && content.toString("latin1",4,8)==="ftyp" && /^(isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(content.toString("latin1",8,12));
      if (!valid || content.toString("base64") !== raw)
        return [400,{error:"Unsupported file. Use a photo or MP4 video."}];
      url = "/api/venues?view=media&id=" + id;
    }
    if (!title || !url) {
      return [400, { error: "Enter a title and a valid https:// URL." }];
    }
    const [{ count }] = await q(
      "SELECT count(*)::int AS count FROM slotzo_private.venue_media WHERE venue=$1",
      [venue],
    );
    if (count >= 100) {
      return [400, { error: "Maximum 100 media items per venue." }];
    }
    const [row] = await q(
      `INSERT INTO slotzo_private.venue_media(venue,owner,kind,title,category,url,active,id,content)
       VALUES($1,$2,$3,$4,$5,$6,true,$7,$8)
       RETURNING id, kind, title, category, url, active`,
      [venue, account, kind, title, category, url, id, content],
    );
    return [200, row];
  }

  if (action === "toggleMedia") {
    if (!isUuid(input.id)) return [400, { error: "Invalid media ID." }];
    const [row] = await q(
      `UPDATE slotzo_private.venue_media SET active=NOT active
       WHERE id=$1 AND venue=$2 AND owner=$3
       RETURNING id, active`,
      [input.id, venue, account],
    );
    if (!row) return [404, { error: "Media not found." }];
    return [200, row];
  }

  if (action === "deleteMedia") {
    if (!isUuid(input.id)) return [400, { error: "Invalid media ID." }];
    await q(
      "DELETE FROM slotzo_private.venue_media WHERE id=$1 AND venue=$2 AND owner=$3",
      [input.id, venue, account],
    );
    return [200, { deleted: true }];
  }

  if (action === "archive") {
    const ref = input.bookingId;
    if (!isUuid(ref)) return [400, { error: "Invalid booking reference." }];
    const archived = Boolean(input.archived);
    if (archived) {
      const [booking] = await q(
        `SELECT c.booking_id, c.paid FROM slotzo_private.calendar c
         JOIN slotzo_private.venues v ON v.id=c.venue
         WHERE c.booking_id=$1 AND c.venue=$2 AND v.owner=$3`,
        [ref, venue, account],
      );
      if (!booking?.paid) return [404, { error: "Booking not found for this venue." }];
      await q(
        `INSERT INTO slotzo_private.booking_archive(booking_id,owner)
         VALUES($1,$2) ON CONFLICT(booking_id) DO NOTHING`,
        [ref, account],
      );
      return [200, { archived: true }];
    }
    await q(
      `DELETE FROM slotzo_private.booking_archive a USING slotzo_private.calendar c
       WHERE a.booking_id=$1 AND a.owner=$2 AND c.booking_id=a.booking_id AND c.venue=$3`,
      [ref, account, venue],
    );
    return [200, { archived: false }];
  }

  return [400, { error: "Unknown action." }];
}

// Public projection deliberately excludes account IDs, archives and guest data.
export async function venueHighlights(q,venue){
  if(!isUuid(venue))return [400,{}]
  const offers=await q(`SELECT o.kind,o.title,o.details,o.code,o.percent,o.end_date::text AS ends
    FROM slotzo_private.venue_offers o JOIN slotzo_private.venues v ON v.id=o.venue AND v.owner=o.owner
    WHERE o.venue=$1 AND v.published AND o.active
    AND (now() AT TIME ZONE 'Asia/Kolkata')::date BETWEEN o.start_date AND o.end_date
    ORDER BY o.end_date,o.created_at DESC LIMIT 20`,[venue])
  const media=await q(`SELECT m.kind,m.category,m.title,m.url
    FROM slotzo_private.venue_media m JOIN slotzo_private.venues v ON m.venue=v.id AND m.owner=v.owner
    WHERE m.venue=$1 AND v.published AND m.active ORDER BY m.created_at DESC LIMIT 100`,[venue])
  return [200,{offers,media:media.filter(m=>safeHttps(m.url)||m.url.startsWith("/api/venues?view=media&id="))}]
}

export async function readMedia(q, account, id) {
  if (!isUuid(id)) return null;
  const [file] = await q(`SELECT m.kind,m.content FROM slotzo_private.venue_media m
    JOIN slotzo_private.venues v ON m.venue=v.id AND m.owner=v.owner
    WHERE m.id=$1 AND m.content IS NOT NULL AND ((v.published AND m.active) OR v.owner=$2)`, [id,account]);
  return file;
}
