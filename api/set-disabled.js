// Runs on Vercel, not in the browser: only the Admin SDK can disable another user's login.
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

// Must match ADMIN_UID in js/admin.js
const ADMIN_UID = "LeYDlvnFctNyCvNcIk1natyBMh93";

function adminAuth() {
  if (!getApps().length) {
    initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  }
  return getAuth();
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  try {
    const auth = adminAuth();

    // Only the signed-in admin may call this
    const token = (req.headers.authorization || "").replace(/^Bearer /, "");
    const caller = await auth.verifyIdToken(token, true).catch(() => null);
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
    return res.status(500).json({ error: "Couldn’t update the login" });
  }
}