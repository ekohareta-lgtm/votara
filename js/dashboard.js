
import { supabase } from "./supabase.js";

const welcomeHeading = document.getElementById("welcome-heading");
const studentDetails = document.getElementById("student-details");
const dashboardMessage = document.getElementById("dashboard-message");
const electionsList = document.getElementById("elections-list");
const electionCount = document.getElementById("election-count");
const logoutButton = document.getElementById("logout-button");

const ballotModal = document.getElementById("ballot-modal");
const ballotTitle = document.getElementById("ballot-election-title");
const ballotMessage = document.getElementById("ballot-message");
const ballotPositions = document.getElementById("ballot-positions");
const ballotReview = document.getElementById("ballot-review");
const ballotReviewList = document.getElementById("ballot-review-list");
const ballotSuccess = document.getElementById("ballot-success");

const reviewButton = document.getElementById("review-ballot-button");
const editButton = document.getElementById("edit-ballot-button");
const submitButton = document.getElementById("submit-ballot-button");
const closeButton = document.getElementById("close-ballot-button");
const finishButton = document.getElementById("finish-ballot-button");

let dashboardElections = [];
let currentElection = null;
let ballotGroups = [];
let selections = {};
let countdownInterval = null;
let dashboardRefreshInterval = null;
let dashboardRefreshing = false;
let ballotSubmitting = false;

function formatDate(value) {
    if (!value) return "Not scheduled";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "Not scheduled";

    return date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

function readableStatus(status) {
    const labels = {
        draft: "Draft",
        scheduled: "Scheduled",
        registration_open: "Registration Open",
        registration_closed: "Registration Closed",
        voting_open: "Ballots Open",
        voting_ended: "Voting Ended",
        collating: "Results Being Collated",
        published: "Results Published",
        cancelled: "Cancelled",
        pending: "Pending",
        active: "Active",
        blocked: "Blocked",
        before_registration: "Registration Not Yet Open",
        before_voting: "Voting Starts Soon"
    };

    return labels[status] ||
        (status || "unknown")
            .replaceAll("_", " ")
            .replace(/\b\w/g, letter => letter.toUpperCase());
}

function showMessage(message, type = "info") {
    dashboardMessage.textContent = message;
    dashboardMessage.className = `dashboard-message ${type}`;
}

function showBallotMessage(message, type = "info") {
    ballotMessage.textContent = message;
    ballotMessage.className = `ballot-message ${type}`;
}

function getElectionPhase(election) {
    const now = Date.now();

    const registrationOpens = election.registration_opens_at
        ? new Date(election.registration_opens_at).getTime()
        : null;

    const registrationCloses = election.registration_closes_at
        ? new Date(election.registration_closes_at).getTime()
        : null;

    const votingStarts = election.voting_starts_at
        ? new Date(election.voting_starts_at).getTime()
        : null;

    const votingEnds = election.voting_ends_at
        ? new Date(election.voting_ends_at).getTime()
        : null;

    const status = election.election_status;

    if (status === "cancelled") return "cancelled";
    if (status === "published") return "published";
    if (status === "collating") return "collating";

    // Only the platform owner's explicit live status opens the ballot.
    // Scheduled timestamps never open voting by themselves.
    if (status === "voting_open") return "voting_open";
    if (status === "paused") return "before_voting";
    if (status === "ready_to_start") return "before_voting";
    if (status === "voting_ended") return "voting_ended";

    if (
        status === "registration_open" &&
        registrationCloses &&
        now >= registrationCloses &&
        votingStarts &&
        now < votingStarts
    ) {
        return "before_voting";
    }

    if (
        status === "registration_open" &&
        registrationCloses &&
        now >= registrationCloses
    ) {
        return "registration_closed";
    }

    if (
        registrationOpens &&
        now < registrationOpens &&
        ["draft", "scheduled"].includes(status)
    ) {
        return "before_registration";
    }

    if (
        registrationOpens &&
        registrationCloses &&
        now >= registrationOpens &&
        now < registrationCloses &&
        ["draft", "scheduled"].includes(status)
    ) {
        return "registration_open";
    }

    return status || "unknown";
}


function createCountdown(targetDate, label) {
    const container = document.createElement("div");
    container.className = "election-countdown";
    container.dataset.target = targetDate;
    container.dataset.label = label;

    const icon = document.createElement("span");
    icon.className = "countdown-icon";

    icon.innerHTML = `
        <svg viewBox="0 0 24 24"
             width="28"
             height="28"
             fill="none"
             stroke="currentColor"
             stroke-width="1.7"
             stroke-linecap="round"
             stroke-linejoin="round"
             aria-hidden="true">
            <path d="M5 3h14M5 21h14"/>
            <path d="M6 3v3a6 6 0 0 0 3 5.2L12 13l3-1.8A6 6 0 0 0 18 6V3"/>
            <path d="M18 21v-3a6 6 0 0 0-3-5.2L12 11l-3 1.8A6 6 0 0 0 6 18v3"/>
            <path d="M9 7h6M9 17h6"/>
        </svg>
    `;

    const details = document.createElement("div");
    details.className = "countdown-details";

    const message = document.createElement("span");
    message.className = "countdown-message";

    const timer = document.createElement("strong");
    timer.className = "countdown-timer";

    details.append(message, timer);
    container.append(icon, details);

    function update() {
        const difference = new Date(targetDate).getTime() - Date.now();

        if (!Number.isFinite(difference) || difference <= 0) {
            message.textContent = `Countdown to ${label}`;
            timer.textContent = "00:00:00";
            return;
        }

        const totalSeconds = Math.floor(difference / 1000);
        const days = Math.floor(totalSeconds / 86400);
        const hours = Math.floor((totalSeconds % 86400) / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;

        message.textContent = `Countdown to ${label}`;

        timer.textContent =
            `${days > 0 ? `${days}d ` : ""}` +
            `${String(hours).padStart(2, "0")}:` +
            `${String(minutes).padStart(2, "0")}:` +
            `${String(seconds).padStart(2, "0")}`;
    }

    update();

    return { container, update };
}


function createElectionPhasePanel(election, phase) {
    const panel = document.createElement("div");
    panel.className = `election-phase-panel phase-${phase}`;

    const icon = document.createElement("span");
    icon.className = "phase-panel-icon";

    const content = document.createElement("div");
    content.className = "phase-panel-content";

    const heading = document.createElement("strong");
    const description = document.createElement("p");

    if (phase === "before_registration") {
        icon.textContent = "⌛";
        heading.textContent = "Registration is approaching";
        description.textContent =
            "Get ready. Registration for this election has not opened yet.";
    } else if (phase === "before_voting") {
        icon.textContent = "⌛";
        heading.textContent = "Voting day is approaching";
        description.textContent =
            "Registration has closed. Your ballot will become available when voting begins.";
    } else if (phase === "registration_open") {
        icon.textContent = "✓";
        heading.textContent = "Registration is open";
        description.textContent =
            "You're registered. Keep an eye on the voting start time.";
    } else if (phase === "voting_open" && election.has_voted) {
        icon.textContent = "✓";
        heading.textContent = "Your vote has been received";
        description.textContent =
            "Your participation has been recorded. Thank you for taking part.";
    } else if (phase === "voting_open") {
        icon.textContent = "●";
        heading.textContent = "Ballots Open";
        description.textContent =
            "The ballot is ready. You can cast your vote when you're ready.";
    } else if (phase === "collating") {
        icon.textContent = "◷";
        heading.textContent = "Results are being collated";
        description.textContent =
            "The election team is preparing the official results.";
    } else if (phase === "published") {
        icon.textContent = "✓";
        heading.textContent = "Results have been published";
        description.textContent =
            "The official results are now available through the election organisers.";
    } else if (phase === "voting_ended") {
        icon.textContent = "◷";
        heading.textContent = "Voting has ended";
        description.textContent =
            "Await the official election update.";
    } else if (phase === "cancelled") {
        icon.textContent = "!";
        heading.textContent = "Election cancelled";
        description.textContent =
            "This election is no longer proceeding.";
    } else {
        return null;
    }

    content.append(heading, description);
    panel.append(icon, content);

    return panel;
}

function createElectionCard(election) {
    const card = document.createElement("article");
    card.className = "student-election-card";

    const phase = getElectionPhase(election);

    const top = document.createElement("div");
    top.className = "student-card-top";

    const category = document.createElement("span");
    category.className = "card-category";
    category.textContent = "REGISTERED ELECTION";

    top.appendChild(category);

    const title = document.createElement("h3");
    title.textContent = election.election_title || "Untitled election";

    const description = document.createElement("p");
    description.className = "student-election-description";
    description.textContent =
        election.election_description || "No election description available.";

    const dates = document.createElement("div");
    dates.className = "student-election-dates";

    const dateItems = [
        ["Registration closes", election.registration_closes_at],
        ["Voting starts", election.voting_starts_at],
        ["Voting ends", election.voting_ends_at]
    ];

    dateItems.forEach(([label, value]) => {
        const item = document.createElement("div");
        item.className = "date-item";

        const dateLabel = document.createElement("span");
        dateLabel.textContent = label;

        const dateValue = document.createElement("strong");
        dateValue.textContent = formatDate(value);

        item.append(dateLabel, dateValue);
        dates.appendChild(item);
    });

    card.append(top, title, description, dates);

    
let countdownTarget = null;
let countdownLabel = "";

const now = Date.now();

const registrationOpens = election.registration_opens_at
    ? new Date(election.registration_opens_at).getTime()
    : null;

const votingStarts = election.voting_starts_at
    ? new Date(election.voting_starts_at).getTime()
    : null;

if (
    registrationOpens &&
    registrationOpens > now &&
    ["draft", "scheduled"].includes(election.election_status)
) {
    countdownTarget = election.registration_opens_at;
    countdownLabel = "Registration";
} else if (
    votingStarts &&
    (votingStarts > now || ["ready_to_start", "paused"].includes(election.election_status)) &&
    ["draft", "scheduled", "registration_open", "ready_to_start", "paused"].includes(election.election_status)
) {
    countdownTarget = election.voting_starts_at;
    countdownLabel = "Voting";
}


   if (countdownTarget) {
    const countdown = createCountdown(
        countdownTarget,
        countdownLabel
    );

    card.appendChild(countdown.container);
}

const phasePanel = createElectionPhasePanel(election, phase);

if (phasePanel && (
    phase === "voting_open" ||
    ["collating", "published", "cancelled", "voting_ended"].includes(phase)
)) {
    card.appendChild(phasePanel);
}
    const footer = document.createElement("div");
    footer.className = "student-card-footer";

    const participation = document.createElement("span");
    participation.className = "participation-status";

    if (election.has_voted) {
        participation.textContent = "✓ Vote recorded";
    } else {
        participation.textContent =
            `Registration: ${readableStatus(election.registration_status)}`;
    }

    footer.appendChild(participation);

    if (phase === "voting_open" && !election.has_voted) {
        const voteButton = document.createElement("button");
        voteButton.type = "button";
        voteButton.className = "open-ballot-button";
        voteButton.textContent = "Ballots Open";

        voteButton.addEventListener("click", () => {
            openBallot(election);
        });

        footer.appendChild(voteButton);
    }

    if (phase === "published") {
        const resultsButton = document.createElement("button");
        resultsButton.type = "button";
        resultsButton.className = "open-ballot-button";
        resultsButton.textContent = "View official results";
        resultsButton.addEventListener("click", () => {
            loadVoterPublishedResults(election.election_id, card);
        });
        footer.appendChild(resultsButton);
    }

    card.appendChild(footer);

    return card;
}

function renderElections() {
    electionsList.replaceChildren();

    dashboardElections.forEach(election => {
        electionsList.appendChild(createElectionCard(election));
    });
}

async function loadDashboard() {
    showMessage("Loading your elections...");

    const { data: userData, error: userError } =
        await supabase.auth.getUser();

    if (userError || !userData.user) {
        window.location.replace("./login.html");
        return;
    }

    try {
        const { data, error } = await supabase.rpc(
            "get_student_dashboard"
        );

        if (error) throw error;

        if (!data || data.length === 0) {
            dashboardElections = [];
            electionCount.textContent = "0 elections";
            electionsList.replaceChildren();

            showMessage(
                "You haven't registered for any elections yet."
            );
            return;
        }

        dashboardElections = data;
        applyBallotAvailability();

        const student = data[0];

        welcomeHeading.textContent =
            `Welcome, ${student.full_name}`;

        studentDetails.textContent =
            `${student.matric_number} • ${student.department}`;

        electionCount.textContent =
            `${data.length} ${data.length === 1 ? "election" : "elections"}`;

        renderElections();

        dashboardMessage.textContent = "";
        dashboardMessage.className = "dashboard-message";

        startCountdowns();

        if (!dashboardRefreshInterval) {
            dashboardRefreshInterval = setInterval(() => {
                if (!dashboardRefreshing) {
                    dashboardRefreshing = true;
                    loadDashboard().finally(() => {
                        dashboardRefreshing = false;
                    });
                }
            }, 5000);
        }

    } catch (error) {
        console.error("Dashboard error:", error);

        showMessage(
            error.message || "Unable to load your elections.",
            "error"
        );
    }
}



async function loadVoterPublishedResults(electionId, electionCard) {
    const existing = electionCard.querySelector(".voter-results-panel");
    if (existing) {
        existing.remove();
        return;
    }

    const panel = document.createElement("section");
    panel.className = "voter-results-panel";
    panel.style.marginTop = "18px";
    panel.style.padding = "18px";
    panel.style.border = "1px solid rgba(128,128,128,0.25)";
    panel.style.borderRadius = "14px";
    panel.textContent = "Loading official results...";
    electionCard.appendChild(panel);

    try {
        const { data, error } = await supabase.rpc(
            "get_voter_published_election_results",
            { p_election_id: electionId }
        );
        if (error) throw error;

        const rows = Array.isArray(data) ? data : [];
        panel.replaceChildren();

        if (!rows.length) {
            panel.textContent = "No result rows are available for this election.";
            return;
        }

        // Candidate photos are supplementary to the immutable result snapshot.
        // If photo access fails, the official scores still render normally.
        const candidateIds = [...new Set(rows.map((row) => row.candidate_id).filter(Boolean))];
        const photoByCandidate = new Map();
        if (candidateIds.length) {
            const { data: candidates, error: photoError } = await supabase
                .from("candidates")
                .select("id, photo_path")
                .in("id", candidateIds);

            if (!photoError) {
                (candidates || []).forEach((candidate) => {
                    if (!candidate.photo_path) return;
                    const { data: publicPhoto } = supabase.storage
                        .from("candidate-photos")
                        .getPublicUrl(candidate.photo_path);
                    if (publicPhoto?.publicUrl) {
                        photoByCandidate.set(candidate.id, publicPhoto.publicUrl);
                    }
                });
            } else {
                console.warn("Candidate result photos could not be loaded:", photoError);
            }
        }

        const heading = document.createElement("h3");
        heading.textContent = "Official election results";
        panel.appendChild(heading);

        const groups = new Map();
        rows.forEach((result) => {
            if (!groups.has(result.position_id)) {
                groups.set(result.position_id, {
                    title: result.position_title || "Position",
                    rows: []
                });
            }
            groups.get(result.position_id).rows.push(result);
        });

        const crownMarkup = '<svg class="results-winner-crown" viewBox="0 0 48 38" role="img" aria-label="Winner crown" xmlns="http://www.w3.org/2000/svg"><path d="M5 10l9 8 10-13 10 13 9-8-4 21H9L5 10z" fill="#E6B84F" stroke="#A87519" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 27h28" stroke="#FFF0B5" stroke-width="2" stroke-linecap="round"/><circle cx="5" cy="9" r="3" fill="#F6D77D"/><circle cx="24" cy="4" r="3" fill="#F6D77D"/><circle cx="43" cy="9" r="3" fill="#F6D77D"/></svg>';

        groups.forEach((group) => {
            const section = document.createElement("section");
            section.className = "results-position-section";

            const title = document.createElement("h4");
            title.className = "results-position-title";
            title.textContent = group.title;
            section.appendChild(title);

            const numericFinalScores = group.rows
                .map((result) => result.final_score == null ? null : Number(result.final_score))
                .filter((score) => score !== null && Number.isFinite(score));
            const hasFinalScores = numericFinalScores.length > 0;
            const comparisonScore = (result) => {
                if (hasFinalScores) {
                    return result.final_score == null ? Number.NEGATIVE_INFINITY : Number(result.final_score);
                }
                return Number(result.student_votes || 0);
            };
            const highestScore = Math.max(...group.rows.map(comparisonScore));
            const winners = new Set(
                group.rows
                    .filter((result) => comparisonScore(result) === highestScore)
                    .map((result) => result.candidate_id)
            );

            group.rows
                .slice()
                .sort((a, b) => comparisonScore(b) - comparisonScore(a))
                .forEach((result) => {
                    const isWinner = result.candidate_id && winners.has(result.candidate_id);
                    const card = document.createElement("article");
                    card.className = "results-candidate-card" + (isWinner ? " is-winner" : "");

                    if (isWinner) {
                        const celebration = document.createElement("div");
                        celebration.className = "results-confetti";
                        celebration.setAttribute("aria-hidden", "true");
                        for (let index = 0; index < 14; index += 1) {
                            const piece = document.createElement("span");
                            piece.style.setProperty("--confetti-x", (index * 7.7) + "%");
                            piece.style.setProperty("--confetti-delay", ((index % 7) * -0.23) + "s");
                            piece.style.setProperty("--confetti-rotate", (index * 41) + "deg");
                            celebration.appendChild(piece);
                        }
                        card.appendChild(celebration);
                    }

                    const photoUrl = photoByCandidate.get(result.candidate_id);
                    if (photoUrl) {
                        const photo = document.createElement("img");
                        photo.className = "results-candidate-photo";
                        photo.src = photoUrl;
                        photo.alt = (result.candidate_name || "Candidate") + " photograph";
                        photo.loading = "lazy";
                        card.appendChild(photo);
                    }

                    const details = document.createElement("div");
                    details.className = "results-candidate-details";

                    const nameLine = document.createElement("div");
                    nameLine.className = "results-candidate-name-line";
                    if (isWinner) {
                        const crown = document.createElement("span");
                        crown.innerHTML = crownMarkup;
                        nameLine.appendChild(crown.firstElementChild);
                    }

                    const name = document.createElement("strong");
                    name.className = "results-candidate-name";
                    name.textContent = result.candidate_name || "Candidate";
                    nameLine.appendChild(name);
                    details.appendChild(nameLine);

                    if (isWinner) {
                        const badge = document.createElement("span");
                        badge.className = "results-winner-label";
                        badge.textContent = hasFinalScores ? "Winner" : "Student vote leader";
                        details.appendChild(badge);
                    }

                    const metrics = document.createElement("div");
                    metrics.className = "results-candidate-metrics";
                    const votes = document.createElement("span");
                    votes.textContent = Number(result.student_votes || 0).toLocaleString() + " student votes";
                    metrics.appendChild(votes);

                    if (result.final_score != null) {
                        const score = document.createElement("span");
                        score.textContent = "Final score: " + Number(result.final_score).toLocaleString(undefined, { maximumFractionDigits: 4 });
                        metrics.appendChild(score);
                    } else {
                        const separate = document.createElement("span");
                        separate.textContent = "Scores reported separately";
                        metrics.appendChild(separate);
                    }
                    details.appendChild(metrics);
                    card.appendChild(details);
                    section.appendChild(card);
                });

            panel.appendChild(section);
        });
    } catch (error) {
        console.error("Published voter results loading failed:", error);
        panel.textContent = error.message || "Unable to load published results.";
    }
}

function applyBallotAvailability() {
    if (!currentElection || ballotModal.hidden || ballotSuccess.hidden === false) return;

    const latest = dashboardElections.find(
        item => item.election_id === currentElection.election_id
    );
    const ballotAvailable = latest?.election_status === "voting_open" && !latest.has_voted;

    ballotPositions.querySelectorAll("input, button").forEach(control => {
        control.disabled = !ballotAvailable;
    });
    reviewButton.disabled = !ballotAvailable;
    submitButton.disabled = !ballotAvailable || ballotSubmitting;
    editButton.disabled = !ballotAvailable;

    if (!ballotAvailable) {
        showBallotMessage(
            "The ballot is temporarily unavailable. Please try again shortly.",
            "info"
        );
    } else if (!ballotSubmitting) {
        showBallotMessage("Select one candidate for every position.");
    }
}

function startCountdowns() {
    if (countdownInterval) {
        clearInterval(countdownInterval);
    }

    countdownInterval = setInterval(() => {
        const countdowns = document.querySelectorAll(
            ".election-countdown"
        );

        // Update the visible countdown text without rebuilding the cards.
        countdowns.forEach(countdown => {
            const target = countdown.dataset.target;
            const label = countdown.dataset.label;

            if (!target) return;

            const difference = new Date(target).getTime() - Date.now();

            const message = countdown.querySelector(".countdown-message");
            const timer = countdown.querySelector(".countdown-timer");

            if (difference <= 0) {
                message.textContent = `${label} is starting`;
                timer.textContent = "00:00:00";
                return;
            }

            const totalSeconds = Math.floor(difference / 1000);
            const days = Math.floor(totalSeconds / 86400);
            const hours = Math.floor((totalSeconds % 86400) / 3600);
            const minutes = Math.floor((totalSeconds % 3600) / 60);
            const seconds = totalSeconds % 60;

            message.textContent = `Countdown to ${label}`;

            timer.textContent =
                `${days > 0 ? `${days}d ` : ""}` +
                `${String(hours).padStart(2, "0")}:` +
                `${String(minutes).padStart(2, "0")}:` +
                `${String(seconds).padStart(2, "0")}`;
        });
    }, 1000);
}

function groupBallotOptions(rows) {
    const groups = new Map();

    rows.forEach(row => {
        if (!groups.has(row.position_id)) {
            groups.set(row.position_id, {
                id: row.position_id,
                title: row.position_title,
                description: row.position_description,
                displayOrder: row.position_display_order,
                candidates: []
            });
        }

        groups.get(row.position_id).candidates.push({
            id: row.candidate_id,
            name: row.candidate_name,
            department: row.candidate_department,
            manifesto: row.candidate_manifesto,
            photoPath: row.candidate_photo_path,
            displayOrder: row.candidate_display_order
        });
    });

    return [...groups.values()].sort(
        (a, b) => a.displayOrder - b.displayOrder
    );
}

async function openBallot(election) {
    currentElection = election;
    selections = {};
    ballotGroups = [];

    ballotTitle.textContent = election.election_title || "Election ballot";

    ballotMessage.textContent = "Loading approved candidates...";
    ballotMessage.className = "ballot-message";

    ballotPositions.replaceChildren();
    ballotReview.hidden = true;
    ballotSuccess.hidden = true;
    reviewButton.hidden = false;
    ballotModal.hidden = false;

    try {
        const { data, error } = await supabase.rpc(
            "get_student_ballot_options",
            {
                target_election_id: election.election_id
            }
        );

        if (error) throw error;

        if (!data || data.length === 0) {
            throw new Error(
                "No approved candidates are available for this ballot."
            );
        }

        ballotGroups = groupBallotOptions(data);

        if (ballotGroups.length === 0) {
            throw new Error("No positions are available for this election.");
        }

        renderBallotPositions();

        ballotMessage.textContent =
            "Select one candidate for every position.";

    } catch (error) {
        console.error("Ballot loading error:", error);
        showBallotMessage(
            error.message || "Unable to load this ballot.",
            "error"
        );
        reviewButton.hidden = true;
    }
}

function renderBallotPositions() {
    ballotPositions.replaceChildren();

    ballotGroups.forEach((position, index) => {
        const section = document.createElement("section");
        section.className = "ballot-position";

        const heading = document.createElement("h3");
        heading.textContent = `${index + 1}. ${position.title}`;

        section.appendChild(heading);

        if (position.description) {
            const description = document.createElement("p");
            description.textContent = position.description;
            section.appendChild(description);
        }

        const candidateList = document.createElement("div");
        candidateList.className = "ballot-candidate-list";

        position.candidates.forEach(candidate => {
            const label = document.createElement("label");
            label.className = "ballot-candidate";

            const radio = document.createElement("input");
            radio.type = "radio";
            radio.name = `position-${position.id}`;
            radio.value = candidate.id;
            radio.checked = selections[position.id] === candidate.id;

            radio.addEventListener("change", () => {
                selections[position.id] = candidate.id;
            });

            const details = document.createElement("span");
            details.className = "ballot-candidate-details";

            if (candidate.photoPath) {
                const photo = document.createElement("img");
                photo.className = "ballot-candidate-photo";
                photo.src = supabase.storage.from("candidate-photos").getPublicUrl(candidate.photoPath).data.publicUrl;
                photo.alt = `${candidate.name} candidate photograph`;
                photo.loading = "lazy";
                details.appendChild(photo);
            }

            const name = document.createElement("strong");
            name.textContent = candidate.name;

            details.appendChild(name);

            if (candidate.department) {
                const department = document.createElement("span");
                department.textContent = candidate.department;
                details.appendChild(department);
            }

            if (candidate.manifesto) {
                const manifesto = document.createElement("p");
                manifesto.textContent = candidate.manifesto;
                details.appendChild(manifesto);
            }

            label.append(radio, details);
            candidateList.appendChild(label);
        });

        section.appendChild(candidateList);
        ballotPositions.appendChild(section);
    });
}

function validateSelections() {
    for (const position of ballotGroups) {
        if (!selections[position.id]) {
            showBallotMessage(
                `Please select a candidate for ${position.title}.`,
                "error"
            );

            const section = [...ballotPositions.children].find(
                element =>
                    element.querySelector("h3")?.textContent.includes(
                        position.title
                    )
            );

            section?.scrollIntoView({
                behavior: "smooth",
                block: "center"
            });

            return false;
        }
    }

    return true;
}

function showBallotReview() {
    if (!validateSelections()) return;

    ballotReviewList.replaceChildren();

    ballotGroups.forEach(position => {
        const candidate = position.candidates.find(
            item => item.id === selections[position.id]
        );

        const item = document.createElement("div");
        item.className = "ballot-review-item";

        const positionName = document.createElement("strong");
        positionName.textContent = position.title;

        const candidateName = document.createElement("p");
        candidateName.textContent = candidate?.name || "Not selected";

        item.append(positionName, candidateName);
        ballotReviewList.appendChild(item);
    });

    ballotReview.hidden = false;
    reviewButton.hidden = true;

    showBallotMessage(
        "Review your selections before submitting."
    );

    ballotReview.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

async function submitBallot() {
    if (ballotSubmitting || !currentElection) return;

    const latestElection = dashboardElections.find(
        item => item.election_id === currentElection.election_id
    );
    if (latestElection?.election_status !== "voting_open") {
        applyBallotAvailability();
        return;
    }

    if (!validateSelections()) {
        ballotReview.hidden = true;
        reviewButton.hidden = false;
        return;
    }

    const confirmed = window.confirm(
        "Are you sure you want to submit your ballot? You cannot change your vote after submission."
    );

    if (!confirmed) return;

    ballotSubmitting = true;
    submitButton.disabled = true;
    submitButton.textContent = "Submitting vote...";

    try {
        const { data, error } = await supabase.rpc(
            "submit_student_ballot",
            {
                target_election_id: currentElection.election_id,
                selections
            }
        );

        if (error) throw error;

        if (!data) {
            throw new Error("The server did not confirm your ballot.");
        }

        ballotPositions.hidden = true;
        ballotReview.hidden = true;
        reviewButton.hidden = true;
        ballotSuccess.hidden = false;

        showBallotMessage("Your vote has been recorded.", "success");

        await loadDashboard();

    } catch (error) {
        console.error("Ballot submission error:", error);

        showBallotMessage(
            error.message || "Your ballot could not be submitted.",
            "error"
        );

        submitButton.disabled = false;
        submitButton.textContent = "Confirm and submit vote";

    } finally {
        ballotSubmitting = false;
    }
}

function closeBallot() {
    if (ballotSubmitting) return;

    ballotModal.hidden = true;
    ballotPositions.hidden = false;
    ballotReview.hidden = true;
    ballotSuccess.hidden = true;
    reviewButton.hidden = false;

    ballotMessage.textContent = "";
    selections = {};
    currentElection = null;
    ballotGroups = [];
}

reviewButton.addEventListener("click", showBallotReview);

editButton.addEventListener("click", () => {
    ballotReview.hidden = true;
    reviewButton.hidden = false;
});

submitButton.addEventListener("click", submitBallot);

closeButton.addEventListener("click", closeBallot);

finishButton.addEventListener("click", closeBallot);

logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.textContent = "Logging out...";

    const { error } = await supabase.auth.signOut();

    if (error) {
        console.error("Logout error:", error);
        showMessage(error.message, "error");

        logoutButton.disabled = false;
        logoutButton.textContent = "Log out";
        return;
    }

    window.location.replace("./login.html");
});

loadDashboard();
