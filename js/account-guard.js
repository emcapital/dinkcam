// Shared check for accounts the admin has disabled.
// Import it in index.js (after sign-in) and dashboard.js (when auth state loads).
import { auth, db } from "./firebase.js";
import { signOut } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { ref, get } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";

export const DISABLED_MESSAGE = "Your account is disabled. Please contact DinkCam support.";

// true when the admin has disabled this customer
export async function isDisabled(user) {
  try {
    const snap = await get(ref(db, `customers/${user.uid}/disabled`));
    return snap.val() === true;
  } catch (err) {
    // Can't read the flag (offline, rules). The database rules still protect the data.
    console.error(err);
    return false;
  }
}

// Signs the customer out and returns true if their account is disabled
export async function blockIfDisabled(user) {
  if (!(await isDisabled(user))) return false;
  sessionStorage.setItem("accountDisabled", "1");
  await signOut(auth);
  return true;
}

// For the sign-in page: returns true once if the customer was just signed out for being disabled
export function wasJustDisabled() {
  const flag = sessionStorage.getItem("accountDisabled") === "1";
  sessionStorage.removeItem("accountDisabled");
  return flag;
}