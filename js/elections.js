
import { supabase } from "./supabase.js";

const electionsMessage = document.getElementById("elections-message");
const electionsList = document.getElementById("elections-list");
const electionsSearch = document.getElementById("elections-search");
const electionsCount = document.getElementById("elections-count");

let publicElections = [];

function formatDate(dateValue) {
    if (!dateValue) return "Not specified";

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return "Not specified";
    }

    return date.toLocaleString("en-NG", {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

function formatStatus(status) {
    if (!status) return "Public election";

    return status
        .replaceAll("_", " ")
        .replace(/\b\w/g, character => character.toUpperCase());
}

function createDateBlock(label, value) {
    const wrapper = document.createElement("div");

    const dateLabel = document.createElement("span");
    dateLabel.className = "election-date-label";
    dateLabel.textContent = label;

    const dateValue = document.createElement("span");
    dateValue.className = "election-date-value";
    dateValue.textContent = formatDate(value);

    wrapper.append(dateLabel, dateValue);

    return wrapper;
}

function renderElection(election) {
    const card = document.createElement("article");
    card.className = "election-card";

    // Card header
    const cardTop = document.createElement("div");
    cardTop.className = "election-card-top";

    const mark = document.createElement("div");
    mark.className = "election-card-mark";
    mark.textContent = "▤";
    mark.setAttribute("aria-hidden", "true");

    const status = document.createElement("span");
    status.className = "election-status";

    if (election.status) {
        const safeStatus = [
            "draft",
            "scheduled",
            "registration_open",
            "ready_to_start",
            "voting_open",
            "paused",
            "collating",
            "published",
            "cancelled"
        ];

        const statusClass = safeStatus.includes(election.status)
            ? election.status
            : "";

        if (statusClass) {
            status.classList.add(`status-${statusClass}`);
        }
    }

    status.textContent = formatStatus(election.status);

    cardTop.append(mark, status);

    // Election title
    const title = document.createElement("h2");
    title.textContent = election.title || "Untitled election";

    // Organisation
    const organisation = document.createElement("p");
    organisation.className = "election-organisation";
    organisation.textContent =
        election.organisation_name || "Organisation not specified";

    // Description
    const description = document.createElement("p");
    description.className = "election-description";
    description.textContent =
        election.description || "No description provided.";

    // Dates
    const dates = document.createElement("div");
    dates.className = "election-dates";

    dates.append(
        createDateBlock(
            "Registration closes",
            election.registration_closes_at
        ),
        createDateBlock(
            "Voting starts",
            election.voting_starts_at
        )
    );

    const countdownBlock = document.createElement("div");
    const countdownLabel = document.createElement("span");
    countdownLabel.className = "election-date-label";
    countdownLabel.textContent = "Voting countdown";
    const countdownValue = document.createElement("strong");
    countdownValue.className = "election-date-value";
    countdownValue.textContent = election.voting_starts_at
        ? "Calculating..."
        : "Start time not set";
    countdownBlock.append(countdownLabel, countdownValue);
    dates.appendChild(countdownBlock);

    if (election.voting_starts_at) {
        const targetTime = new Date(election.voting_starts_at).getTime();
        const updateCountdown = () => {
            if (election.status === "voting_open") {
                countdownValue.textContent = "Voting is live";
                return;
            }
            if (election.status === "paused") {
                countdownValue.textContent = "Voting is paused";
                return;
            }
            if (["collating", "published", "cancelled"].includes(election.status)) {
                countdownValue.textContent = formatStatus(election.status);
                return;
            }
            const remaining = targetTime - Date.now();
            if (remaining <= 0) {
                countdownValue.textContent = election.status === "ready_to_start"
                    ? "Scheduled start reached. Awaiting platform owner."
                    : "Scheduled start time reached.";
                return;
            }
            const totalSeconds = Math.floor(remaining / 1000);
            const days = Math.floor(totalSeconds / 86400);
            const hours = Math.floor((totalSeconds % 86400) / 3600);
            const minutes = Math.floor((totalSeconds % 3600) / 60);
            const seconds = totalSeconds % 60;
            countdownValue.textContent =
                (days ? days + "d " : "") +
                String(hours).padStart(2, "0") + ":" +
                String(minutes).padStart(2, "0") + ":" +
                String(seconds).padStart(2, "0");
        };
        updateCountdown();
        const countdownTimer = window.setInterval(() => {
            if (!countdownValue.isConnected) {
                window.clearInterval(countdownTimer);
                return;
            }
            updateCountdown();
        }, 1000);
    }

    // Actions
    const actions = document.createElement("div");
    actions.className = "election-card-actions";

    const hint = document.createElement("span");
    hint.className = "election-card-hint";
    hint.textContent = "Participation starts here.";

    if (election.status === "registration_open") {
        const registerLink = document.createElement("a");
        registerLink.href =
            `register.html?election=${encodeURIComponent(election.id)}`;
        registerLink.className = "button";
        registerLink.textContent = "Register";

        const arrow = document.createElement("span");
        arrow.textContent = "→";
        registerLink.appendChild(arrow);
        actions.append(hint, registerLink);
    } else {
        const stateHint = document.createElement("span");
        stateHint.className = "election-card-hint";
        stateHint.textContent = election.status === "ready_to_start"
            ? "Registration closed. Awaiting platform owner to start voting."
            : election.status === "voting_open"
                ? "Voting is in progress."
                : election.status === "paused"
                    ? "Voting is temporarily paused."
                    : election.status === "published"
                        ? "Election results have been published."
                        : election.status === "collating"
                            ? "Votes are being collated."
                            : "Registration is not currently open.";
        actions.append(stateHint);
    }

    card.append(
        cardTop,
        title,
        organisation,
        description,
        dates,
        actions
    );

    return card;
}

function showMessage(message, type = "info") {
    electionsMessage.replaceChildren();
    electionsMessage.className = `elections-message ${type}`;

    const text = document.createElement("strong");
    text.textContent = message;

    electionsMessage.appendChild(text);
}

function updateCount(count) {
    if (!electionsCount) return;

    electionsCount.textContent =
        `${count} ${count === 1 ? "election" : "elections"} found`;
}

function renderElections(elections) {
    electionsList.replaceChildren();

    updateCount(elections.length);

    if (elections.length === 0) {
        showMessage(
            publicElections.length === 0
                ? "No public elections available"
                : "No matching elections found",
            "empty"
        );

        const description = document.createElement("p");
        description.textContent =
            publicElections.length === 0
                ? "There are no public elections available right now. Please check back later."
                : "Try another search term to find the election you're looking for.";

        electionsMessage.appendChild(description);
        return;
    }

    electionsMessage.textContent = "";

    elections.forEach(election => {
        electionsList.appendChild(renderElection(election));
    });
}

function filterElections() {
    const searchTerm = electionsSearch.value
        .trim()
        .toLowerCase();

    const filtered = publicElections.filter(election => {
        const searchableText = [
            election.title,
            election.organisation_name,
            election.description
        ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();

        return searchableText.includes(searchTerm);
    });

    renderElections(filtered);
}

async function loadPublicElections() {
    showMessage("Loading public elections...");
    electionsList.replaceChildren();

    if (electionsCount) {
        electionsCount.textContent = "Loading...";
    }

    try {
        const { data, error } = await supabase.rpc(
            "get_public_elections"
        );

        if (error) throw error;

        publicElections = data || [];

        renderElections(publicElections);

    } catch (error) {
        console.error("Public elections error:", error);

        publicElections = [];
        updateCount(0);

        showMessage(
            "We couldn't load elections right now.",
            "error"
        );

        const description = document.createElement("p");
        description.textContent =
            "Please check your connection and try again.";

        const retryButton = document.createElement("button");
        retryButton.type = "button";
        retryButton.className = "elections-retry";
        retryButton.textContent = "Try again";
        retryButton.addEventListener("click", loadPublicElections);

        electionsMessage.append(description, retryButton);
    }
}

if (electionsSearch) {
    electionsSearch.addEventListener("input", filterElections);
}

loadPublicElections();
