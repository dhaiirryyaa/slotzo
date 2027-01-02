import { installed } from "./schema.js";

export const REFERRAL_BONUS_INR = 100;

export async function initWallet(q) {
  if (
    await installed(q, [
      "wallets",
      "wallet_ledger",
      "referrals",
    ])
  )
    return;

  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.wallets(
    account uuid PRIMARY KEY,
    balance integer NOT NULL DEFAULT 0 CHECK(balance >= 0),
    referral_code text UNIQUE NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  await q("ALTER TABLE slotzo_private.wallets ENABLE ROW LEVEL SECURITY");

  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.wallet_ledger(
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account uuid NOT NULL,
    amount integer NOT NULL,
    kind text NOT NULL CHECK(kind IN ('refund_credit','referral_bonus','promo_credit','booking_debit','adjustment')),
    note text NOT NULL DEFAULT '',
    reference text,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await q("ALTER TABLE slotzo_private.wallet_ledger ENABLE ROW LEVEL SECURITY");
  await q(
    "CREATE INDEX IF NOT EXISTS wallet_ledger_account ON slotzo_private.wallet_ledger(account,created_at DESC)",
  );

  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.referrals(
    referred uuid PRIMARY KEY,
    referrer uuid NOT NULL,
    code text NOT NULL,
    credited boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await q("ALTER TABLE slotzo_private.referrals ENABLE ROW LEVEL SECURITY");
}

export function referralCodeFor(account) {
  return "SLOTZO-" + String(account).replaceAll("-", "").slice(0, 6).toUpperCase();
}

export function refundSlab(dayStr, hour, amount) {
  const startMs = Date.parse(
    dayStr + "T" + String(hour).padStart(2, "0") + ":00:00+05:30",
  );
  const hoursLeft = (startMs - Date.now()) / 3600000;
  let percent = 0;
  let label = "Less than 6 hours before play · Non-refundable";
  if (hoursLeft >= 24) {
    percent = 100;
    label = "24+ hours before play · 100% wallet credit";
  } else if (hoursLeft >= 6) {
    percent = 50;
    label = "6–24 hours before play · 50% wallet credit";
  }
  return {
    hoursLeft: Math.max(0, Math.round(hoursLeft * 10) / 10),
    percent,
    credit: Math.round((Number(amount || 0) * percent) / 100),
    label,
  };
}

export async function ensureWallet(q, account) {
  const [existing]=await q("SELECT account,balance,referral_code FROM slotzo_private.wallets WHERE account=$1",[account]);
  if(existing)return existing;
  const code = referralCodeFor(account);
  await q(
    `INSERT INTO slotzo_private.wallets(account, balance, referral_code)
     VALUES($1, 0, $2) ON CONFLICT(account) DO NOTHING`,
    [account, code],
  );
  const [w] = await q(
    "SELECT account, balance, referral_code FROM slotzo_private.wallets WHERE account=$1",
    [account],
  );
  return w;
}

export async function wallet(q, user, method, input = {}) {
  const me = user.account;


  if (method === "GET") {
    if (input.previewRefund && input.day && input.hour !== undefined && input.amount) {
      return [200, refundSlab(String(input.day), Number(input.hour), Number(input.amount))];
    }
    const [w]=await q("SELECT balance,referral_code FROM slotzo_private.wallets WHERE account=$1",[me]);
    if(!w)return [409,{error:"Sign in again to activate your wallet."}];
    const [ledger, refs] = await Promise.all([
      q(
        `SELECT id, amount, kind, note, reference, created_at::text AS created_at
         FROM slotzo_private.wallet_ledger
         WHERE account=$1 ORDER BY created_at DESC LIMIT 30`,
        [me],
      ),
      q(
        "SELECT count(*)::int AS count FROM slotzo_private.referrals WHERE referrer=$1",
        [me],
      ),
    ]);
    return [
      200,
      {
        balance: Number(w.balance || 0),
        referral_code: w.referral_code,
        referral_count: refs[0]?.count || 0,
        referral_bonus: REFERRAL_BONUS_INR,
        slabs: [
          { window: "24+ hours before play", percent: 100 },
          { window: "6–24 hours before play", percent: 50 },
          { window: "Under 6 hours", percent: 0 },
        ],
        ledger,
      },
    ];
  }

  const { action } = input;
  if (action === "applyReferral") {
    const w=await ensureWallet(q,me);
    const code = String(input.code || "").trim().toUpperCase();
    if (!/^SLOTZO-[A-Z0-9]{6}$/.test(code)) {
      return [400, { error: "Enter a valid referral code (e.g. SLOTZO-A1B2C3)." }];
    }
    if (code === w.referral_code) {
      return [400, { error: "You cannot use your own referral code." }];
    }
    const [already] = await q(
      "SELECT 1 FROM slotzo_private.referrals WHERE referred=$1",
      [me],
    );
    if (already) {
      return [409, { error: "You have already applied a referral code." }];
    }
    const [referrer] = await q(
      "SELECT account FROM slotzo_private.wallets WHERE referral_code=$1",
      [code],
    );
    if (!referrer) {
      return [404, { error: "Referral code not found." }];
    }
    const added=await q(
      `INSERT INTO slotzo_private.referrals(referred, referrer, code, credited)
       VALUES($1,$2,$3,true) ON CONFLICT(referred) DO NOTHING RETURNING referred`,
      [me, referrer.account, code],
    );
    if(!added.length)return [409,{error:"You have already applied a referral code."}];
    // Credit both referrer and referred player atomically
    await q(
      `UPDATE slotzo_private.wallets SET balance=balance+$2, updated_at=now() WHERE account=$1`,
      [me, REFERRAL_BONUS_INR],
    );
    await q(
      `INSERT INTO slotzo_private.wallet_ledger(account, amount, kind, note, reference)
       VALUES($1,$2,'referral_bonus','Welcome referral credit',$3)`,
      [me, REFERRAL_BONUS_INR, code],
    );
    await q(
      `UPDATE slotzo_private.wallets SET balance=balance+$2, updated_at=now() WHERE account=$1`,
      [referrer.account, REFERRAL_BONUS_INR],
    );
    await q(
      `INSERT INTO slotzo_private.wallet_ledger(account, amount, kind, note, reference)
       VALUES($1,$2,'referral_bonus','Friend joined with your referral',$3)`,
      [referrer.account, REFERRAL_BONUS_INR, code],
    );
    return [200, { credited: true, bonus: REFERRAL_BONUS_INR }];
  }

  return [400, { error: "Unknown wallet action." }];
}
