import { randomBytes } from "node:crypto";
import { digest } from "./session.js";
import { installed } from "./schema.js";

export async function initResets(q) {
  if (await installed(q, ["password_resets"])) return;
  await q(`CREATE TABLE IF NOT EXISTS slotzo_private.password_resets(
    token_hash text PRIMARY KEY,
    account uuid NOT NULL,
    email text NOT NULL,
    expires timestamptz NOT NULL,
    used boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await q("ALTER TABLE slotzo_private.password_resets ENABLE ROW LEVEL SECURITY");
}

export async function requestPasswordReset(q, usernameInput) {
  const username = String(usernameInput || "").trim().toLowerCase();
  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    return [400, { error: "Enter a valid username (3–24 letters, numbers, or _)." }];
  }
  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) {
    return [
      503,
      {
        error:
          "Email password reset is not configured yet (add RESEND_API_KEY in Vercel). Google Sign-In users can sign in directly with Google.",
      },
    ];
  }
  // Always return a generic success message to prevent username enumeration
  const genericOk = [
    200,
    {
      sent: true,
      message:
        "If an account with a saved contact email matches that username, a reset link has been sent.",
    },
  ];
  const [row] = await q(
    `SELECT d.account, coalesce(nullif(d.email,''), d.google_email) AS email
     FROM slotzo_private.player_details d
     JOIN slotzo_private.sessions s ON s.account=d.account
     WHERE lower(s.username)=$1
     ORDER BY s.expires DESC LIMIT 1`,
    [username],
  );
  if (!row?.email) return genericOk;
  const rawToken = randomBytes(24).toString("hex");
  await q(
    `INSERT INTO slotzo_private.password_resets(token_hash, account, email, expires)
     VALUES($1,$2,$3,now()+interval '30 minutes')`,
    [digest(rawToken), row.account, row.email],
  );
  const resetUrl = "https://slotzo.in/?reset=" + rawToken;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + resendKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || "SlotZo <no-reply@slotzo.in>",
      to: [row.email],
      subject: "Reset your SlotZo password",
      html: `<p>Tap below to reset your SlotZo password (expires in 30 minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
    }),
  }).catch(() => {});
  return genericOk;
}

export async function confirmPasswordReset(q, rawToken, newPassword) {
  if (
    typeof rawToken !== "string" ||
    !/^[a-f0-9]{48}$/.test(rawToken) ||
    typeof newPassword !== "string" ||
    newPassword.length < 8 ||
    newPassword.length > 100
  ) {
    return [400, { error: "Invalid link or password (use 8+ characters)." }];
  }
  const [row] = await q(
    `SELECT account FROM slotzo_private.password_resets
     WHERE token_hash=$1 AND NOT used AND expires>now()`,
    [digest(rawToken)],
  );
  if (!row) return [400, { error: "Reset link expired or already used." }];
  const res = await fetch(
    process.env.SUPABASE_URL + "/auth/v1/admin/users/" + row.account,
    {
      method: "PUT",
      headers: {
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: "Bearer " + process.env.SUPABASE_SERVICE_ROLE_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password: newPassword }),
    },
  );
  if (!res.ok) return [503, { error: "Could not update password. Try again." }];
  await q(
    "UPDATE slotzo_private.password_resets SET used=true WHERE token_hash=$1",
    [digest(rawToken)],
  );
  await q("DELETE FROM slotzo_private.sessions WHERE account=$1", [row.account]);
  return [200, { reset: true }];
}
