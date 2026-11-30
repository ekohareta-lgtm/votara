
import { supabase } from "./supabase.js";

const loginForm = document.getElementById("login-form");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const message = document.getElementById("login-message");
const loginButton = loginForm.querySelector('button[type="submit"]');

const params = new URLSearchParams(window.location.search);
const electionId = params.get("election");

function showMessage(text, type = "error") {
    message.textContent = text;
    message.style.color = type === "success" ? "#218653" : "#c0392b";
}

function setLoading(loading) {
    loginButton.disabled = loading;
    loginButton.querySelector("span").textContent =
        loading ? "Signing in..." : "Sign in";
}

function dashboardUrl() {
    return electionId
        ? `./register.html?election=${encodeURIComponent(electionId)}`
        : "./dashboard.html";
}

// Forgot password
const forgotPasswordLink = document.createElement("a");
forgotPasswordLink.href = "#";
forgotPasswordLink.textContent = "Forgot password?";
forgotPasswordLink.style.display = "block";
forgotPasswordLink.style.marginTop = "12px";
forgotPasswordLink.style.fontSize = "13px";
forgotPasswordLink.style.textAlign = "right";

passwordInput.parentElement.insertAdjacentElement(
    "afterend",
    forgotPasswordLink
);

forgotPasswordLink.addEventListener("click", async (event) => {
    event.preventDefault();

    const email = emailInput.value.trim().toLowerCase();

    if (!email) {
        showMessage("Enter your email address first.");
        emailInput.focus();
        return;
    }

    forgotPasswordLink.style.pointerEvents = "none";
    forgotPasswordLink.textContent = "Sending recovery email...";

    try {
        const redirectTo = new URL(
            "./voter-reset-password.html",
            window.location.href
        ).href;

        const { error } = await supabase.auth.resetPasswordForEmail(
            email,
            { redirectTo }
        );

        if (error) throw error;

        showMessage(
            "If an account exists for that email, a recovery link will be sent.",
            "success"
        );
    } catch (error) {
        console.error(error);
        showMessage(error.message || "Could not send recovery email.");
    } finally {
        forgotPasswordLink.style.pointerEvents = "auto";
        forgotPasswordLink.textContent = "Forgot password?";
    }
});


function offerResendConfirmation(email) {
    let button = document.getElementById('resend-login-confirmation');
    if (button) button.remove();
    button = document.createElement('button');
    button.type = 'button';
    button.id = 'resend-login-confirmation';
    button.textContent = 'Resend verification email';
    button.style.display = 'block';
    button.style.marginTop = '12px';
    button.addEventListener('click', async () => {
        button.disabled = true;
        button.textContent = 'Requesting email...';
        try {
            const confirmationUrl = new URL('https://votarang.netlify.app/register.html');
            if (electionId) {
                confirmationUrl.searchParams.set('election', electionId);
            }
            const { error } = await supabase.auth.resend({
                type: 'signup',
                email,
                options: { emailRedirectTo: confirmationUrl.href }
            });
            if (error) throw error;
            showMessage('If this account is awaiting verification, a new email has been requested. Check your inbox and spam folder.', 'success');
        } catch (error) {
            showMessage(error.message || 'Unable to resend verification email.');
        } finally {
            button.disabled = false;
            button.textContent = 'Resend verification email';
        }
    });
    loginForm.insertAdjacentElement('afterend', button);
}

// Organisation selection
function showOrganisationSelection(organisations) {
    loginForm.style.display = "none";
    forgotPasswordLink.style.display = "none";

    const heading = document.querySelector(".login-heading");

    if (heading) {
        heading.querySelector("h2").textContent =
            "Choose your organisation";

        heading.querySelector("p").textContent =
            "Select the organisation you want to manage.";
    }

    const selection = document.createElement("div");
    selection.id = "organisation-selection";
    selection.style.marginTop = "24px";

    const title = document.createElement("p");
    title.textContent = "Your organisations";
    title.style.fontWeight = "600";
    selection.appendChild(title);

    organisations.forEach((organisation) => {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent =
            organisation.organisation_name ||
            organisation.name ||
            "Organisation";

        button.style.display = "block";
        button.style.width = "100%";
        button.style.padding = "15px";
        button.style.marginBottom = "12px";
        button.style.border = "1px solid #ddd";
        button.style.borderRadius = "8px";
        button.style.background = "#fff";
        button.style.cursor = "pointer";
        button.style.textAlign = "left";

        button.addEventListener("click", () => {
            window.location.replace(
                `./admin.html?organisation=${encodeURIComponent(
                    organisation.organisation_id
                )}`
            );
        });

        selection.appendChild(button);
    });

    const logoutButton = document.createElement("button");
    logoutButton.type = "button";
    logoutButton.textContent = "Sign out";
    logoutButton.style.marginTop = "12px";

    logoutButton.addEventListener("click", async () => {
        await supabase.auth.signOut();
        window.location.reload();
    });

    selection.appendChild(logoutButton);
    document.querySelector(".login-content").appendChild(selection);
}

// Route authenticated account
async function routeAuthenticatedUser(user) {
    if (!user.email_confirmed_at) {
        await supabase.auth.signOut();
        throw new Error("Please verify your email before logging in.");
    }

    // Check administrator and platform-owner permissions.
    const { data: access, error: accessError } =
        await supabase.rpc("get_admin_access");

    if (accessError) throw accessError;

    const records = Array.isArray(access) ? access : [];

    const owner = records.find(
        item => item.access_role === "platform_owner"
    );

    if (owner) {
        window.location.replace("./owner.html");
        return;
    }

    const organisations = records.filter(
        item => item.access_role === "tenant_admin"
    );

    if (organisations.length === 1) {
        window.location.replace(
            `./admin.html?organisation=${encodeURIComponent(
                organisations[0].organisation_id
            )}`
        );
        return;
    }

    if (organisations.length > 1) {
        showOrganisationSelection(organisations);
        return;
    }

    // Check voter access.
    const { data: studentData, error: studentError } =
        await supabase.rpc("get_student_dashboard");

    if (studentError) throw studentError;

    const hasStudentAccess = Array.isArray(studentData)
        ? studentData.length > 0
        : studentData !== null &&
          typeof studentData === "object" &&
          Object.keys(studentData).length > 0;

    if (hasStudentAccess) {
        window.location.replace(dashboardUrl());
        return;
    }

    await supabase.auth.signOut();

    throw new Error(
        "Your account does not have voter or administrator access."
    );
}

// Login
loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = emailInput.value.trim().toLowerCase();
    const password = passwordInput.value;

    if (!email || !password) {
        showMessage("Enter your email address and password.");
        return;
    }

    setLoading(true);
    showMessage("");

    try {
        const { data, error } =
            await supabase.auth.signInWithPassword({
                email,
                password
            });

        if (error) {
            if (error.code === "email_not_confirmed" || /email not confirmed/i.test(error.message || "")) {
                offerResendConfirmation(email);
                throw new Error("Your email is not verified yet. Use the button below to request another confirmation email.");
            }
            throw error;
        }

        await routeAuthenticatedUser(data.user);
    } catch (error) {
        console.error("Login error:", error);
        showMessage(error.message || "Unable to sign in.");
        setLoading(false);
    }
});
