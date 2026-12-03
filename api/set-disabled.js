// Runs on Vercel, not in the browser: only the Admin SDK can disable another user's login.
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

// Must match ADMIN_UID in js/admin.js
const ADMIN_UID = "LeYDlvnFctNyCvNcIk1natyBMh93";

class SetupError extends Error {}

function adminAuth() {
  if (!getApps().length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) throw new SetupError("Server setup missing: add FIREBASE_SERVICE_ACCOUNT in Vercel and redeploy");
    let account;
    try {
      // Accepts the raw JSON, or the JSON encoded as base64
      account = JSON.parse(raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
    } catch {
      throw new SetupError("FIREBASE_SERVICE_ACCOUNT is not valid JSON");
    }
    // Env vars often turn the key's line breaks into the two characters \n
    if (account.private_key) account.private_key = account.private_key.replace(/\\n/g, "\n");
    initializeApp({ credential: cert(account) });
  }
  return getAuth();
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const auth = adminAuth();

    // Only the signed-in admin may call this
    const token = (req.headers.authorization || "").replace(/^Bearer /, "");
    const caller = await auth.verifyIdToken(token).catch(() => null);
    if (!caller || caller.uid !== ADMIN_UID) return res.status(403).json({ error: "Not allowed" });

    const { uid, disabled } = req.body || {};
    if (typeof uid !== "string" || !uid || uid === ADMIN_UID || typeof disabled !== "boolean") {
      return res.status(400).json({ error: "Invalid request" });
    }

    await auth.updateUser(uid, { disabled });
    // Ends the customer's existing sessions too
    if (disabled) await auth.revokeRefreshTokens(uid);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error(err);
    if (err instanceof SetupError) return res.status(500).json({ error: err.message });
    if (err.code === "auth/user-not-found") return res.status(404).json({ error: "That customer has no login in Firebase Authentication" });
    return res.status(500).json({ error: "Couldn’t update the login" });
  }
}