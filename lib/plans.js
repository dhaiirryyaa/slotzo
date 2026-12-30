import { randomBytes } from "node:crypto";
import { installed } from "./schema.js";

export const CATEGORIES = [
  "sports",
  "movies",
  "dining",
  "events",
  "adventure",
  "stays",
  "other",
];

const isUuid = (v) =>
  typeof v === "string" &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
const isDate = (v) =>
  typeof v === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v));

function makeShareCode() {
  return randomBytes(5).toString("hex").toUpperCase();
}

export async function initPlans(q) {
  if (
    await installed(q, [
      "smart_plans",
      "plan_participants",
      "plan_notifications",
      "player_privacy",
      "plan_messages",
    ])
  )
    return;

  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.smart_plans(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    share_code text UNIQUE NOT NULL,
    creator uuid NOT NULL,
    category text NOT NULL DEFAULT 'sports',
    activity text NOT NULL,
    title text NOT NULL,
    budget_amount integer NOT NULL CHECK(budget_amount > 0),
    budget_basis text NOT NULL CHECK(budget_basis IN ('per_person','total')),
    group_size smallint NOT NULL CHECK(group_size BETWEEN 1 AND 100),
    plan_date date NOT NULL,
    start_hour smallint NOT NULL CHECK(start_hour BETWEEN 0 AND 23),
    duration_hours smallint NOT NULL CHECK(duration_hours BETWEEN 1 AND 24),
    location text NOT NULL DEFAULT 'Bengaluru',
    max_distance_km smallint,
    preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
    community_published boolean NOT NULL DEFAULT false,
    status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','booked','completed','cancelled')),
    linked_venue uuid,
    booking_reference uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  await q("ALTER TABLE slotzo_private.smart_plans ENABLE ROW LEVEL SECURITY");
  await q(
    "CREATE INDEX IF NOT EXISTS smart_plans_creator ON slotzo_private.smart_plans(creator,created_at DESC)",
  );

  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.plan_participants(
    plan_id uuid NOT NULL REFERENCES slotzo_private.smart_plans(id) ON DELETE CASCADE,
    account uuid NOT NULL,
    role text NOT NULL CHECK(role IN ('creator','invited','requester')),
    status text NOT NULL CHECK(status IN ('accepted','pending','rejected','left')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(plan_id, account)
  )`);
  await q(
    "ALTER TABLE slotzo_private.plan_participants ENABLE ROW LEVEL SECURITY",
  );

  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.plan_notifications(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account uuid NOT NULL,
    plan_id uuid,
    kind text NOT NULL,
    message text NOT NULL,
    read boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await q(
    "ALTER TABLE slotzo_private.plan_notifications ENABLE ROW LEVEL SECURITY",
  );
  await q(
    "CREATE INDEX IF NOT EXISTS plan_notif_account ON slotzo_private.plan_notifications(account,created_at DESC)",
  );

  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.player_privacy(
    account uuid PRIMARY KEY,
    allow_invites boolean NOT NULL DEFAULT true,
    show_in_matching boolean NOT NULL DEFAULT true,
    invite_scope text NOT NULL DEFAULT 'everyone' CHECK(invite_scope IN ('everyone','same_area','nobody'))
  )`);
  await q(
    "ALTER TABLE slotzo_private.player_privacy ENABLE ROW LEVEL SECURITY",
  );

  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.plan_messages(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id uuid NOT NULL REFERENCES slotzo_private.smart_plans(id) ON DELETE CASCADE,
    account uuid NOT NULL,
    body text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await q("ALTER TABLE slotzo_private.plan_messages ENABLE ROW LEVEL SECURITY");
  await q("CREATE INDEX IF NOT EXISTS plan_msg_plan ON slotzo_private.plan_messages(plan_id,created_at ASC)");
}

async function ensureProfileRow(q, user) {
  const fallbackName =
    user.username && !user.username.startsWith("google-")
      ? user.username
      : null;
  await q(
    `INSERT INTO slotzo_private.player_details(account, display_name)
     VALUES($1, $2)
     ON CONFLICT(account) DO NOTHING`,
    [user.account, fallbackName],
  );
}

async function notify(q, account, planId, kind, message) {
  await q(
    `INSERT INTO slotzo_private.plan_notifications(account,plan_id,kind,message)
     VALUES($1,$2,$3,$4)`,
    [account, planId || null, kind, String(message).slice(0, 240)],
  );
}

async function enrichPlans(q, rows) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const parts = await q(
    `SELECT p.plan_id, p.account, p.role, p.status,
       coalesce(nullif(d.display_name,''), d.google_name, 'Player') AS name,
       coalesce(nullif(d.locality,''), d.city, '') AS area
     FROM slotzo_private.plan_participants p
     LEFT JOIN slotzo_private.player_details d ON d.account=p.account
     WHERE p.plan_id = ANY($1::uuid[])
     ORDER BY p.created_at ASC`,
    [ids],
  );
  const byPlan = new Map();
  for (const part of parts) {
    if (!byPlan.has(part.plan_id)) byPlan.set(part.plan_id, []);
    byPlan.get(part.plan_id).push({
      account: part.account,
      user_id: "SZ-" + String(part.account).slice(0, 8).toUpperCase(),
      name: part.name,
      area: part.area,
      role: part.role,
      status: part.status,
    });
  }
  return rows.map((r) => {
    const members = byPlan.get(r.id) || [];
    const accepted = members.filter((m) => m.status === "accepted").length;
    const totalBudget =
      r.budget_basis === "per_person"
        ? Number(r.budget_amount) * Number(r.group_size)
        : Number(r.budget_amount);
    const perPerson = Math.ceil(totalBudget / Math.max(1, Number(r.group_size)));
    return {
      ...r,
      total_budget: totalBudget,
      per_person_budget: perPerson,
      accepted_count: accepted,
      participants: members,
    };
  });
}

function normalizeQuery(str) {
  return String(str || "")
    .trim()
    .replace(/^SZ-/i, "")
    .toLowerCase();
}

const PLAN_COLS = `id, share_code, creator, category, activity, title, budget_amount, budget_basis,
  group_size, plan_date::text AS plan_date, start_hour, duration_hours, location,
  max_distance_km, preferences, community_published, status, linked_venue, booking_reference`;

export async function plans(q, user, method, input = {}) {
  const me = user.account;
  await ensureProfileRow(q, user);

  if (method === "GET") {
    // 0. Group chat messages for a plan
    if (input.chat && isUuid(input.chat)) {
      const [member] = await q(
        `SELECT 1 FROM slotzo_private.smart_plans s
         LEFT JOIN slotzo_private.plan_participants p ON p.plan_id=s.id AND p.account=$2
         WHERE s.id=$1 AND (s.creator=$2 OR p.status='accepted' OR p.status='pending')`,
        [input.chat, me],
      );
      if (!member) return [403, { error: "Join the plan to view chat." }];
      const messages = await q(
        `SELECT m.id, m.account, m.body, m.created_at::text AS created_at,
           coalesce(nullif(d.display_name,''), d.google_name, 'Player') AS author
         FROM slotzo_private.plan_messages m
         LEFT JOIN slotzo_private.player_details d ON d.account=m.account
         WHERE m.plan_id=$1 ORDER BY m.created_at ASC LIMIT 100`,
        [input.chat],
      );
      return [200, { messages }];
    }

    // 1. Lookup shared plan by unique share_code (prevents duplicate creation)
    if (input.share) {
      const code = String(input.share).trim().toUpperCase();
      const rows = await q(
        `SELECT ${PLAN_COLS} FROM slotzo_private.smart_plans WHERE share_code=$1`,
        [code],
      );
      if (!rows.length) return [404, { error: "Shared plan not found." }];
      const [plan] = await enrichPlans(q, rows);
      return [200, { plan }];
    }

    // 2. Search users by unique SLOTZO User ID or name (respecting privacy)
    if (input.lookup) {
      const term = normalizeQuery(input.lookup);
      if (term.length < 2)
        return [400, { error: "Enter at least 2 characters of the User ID or name." }];
      const [myRow] = await q(
        "SELECT lower(coalesce(locality,'')) AS locality, lower(coalesce(city,'')) AS city FROM slotzo_private.player_details WHERE account=$1",
        [me],
      );
      const rows = await q(
        `SELECT d.account,
           coalesce(nullif(d.display_name,''), d.google_name, 'Player') AS name,
           coalesce(nullif(d.locality,''), d.city, '') AS area,
           lower(coalesce(d.locality,'')) AS locality_lc,
           lower(coalesce(d.city,'')) AS city_lc,
           coalesce(d.sports, '') AS sports,
           coalesce(pr.allow_invites, true) AS allow_invites,
           coalesce(pr.invite_scope, 'everyone') AS invite_scope
         FROM slotzo_private.player_details d
         LEFT JOIN slotzo_private.player_privacy pr ON pr.account=d.account
         WHERE d.account <> $1
           AND (
             lower(d.account::text) LIKE $2
             OR lower(coalesce(d.display_name,'')) LIKE $2
             OR lower(coalesce(d.google_name,'')) LIKE $2
           )
         LIMIT 20`,
        [me, "%" + term + "%"],
      );
      const users = rows
        .filter((r) => {
          if (!r.allow_invites || r.invite_scope === "nobody") return false;
          if (r.invite_scope === "same_area" && myRow) {
            const sameLoc =
              myRow.locality && r.locality_lc && myRow.locality === r.locality_lc;
            const sameCity = myRow.city && r.city_lc && myRow.city === r.city_lc;
            return sameLoc || sameCity;
          }
          return true;
        })
        .map((r) => ({
          account: r.account,
          user_id: "SZ-" + String(r.account).slice(0, 8).toUpperCase(),
          name: r.name,
          area: r.area || "Bengaluru",
          sports: r.sports,
        }));
      return [200, { users }];
    }

    // 3. Smart Player Matching for a plan
    if (input.match && isUuid(input.match)) {
      const [plan] = await q(
        `SELECT * FROM slotzo_private.smart_plans WHERE id=$1`,
        [input.match],
      );
      if (!plan) return [404, { error: "Plan not found." }];
      const candidates = await q(
        `SELECT d.account,
           coalesce(nullif(d.display_name,''), d.google_name, 'Player') AS name,
           coalesce(d.locality, '') AS locality,
           coalesce(d.city, '') AS city,
           coalesce(d.sports, '') AS sports
         FROM slotzo_private.player_details d
         LEFT JOIN slotzo_private.player_privacy pr ON pr.account=d.account
         WHERE d.account <> $1
           AND coalesce(pr.show_in_matching, true) = true
           AND coalesce(pr.allow_invites, true) = true
           AND coalesce(pr.invite_scope, 'everyone') <> 'nobody'
           AND NOT EXISTS (
             SELECT 1 FROM slotzo_private.plan_participants pp
             WHERE pp.plan_id=$2 AND pp.account=d.account
           )
         LIMIT 50`,
        [me, plan.id],
      );
      const activityLc = String(plan.activity || "").toLowerCase();
      const locLc = String(plan.location || "").toLowerCase();
      const matches = candidates
        .map((c) => {
          let score = 15;
          const reasons = [];
          const sportsList = String(c.sports || "")
            .toLowerCase()
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          if (
            sportsList.some(
              (s) => s.includes(activityLc) || activityLc.includes(s),
            )
          ) {
            score += 35;
            reasons.push("Plays " + plan.activity);
          } else if (plan.category === "sports" && sportsList.length) {
            score += 15;
            reasons.push("Active sports player");
          }
          const areaText = [c.locality, c.city].filter(Boolean).join(", ");
          if (
            areaText &&
            locLc &&
            (areaText.toLowerCase().includes(locLc) ||
              (c.locality && locLc.includes(c.locality.toLowerCase())))
          ) {
            score += 25;
            reasons.push("Nearby (" + areaText + ")");
          } else if (areaText) {
            score += 10;
            reasons.push("In " + areaText);
          }
          if (plan.budget_amount) {
            score += 15;
            reasons.push("Budget compatible");
          }
          if (Number(plan.duration_hours) <= 3) {
            score += 10;
            reasons.push("Fits schedule");
          }
          return {
            account: c.account,
            user_id: "SZ-" + String(c.account).slice(0, 8).toUpperCase(),
            name: c.name,
            area: areaText || "Bengaluru",
            score: Math.min(99, score),
            reasons: reasons.length ? reasons : ["Open to invites"],
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 12);
      return [200, { matches }];
    }

    // 4. Venue recommendations & cost split
    if (input.venues && isUuid(input.venues)) {
      const [plan] = await q(
        `SELECT * FROM slotzo_private.smart_plans WHERE id=$1`,
        [input.venues],
      );
      if (!plan) return [404, { error: "Plan not found." }];
      const totalBudget =
        plan.budget_basis === "per_person"
          ? Number(plan.budget_amount) * Number(plan.group_size)
          : Number(plan.budget_amount);
      const userLat = Number(input.lat), userLng = Number(input.lng);
      const hasGps = Number.isFinite(userLat) && Number.isFinite(userLng);
      const haversine = (a, b, c, d) => {
        const r = Math.PI / 180;
        const x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
        return Math.round(12742 * Math.asin(Math.sqrt(x)) * 10) / 10;
      };
      const rows = await q(
        `SELECT id, name, sport, area, address, hours, price, phone, info
         FROM slotzo_private.venues
         WHERE published=true
         ORDER BY
           CASE WHEN lower(sport)=lower($1) THEN 0 ELSE 1 END,
           CASE WHEN lower(area) LIKE $2 THEN 0 ELSE 1 END,
           price ASC
         LIMIT 12`,
        [plan.activity, "%" + String(plan.location || "").toLowerCase() + "%"],
      );
      const venues = rows.map((v) => {
        const groupPrice = Number(v.price) * Number(plan.duration_hours);
        const perPerson = Math.ceil(
          groupPrice / Math.max(1, Number(plan.group_size)),
        );
        const vLat = Number(v.info?.lat), vLng = Number(v.info?.lng);
        const distance_km = hasGps && Number.isFinite(vLat) && Number.isFinite(vLng) ? haversine(userLat, userLng, vLat, vLng) : null;
        return {
          id: v.id, name: v.name, sport: v.sport, area: v.area, address: v.address, hours: v.hours, price: v.price, phone: v.phone,
          distance_km,
          group_price: groupPrice,
          per_person: perPerson,
          within_budget: groupPrice <= totalBudget,
        };
      });
      const filtered = plan.max_distance_km && hasGps ? venues.filter(v => v.distance_km === null || v.distance_km <= plan.max_distance_km) : venues;
      filtered.sort((a, b) => (a.distance_km ?? 9999) - (b.distance_km ?? 9999));
      return [200, { venues: filtered, total_budget: totalBudget }];
    }

    // 5. Default payload: My Plans (created, sentInvites, invited, joined, completed), community, notifications, privacy
    const [
      createdRows,
      invitedRows,
      joinedRows,
      completedRows,
      communityRows,
      notifications,
      privacyRows,
      sentRows,
    ] = await Promise.all([
      q(
        `SELECT ${PLAN_COLS} FROM slotzo_private.smart_plans
         WHERE creator=$1 AND status NOT IN ('completed','cancelled')
         ORDER BY plan_date ASC, start_hour ASC`,
        [me],
      ),
      q(
        `SELECT s.id, s.share_code, s.creator, s.category, s.activity, s.title, s.budget_amount, s.budget_basis,
           s.group_size, s.plan_date::text AS plan_date, s.start_hour, s.duration_hours, s.location,
           s.max_distance_km, s.preferences, s.community_published, s.status, s.linked_venue, s.booking_reference
         FROM slotzo_private.smart_plans s
         JOIN slotzo_private.plan_participants p ON p.plan_id=s.id
         WHERE p.account=$1 AND p.role='invited' AND p.status='pending' AND s.status='open'
         ORDER BY s.plan_date ASC`,
        [me],
      ),
      q(
        `SELECT s.id, s.share_code, s.creator, s.category, s.activity, s.title, s.budget_amount, s.budget_basis,
           s.group_size, s.plan_date::text AS plan_date, s.start_hour, s.duration_hours, s.location,
           s.max_distance_km, s.preferences, s.community_published, s.status, s.linked_venue, s.booking_reference
         FROM slotzo_private.smart_plans s
         JOIN slotzo_private.plan_participants p ON p.plan_id=s.id
         WHERE p.account=$1 AND s.creator <> $1 AND p.status='accepted' AND s.status IN ('open','booked')
         ORDER BY s.plan_date ASC`,
        [me],
      ),
      q(
        `SELECT s.id, s.share_code, s.creator, s.category, s.activity, s.title, s.budget_amount, s.budget_basis,
           s.group_size, s.plan_date::text AS plan_date, s.start_hour, s.duration_hours, s.location,
           s.max_distance_km, s.preferences, s.community_published, s.status, s.linked_venue, s.booking_reference
         FROM slotzo_private.smart_plans s
         WHERE s.status IN ('completed','cancelled')
           AND (s.creator=$1 OR EXISTS (SELECT 1 FROM slotzo_private.plan_participants p WHERE p.plan_id=s.id AND p.account=$1))
         ORDER BY s.plan_date DESC LIMIT 25`,
        [me],
      ),
      q(
        `SELECT ${PLAN_COLS} FROM slotzo_private.smart_plans
         WHERE community_published=true AND status='open'
         ORDER BY plan_date ASC, created_at DESC LIMIT 30`,
      ),
      q(
        `SELECT id, plan_id, kind, message, read, created_at::text AS created_at
         FROM slotzo_private.plan_notifications
         WHERE account=$1 ORDER BY created_at DESC LIMIT 40`,
        [me],
      ),
      q(
        `SELECT allow_invites, show_in_matching, invite_scope
         FROM slotzo_private.player_privacy WHERE account=$1`,
        [me],
      ),
      q(
        `SELECT p.plan_id, s.title, s.plan_date::text AS plan_date, p.account, p.status,
           coalesce(nullif(d.display_name,''), d.google_name, 'Player') AS name
         FROM slotzo_private.plan_participants p
         JOIN slotzo_private.smart_plans s ON s.id=p.plan_id
         LEFT JOIN slotzo_private.player_details d ON d.account=p.account
         WHERE s.creator=$1 AND p.role='invited'
         ORDER BY p.created_at DESC LIMIT 40`,
        [me],
      ),
    ]);

    const [created, invited, joined, completed, community] = await Promise.all([
      enrichPlans(q, createdRows),
      enrichPlans(q, invitedRows),
      enrichPlans(q, joinedRows),
      enrichPlans(q, completedRows),
      enrichPlans(q, communityRows),
    ]);

    return [
      200,
      {
        myId: "SZ-" + String(me).slice(0, 8).toUpperCase(),
        created,
        invited,
        sentInvites: sentRows.map((r) => ({
          ...r,
          user_id: "SZ-" + String(r.account).slice(0, 8).toUpperCase(),
        })),
        joined,
        completed,
        community,
        notifications,
        privacy: privacyRows[0] || {
          allow_invites: true,
          show_in_matching: true,
          invite_scope: "everyone",
        },
      },
    ];
  }

  // POST actions
  const { action } = input;

  if (action === "create") {
    const category = CATEGORIES.includes(input.category)
      ? input.category
      : "sports";
    const activity = String(input.activity || "").trim().slice(0, 48);
    const location =
      String(input.location || "Bengaluru").trim().slice(0, 80) || "Bengaluru";
    const title =
      String(input.title || "").trim().slice(0, 80) ||
      activity + " in " + location;
    const budgetAmount = Math.round(Number(input.budget_amount));
    const budgetBasis =
      input.budget_basis === "total" ? "total" : "per_person";
    const groupSize = Math.round(Number(input.group_size));
    const planDate = input.plan_date;
    const startHour = Math.round(Number(input.start_hour));
    const durationHours = Math.round(Number(input.duration_hours || 2));
    const maxDist =
      input.max_distance_km !== "" &&
      input.max_distance_km !== undefined &&
      input.max_distance_km !== null
        ? Math.min(500, Math.max(1, Math.round(Number(input.max_distance_km))))
        : null;
    const communityPublished = Boolean(input.community_published);
    const prefs = {
      setting: String(input.setting || "Any").slice(0, 20),
      skill: String(input.skill || "Any level").slice(0, 24),
      notes: String(input.notes || "").trim().slice(0, 240),
    };
    if (
      !activity ||
      !Number.isFinite(budgetAmount) ||
      budgetAmount < 1 ||
      budgetAmount > 1000000 ||
      !Number.isFinite(groupSize) ||
      groupSize < 1 ||
      groupSize > 100 ||
      !isDate(planDate) ||
      !Number.isFinite(startHour) ||
      startHour < 0 ||
      startHour > 23 ||
      !Number.isFinite(durationHours) ||
      durationHours < 1 ||
      durationHours > 24
    ) {
      return [400, { error: "Please check all plan details and try again." }];
    }
    const shareCode = makeShareCode();
    const [row] = await q(
      `INSERT INTO slotzo_private.smart_plans
       (share_code,creator,category,activity,title,budget_amount,budget_basis,group_size,plan_date,start_hour,duration_hours,location,max_distance_km,preferences,community_published)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15)
       RETURNING ${PLAN_COLS}`,
      [
        shareCode,
        me,
        category,
        activity,
        title,
        budgetAmount,
        budgetBasis,
        groupSize,
        planDate,
        startHour,
        durationHours,
        location,
        maxDist,
        JSON.stringify(prefs),
        communityPublished,
      ],
    );
    await q(
      `INSERT INTO slotzo_private.plan_participants(plan_id,account,role,status)
       VALUES($1,$2,'creator','accepted')`,
      [row.id, me],
    );
    const [enriched] = await enrichPlans(q, [row]);
    return [200, enriched];
  }

  if (action === "update" && isUuid(input.id)) {
    const [plan] = await q(
      "SELECT * FROM slotzo_private.smart_plans WHERE id=$1 AND creator=$2",
      [input.id, me],
    );
    if (!plan) return [404, { error: "Plan not found." }];
    const category = CATEGORIES.includes(input.category)
      ? input.category
      : plan.category;
    const activity = String(input.activity || plan.activity).trim().slice(0, 48);
    const title = String(input.title || plan.title).trim().slice(0, 80);
    const budgetAmount =
      input.budget_amount !== undefined
        ? Math.max(1, Math.round(Number(input.budget_amount)))
        : plan.budget_amount;
    const budgetBasis =
      input.budget_basis === "total" || input.budget_basis === "per_person"
        ? input.budget_basis
        : plan.budget_basis;
    const groupSize =
      input.group_size !== undefined
        ? Math.min(100, Math.max(1, Math.round(Number(input.group_size))))
        : plan.group_size;
    const planDate = isDate(input.plan_date) ? input.plan_date : plan.plan_date;
    const startHour =
      input.start_hour !== undefined
        ? Math.min(23, Math.max(0, Math.round(Number(input.start_hour))))
        : plan.start_hour;
    const durationHours =
      input.duration_hours !== undefined
        ? Math.min(24, Math.max(1, Math.round(Number(input.duration_hours))))
        : plan.duration_hours;
    const location = String(input.location || plan.location).trim().slice(0, 80);
    const maxDist =
      input.max_distance_km === ""
        ? null
        : input.max_distance_km !== undefined && input.max_distance_km !== null
          ? Math.min(500, Math.max(1, Math.round(Number(input.max_distance_km))))
          : plan.max_distance_km;
    const communityPublished =
      input.community_published !== undefined
        ? Boolean(input.community_published)
        : plan.community_published;
    const prefs = {
      ...(plan.preferences || {}),
      ...(input.setting !== undefined ? { setting: String(input.setting).slice(0, 20) } : {}),
      ...(input.skill !== undefined ? { skill: String(input.skill).slice(0, 24) } : {}),
      ...(input.notes !== undefined ? { notes: String(input.notes).trim().slice(0, 240) } : {}),
    };
    await q(
      `UPDATE slotzo_private.smart_plans
       SET category=$1, activity=$2, title=$3, budget_amount=$4, budget_basis=$5,
           group_size=$6, plan_date=$7, start_hour=$8, duration_hours=$9, location=$10,
           max_distance_km=$11, preferences=$12::jsonb, community_published=$13, updated_at=now()
       WHERE id=$14 AND creator=$15`,
      [
        category,
        activity,
        title,
        budgetAmount,
        budgetBasis,
        groupSize,
        planDate,
        startHour,
        durationHours,
        location,
        maxDist,
        JSON.stringify(prefs),
        communityPublished,
        plan.id,
        me,
      ],
    );
    const members = await q(
      "SELECT account FROM slotzo_private.plan_participants WHERE plan_id=$1 AND account<>$2 AND status='accepted'",
      [plan.id, me],
    );
    for (const m of members) {
      await notify(
        q,
        m.account,
        plan.id,
        "updated",
        `Plan updated: ${title} (${planDate})`,
      );
    }
    return [200, { updated: true }];
  }

  if (action === "cancel" && isUuid(input.id)) {
    const [plan] = await q(
      "UPDATE slotzo_private.smart_plans SET status='cancelled', updated_at=now() WHERE id=$1 AND creator=$2 RETURNING title",
      [input.id, me],
    );
    if (!plan) return [404, { error: "Plan not found." }];
    const members = await q(
      "SELECT account FROM slotzo_private.plan_participants WHERE plan_id=$1 AND account<>$2",
      [input.id, me],
    );
    for (const m of members) {
      await notify(
        q,
        m.account,
        input.id,
        "cancelled",
        `Plan cancelled: ${plan.title}`,
      );
    }
    return [200, { cancelled: true }];
  }

  if (action === "complete" && isUuid(input.id)) {
    const [plan] = await q(
      "UPDATE slotzo_private.smart_plans SET status='completed', updated_at=now() WHERE id=$1 AND creator=$2 RETURNING id",
      [input.id, me],
    );
    if (!plan) return [404, { error: "Plan not found." }];
    return [200, { completed: true }];
  }

  if (action === "invite" && isUuid(input.planId) && isUuid(input.target)) {
    const [plan] = await q(
      "SELECT id, title FROM slotzo_private.smart_plans WHERE id=$1 AND creator=$2",
      [input.planId, me],
    );
    if (!plan) return [404, { error: "Plan not found." }];
    if (input.target === me)
      return [400, { error: "You are already the creator of this plan." }];
    const [pr] = await q(
      "SELECT allow_invites, invite_scope FROM slotzo_private.player_privacy WHERE account=$1",
      [input.target],
    );
    if (pr && (!pr.allow_invites || pr.invite_scope === "nobody")) {
      return [403, { error: "This player has turned off invitations." }];
    }
    await q(
      `INSERT INTO slotzo_private.plan_participants(plan_id,account,role,status)
       VALUES($1,$2,'invited','pending')
       ON CONFLICT(plan_id,account) DO NOTHING`,
      [plan.id, input.target],
    );
    await notify(
      q,
      input.target,
      plan.id,
      "invite",
      `You're invited to join "${plan.title}"`,
    );
    return [200, { invited: true }];
  }

  if (action === "respondInvite" && isUuid(input.planId)) {
    const nextStatus =
      input.decision === "accepted" ? "accepted" : "rejected";
    const [plan] = await q(
      "SELECT creator, title, group_size FROM slotzo_private.smart_plans WHERE id=$1",
      [input.planId],
    );
    if (!plan) return [404, { error: "Plan not found." }];
    if (nextStatus === "accepted") {
      const [{ cnt }] = await q(
        "SELECT count(*)::int AS cnt FROM slotzo_private.plan_participants WHERE plan_id=$1 AND status='accepted'",
        [input.planId],
      );
      if (cnt >= Number(plan.group_size))
        return [409, { error: "This plan is already full." }];
    }
    await q(
      `UPDATE slotzo_private.plan_participants SET status=$1
       WHERE plan_id=$2 AND account=$3`,
      [nextStatus, input.planId, me],
    );
    await notify(
      q,
      plan.creator,
      input.planId,
      nextStatus === "accepted" ? "accepted" : "updated",
      `An invitee ${nextStatus} your plan "${plan.title}"`,
    );
    return [200, { status: nextStatus }];
  }

  if (action === "requestJoin" && isUuid(input.planId)) {
    const [plan] = await q(
      "SELECT id, creator, title, group_size FROM slotzo_private.smart_plans WHERE id=$1 AND community_published=true AND status='open'",
      [input.planId],
    );
    if (!plan) return [404, { error: "Plan not available." }];
    if (plan.creator === me)
      return [400, { error: "You created this plan." }];
    const [existing] = await q(
      "SELECT status FROM slotzo_private.plan_participants WHERE plan_id=$1 AND account=$2",
      [plan.id, me],
    );
    if (existing) {
      return [
        200,
        { requested: true, status: existing.status },
      ];
    }
    await q(
      `INSERT INTO slotzo_private.plan_participants(plan_id,account,role,status)
       VALUES($1,$2,'requester','pending')`,
      [plan.id, me],
    );
    await notify(
      q,
      plan.creator,
      plan.id,
      "join_request",
      `New join request for "${plan.title}"`,
    );
    return [200, { requested: true, status: "pending" }];
  }

  if (
    action === "manageRequest" &&
    isUuid(input.planId) &&
    isUuid(input.target)
  ) {
    const [plan] = await q(
      "SELECT title, group_size FROM slotzo_private.smart_plans WHERE id=$1 AND creator=$2",
      [input.planId, me],
    );
    if (!plan) return [404, { error: "Plan not found." }];
    const nextStatus =
      input.decision === "accepted" ? "accepted" : "rejected";
    if (nextStatus === "accepted") {
      const [{ cnt }] = await q(
        "SELECT count(*)::int AS cnt FROM slotzo_private.plan_participants WHERE plan_id=$1 AND status='accepted'",
        [input.planId],
      );
      if (cnt >= Number(plan.group_size))
        return [409, { error: "Plan is already full." }];
    }
    await q(
      `UPDATE slotzo_private.plan_participants SET status=$1
       WHERE plan_id=$2 AND account=$3`,
      [nextStatus, input.planId, input.target],
    );
    await notify(
      q,
      input.target,
      input.planId,
      nextStatus === "accepted" ? "accepted" : "updated",
      `Your request for "${plan.title}" was ${nextStatus}.`,
    );
    return [200, { status: nextStatus }];
  }

  if (
    action === "removeMember" &&
    isUuid(input.planId) &&
    isUuid(input.target)
  ) {
    const [plan] = await q(
      "SELECT title FROM slotzo_private.smart_plans WHERE id=$1 AND creator=$2",
      [input.planId, me],
    );
    if (!plan) return [404, { error: "Plan not found." }];
    if (input.target === me)
      return [400, { error: "Creator cannot be removed." }];
    await q(
      "DELETE FROM slotzo_private.plan_participants WHERE plan_id=$1 AND account=$2",
      [input.planId, input.target],
    );
    await notify(
      q,
      input.target,
      input.planId,
      "updated",
      `You were removed from "${plan.title}".`,
    );
    return [200, { removed: true }];
  }

  if (action === "linkBooking" && isUuid(input.planId) && isUuid(input.bookingRef)) {
    const [plan] = await q(
      "SELECT id, title FROM slotzo_private.smart_plans WHERE id=$1 AND creator=$2",
      [input.planId, me],
    );
    if (!plan) return [404, { error: "Plan not found." }];
    const [booking] = await q(
      "SELECT venue, booking_id FROM slotzo_private.calendar WHERE booking_id=$1 AND player=$2",
      [input.bookingRef, me],
    );
    if (!booking)
      return [404, { error: "Booking not found under your account." }];
    await q(
      `UPDATE slotzo_private.smart_plans
       SET linked_venue=$1, booking_reference=$2, status='booked', updated_at=now()
       WHERE id=$3 AND creator=$4`,
      [booking.venue, booking.booking_id, plan.id, me],
    );
    const members = await q(
      "SELECT account FROM slotzo_private.plan_participants WHERE plan_id=$1 AND account<>$2 AND status='accepted'",
      [plan.id, me],
    );
    for (const m of members) {
      await notify(
        q,
        m.account,
        plan.id,
        "booking_confirmed",
        `Booking confirmed for "${plan.title}"!`,
      );
    }
    return [200, { linked: true }];
  }

  if (action === "privacy") {
    const allowInvites = Boolean(input.allow_invites);
    const showInMatching = Boolean(input.show_in_matching);
    const inviteScope = ["everyone", "same_area", "nobody"].includes(
      input.invite_scope,
    )
      ? input.invite_scope
      : "everyone";
    await q(
      `INSERT INTO slotzo_private.player_privacy(account,allow_invites,show_in_matching,invite_scope)
       VALUES($1,$2,$3,$4)
       ON CONFLICT(account) DO UPDATE SET allow_invites=$2, show_in_matching=$3, invite_scope=$4`,
      [me, allowInvites, showInMatching, inviteScope],
    );
    return [200, { saved: true }];
  }

  if (action === "sendMessage" && isUuid(input.planId)) {
    const body = String(input.body || "").trim().slice(0, 400);
    if (!body) return [400, { error: "Message cannot be empty." }];
    const [member] = await q(
      `SELECT s.title FROM slotzo_private.smart_plans s
       LEFT JOIN slotzo_private.plan_participants p ON p.plan_id=s.id AND p.account=$2
       WHERE s.id=$1 AND (s.creator=$2 OR p.status='accepted')`,
      [input.planId, me],
    );
    if (!member) return [403, { error: "Join the plan to send messages." }];
    const [msg] = await q(
      `INSERT INTO slotzo_private.plan_messages(plan_id,account,body)
       VALUES($1,$2,$3) RETURNING id, body, created_at::text AS created_at`,
      [input.planId, me, body],
    );
    return [200, msg];
  }

  if (action === "readNotifications") {
    await q(
      "UPDATE slotzo_private.plan_notifications SET read=true WHERE account=$1",
      [me],
    );
    return [200, { read: true }];
  }

  return [400, { error: "Unknown plan action." }];
}
