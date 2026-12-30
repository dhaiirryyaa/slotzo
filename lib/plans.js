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
       coalesce(d.display_name, d.google_name, 'Player') AS name,
       coalesce(d.locality, d.city, '') AS area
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
      user_id: "SZ-" + part.account.slice(0, 8).toUpperCase(),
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
        ? r.budget_amount * r.group_size
        : r.budget_amount;
    const perPerson = Math.ceil(totalBudget / Math.max(1, r.group_size));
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

export async function plans(q, user, method, input = {}) {
  const me = user.account;

  if (method === "GET") {
    // 1. Lookup shared plan by share_code (prevents duplicate creation)
    if (input.share) {
      const code = String(input.share).trim().toUpperCase();
      const rows = await q(
        `SELECT id, share_code, creator, category, activity, title, budget_amount, budget_basis,
           group_size, plan_date::text AS plan_date, start_hour, duration_hours, location,
           max_distance_km, preferences, community_published, status, linked_venue, booking_reference
         FROM slotzo_private.smart_plans WHERE share_code=$1`,
        [code],
      );
      if (!rows.length) return [404, { error: "Shared plan not found." }];
      const [plan] = await enrichPlans(q, rows);
      return [200, { plan }];
    }

    // 2. Search users by unique SLOTZO User ID (respects privacy settings)
    if (input.lookup) {
      const term = normalizeQuery(input.lookup);
      if (term.length < 3)
        return [400, { error: "Enter at least 3 characters of the User ID." }];
      const rows = await q(
        `SELECT d.account,
           coalesce(d.display_name, d.google_name, 'Player') AS name,
           coalesce(d.locality, d.city, '') AS area,
           coalesce(d.sports, '') AS sports,
           coalesce(pr.allow_invites, true) AS allow_invites,
           coalesce(pr.invite_scope, 'everyone') AS invite_scope
         FROM slotzo_private.player_details d
         LEFT JOIN slotzo_private.player_privacy pr ON pr.account=d.account
         WHERE d.account <> $1
           AND (
             lower(d.account::text) LIKE $2
             OR lower(coalesce(d.display_name,'')) LIKE $2
           )
         LIMIT 12`,
        [me, "%" + term + "%"],
      );
      const users = rows
        .filter((r) => r.allow_invites && r.invite_scope !== "nobody")
        .map((r) => ({
          account: r.account,
          user_id: "SZ-" + r.account.slice(0, 8).toUpperCase(),
          name: r.name,
          area: r.area,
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
           coalesce(d.display_name, d.google_name, 'Player') AS name,
           coalesce(d.locality, '') AS locality,
           coalesce(d.city, '') AS city,
           coalesce(d.sports, '') AS sports,
           coalesce(pr.allow_invites, true) AS allow_invites,
           coalesce(pr.show_in_matching, true) AS show_in_matching
         FROM slotzo_private.player_details d
         LEFT JOIN slotzo_private.player_privacy pr ON pr.account=d.account
         WHERE d.account <> $1
           AND coalesce(pr.show_in_matching, true) = true
           AND coalesce(pr.allow_invites, true) = true
           AND NOT EXISTS (
             SELECT 1 FROM slotzo_private.plan_participants pp
             WHERE pp.plan_id=$2 AND pp.account=d.account
           )
         LIMIT 40`,
        [me, plan.id],
      );
      const activityLc = plan.activity.toLowerCase();
      const locLc = plan.location.toLowerCase();
      const matches = candidates
        .map((c) => {
          let score = 0;
          const reasons = [];
          const sportsList = String(c.sports || "")
            .toLowerCase()
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          if (sportsList.some((s) => s.includes(activityLc) || activityLc.includes(s))) {
            score += 40;
            reasons.push("Plays " + plan.activity);
          } else if (plan.category === "sports" && sportsList.length) {
            score += 15;
            reasons.push("Active sports player");
          }
          const areaText = [c.locality, c.city].filter(Boolean).join(", ");
          if (
            areaText &&
            (areaText.toLowerCase().includes(locLc) ||
              locLc.includes((c.locality || "").toLowerCase()))
          ) {
            score += 30;
            reasons.push("Nearby (" + areaText + ")");
          } else if (areaText) {
            score += 10;
            reasons.push("In " + areaText);
          }
          if (plan.budget_amount) {
            score += 15;
            reasons.push("Budget compatible");
          }
          if (plan.duration_hours <= 3) {
            score += 10;
            reasons.push("Fits schedule");
          }
          return {
            account: c.account,
            user_id: "SZ-" + c.account.slice(0, 8).toUpperCase(),
            name: c.name,
            area: areaText || "Bengaluru",
            score,
            reasons: reasons.length ? reasons : ["Open to invites"],
          };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);
      return [200, { matches }];
    }

    // 4. Venue recommendations & cost split for booking integration
    if (input.venues && isUuid(input.venues)) {
      const [plan] = await q(
        `SELECT * FROM slotzo_private.smart_plans WHERE id=$1`,
        [input.venues],
      );
      if (!plan) return [404, { error: "Plan not found." }];
      const totalBudget =
        plan.budget_basis === "per_person"
          ? plan.budget_amount * plan.group_size
          : plan.budget_amount;
      const rows = await q(
        `SELECT id, name, sport, area, address, hours, price, phone
         FROM slotzo_private.venues
         WHERE published=true
         ORDER BY
           CASE WHEN lower(sport)=lower($1) THEN 0 ELSE 1 END,
           CASE WHEN lower(area) LIKE $2 THEN 0 ELSE 1 END,
           price ASC
         LIMIT 12`,
        [plan.activity, "%" + plan.location.toLowerCase() + "%"],
      );
      const venues = rows.map((v) => {
        const groupPrice = v.price * plan.duration_hours;
        const perPerson = Math.ceil(groupPrice / Math.max(1, plan.group_size));
        return {
          ...v,
          group_price: groupPrice,
          per_person: perPerson,
          within_budget: groupPrice <= totalBudget,
        };
      });
      return [200, { venues, total_budget: totalBudget }];
    }

    // 5. Default payload: My Plans, Community, Notifications, Privacy
    const [createdRows, invitedRows, joinedRows, completedRows, communityRows, notifications, privacyRows] =
      await Promise.all([
        q(
          `SELECT id, share_code, creator, category, activity, title, budget_amount, budget_basis,
             group_size, plan_date::text AS plan_date, start_hour, duration_hours, location,
             max_distance_km, preferences, community_published, status, linked_venue, booking_reference
           FROM slotzo_private.smart_plans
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
          `SELECT DISTINCT s.id, s.share_code, s.creator, s.category, s.activity, s.title, s.budget_amount, s.budget_basis,
             s.group_size, s.plan_date::text AS plan_date, s.start_hour, s.duration_hours, s.location,
             s.max_distance_km, s.preferences, s.community_published, s.status, s.linked_venue, s.booking_reference
           FROM slotzo_private.smart_plans s
           LEFT JOIN slotzo_private.plan_participants p ON p.plan_id=s.id
           WHERE (s.creator=$1 OR p.account=$1) AND s.status IN ('completed','cancelled')
           ORDER BY s.plan_date DESC LIMIT 25`,
          [me],
        ),
        q(
          `SELECT id, share_code, creator, category, activity, title, budget_amount, budget_basis,
             group_size, plan_date::text AS plan_date, start_hour, duration_hours, location,
             max_distance_km, preferences, community_published, status, linked_venue, booking_reference
           FROM slotzo_private.smart_plans
           WHERE community_published=true AND status='open'
           ORDER BY plan_date ASC, created_at DESC LIMIT 30`,
        ),
        q(
          `SELECT id, plan_id, kind, message, read, created_at::text AS created_at
           FROM slotzo_private.plan_notifications
           WHERE account=$1 ORDER BY created_at DESC LIMIT 30`,
          [me],
        ),
        q(
          `SELECT allow_invites, show_in_matching, invite_scope
           FROM slotzo_private.player_privacy WHERE account=$1`,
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
        myId: "SZ-" + me.slice(0, 8).toUpperCase(),
        created,
        invited,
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
    const title =
      String(input.title || "").trim().slice(0, 80) ||
      activity + " in " + (input.location || "Bengaluru");
    const budgetAmount = Number(input.budget_amount);
    const budgetBasis =
      input.budget_basis === "total" ? "total" : "per_person";
    const groupSize = Number(input.group_size);
    const planDate = input.plan_date;
    const startHour = Number(input.start_hour);
    const durationHours = Number(input.duration_hours || 2);
    const location =
      String(input.location || "Bengaluru").trim().slice(0, 80) || "Bengaluru";
    const maxDist = input.max_distance_km
      ? Math.min(500, Math.max(1, Number(input.max_distance_km)))
      : null;
    const communityPublished = Boolean(input.community_published);
    const prefs = {
      setting: String(input.setting || "Any").slice(0, 20),
      skill: String(input.skill || "Any level").slice(0, 24),
      notes: String(input.notes || "").trim().slice(0, 240),
    };
    if (
      !activity ||
      !Number.isInteger(budgetAmount) ||
      budgetAmount < 1 ||
      !Number.isInteger(groupSize) ||
      groupSize < 1 ||
      groupSize > 100 ||
      !isDate(planDate) ||
      !Number.isInteger(startHour) ||
      startHour < 0 ||
      startHour > 23 ||
      !Number.isInteger(durationHours) ||
      durationHours < 1 ||
      durationHours > 24
    ) {
      return [400, { error: "Please check all plan details." }];
    }
    const shareCode = makeShareCode();
    const [row] = await q(
      `INSERT INTO slotzo_private.smart_plans
       (share_code,creator,category,activity,title,budget_amount,budget_basis,group_size,plan_date,start_hour,duration_hours,location,max_distance_km,preferences,community_published)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15)
       RETURNING id, share_code`,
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
    return [200, row];
  }

  if (action === "update" && isUuid(input.id)) {
    const [plan] = await q(
      "SELECT * FROM slotzo_private.smart_plans WHERE id=$1 AND creator=$2",
      [input.id, me],
    );
    if (!plan) return [404, { error: "Plan not found." }];
    const title = String(input.title || plan.title).trim().slice(0, 80);
    const planDate = isDate(input.plan_date) ? input.plan_date : plan.plan_date;
    const startHour = Number.isInteger(Number(input.start_hour))
      ? Number(input.start_hour)
      : plan.start_hour;
    const communityPublished =
      input.community_published !== undefined
        ? Boolean(input.community_published)
        : plan.community_published;
    await q(
      `UPDATE slotzo_private.smart_plans
       SET title=$1, plan_date=$2, start_hour=$3, community_published=$4, updated_at=now()
       WHERE id=$5 AND creator=$6`,
      [title, planDate, startHour, communityPublished, plan.id, me],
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
      "SELECT creator, title FROM slotzo_private.smart_plans WHERE id=$1",
      [input.planId],
    );
    if (!plan) return [404, { error: "Plan not found." }];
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
      "SELECT id, creator, title FROM slotzo_private.smart_plans WHERE id=$1 AND community_published=true AND status='open'",
      [input.planId],
    );
    if (!plan) return [404, { error: "Plan not available." }];
    if (plan.creator === me)
      return [400, { error: "You created this plan." }];
    await q(
      `INSERT INTO slotzo_private.plan_participants(plan_id,account,role,status)
       VALUES($1,$2,'requester','pending')
       ON CONFLICT(plan_id,account) DO NOTHING`,
      [plan.id, me],
    );
    await notify(
      q,
      plan.creator,
      plan.id,
      "join_request",
      `New join request for "${plan.title}"`,
    );
    return [200, { requested: true }];
  }

  if (
    action === "manageRequest" &&
    isUuid(input.planId) &&
    isUuid(input.target)
  ) {
    const [plan] = await q(
      "SELECT title FROM slotzo_private.smart_plans WHERE id=$1 AND creator=$2",
      [input.planId, me],
    );
    if (!plan) return [404, { error: "Plan not found." }];
    const nextStatus =
      input.decision === "accepted" ? "accepted" : "rejected";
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

  if (action === "linkBooking" && isUuid(input.planId) && isUuid(input.venue)) {
    const [plan] = await q(
      "SELECT id, title FROM slotzo_private.smart_plans WHERE id=$1 AND creator=$2",
      [input.planId, me],
    );
    if (!plan) return [404, { error: "Plan not found." }];
    const bookingRef = isUuid(input.bookingRef) ? input.bookingRef : null;
    await q(
      `UPDATE slotzo_private.smart_plans
       SET linked_venue=$1, booking_reference=$2,
           status=CASE WHEN $2 IS NOT NULL THEN 'booked' ELSE status END,
           updated_at=now()
       WHERE id=$3 AND creator=$4`,
      [input.venue, bookingRef, plan.id, me],
    );
    if (bookingRef) {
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

  if (action === "readNotifications") {
    await q(
      "UPDATE slotzo_private.plan_notifications SET read=true WHERE account=$1",
      [me],
    );
    return [200, { read: true }];
  }

  return [400, { error: "Unknown plan action." }];
}
