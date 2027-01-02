import { installed } from "./schema.js";

export const VALID_ROLES = ["player", "partner", "staff", "admin"];

const isUuid = (v) =>
  typeof v === "string" &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);

export async function initRoles(q) {
  if (await installed(q, ["user_roles"])) return;
  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.user_roles(
    account uuid PRIMARY KEY,
    role text NOT NULL CHECK(role IN ('player','partner','staff','admin')),
    note text NOT NULL DEFAULT '',
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  await q("ALTER TABLE slotzo_private.user_roles ENABLE ROW LEVEL SECURITY");
}

export async function adminUsers(q, account, method, input = {}) {
  const adminId = process.env.SLOTZO_ADMIN_ID;
  if (!account || !adminId || account !== adminId) return [403, {}];

  if (method === "GET") {
    const rows = await q(
      `WITH accounts AS (
         SELECT id, 'google' AS provider, NULL::text AS auth_username, NULL::timestamptz AS created_at
         FROM slotzo_private.google_accounts
         UNION ALL
         SELECT id, 'password' AS provider,
           split_part(email, '@', 1) AS auth_username,
           created_at
         FROM auth.users
         WHERE email LIKE '%@accounts.slotzo.invalid' AND deleted_at IS NULL
       ),
       dedup AS (
         SELECT DISTINCT ON (id) id, provider, auth_username, created_at
         FROM accounts
         ORDER BY id, CASE provider WHEN 'google' THEN 0 ELSE 1 END
       ),
       venue_counts AS (
         SELECT owner, count(*)::int AS venues
         FROM slotzo_private.venues GROUP BY owner
       ),
       booking_counts AS (
         SELECT player, count(*)::int AS bookings
         FROM slotzo_private.calendar WHERE player IS NOT NULL GROUP BY player
       )
       SELECT a.id, a.provider, a.auth_username, a.created_at::text AS created_at,
         coalesce(nullif(d.display_name,''), d.google_name, a.auth_username, 'Player') AS name,
         coalesce(nullif(d.email,''), d.google_email, '') AS email,
         coalesce(d.phone, '') AS phone,
         coalesce(nullif(d.locality,''), d.city, '') AS area,
         coalesce(vc.venues, 0) AS venues,
         coalesce(bc.bookings, 0) AS bookings,
         r.role AS assigned_role,
         r.updated_at::text AS role_updated_at
       FROM dedup a
       LEFT JOIN slotzo_private.player_details d ON d.account = a.id
       LEFT JOIN slotzo_private.user_roles r ON r.account = a.id
       LEFT JOIN venue_counts vc ON vc.owner = a.id
       LEFT JOIN booking_counts bc ON bc.player = a.id
       ORDER BY coalesce(nullif(d.display_name,''), d.google_name, a.auth_username, a.id::text) ASC`,
    );

    const users = rows.map((u) => {
      const primaryAdmin = u.id === adminId;
      const role = primaryAdmin
        ? "admin"
        : u.assigned_role || (u.venues > 0 ? "partner" : "player");
      return {
        id: u.id,
        user_id: "SZ-" + String(u.id).slice(0, 8).toUpperCase(),
        name: u.name,
        email: u.email,
        phone: u.phone,
        area: u.area,
        provider: u.provider,
        venues: u.venues,
        bookings: u.bookings,
        role,
        primaryAdmin,
        role_updated_at: u.role_updated_at,
      };
    });

    const counts = {
      total: users.length,
      player: users.filter((u) => u.role === "player").length,
      partner: users.filter((u) => u.role === "partner").length,
      staff: users.filter((u) => u.role === "staff").length,
      admin: users.filter((u) => u.role === "admin").length,
    };

    return [200, { counts, users }];
  }

  if (method === "POST") {
    const target = input.target;
    const role = String(input.role || "").trim().toLowerCase();
    const note = String(input.note || "").trim().slice(0, 120);
    if (!isUuid(target) || !VALID_ROLES.includes(role)) {
      return [400, { error: "Select a valid user and role." }];
    }
    if (target === adminId && role !== "admin") {
      return [400, { error: "Primary platform admin cannot be demoted." }];
    }
    await q(
      `INSERT INTO slotzo_private.user_roles(account, role, note, updated_by, updated_at)
       VALUES($1, $2, $3, $4, now())
       ON CONFLICT(account) DO UPDATE SET role=$2, note=$3, updated_by=$4, updated_at=now()`,
      [target, role, note, account],
    );
    return [200, { updated: true, target, role }];
  }

  return [405, {}];
}
