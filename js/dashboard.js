
import { auth } from "./firebase.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

// ========================================
// FIREBASE AUTHENTICATION PROTECTION
// ========================================

onAuthStateChanged(auth, (user) => {
    if (!user) {
        window.location.replace("./auth/login.html");
    }
});

// ========================================
// RECORDING BUTTON
// ========================================

const recordButton = document.getElementById("record-btn");
const recordIcon = document.getElementById("record-icon");
const recordHint = document.getElementById("record-hint");

let isRecording = false;

recordButton.addEventListener("click", () => {

    isRecording = !isRecording;

    if (isRecording) {

        // Activate recording appearance
        recordButton.classList.add("recording");

        recordButton.setAttribute(
            "aria-label",
            "Stop recording"
        );

        recordButton.setAttribute(
            "aria-pressed",
            "true"
        );

        // Change circle into stop icon
        recordIcon.innerHTML = `
            <rect
                x="6"
                y="6"
                width="12"
                height="12"
                rx="2"
            ></rect>
        `;

        // Hide arrow while recording
        recordHint.classList.add("hidden");

    } else {

        // Restore normal appearance
        recordButton.classList.remove("recording");

        recordButton.setAttribute(
            "aria-label",
            "Start recording"
        );

        recordButton.setAttribute(
            "aria-pressed",
            "false"
        );

        // Restore circle icon
        recordIcon.innerHTML = `
            <circle
                cx="12"
                cy="12"
                r="7"
            ></circle>
        `;

        // Show arrow again
        recordHint.classList.remove("hidden");

    }

});
