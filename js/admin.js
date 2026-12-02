
import { supabase } from "./supabase.js";

// ========================================
// ELEMENTS
// ========================================

const organisationName = document.getElementById("sidebar-organisation-name");
const adminEmail = document.getElementById("admin-user-email");
const adminAvatar = document.getElementById("admin-avatar");
const pageHeading = document.getElementById("page-heading");
const globalMessage = document.getElementById("admin-global-message");
const signOutButton = document.getElementById("admin-signout-button");

const navigationLinks = document.querySelectorAll("[data-section]");
const quickActionButtons = document.querySelectorAll("[data-open-section]");

const createElectionButton = document.getElementById("create-election-button");
const createElectionModal = document.getElementById("create-election-modal");
const createElectionForm = document.getElementById("create-election-form");
const createElectionMessage = document.getElementById("create-election-message");
const saveElectionButton = document.getElementById("save-election-button");

const sectionHeadings = {
  overview: "Overview",
  elections: "Elections",
  positions: "Positions",
  candidates: "Candidates",
  voters: "Voters",
  results: "Results",
  "organisation-settings": "Organisation settings"
};

let currentOrganisation = null;
let currentUser = null;
let elections = [];
let positions = [];
let selectedElectionId = null;

const votersElectionSelect = document.getElementById(
  "voters-election-select"
);

const voterSearchInput = document.getElementById("voter-search");
const votersList = document.getElementById("voters-list");



const positionsElectionSelect = document.getElementById(
  "positions-election-select"
);

const positionsList = document.getElementById("positions-list");

const addPositionButton = document.getElementById(
  "add-position-button"
);

const addPositionModal = document.getElementById("add-position-modal");
const addPositionForm = document.getElementById("add-position-form");
const addPositionMessage = document.getElementById("add-position-message");
const savePositionButton = document.getElementById("save-position-button");

// ========================================
// MESSAGES
// ========================================

function showMessage(message, type = "error") {
  if (!globalMessage) return;

  globalMessage.textContent = message;
  globalMessage.style.display = "block";
  globalMessage.style.color =
    type === "success" ? "#218653" : "#c0392b";
}

function hideMessage() {
  if (!globalMessage) return;

  globalMessage.textContent = "";
  globalMessage.style.display = "none";
}

function showElectionMessage(message, type = "error") {
  if (!createElectionMessage) return;

  createElectionMessage.textContent = message;
  createElectionMessage.style.color =
    type === "success" ? "#218653" : "#c0392b";
}

// ========================================
// NAVIGATION
// ========================================

function openSection(sectionName) {
  // The HTML section IDs match the data-section values directly.
  const targetSection = document.getElementById(sectionName);

  if (!targetSection) {
    console.error(`Dashboard section not found: ${sectionName}`);
    return;
  }

  document.querySelectorAll(".admin-section").forEach((section) => {
    section.classList.remove("active");
  });

  targetSection.classList.add("active");

  navigationLinks.forEach((link) => {
    link.classList.toggle(
      "active",
      link.dataset.section === sectionName
    );
  });

  if (pageHeading) {
    pageHeading.textContent =
      sectionHeadings[sectionName] || "Dashboard";
  }

  hideMessage();
}

navigationLinks.forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    openSection(link.dataset.section);
  });
});

quickActionButtons.forEach((button) => {
  button.addEventListener("click", () => {
    openSection(button.dataset.openSection);
  });
});

// ========================================
// DATE HELPERS
// ========================================

function getDateValue(id) {
  const value = document.getElementById(id)?.value;

  return value ? new Date(value).toISOString() : null;
}

function formatDate(value) {
  if (!value) return "Not set";

  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

// ========================================
// ELECTION MODAL
// ========================================

function openElectionModal() {
  if (!createElectionModal) return;

  createElectionForm?.reset();
  showElectionMessage("");
  createElectionModal.hidden = false;
}

function closeElectionModal() {
  if (!createElectionModal) return;

  createElectionModal.hidden = true;
}

if (createElectionButton) {
  createElectionButton.addEventListener("click", openElectionModal);
}

document.querySelectorAll("[data-close-election-modal]").forEach((button) => {
  button.addEventListener("click", closeElectionModal);
});

document.addEventListener("keydown", (event) => {
  if (
    event.key === "Escape" &&
    createElectionModal &&
    !createElectionModal.hidden
  ) {
    closeElectionModal();
  }
});

// ========================================
// CREATE ELECTION
// ========================================

if (createElectionForm) {
  createElectionForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentOrganisation || !currentUser) {
      showElectionMessage(
        "Your administrator session is not ready. Refresh and try again."
      );
      return;
    }

    const title = document.getElementById("election-title").value.trim();
    const description = document.getElementById("election-description").value.trim();
    const isPublic = document.getElementById("election-is-public").checked;
    const registrationOpens = getDateValue("registration-opens");
    const registrationCloses = getDateValue("registration-closes");
    const votingStarts = getDateValue("voting-starts");
    const votingEnds = getDateValue("voting-ends");

    const studentCapInput = document.getElementById("student-vote-cap").value;

    const studentCap =
      studentCapInput === "" ? null : Number(studentCapInput);

    if (!title) {
      showElectionMessage("Please enter an election title.");
      return;
    }

    if (
      studentCap !== null &&
      (!Number.isInteger(studentCap) || studentCap < 1)
    ) {
      showElectionMessage(
        "The student vote cap must be a positive whole number."
      );
      return;
    }

    const datePairs = [
      [registrationOpens, registrationCloses, "Registration"],
      [votingStarts, votingEnds, "Voting"]
    ];

    for (const [start, end, label] of datePairs) {
      if (start && end && new Date(start) >= new Date(end)) {
        showElectionMessage(
          `${label} closing time must be later than its opening time.`
        );
        return;
      }
    }

    if (
      registrationCloses &&
      votingStarts &&
      new Date(registrationCloses) > new Date(votingStarts)
    ) {
      showElectionMessage(
        "Registration must close before voting starts."
      );
      return;
    }

    saveElectionButton.disabled = true;
    saveElectionButton.textContent = "Creating election...";
    showElectionMessage("");

    try {
      const electionData = {
        organisation_id: currentOrganisation,
        title,
        description: description || null,
        is_public: isPublic,
        status: "draft",
        registration_opens_at: registrationOpens,
        registration_closes_at: registrationCloses,
        voting_starts_at: votingStarts,
        voting_ends_at: votingEnds,
        student_vote_cap: studentCap,
        created_by: currentUser.id
      };

      const { error } = await supabase
        .from("elections")
        .insert(electionData);

      if (error) throw error;

      showElectionMessage(
        "Election created successfully.",
        "success"
      );

      await loadElections();

      setTimeout(() => {
        closeElectionModal();
        openSection("elections");
      }, 900);

    } catch (error) {
      console.error("Election creation error:", error);

      showElectionMessage(
        error.message || "The election could not be created."
      );

    } finally {
      saveElectionButton.disabled = false;
      saveElectionButton.textContent = "Create draft election";
    }
  });
}

// ========================================
// DISPLAY ELECTIONS
// ========================================

function createElectionCard(election) {
  const card = document.createElement("div");
  card.className = "admin-election-card";

  const title = document.createElement("h3");
  title.textContent = election.title;

  const description = document.createElement("p");
  description.textContent =
    election.description || "No description provided.";

  const status = document.createElement("span");
  status.className = "admin-election-status";
  status.textContent = election.status.replaceAll("_", " ");

  const dates = document.createElement("p");
  dates.textContent =
    `Voting: ${formatDate(election.voting_starts_at)} – ${formatDate(election.voting_ends_at)}`;

  card.append(title, description, status, dates);

  if (election.status === "draft") {
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "button button-danger";
    deleteButton.textContent = "Delete draft";
    deleteButton.addEventListener("click", async () => {
      const confirmed = window.confirm(
        `Delete the draft election "${election.title}"? This cannot be undone. Drafts with registrations, ballots or judge scores are protected.`
      );
      if (!confirmed) return;

      deleteButton.disabled = true;
      deleteButton.textContent = "Deleting...";

      try {
        const { error } = await supabase.rpc("delete_draft_election", {
          p_election_id: election.id
        });
        if (error) throw error;

        if (selectedElectionId === election.id) {
          selectedElectionId = null;
          positions = [];
          renderPositions();
        }

        await loadElections();
        showMessage("Draft election deleted successfully.", "success");
      } catch (error) {
        console.error("Election deletion failed:", error);
        window.alert(error.message || "Unable to delete this draft election.");
        deleteButton.disabled = false;
        deleteButton.textContent = "Delete draft";
      }
    });
    card.appendChild(deleteButton);
  }

  if (election.status === "draft") {
    const openButton = document.createElement("button");

    openButton.type = "button";
    openButton.className = "button button-primary";
    openButton.textContent = "Open Registration";

    openButton.addEventListener("click", async () => {
      const confirmed = confirm(
        `Open registration for "${election.title}"?`
      );

      if (!confirmed) return;

      openButton.disabled = true;
      openButton.textContent = "Opening...";

      const { error } = await supabase.rpc(
        "open_election_registration",
        {
          p_election_id: election.id
        }
      );

      if (error) {
        console.error("Open registration error:", error);

        alert(error.message);

        openButton.disabled = false;
        openButton.textContent = "Open Registration";
        return;
      }

      alert("Registration is now open!");

      await loadElections();
    });

    card.appendChild(openButton);
  }

  return card;
}

function renderElectionList(container, electionList) {
  if (!container) return;

  container.replaceChildren();

  if (electionList.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "No elections have been created yet.";
    empty.className = "admin-empty-message";
    container.appendChild(empty);
    return;
  }

  electionList.forEach((election) => {
    container.appendChild(createElectionCard(election));
  });
}


async function loadElections() {
  const { data, error } = await supabase
    .from("elections")
    .select(`
      id,
      title,
      description,
      status,
      registration_opens_at,
      registration_closes_at,
      voting_starts_at,
      voting_ends_at,
      student_vote_cap,
      created_at
    `)
    .eq("organisation_id", currentOrganisation)
    .eq("is_archived", false)
    .order("created_at", { ascending: false });

  if (error) throw error;

  elections = data || [];

  renderElectionList(
    document.getElementById("elections-list"),
    elections
  );

  renderElectionList(
    document.getElementById("recent-elections-list"),
    elections.slice(0, 5)
  );

updateStatistics();

populatePositionsElectionSelect();
}


async function loadPositions() {
  if (!selectedElectionId || !positionsList) return;

  positionsList.innerHTML = "<p>Loading positions...</p>";

  try {
    const { data, error } = await supabase
      .from("positions")
      .select("id, election_id, title, description, display_order, created_at")
      .eq("election_id", selectedElectionId)
      .order("display_order", { ascending: true });

    if (error) throw error;

    positions = data || [];
    renderPositions();

  } catch (error) {
    console.error("Positions loading error:", error);
    positionsList.textContent =
      error.message || "Unable to load positions.";
  }
}


function renderPositions() {
  if (!positionsList) return;

  positionsList.replaceChildren();

  if (!selectedElectionId) {
    positionsList.textContent =
      "Select an election to manage its positions.";
    return;
  }

  if (positions.length === 0) {
    positionsList.innerHTML = `
      <div class="empty-state-icon">☷</div>
      <h4>No positions yet</h4>
      <p>Add the first position for this election.</p>
    `;
    return;
  }

  positions.forEach((position) => {
    const card = document.createElement("div");
    card.className = "admin-election-card";

    const title = document.createElement("h3");
    title.textContent = position.title;

    const description = document.createElement("p");
    description.textContent =
      position.description || "No description provided.";

    const order = document.createElement("p");
    order.textContent = `Display order: ${position.display_order}`;

    const actions = document.createElement("div");
    actions.className = "admin-modal-actions";

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.textContent = "Edit";
    editButton.addEventListener("click", () => editPosition(position));

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.textContent = "Delete";
    deleteButton.addEventListener("click", () => deletePosition(position));

    actions.append(editButton, deleteButton);
    card.append(title, description, order, actions);
    positionsList.appendChild(card);
  });
}

async function editPosition(position) {
  const title = window.prompt("Position title:", position.title);
  if (title === null) return;

  const trimmedTitle = title.trim();
  if (!trimmedTitle) {
    window.alert("Position title cannot be empty.");
    return;
  }

  const description = window.prompt(
    "Position description:",
    position.description || ""
  );
  if (description === null) return;

  const orderInput = window.prompt(
    "Display order (whole number, 0 or greater):",
    String(position.display_order)
  );
  if (orderInput === null) return;

  const displayOrder = Number(orderInput);
  if (
    orderInput.trim() === "" ||
    !Number.isInteger(displayOrder) ||
    displayOrder < 0
  ) {
    window.alert("Display order must be a whole number of zero or greater.");
    return;
  }

  try {
    const { error } = await supabase
      .from("positions")
      .update({
        title: trimmedTitle,
        description: description.trim() || null,
        display_order: displayOrder
      })
      .eq("id", position.id)
      .eq("election_id", selectedElectionId);

    if (error) throw error;

    await loadPositions();
    showMessage("Position updated successfully.", "success");
  } catch (error) {
    console.error("Position update error:", error);
    window.alert(error.message || "Unable to update this position.");
  }
}

async function deletePosition(position) {
  if (!window.confirm(
    `Delete "${position.title}"? This action cannot be undone.`
  )) return;

  try {
    const { error } = await supabase
      .from("positions")
      .delete()
      .eq("id", position.id)
      .eq("election_id", selectedElectionId);

    if (error) throw error;

    await loadPositions();
    showMessage("Position deleted successfully.", "success");
  } catch (error) {
    console.error("Position deletion error:", error);
    window.alert(
      error.message ||
      "Unable to delete this position. It may already have candidates attached."
    );
  }
}


if (positionsElectionSelect) {
  positionsElectionSelect.addEventListener("change", () => {
    selectedElectionId = positionsElectionSelect.value || null;

    if (addPositionButton) {
      addPositionButton.disabled = !selectedElectionId;
    }

    loadPositions();
  });
}



function populatePositionsElectionSelect() {
  if (!positionsElectionSelect) return;

  const previousSelection = positionsElectionSelect.value;

  positionsElectionSelect.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choose an election";
  positionsElectionSelect.appendChild(placeholder);

  elections.forEach((election) => {
    const option = document.createElement("option");
    option.value = election.id;
    option.textContent = election.title;
    positionsElectionSelect.appendChild(option);
  });

  const selectionStillExists = elections.some(
    (election) => election.id === previousSelection
  );

  if (selectionStillExists) {
    positionsElectionSelect.value = previousSelection;
  } else if (elections.length > 0) {
    positionsElectionSelect.value = elections[0].id;
  }

  selectedElectionId = positionsElectionSelect.value || null;

  if (addPositionButton) {
    addPositionButton.disabled = !selectedElectionId;
  }

  if (selectedElectionId) {
    loadPositions();
  } else {
    positions = [];
    renderPositions();
  }
}


// ========================================
// ADD POSITION MODAL
// ========================================

function openPositionModal() {
  if (!addPositionModal || !selectedElectionId) return;

  addPositionForm?.reset();

  if (addPositionMessage) {
    addPositionMessage.textContent = "";
    addPositionMessage.style.color = "";
  }

  addPositionModal.hidden = false;
}

function closePositionModal() {
  if (!addPositionModal) return;
  addPositionModal.hidden = true;
}

if (addPositionButton) {
  addPositionButton.addEventListener("click", openPositionModal);
}

document.querySelectorAll("[data-close-position-modal]").forEach((button) => {
  button.addEventListener("click", closePositionModal);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && addPositionModal && !addPositionModal.hidden) {
    closePositionModal();
  }
});

// ========================================
// SAVE POSITION
// ========================================

if (addPositionForm) {
  addPositionForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!selectedElectionId) {
      addPositionMessage.textContent = "Please select an election first.";
      return;
    }

    const title = document.getElementById("position-title").value.trim();
    const description = document.getElementById("position-description").value.trim();
    const displayOrderInput = document.getElementById("position-display-order").value;
    const displayOrder = Number(displayOrderInput);

    if (!title) {
      addPositionMessage.textContent = "Please enter a position title.";
      return;
    }

    if (displayOrderInput === "" || !Number.isInteger(displayOrder) || displayOrder < 0) {
      addPositionMessage.textContent = "Display order must be a whole number of zero or greater.";
      return;
    }

    savePositionButton.disabled = true;
    savePositionButton.textContent = "Saving...";
    addPositionMessage.textContent = "";

    try {
      const { error } = await supabase.from("positions").insert({
        election_id: selectedElectionId,
        title,
        description: description || null,
        display_order: displayOrder
      });

      if (error) throw error;

      addPositionMessage.textContent = "Position added successfully.";
      addPositionMessage.style.color = "#218653";
      await loadPositions();

      setTimeout(closePositionModal, 800);
    } catch (error) {
      console.error("Position creation error:", error);
      addPositionMessage.textContent = error.message || "Unable to save this position.";
      addPositionMessage.style.color = "#c0392b";
    } finally {
      savePositionButton.disabled = false;
      savePositionButton.textContent = "Save position";
    }
  });
}


// ========================================
// DASHBOARD STATISTICS
// ========================================

async function updateStatistics() {
  const totalElections = document.getElementById("total-elections");
  const activeElections = document.getElementById("active-elections");
  const registeredVoters = document.getElementById("registered-voters");
  const publishedResults = document.getElementById("published-results");

  const active = elections.filter((election) =>
    ["registration_open", "voting_open"].includes(election.status)
  ).length;

  if (totalElections) {
    totalElections.textContent = String(elections.length);
  }

  if (activeElections) {
    activeElections.textContent = String(active);
  }

  if (registeredVoters) registeredVoters.textContent = "…";
  if (publishedResults) publishedResults.textContent = "…";

  if (elections.length === 0) {
    if (registeredVoters) registeredVoters.textContent = "0";
    if (publishedResults) publishedResults.textContent = "0";
    return;
  }

  const electionIds = elections.map((election) => election.id);

  const publishedCount = elections.filter(
    (election) => election.status === "published"
  ).length;

  if (publishedResults) {
    publishedResults.textContent = String(publishedCount);
  }

  try {
    const { count, error } = await supabase
      .from("election_voters")
      .select("id", { count: "exact", head: true })
      .in("election_id", electionIds);

    if (error) throw error;

    if (registeredVoters) {
      registeredVoters.textContent = String(count ?? 0);
    }
  } catch (error) {
    console.error("Registered voter statistic error:", error);

    if (registeredVoters) {
      registeredVoters.textContent = "—";
    }
  }
}

// ========================================
// AUTHENTICATION AND ORGANISATION ACCESS
// ========================================

async function initialiseDashboard() {
  try {
    const { data: sessionData, error: sessionError } =
      await supabase.auth.getSession();

    if (sessionError) throw sessionError;

    if (!sessionData.session) {
      window.location.replace("admin-login.html");
      return;
    }

    const { data: userData, error: userError } =
      await supabase.auth.getUser();

    if (userError) throw userError;

    currentUser = userData.user;

    if (!currentUser) {
      window.location.replace("admin-login.html");
      return;
    }

    const { data: access, error: accessError } =
      await supabase.rpc("get_admin_access");

    if (accessError) throw accessError;

    const tenantAccess = (access || []).filter(
      (item) => item.access_role === "tenant_admin"
    );

    if (tenantAccess.length === 0) {
      await supabase.auth.signOut();
      window.location.replace("admin-login.html");
      return;
    }

    const requestedOrganisation =
      new URLSearchParams(window.location.search).get("organisation");

    let membership;

    if (requestedOrganisation) {
      membership = tenantAccess.find(
        (item) => item.organisation_id === requestedOrganisation
      );

      if (!membership) {
        showMessage(
          "You do not have administrator access to this organisation."
        );
        return;
      }

    } else if (tenantAccess.length === 1) {
      membership = tenantAccess[0];

    } else {
      showMessage(
        "No organisation was selected for this administrator account."
      );
      return;
    }

    currentOrganisation = membership.organisation_id;

    const { data: organisation, error: organisationError } =
      await supabase
        .from("organisations")
        .select("id, name, slug")
        .eq("id", currentOrganisation)
        .single();

    if (organisationError) throw organisationError;

    if (organisationName) {
      organisationName.textContent = organisation.name;
    }

    if (adminEmail) {
      adminEmail.textContent = currentUser.email || "Administrator";
    }

    if (adminAvatar) {
      const initials = (currentUser.email || "A")
        .split("@")[0]
        .split(/[._-]/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join("");

      adminAvatar.textContent = initials || "A";
    }

    const settingsName = document.getElementById("settings-organisation-name");
    const settingsSlug = document.getElementById("settings-organisation-slug");

    if (settingsName) settingsName.textContent = organisation.name;
    if (settingsSlug) settingsSlug.textContent = organisation.slug;

    await loadElections();

    initialiseCandidateSection();
    initialiseVoterSection();
    initialiseResultsSection();

    openSection("overview");

  } catch (error) {
    console.error("Admin dashboard error:", error);

    showMessage(
      error.message || "The administrator dashboard could not be loaded."
    );
  }
}

// ========================================
// SIGN OUT
// ========================================

if (signOutButton) {
  signOutButton.addEventListener("click", async () => {
    signOutButton.disabled = true;
    signOutButton.textContent = "Signing out...";

    try {
      const { error } = await supabase.auth.signOut();

      if (error) throw error;

      window.location.replace("admin-login.html");

    } catch (error) {
      console.error("Sign-out error:", error);

      showMessage(error.message || "Unable to sign out.");

      signOutButton.disabled = false;
      signOutButton.textContent = "Sign out";
    }
  });
}

// ========================================
// CANDIDATE MANAGEMENT
// ========================================

const CANDIDATE_PHOTO_BUCKET = "candidate-photos";
const MAX_CANDIDATE_PHOTO_BYTES = 5 * 1024 * 1024;
const CANDIDATE_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

function validateCandidatePhoto(file) {
  if (!file) return null;
  if (!CANDIDATE_PHOTO_TYPES.includes(file.type)) {
    throw new Error("Choose a JPG, PNG or WebP image.");
  }
  if (file.size > MAX_CANDIDATE_PHOTO_BYTES) {
    throw new Error("Candidate photos must be 5 MB or smaller.");
  }
  return file;
}

function candidatePhotoPath(file, electionId, candidateId) {
  const extension = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" })[file.type];
  return `${currentOrganisation}/${electionId}/${candidateId}-${crypto.randomUUID()}.${extension}`;
}

function candidatePhotoUrl(path) {
  if (!path) return null;
  return supabase.storage.from(CANDIDATE_PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
}

async function removeCandidatePhoto(path) {
  if (!path) return;
  const { error } = await supabase.storage.from(CANDIDATE_PHOTO_BUCKET).remove([path]);
  if (error) throw error;
}

async function updateCandidatePhoto(candidate, file, remove = false) {
  const oldPath = candidate.photo_path || null;
  let newPath = oldPath;

  if (file) {
    validateCandidatePhoto(file);
    newPath = candidatePhotoPath(file, candidate.election_id, candidate.id);
    const { error: uploadError } = await supabase.storage
      .from(CANDIDATE_PHOTO_BUCKET)
      .upload(newPath, file, { upsert: true, contentType: file.type, cacheControl: "3600" });
    if (uploadError) throw uploadError;
  } else if (remove) {
    newPath = null;
  } else {
    return;
  }

  const { error } = await supabase.from("candidates")
    .update({ photo_path: newPath })
    .eq("id", candidate.id)
    .eq("election_id", candidate.election_id);
  if (error) {
    if (file && newPath && newPath !== oldPath) {
      await supabase.storage.from(CANDIDATE_PHOTO_BUCKET).remove([newPath]);
    }
    throw error;
  }

  if (oldPath && oldPath !== newPath) {
    try { await removeCandidatePhoto(oldPath); }
    catch (cleanupError) { console.warn("Old candidate photo cleanup failed:", cleanupError); }
  }
}

function chooseCandidatePhoto() {
  return new Promise(resolve => {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = "image/jpeg,image/png,image/webp";
    picker.addEventListener("change", () => resolve(picker.files?.[0] || null), { once: true });
    picker.click();
  });
}

let candidateElectionId = null;
let candidatePositions = [];
let candidates = [];

function initialiseCandidateSection() {
  const section = document.getElementById("candidates");

  if (!section) {
    console.error("Candidates section not found.");
    return;
  }

  section.innerHTML = `
    <div class="admin-section-header">
      <div>
        <h2>Candidate management</h2>
        <p>Add and manage candidates contesting each position.</p>
      </div>
    </div>

    <div class="admin-form-group">
      <label for="candidate-election-select">Election</label>
      <select id="candidate-election-select">
        <option value="">Choose an election</option>
      </select>
    </div>

    <div class="admin-card" style="margin-top: 24px; padding: 24px;">
      <h3>Add a candidate</h3>

      <form id="candidate-form">
        <div class="admin-form-group">
          <label for="candidate-position">Position</label>
          <select id="candidate-position" required>
            <option value="">Choose a position</option>
          </select>
        </div>

        <div class="admin-form-group">
          <label for="candidate-name">Full name</label>
          <input id="candidate-name" type="text" required
            placeholder="Candidate's full name">
        </div>

        <div class="admin-form-group">
          <label for="candidate-department">Department</label>
          <input id="candidate-department" type="text"
            placeholder="Department">
        </div>

        <div class="admin-form-group">
          <label for="candidate-matric">Matric number</label>
          <input id="candidate-matric" type="text"
            placeholder="Matric number">
        </div>

        <div class="admin-form-group">
          <label for="candidate-manifesto">Manifesto</label>
          <textarea id="candidate-manifesto" rows="4"
            placeholder="Candidate's manifesto"></textarea>
        </div>

        <div class="admin-form-group">
          <label for="candidate-order">Display order</label>
          <input id="candidate-order" type="number" min="0" value="0">
        </div>

        <div class="admin-form-group candidate-photo-field">
          <label for="candidate-photo">Candidate photograph</label>
          <input id="candidate-photo" type="file" accept="image/jpeg,image/png,image/webp">
          <small>JPG, PNG or WebP. Maximum 5 MB.</small>
          <img id="candidate-photo-preview" class="candidate-photo-preview" alt="Candidate photo preview" hidden>
        </div>

        <button type="submit" id="save-candidate-button">
          Add candidate
        </button>

        <p id="candidate-form-message"></p>
      </form>
    </div>

    <div style="margin-top: 32px;">
      <h3>Registered candidates</h3>
      <div id="candidate-list">
        <p>Select an election to view its candidates.</p>
      </div>
    </div>
  `;

  const electionSelect = document.getElementById(
    "candidate-election-select"
  );

  const form = document.getElementById("candidate-form");

  elections.forEach((election) => {
    const option = document.createElement("option");
    option.value = election.id;
    option.textContent = election.title;
    electionSelect.appendChild(option);
  });

  if (elections.length > 0) {
    electionSelect.value = elections[0].id;
    candidateElectionId = elections[0].id;
    loadCandidatePositions();
  }

  electionSelect.addEventListener("change", async () => {
    candidateElectionId = electionSelect.value || null;
    await loadCandidatePositions();
  });

  const photoInput = document.getElementById("candidate-photo");
  const photoPreview = document.getElementById("candidate-photo-preview");
  photoInput.addEventListener("change", () => {
    const file = photoInput.files?.[0];
    if (!file) {
      photoPreview.hidden = true;
      photoPreview.removeAttribute("src");
      return;
    }
    try {
      validateCandidatePhoto(file);
      photoPreview.src = URL.createObjectURL(file);
      photoPreview.hidden = false;
    } catch (error) {
      photoInput.value = "";
      photoPreview.hidden = true;
      document.getElementById("candidate-form-message").textContent = error.message;
    }
  });

  form.addEventListener("submit", saveCandidate);
}

async function loadCandidatePositions() {
  const positionSelect = document.getElementById("candidate-position");
  const candidateList = document.getElementById("candidate-list");

  if (!positionSelect || !candidateList) return;

  positionSelect.innerHTML = `
    <option value="">Choose a position</option>
  `;

  candidateList.innerHTML = "<p>Loading candidates...</p>";

  if (!candidateElectionId) {
    candidateList.innerHTML = "<p>Select an election first.</p>";
    return;
  }

  try {
    const { data, error } = await supabase
      .from("positions")
      .select("id, title, display_order")
      .eq("election_id", candidateElectionId)
      .order("display_order", { ascending: true });

    if (error) throw error;

    candidatePositions = data || [];

    candidatePositions.forEach((position) => {
      const option = document.createElement("option");
      option.value = position.id;
      option.textContent = position.title;
      positionSelect.appendChild(option);
    });

    await loadCandidates();

  } catch (error) {
    console.error("Candidate positions error:", error);
    candidateList.textContent =
      error.message || "Unable to load positions.";
  }
}

async function loadCandidates() {
  const candidateList = document.getElementById("candidate-list");

  if (!candidateList || !candidateElectionId) return;

  candidateList.innerHTML = "<p>Loading candidates...</p>";

  try {
    const { data, error } = await supabase
      .from("candidates")
      .select(`
        id,
        election_id,
        position_id,
        full_name,
        department,
        matric_number,
        manifesto,
        photo_path,
        status,
        display_order,
        created_at
      `)
      .eq("election_id", candidateElectionId)
      .order("display_order", { ascending: true });

    if (error) throw error;

    candidates = data || [];
    renderCandidates();

  } catch (error) {
    console.error("Candidates loading error:", error);
    candidateList.textContent =
      error.message || "Unable to load candidates.";
  }
}

async function updateCandidateStatus(candidate, nextStatus) {
  const allowedStatuses = ["pending", "approved", "rejected"];
  if (!allowedStatuses.includes(nextStatus)) {
    throw new Error("Unsupported candidate status.");
  }

  const actionLabel = nextStatus === "approved" ? "approve" : "reject";
  if (!window.confirm(`Are you sure you want to ${actionLabel} ${candidate.full_name}?`)) {
    return;
  }

  try {
    const { error } = await supabase
      .from("candidates")
      .update({ status: nextStatus })
      .eq("id", candidate.id)
      .eq("election_id", candidateElectionId);

    if (error) throw error;

    await loadCandidates();
    showMessage(
      nextStatus === "approved"
        ? `${candidate.full_name} has been approved.`
        : `${candidate.full_name} has been rejected.`,
      "success"
    );
  } catch (error) {
    console.error("Candidate status update error:", error);
    window.alert(error.message || "Unable to update candidate status.");
  }
}

function renderCandidates() {
  const candidateList = document.getElementById("candidate-list");

  if (!candidateList) return;

  candidateList.replaceChildren();

  if (candidatePositions.length === 0) {
    candidateList.textContent =
      "Create positions for this election before adding candidates.";
    return;
  }

  candidatePositions.forEach((position) => {
    const positionCandidates = candidates.filter(
      (candidate) => candidate.position_id === position.id
    );

    const group = document.createElement("div");
    group.className = "admin-election-card";
    group.style.marginBottom = "20px";
    group.style.padding = "20px";

    const heading = document.createElement("h3");
    heading.textContent = position.title;
    group.appendChild(heading);

    if (positionCandidates.length === 0) {
      const empty = document.createElement("p");
      empty.textContent = "No candidates for this position yet.";
      group.appendChild(empty);
    }

    positionCandidates.forEach((candidate) => {
      const card = document.createElement("div");
      card.style.padding = "16px 0";
      card.style.borderTop = "1px solid #e5e7eb";

      const name = document.createElement("h4");
      name.textContent = candidate.full_name;

      if (candidate.photo_path) {
        const photo = document.createElement("img");
        photo.className = "candidate-admin-photo";
        photo.src = candidatePhotoUrl(candidate.photo_path);
        photo.alt = `${candidate.full_name} candidate photograph`;
        photo.loading = "lazy";
        card.appendChild(photo);
      }

      const department = document.createElement("p");
      department.textContent =
        candidate.department || "Department not provided";

      const matric = document.createElement("p");
      matric.textContent =
        candidate.matric_number || "Matric number not provided";

      const status = document.createElement("p");
      status.textContent = `Status: ${candidate.status}`;

      const manifesto = document.createElement("p");
      manifesto.textContent =
        candidate.manifesto || "No manifesto provided.";

      const actions = document.createElement("div");
      actions.className = "admin-modal-actions";

      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.textContent = "Edit";
      editButton.addEventListener("click", () => editCandidate(candidate));

      const photoButton = document.createElement("button");
      photoButton.type = "button";
      photoButton.textContent = candidate.photo_path ? "Replace photo" : "Add photo";
      photoButton.addEventListener("click", async () => {
        try {
          const file = await chooseCandidatePhoto();
          if (!file) return;
          validateCandidatePhoto(file);
          await updateCandidatePhoto(candidate, file);
          await loadCandidates();
          showMessage("Candidate photo updated.", "success");
        } catch (error) {
          window.alert(error.message || "Unable to update candidate photo.");
        }
      });

      const removePhotoButton = document.createElement("button");
      removePhotoButton.type = "button";
      removePhotoButton.textContent = "Remove photo";
      removePhotoButton.disabled = !candidate.photo_path;
      removePhotoButton.addEventListener("click", async () => {
        if (!candidate.photo_path || !window.confirm(`Remove ${candidate.full_name}'s photo?`)) return;
        try {
          await updateCandidatePhoto(candidate, null, true);
          await loadCandidates();
          showMessage("Candidate photo removed.", "success");
        } catch (error) {
          window.alert(error.message || "Unable to remove candidate photo.");
        }
      });

      if (candidate.status !== "approved") {
        const approveButton = document.createElement("button");
        approveButton.type = "button";
        approveButton.className = "button button-primary";
        approveButton.textContent = "Approve";
        approveButton.addEventListener("click", () =>
          updateCandidateStatus(candidate, "approved")
        );
        actions.appendChild(approveButton);
      }

      if (candidate.status !== "rejected") {
        const rejectButton = document.createElement("button");
        rejectButton.type = "button";
        rejectButton.className = "button button-danger";
        rejectButton.textContent = "Reject";
        rejectButton.addEventListener("click", () =>
          updateCandidateStatus(candidate, "rejected")
        );
        actions.appendChild(rejectButton);
      }

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.textContent = "Delete";
      deleteButton.addEventListener(
        "click",
        () => deleteCandidate(candidate)
      );

      actions.append(editButton, photoButton, removePhotoButton, deleteButton);
      card.append(name, department, matric, status, manifesto, actions);
      group.appendChild(card);
    });

    candidateList.appendChild(group);
  });
}

async function saveCandidate(event) {
  event.preventDefault();

  const positionId =
    document.getElementById("candidate-position").value;

  const fullName =
    document.getElementById("candidate-name").value.trim();

  const department =
    document.getElementById("candidate-department").value.trim();

  const matricNumber =
    document.getElementById("candidate-matric").value.trim();

  const manifesto =
    document.getElementById("candidate-manifesto").value.trim();

  const orderInput =
    document.getElementById("candidate-order").value;

  const displayOrder = Number(orderInput);

  const message =
    document.getElementById("candidate-form-message");

  const button =
    document.getElementById("save-candidate-button");

  if (!candidateElectionId || !positionId) {
    message.textContent = "Choose an election and position.";
    return;
  }

  if (!fullName) {
    message.textContent = "Enter the candidate's full name.";
    return;
  }

  if (
    orderInput === "" ||
    !Number.isInteger(displayOrder) ||
    displayOrder < 0
  ) {
    message.textContent =
      "Display order must be a whole number of zero or greater.";
    return;
  }

  button.disabled = true;
  button.textContent = "Saving...";
  message.textContent = "";

  let uploadedPhotoPath = null;
  try {
    const photoFile = document.getElementById("candidate-photo").files?.[0] || null;
    validateCandidatePhoto(photoFile);
    const candidateId = crypto.randomUUID();

    if (photoFile) {
      uploadedPhotoPath = candidatePhotoPath(photoFile, candidateElectionId, candidateId);
      const { error: uploadError } = await supabase.storage
        .from(CANDIDATE_PHOTO_BUCKET)
        .upload(uploadedPhotoPath, photoFile, {
          upsert: false,
          contentType: photoFile.type,
          cacheControl: "3600"
        });
      if (uploadError) throw uploadError;
    }

    const { error } = await supabase
      .from("candidates")
      .insert({
        id: candidateId,
        election_id: candidateElectionId,
        position_id: positionId,
        full_name: fullName,
        department: department || null,
        matric_number: matricNumber || null,
        manifesto: manifesto || null,
        photo_path: uploadedPhotoPath,
        status: "pending",
        display_order: displayOrder
      });

    if (error) throw error;

    document.getElementById("candidate-form").reset();
    document.getElementById("candidate-order").value = 0;

    message.textContent = "Candidate added successfully.";
    message.style.color = "#218653";

    await loadCandidates();

  } catch (error) {
    if (uploadedPhotoPath) {
      const { error: cleanupError } = await supabase.storage
        .from(CANDIDATE_PHOTO_BUCKET).remove([uploadedPhotoPath]);
      if (cleanupError) console.warn("Failed to clean up candidate photo:", cleanupError);
    }
    console.error("Candidate creation error:", error);
    message.textContent =
      error.message || "Unable to add candidate.";
    message.style.color = "#c0392b";

  } finally {
    button.disabled = false;
    button.textContent = "Add candidate";
  }
}

async function editCandidate(candidate) {
  const fullName = window.prompt(
    "Candidate full name:",
    candidate.full_name
  );

  if (fullName === null) return;

  if (!fullName.trim()) {
    window.alert("Candidate name cannot be empty.");
    return;
  }

  const department = window.prompt(
    "Department:",
    candidate.department || ""
  );

  if (department === null) return;

  const matricNumber = window.prompt(
    "Matric number:",
    candidate.matric_number || ""
  );

  if (matricNumber === null) return;

  const manifesto = window.prompt(
    "Manifesto:",
    candidate.manifesto || ""
  );

  if (manifesto === null) return;

  const orderInput = window.prompt(
    "Display order:",
    String(candidate.display_order)
  );

  if (orderInput === null) return;

  const displayOrder = Number(orderInput);

  if (
    orderInput.trim() === "" ||
    !Number.isInteger(displayOrder) ||
    displayOrder < 0
  ) {
    window.alert("Display order must be a whole number of zero or greater.");
    return;
  }

  try {
    const { error } = await supabase
      .from("candidates")
      .update({
        full_name: fullName.trim(),
        department: department.trim() || null,
        matric_number: matricNumber.trim() || null,
        manifesto: manifesto.trim() || null,
        display_order: displayOrder
      })
      .eq("id", candidate.id)
      .eq("election_id", candidateElectionId);

    if (error) throw error;

    await loadCandidates();
    showMessage("Candidate updated successfully.", "success");

  } catch (error) {
    console.error("Candidate update error:", error);
    window.alert(error.message || "Unable to update candidate.");
  }
}

async function deleteCandidate(candidate) {
  if (!window.confirm(
    `Delete ${candidate.full_name}? This cannot be undone.`
  )) return;

  try {
    const { error } = await supabase
      .from("candidates")
      .delete()
      .eq("id", candidate.id)
      .eq("election_id", candidateElectionId);

    if (error) throw error;

    if (candidate.photo_path) {
      try { await removeCandidatePhoto(candidate.photo_path); }
      catch (cleanupError) { console.warn("Candidate photo cleanup failed:", cleanupError); }
    }

    await loadCandidates();
    showMessage("Candidate deleted successfully.", "success");

  } catch (error) {
    console.error("Candidate deletion error:", error);
    window.alert(error.message || "Unable to delete candidate.");
  }
}


// ========================================
// VOTER MANAGEMENT
// ========================================
let registeredVoters = [];
let registeredVoterTotal = 0;

function initialiseVoterSection() {
  if (!votersElectionSelect) return;

  votersElectionSelect.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choose an election";
  votersElectionSelect.appendChild(placeholder);

  elections.forEach((election) => {
    const option = document.createElement("option");
    option.value = election.id;
    option.textContent = election.title;
    votersElectionSelect.appendChild(option);
  });

  if (elections.length > 0) {
    votersElectionSelect.value = elections[0].id;
    loadVoters(elections[0].id);
  } else {
    votersList.textContent = "No elections available yet.";
  }

  votersElectionSelect.addEventListener("change", () => {
    loadVoters(votersElectionSelect.value);
  });

  voterSearchInput?.addEventListener("input", renderVoters);
}

async function loadVoters(electionId) {
  registeredVoters = [];
  registeredVoterTotal = 0;

  if (!electionId) {
    votersList.textContent = "Choose an election to view its voters.";
    updateVoterStatistics();
    return;
  }

  votersList.textContent = "Loading registered voters...";

  if (voterSearchInput) {
    voterSearchInput.disabled = true;
    voterSearchInput.value = "";
  }

  try {
    // Preserve the full registration total for reporting, but keep
    // unverified voter records out of the organisation-admin directory.
    const [{ count, error: countError }, { data, error }] = await Promise.all([
      supabase
        .from("election_voters")
        .select("id", { count: "exact", head: true })
        .eq("election_id", electionId),
      supabase
        .from("election_voters")
        .select(`
          id,
          full_name,
          department,
          matric_number
        `)
        .eq("election_id", electionId)
        .not("email_verified_at", "is", null)
        .order("registered_at", { ascending: false })
    ]);

    if (countError) throw countError;
    if (error) throw error;

    registeredVoterTotal = count || 0;
    registeredVoters = data || [];

    if (voterSearchInput) {
      voterSearchInput.disabled = false;
    }

    updateVoterStatistics();
    renderVoters();

  } catch (error) {
    console.error("Voter loading error:", error);
    votersList.textContent =
      error.message || "Unable to load voter records.";
  }
}

function updateVoterStatistics() {
  const totalElement = document.getElementById("voter-total");
  if (totalElement) totalElement.textContent = registeredVoterTotal.toLocaleString();
}

function maskMatricNumber(value) {
  const matric = String(value || "").trim();
  if (!matric) return "—";
  if (matric.length <= 3) return "•".repeat(matric.length);
  return "•".repeat(Math.max(4, matric.length - 3)) + matric.slice(-3);
}

function renderVoters() {
  if (!votersList) return;

  const searchTerm = (voterSearchInput?.value || "").trim().toLowerCase();
  const filteredVoters = registeredVoters.filter((voter) => [
    voter.full_name, voter.matric_number, voter.department
  ].some((value) => String(value || "").toLowerCase().includes(searchTerm)));

  votersList.replaceChildren();
  if (registeredVoters.length === 0) {
    votersList.innerHTML = `
      <div class="empty-state-icon">♧</div>
      <h4>No registered voters yet</h4>
      <p>Voters who register for this election will appear here.</p>
    `;
    return;
  }
  if (filteredVoters.length === 0) {
    votersList.textContent = "No voters match your search.";
    return;
  }

  const tableWrapper = document.createElement("div");
  tableWrapper.style.overflowX = "auto";
  const table = document.createElement("table");
  table.style.width = "100%";
  table.style.borderCollapse = "collapse";
  const header = document.createElement("thead");
  const headerRow = document.createElement("tr");

  ["Voter name", "Matric number", "Department"].forEach((heading) => {
    const th = document.createElement("th");
    th.textContent = heading;
    th.style.textAlign = "left";
    th.style.padding = "14px 12px";
    headerRow.appendChild(th);
  });
  header.appendChild(headerRow);
  table.appendChild(header);

  const body = document.createElement("tbody");
  filteredVoters.forEach((voter) => {
    const row = document.createElement("tr");
    [voter.full_name || "—", maskMatricNumber(voter.matric_number), voter.department || "—"].forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      cell.style.padding = "14px 12px";
      row.appendChild(cell);
    });
    body.appendChild(row);
  });
  table.appendChild(body);
  tableWrapper.appendChild(table);
  votersList.appendChild(tableWrapper);
}

// ========================================
// ELECTION RESULTS
// ========================================

const resultsElectionSelect = document.getElementById(
  "results-election-select"
);

const resultsContent = document.getElementById("results-content");

let publishedResults = [];

async function printResultsReport(title, contentElement, election) {
  if (!contentElement || !election || !publishedResults.length) return;

  let registeredCount = 0;
  try {
    const { count, error } = await supabase
      .from("election_voters")
      .select("id", { count: "exact", head: true })
      .eq("election_id", election.id);
    if (error) throw error;
    registeredCount = count || 0;
  } catch (error) {
    console.error("Registered voter count could not be loaded for printing:", error);
    showMessage("Could not load the total registered voter count. Please try printing again.");
    return;
  }

  const printWindow = window.open("", "_blank", "width=1000,height=800");
  if (!printWindow) {
    showMessage("Allow pop-ups to print the results report.");
    return;
  }

  const groupedResults = new Map();
  publishedResults.forEach((result) => {
    if (!groupedResults.has(result.position_id)) {
      groupedResults.set(result.position_id, {
        title: result.position_title || "Position",
        candidates: []
      });
    }
    groupedResults.get(result.position_id).candidates.push(result);
  });

  const positionsHtml = [...groupedResults.values()].map((position) => {
    const ranked = position.candidates.map((candidate) => ({
      name: candidate.candidate_name || "Candidate",
      totalVotes: candidate.final_score == null
        ? Number(candidate.student_votes || 0)
        : Number(candidate.final_score)
    }));
    const rows = ranked.map((candidate) =>
      "<tr><td>" + escapePrintText(candidate.name) + "</td><td>" +
      candidate.totalVotes.toLocaleString(undefined, { maximumFractionDigits: 4 }) +
      "</td></tr>"
    ).join("");
    const highest = Math.max(...ranked.map((candidate) => candidate.totalVotes));
    const winners = ranked.filter((candidate) => candidate.totalVotes === highest);
    const winnerText = winners.length > 1
      ? "Tie between " + winners.map((candidate) => candidate.name).join(", ")
      : winners[0]?.name || "Not available";

    return '<section class="position"><h2>' + escapePrintText(position.title) +
      '</h2><table><thead><tr><th>Candidate</th><th>Total votes</th></tr></thead><tbody>' +
      rows + '</tbody></table><p class="winner"><strong>' +
      (winners.length > 1 ? "Winner: " : "Winner: ") + escapePrintText(winnerText) +
      '</strong></p></section>';
  }).join("");

  printWindow.document.open();
  printWindow.document.write(`<!DOCTYPE html><html><head>
    <title>${escapePrintText(title)} | VOTARA Results</title>
    <meta charset="utf-8">
    <style>
      body{font-family:Arial,sans-serif;color:#172333;margin:32px;line-height:1.45}
      .votara-letterhead{display:flex;align-items:center;gap:22px;padding:0 0 18px;margin:0 0 24px;border-bottom:3px solid #c7a35b}
      .votara-wordmark{font-family:Manrope,Arial,sans-serif;font-size:30px;font-weight:800;letter-spacing:.07em;color:#142238;white-space:nowrap}
      .votara-wordmark span,.votara-wordmark i{color:#c7a35b;font-style:normal}
      .votara-letterhead-rule{height:34px;width:1px;background:#d7dce3}
      .votara-letterhead-caption{font-size:10px;font-weight:700;letter-spacing:.18em;color:#596579}
      h1{font-size:25px;margin:0 0 6px}h2{font-size:18px;margin:24px 0 8px}
      .meta{color:#555;font-size:12px;margin:0 0 22px}
      .summary{padding:14px 18px;border:1px solid #d9dee7;margin:18px 0 24px}
      table{width:100%;border-collapse:collapse;margin:8px 0}
      th,td{text-align:left;padding:10px;border:1px solid #d9dee7}
      th{background:#f1f3f6}.winner{margin:10px 0 18px}
      @media print{body{margin:15mm}.position{break-inside:avoid}}
    </style></head><body>
    <h1>${escapePrintText(title)}</h1>
    <header class="votara-letterhead">
      <div class="votara-wordmark">VOTA<span>RA</span><i>.</i></div>
      <div class="votara-letterhead-rule"></div>
      <div class="votara-letterhead-caption">OFFICIAL ELECTION RESULTS</div>
    </header>
    <p class="meta">Official election results · Printed ${new Date().toLocaleString()}</p>
    <section class="summary">
      <p><strong>Election start time:</strong> ${escapePrintText(formatDate(election.voting_starts_at))}</p>
      <p><strong>Election close time:</strong> ${escapePrintText(formatDate(election.voting_ends_at))}</p>
      <p><strong>Total registered voters:</strong> ${registeredCount.toLocaleString()}</p>
    </section>
    ${positionsHtml}
    </body></html>`);
  printWindow.document.close();
  printWindow.focus();
  printWindow.onload = () => printWindow.print();
}

function escapePrintText(value) {
  return String(value || "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function initialiseResultsSection() {
  if (!resultsElectionSelect || !resultsContent) return;

  resultsElectionSelect.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Choose an election";
  resultsElectionSelect.appendChild(placeholder);

  const publishedElections = elections.filter(
    (election) => election.status === "published"
  );

  publishedElections.forEach((election) => {
    const option = document.createElement("option");
    option.value = election.id;
    option.textContent = election.title;
    resultsElectionSelect.appendChild(option);
  });

  if (publishedElections.length > 0) {
    resultsElectionSelect.value = publishedElections[0].id;
    loadPublishedResults(publishedElections[0].id);
  } else {
    resultsContent.innerHTML = `
      <div class="empty-state-icon">▥</div>
      <h4>No published results yet</h4>
      <p>Results will appear here after the platform owner publishes an election.</p>
    `;
  }

  resultsElectionSelect.addEventListener("change", () => {
    loadPublishedResults(resultsElectionSelect.value);
  });

  document.getElementById("print-admin-results")?.addEventListener("click", async () => {
    const election = elections.find((item) => item.id === resultsElectionSelect.value);
    if (!election) return;
    await printResultsReport(election.title || "Election", resultsContent, election);
  });
}

async function loadPublishedResults(electionId) {
  publishedResults = [];

  if (!electionId) {
    resultsContent.textContent = "Choose an election to view its results.";
    return;
  }

  resultsContent.textContent = "Loading published results...";

  try {
    const { data, error } = await supabase.rpc(
      "get_published_election_results",
      {
        p_election_id: electionId
      }
    );

    if (error) throw error;

    publishedResults = data || [];

    renderPublishedResults();
    const printButton = document.getElementById("print-admin-results");
    if (printButton) printButton.hidden = publishedResults.length === 0;

  } catch (error) {
    console.error("Results loading error:", error);

    resultsContent.textContent =
      error.message || "Unable to load election results.";
  }
}

function renderPublishedResults() {
  resultsContent.replaceChildren();

  if (publishedResults.length === 0) {
    const printButton = document.getElementById("print-admin-results");
    if (printButton) printButton.hidden = true;
    resultsContent.innerHTML = `
      <div class="empty-state-icon">▥</div>
      <h4>No results to display</h4>
      <p>This election has no approved candidates with recorded results.</p>
    `;
    return;
  }

  const groupedResults = new Map();

  publishedResults.forEach((result) => {
    if (!groupedResults.has(result.position_id)) {
      groupedResults.set(result.position_id, {
        title: result.position_title,
        candidates: []
      });
    }

    groupedResults.get(result.position_id).candidates.push(result);
  });

  groupedResults.forEach((position) => {
    const positionCard = document.createElement("div");
    positionCard.className = "admin-panel";
    positionCard.style.marginBottom = "20px";

    const heading = document.createElement("h3");
    heading.textContent = position.title;
    heading.style.marginBottom = "16px";

    positionCard.appendChild(heading);

    const tableWrapper = document.createElement("div");
    tableWrapper.style.overflowX = "auto";

    const table = document.createElement("table");
    table.style.width = "100%";
    table.style.borderCollapse = "collapse";

    const headings = [
      "Candidate",
      "Student votes",
      "Final score"
    ];

    const thead = document.createElement("thead");
    const headerRow = document.createElement("tr");

    headings.forEach((headingText) => {
      const th = document.createElement("th");
      th.textContent = headingText;
      th.style.textAlign = "left";
      th.style.padding = "12px";
      headerRow.appendChild(th);
    });

    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");

    position.candidates.forEach((candidate) => {
      const row = document.createElement("tr");

      const nameCell = document.createElement("td");
      nameCell.textContent = candidate.candidate_name;

      const votesCell = document.createElement("td");
      votesCell.textContent = Number(candidate.student_votes).toLocaleString();

      const scoreCell = document.createElement("td");

      if (candidate.final_score === null) {
        scoreCell.textContent = "Reported separately";
      } else {
        scoreCell.textContent = Number(candidate.final_score).toLocaleString(
          undefined,
          {
            maximumFractionDigits: 4
          }
        );
      }

      [nameCell, votesCell, scoreCell].forEach((cell) => {
        cell.style.padding = "14px 12px";
        cell.style.borderTop = "1px solid rgba(128,128,128,0.15)";
      });

      row.append(nameCell, votesCell, scoreCell);
      tbody.appendChild(row);
    });

    table.appendChild(tbody);
    tableWrapper.appendChild(table);
    positionCard.appendChild(tableWrapper);

    const ranked = [...position.candidates].map((candidate) => ({
      name: candidate.candidate_name || "Candidate",
      score: candidate.final_score == null ? Number(candidate.student_votes || 0) : Number(candidate.final_score)
    }));
    const highest = Math.max(...ranked.map((candidate) => candidate.score));
    const winners = ranked.filter((candidate) => candidate.score === highest);
    const winnerLine = document.createElement("p");
    winnerLine.style.marginTop = "12px";
    winnerLine.style.fontWeight = "700";
    winnerLine.textContent = winners.length > 1
      ? "Final result: Tie between " + winners.map((candidate) => candidate.name).join(", ")
      : "Final winner: " + winners[0].name;
    positionCard.appendChild(winnerLine);

    resultsContent.appendChild(positionCard);
  });
}

// ========================================
// START DASHBOARD
// ========================================

initialiseDashboard();
