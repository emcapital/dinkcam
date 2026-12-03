import { auth } from "./firebase.js";
import { blockIfDisabled } from "./account-guard.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

const LOGIN_URL = "index.html";
const btn = document.getElementById("logoutBtn");
let loggingOut = false;

// Only signed-in people can see this page
onAuthStateChanged(auth, async (user) => {
  if (user) {
    // Disabled customers are signed out and sent back to the login page
    if (await blockIfDisabled(user)) return window.location.replace(LOGIN_URL);
    document.body.classList.remove("checking");
  } else if (!loggingOut) {
    window.location.replace(LOGIN_URL);
  }
});

btn.addEventListener("click", async () => {
  loggingOut = true;
  btn.disabled = true;
  document.getElementById("logoutSpinner").classList.remove("hidden");
  document.getElementById("logoutIcon").classList.add("hidden");
  document.getElementById("logoutLabel").textContent = "Logging out…";
  try {
    await signOut(auth);
    window.location.replace(LOGIN_URL);
  } catch (err) {
    console.error(err);
    loggingOut = false;
    btn.disabled = false;
    document.getElementById("logoutSpinner").classList.add("hidden");
    document.getElementById("logoutIcon").classList.remove("hidden");
    document.getElementById("logoutLabel").textContent = "Try again";
  }
});