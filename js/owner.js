
import { supabase } from './supabase.js';

/* =========================================
   VOTARA PLATFORM OWNER
========================================= */

const $ = (id) => document.getElementById(id);

let organisations = [];
let ownerUser = null;

const setMessage = (id, message, type = '') => {
    const element = $(id);
    if (!element) return;

    element.textContent = message;
    element.dataset.state = type;
};

const escapeHTML = (value = '') =>
    String(value).replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);

function maskOwnerMatricNumber(value) {
    const matric = String(value || '').trim();
    if (!matric) return '—';
    if (matric.length <= 3) return '•'.repeat(matric.length);
    return '•'.repeat(Math.max(4, matric.length - 3)) + matric.slice(-3);
}

async function loadOwnerUnverifiedVoters() {
    const container = $('owner-unverified-voters-list');
    const countElement = $('owner-unverified-voter-count');
    if (!container) return;

    container.textContent = 'Loading unverified voter registrations...';
    if (countElement) countElement.textContent = '…';

    try {
        const { data, error } = await supabase
            .from('election_voters')
            .select('id, full_name, matric_number, department, registered_at, election_id, elections(title)')
            .is('email_verified_at', null)
            .order('registered_at', { ascending: false });

        if (error) throw error;
        const voters = data || [];
        if (countElement) countElement.textContent = voters.length.toLocaleString();
        container.replaceChildren();

        if (!voters.length) {
            container.textContent = 'There are currently no unverified voter registrations.';
            return;
        }

        const wrapper = document.createElement('div');
        wrapper.style.overflowX = 'auto';
        const table = document.createElement('table');
        table.className = 'owner-data-table';
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        ['Voter name', 'Matric number', 'Department', 'Election', 'Registered'].forEach((label) => {
            const th = document.createElement('th');
            th.textContent = label;
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        voters.forEach((voter) => {
            const row = document.createElement('tr');
            [
                voter.full_name || '—',
                maskOwnerMatricNumber(voter.matric_number),
                voter.department || '—',
                voter.elections?.title || 'Election',
                voter.registered_at
                    ? new Date(voter.registered_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })
                    : '—'
            ].forEach((value) => {
                const cell = document.createElement('td');
                cell.textContent = value;
                row.appendChild(cell);
            });
            tbody.appendChild(row);
        });
        table.appendChild(tbody);
        wrapper.appendChild(table);
        container.appendChild(wrapper);
    } catch (error) {
        console.error('Owner unverified voter loading failed:', error);
        container.textContent = error.message || 'Could not load unverified voter registrations.';
        if (countElement) countElement.textContent = '—';
    }
}

/* =========================================
   OWNER ACCESS PROTECTION
========================================= */

async function protectOwnerDashboard() {
    const { data: { user }, error: authError } =
        await supabase.auth.getUser();

    if (authError || !user) {
        window.location.replace('./login.html');
        return false;
    }

    ownerUser = user;

    const { data, error } = await supabase.rpc('get_admin_access');

    if (error) {
        console.error('Owner access check failed:', error);
        alert('Unable to verify platform access. Please sign in again.');

        await supabase.auth.signOut();
        window.location.replace('./login.html');
        return false;
    }

    const access = Array.isArray(data) ? data[0] : data;

    if (!access || access.access_role !== 'platform_owner') {
        alert('You do not have platform owner access.');
        await supabase.auth.signOut();
        window.location.replace('./login.html');
        return false;
    }

    document.body.classList.add('owner-authorised');

    return true;
}

/* =========================================
   NAVIGATION
========================================= */

function setupNavigation() {
    const links = document.querySelectorAll('.owner-nav-link');

    if (!links.length) return;

    links.forEach((link) => {
        link.addEventListener('click', () => {
            links.forEach((item) => item.classList.remove('active'));
            link.classList.add('active');
        });
    });

    const sections = [...links]
        .map((link) => $(link.dataset.section))
        .filter(Boolean);

    if (!('IntersectionObserver' in window) || !sections.length) return;

    const observer = new IntersectionObserver((entries) => {
        const visible = entries
            .filter((entry) => entry.isIntersecting)
            .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

        if (!visible) return;

        links.forEach((link) => {
            link.classList.toggle(
                'active',
                link.dataset.section === visible.target.id
            );
        });
    }, {
        rootMargin: '-20% 0px -65% 0px',
        threshold: [0, 0.15, 0.35, 0.6]
    });

    sections.forEach((section) => observer.observe(section));
}

/* =========================================
   SIGN OUT
========================================= */

function setupSignOut() {
    $('owner-signout')?.addEventListener('click', async () => {
        const button = $('owner-signout');

        if (button) {
            button.disabled = true;
            button.textContent = 'Signing out...';
        }

        const { error } = await supabase.auth.signOut();

        if (error) {
            console.error('Sign out failed:', error);

            if (button) {
                button.disabled = false;
                button.textContent = 'Sign out';
            }

            alert('Could not sign out. Please try again.');
            return;
        }

        window.location.replace('./login.html');
    });
}

/* =========================================
   ORGANISATIONS
========================================= */

async function loadOrganisations() {
    const list = $('organisations-list');

    if (list) {
        list.innerHTML = '<p class="owner-loading">Loading organisations...</p>';
    }

    const { data, error } = await supabase
        .from('organisations')
        .select('id, name, slug, description, created_at')
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Organisation loading error:', error);

        if (list) {
            list.innerHTML = '<p>Could not load organisations. Please refresh.</p>';
        }

        return;
    }

    organisations = data || [];

    const count = $('organisation-count');
    if (count) count.textContent = organisations.length;

    renderOrganisations();
    populateOrganisationDropdown();
}

function renderOrganisations() {
    const container = $('organisations-list');
    if (!container) return;

    if (!organisations.length) {
        container.innerHTML = `
            <p>No organisations have been created yet.
            Use "Add organisation" to create your first workspace.</p>
        `;
        return;
    }

    container.innerHTML = organisations.map((organisation) => `
        <article class="owner-list-item">
            <div>
                <h3>${escapeHTML(organisation.name)}</h3>
                <p>${escapeHTML(organisation.description || 'No description provided')}</p>
                <small>/${escapeHTML(organisation.slug)}</small>
            </div>
            <span class="owner-status">Organisation</span>
        </article>
    `).join('');
}

function populateOrganisationDropdown() {
    const select = $('admin-invite-organisation');
    if (!select) return;

    const currentValue = select.value;

    select.innerHTML = `
        <option value="">Select an organisation</option>
        ${organisations.map((organisation) => `
            <option value="${escapeHTML(organisation.id)}">
                ${escapeHTML(organisation.name)}
            </option>
        `).join('')}
    `;

    if (organisations.some((organisation) => organisation.id === currentValue)) {
        select.value = currentValue;
    }
}

/* =========================================
   ORGANISATION MODAL
========================================= */

function setupOrganisationModal() {
    const modal = $('organisation-modal');
    const form = $('organisation-form');

    if (!modal || !form) return;

    const open = () => {
        modal.hidden = false;
        $('organisation-name')?.focus();
    };

    const close = () => {
        modal.hidden = true;
        form.reset();
        setMessage('organisation-form-message', '');
    };

    $('add-organisation-button')?.addEventListener('click', open);
    $('close-organisation-modal')?.addEventListener('click', close);
    $('cancel-organisation')?.addEventListener('click', close);

    modal.addEventListener('click', (event) => {
        if (event.target === modal) close();
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !modal.hidden) {
            close();
        }
    });

    $('organisation-name')?.addEventListener('input', (event) => {
        const slug = event.target.value
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');

        const slugInput = $('organisation-slug');
        if (slugInput) slugInput.value = slug;
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        const button = $('save-organisation');
        if (!button) return;

        const organisationName = $('organisation-name')?.value.trim() || '';
        const organisationSlug = $('organisation-slug')?.value.trim() || '';
        const organisationDescription =
            $('organisation-description')?.value.trim() || '';

        if (!organisationName || !organisationSlug) {
            setMessage(
                'organisation-form-message',
                'Enter an organisation name and URL identifier.',
                'error'
            );
            return;
        }

        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(organisationSlug)) {
            setMessage(
                'organisation-form-message',
                'Use lowercase letters, numbers and single hyphens.',
                'error'
            );
            return;
        }

        button.disabled = true;
        button.textContent = 'Creating...';

        try {
            const { error } = await supabase.rpc('create_organisation', {
                organisation_name: organisationName,
                organisation_slug: organisationSlug,
                organisation_description: organisationDescription || null
            });

            if (error) throw error;

            setMessage(
                'organisation-form-message',
                'Organisation created successfully.',
                'success'
            );

            await loadOrganisations();

            setTimeout(close, 900);

        } catch (error) {
            console.error('Organisation creation failed:', error);

            setMessage(
                'organisation-form-message',
                error.message || 'Could not create organisation.',
                'error'
            );

        } finally {
            button.disabled = false;
            button.textContent = 'Create organisation';
        }
    });
}

/* =========================================
   ADMINISTRATOR INVITATIONS
========================================= */

function setupAdminInvitation() {
    const form = $('admin-invitation-form');
    if (!form) return;

    form.addEventListener('submit', async (event) => {
        event.preventDefault();

        const button = $('send-admin-invitation');
        if (!button) return;

        const email = $('admin-invite-email')?.value.trim() || '';
        const organisationId = $('admin-invite-organisation')?.value || '';

        if (!organisationId || !email) {
            setMessage(
                'admin-invitation-message',
                'Select an organisation and enter an email address.',
                'error'
            );
            return;
        }

        button.disabled = true;
        button.textContent = 'Sending...';

        setMessage('admin-invitation-message', 'Sending invitation...');

        try {
            const { data, error } = await supabase.functions.invoke(
                'invite-tenant-admin',
                {
                    body: {
                        email,
                        organisation_id: organisationId
                    }
                }
            );

            if (error) throw error;

            setMessage(
                'admin-invitation-message',
                data?.message || 'Invitation sent successfully.',
                'success'
            );

            $('admin-invite-email').value = '';

            await loadAdministrators();

        } catch (error) {
            console.error('Invitation failed:', error);

            setMessage(
                'admin-invitation-message',
                error.message || 'Invitation could not be sent.',
                'error'
            );

        } finally {
            button.disabled = false;
            button.innerHTML = 'Send invitation <span>→</span>';
        }
    });
}

/* =========================================
   ADMINISTRATOR DIRECTORY
========================================= */

async function loadAdministrators() {
    const container = $('administrators-content');
    const countElement = $('administrator-count');

    if (!container) return;

    container.innerHTML = '<p class="owner-loading">Loading administrators...</p>';

    const { data: members, error } = await supabase
        .from('organisation_members')
        .select('id, organisation_id, user_id, role, created_at')
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Administrator loading error:', error);
        container.innerHTML = '<p>Unable to load administrators.</p>';
        return;
    }

    const { data: organisationRows, error: orgError } = await supabase
        .from('organisations')
        .select('id, name');

    if (orgError) {
        console.error('Organisation lookup error:', orgError);
        container.innerHTML = '<p>Unable to load organisation details.</p>';
        return;
    }

    const orgMap = new Map(
        (organisationRows || []).map((organisation) => [
            organisation.id,
            organisation.name
        ])
    );

    const rows = members || [];

    if (countElement) {
        countElement.textContent = rows.length;
    }

    container.replaceChildren();

    if (!rows.length) {
        container.innerHTML = '<p>No administrators have been assigned yet.</p>';
        return;
    }

    const table = document.createElement('table');
    table.className = 'owner-data-table';

    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');

    ['User ID', 'Organisation', 'Role', 'Date added', 'Access'].forEach((label) => {
        const th = document.createElement('th');
        th.textContent = label;
        headerRow.appendChild(th);
    });

    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');

    rows.forEach((member) => {
        const row = document.createElement('tr');

        const values = [
            member.user_id,
            orgMap.get(member.organisation_id) || 'Unknown organisation',
            (member.role || '').replaceAll('_', ' '),
            member.created_at
                ? new Date(member.created_at).toLocaleDateString()
                : 'N/A'
        ];

        values.forEach((value) => {
            const td = document.createElement('td');
            td.textContent = value ?? '';
            row.appendChild(td);
        });

        const actionCell = document.createElement('td');
        if (member.role === 'tenant_admin') {
            const removeButton = document.createElement('button');
            removeButton.type = 'button';
            removeButton.className = 'owner-button owner-button-danger owner-remove-admin';
            removeButton.textContent = 'Remove access';
            removeButton.addEventListener('click', () => removeTenantAdmin(member, removeButton));
            actionCell.appendChild(removeButton);
        } else {
            actionCell.textContent = 'No action';
        }
        row.appendChild(actionCell);

        tbody.appendChild(row);
    });

    table.appendChild(tbody);
    container.appendChild(table);
}

async function removeTenantAdmin(member, button) {
    const organisationName = organisations.find((item) => item.id === member.organisation_id)?.name || 'this organisation';
    const confirmed = window.confirm(
        'Remove tenant-admin access for this account in ' + organisationName + '? The user account itself will not be deleted.'
    );
    if (!confirmed) return;

    button.disabled = true;
    button.textContent = 'Removing...';

    try {
        const { error } = await supabase.rpc('remove_tenant_admin', {
            p_membership_id: member.id
        });
        if (error) throw error;

        await loadAdministrators();
        setMessage('admin-invitation-message', 'Tenant-admin access removed successfully.', 'success');
    } catch (error) {
        console.error('Tenant-admin removal failed:', error);
        window.alert(error.message || 'Could not remove tenant-admin access.');
        button.disabled = false;
        button.textContent = 'Remove access';
    }
}


// ========================================
// RESULT SETTINGS, POSITION RULES AND PRIVATE JUDGE SCORES
// ========================================

let ownerPositions = [];
let ownerPositionRules = [];
let ownerJudgeScoreRows = [];

function ownerResultsCanConfigure() {
    return selectedOwnerElection &&
        ['draft', 'scheduled', 'registration_open', 'ready_to_start', 'collating'].includes(selectedOwnerElection.status);
}

function updateOwnerWeightFields() {
    const weighted = $('owner-calculation-method')?.value === 'weighted';
    document.querySelectorAll('.owner-weight-field').forEach((field) => {
        field.hidden = !weighted;
    });
}

function updateOwnerScoringLimitLabel() {
    const mode = $('owner-scoring-mode')?.value;
    const label = $('owner-scoring-limit-label');
    if (label) label.textContent = mode === 'per_position'
        ? 'Total points pool for this position'
        : 'Maximum points per candidate';
}

async function loadOwnerResultConfiguration(election) {
    const panel = $('owner-result-settings');
    const scorePanel = $('owner-judge-score-entry');
    if (!election || !panel || !scorePanel) return;

    panel.hidden = !ownerResultsCanConfigure();
    scorePanel.hidden = election.status !== 'collating';

    const [settingsResult, positionsResult] = await Promise.all([
        supabase.rpc('get_election_result_settings', { p_election_id: election.id }),
        supabase.from('positions')
            .select('id, title, display_order')
            .eq('election_id', election.id)
            .order('display_order', { ascending: true })
    ]);

    if (settingsResult.error) throw settingsResult.error;
    if (positionsResult.error) throw positionsResult.error;

    const setting = Array.isArray(settingsResult.data) ? settingsResult.data[0] : settingsResult.data;
    $('owner-calculation-method').value = setting?.calculation_method || '';
    $('owner-student-weight').value = setting?.student_weight ?? '';
    $('owner-judge-weight').value = setting?.judge_weight ?? '';
    updateOwnerWeightFields();

    ownerPositions = positionsResult.data || [];
    const positionSelect = $('owner-judging-position');
    positionSelect.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = ownerPositions.length ? 'Choose a position' : 'No positions created';
    positionSelect.appendChild(placeholder);
    ownerPositions.forEach((position) => {
        const option = document.createElement('option');
        option.value = position.id;
        option.textContent = position.title;
        positionSelect.appendChild(option);
    });

    if (ownerPositions.length) {
        const rulesResult = await supabase.rpc('get_position_judging_rules', {
            p_election_id: election.id
        });
        if (rulesResult.error) throw rulesResult.error;
        ownerPositionRules = rulesResult.data || [];
        positionSelect.value = ownerPositions[0].id;
        loadOwnerPositionRuleIntoForm();
    } else {
        ownerPositionRules = [];
    }

    if (scorePanel && !scorePanel.hidden) {
        await loadOwnerJudgeScores();
    }
}

function loadOwnerPositionRuleIntoForm() {
    const positionId = $('owner-judging-position')?.value;
    const rule = ownerPositionRules.find((item) => item.position_id === positionId);
    $('owner-judging-enabled').checked = Boolean(rule?.judging_enabled);
    $('owner-scoring-mode').value = rule?.scoring_mode || 'per_candidate';
    $('owner-scoring-limit').value = rule?.scoring_mode === 'per_position'
        ? (rule.position_points_pool ?? '')
        : (rule?.max_points_per_candidate ?? '');
    updateOwnerScoringLimitLabel();
}

async function saveOwnerResultSettings() {
    const election = selectedOwnerElection;
    if (!election || !ownerResultsCanConfigure()) return;

    const method = $('owner-calculation-method').value;
    if (!method) {
        setMessage('owner-result-settings-message', 'Choose a calculation method.', 'error');
        return;
    }

    const studentWeight = $('owner-student-weight').value;
    const judgeWeight = $('owner-judge-weight').value;
    if (method === 'weighted' &&
        (studentWeight === '' || judgeWeight === '' ||
         Number(studentWeight) < 0 || Number(judgeWeight) < 0 ||
         Number(studentWeight) + Number(judgeWeight) !== 100)) {
        setMessage('owner-result-settings-message', 'Student and judge weights must be non-negative and total exactly 100%.', 'error');
        return;
    }

    const button = $('save-owner-result-settings');
    button.disabled = true;
    button.textContent = 'Saving...';
    try {
        const { error } = await supabase.rpc('configure_election_results', {
            p_election_id: election.id,
            p_calculation_method: method,
            p_student_weight: method === 'weighted' ? Number(studentWeight) : null,
            p_judge_weight: method === 'weighted' ? Number(judgeWeight) : null
        });
        if (error) throw error;
        setMessage('owner-result-settings-message', 'Calculation settings saved.', 'success');
    } catch (error) {
        setMessage('owner-result-settings-message', error.message || 'Could not save calculation settings.', 'error');
    } finally {
        button.disabled = false;
        button.textContent = 'Save calculation settings';
    }
}

async function saveOwnerPositionRule() {
    const election = selectedOwnerElection;
    if (!election || !ownerResultsCanConfigure()) return;

    const positionId = $('owner-judging-position').value;
    if (!positionId) {
        setMessage('owner-position-rule-message', 'Choose a position first.', 'error');
        return;
    }

    const enabled = $('owner-judging-enabled').checked;
    const mode = $('owner-scoring-mode').value;
    const limitValue = $('owner-scoring-limit').value;
    if (enabled && (limitValue === '' || !Number.isFinite(Number(limitValue)) || Number(limitValue) <= 0)) {
        setMessage('owner-position-rule-message', 'Enter a positive scoring limit.', 'error');
        return;
    }

    const button = $('save-owner-position-rule');
    button.disabled = true;
    button.textContent = 'Saving...';
    try {
        const { error } = await supabase.rpc('configure_position_judging', {
            p_election_id: election.id,
            p_position_id: positionId,
            p_judging_enabled: enabled,
            p_scoring_mode: enabled ? mode : null,
            p_max_points_per_candidate: enabled && mode === 'per_candidate' ? Number(limitValue) : null,
            p_position_points_pool: enabled && mode === 'per_position' ? Number(limitValue) : null
        });
        if (error) throw error;

        const existingIndex = ownerPositionRules.findIndex((item) => item.position_id === positionId);
        const updatedRule = {
            position_id: positionId,
            judging_enabled: enabled,
            scoring_mode: enabled ? mode : null,
            max_points_per_candidate: enabled && mode === 'per_candidate' ? Number(limitValue) : null,
            position_points_pool: enabled && mode === 'per_position' ? Number(limitValue) : null
        };
        if (existingIndex >= 0) ownerPositionRules[existingIndex] = updatedRule;
        else ownerPositionRules.push(updatedRule);

        setMessage('owner-position-rule-message', 'Position judging rule saved.', 'success');
    } catch (error) {
        setMessage('owner-position-rule-message', error.message || 'Could not save position rule.', 'error');
    } finally {
        button.disabled = false;
        button.textContent = 'Save position rule';
    }
}

async function loadOwnerJudgeScores() {
    const container = $('owner-judge-score-list');
    const election = selectedOwnerElection;
    if (!container || !election) return;

    container.textContent = 'Loading private judge scores...';
    try {
        const { data, error } = await supabase.rpc('get_judge_scores', {
            p_election_id: election.id
        });
        if (error) throw error;
        ownerJudgeScoreRows = data || [];
        renderOwnerJudgeScores();
    } catch (error) {
        container.textContent = error.message || 'Unable to load judge scores.';
    }
}

function renderOwnerJudgeScores() {
    const container = $('owner-judge-score-list');
    if (!container) return;
    container.replaceChildren();

    if (!ownerJudgeScoreRows.length) {
        container.textContent = 'No approved candidates are in positions with judging enabled.';
        return;
    }

    const tableWrap = document.createElement('div');
    tableWrap.style.overflowX = 'auto';
    const table = document.createElement('table');
    table.className = 'owner-data-table';
    const head = document.createElement('thead');
    const headRow = document.createElement('tr');
    ['Position', 'Candidate', 'Score', 'Entry status', 'Action'].forEach((label) => {
        const th = document.createElement('th');
        th.textContent = label;
        headRow.appendChild(th);
    });
    head.appendChild(headRow);
    table.appendChild(head);

    const body = document.createElement('tbody');
    ownerJudgeScoreRows.forEach((item) => {
        const row = document.createElement('tr');
        const positionCell = document.createElement('td');
        positionCell.textContent = item.position_title;
        const candidateCell = document.createElement('td');
        candidateCell.textContent = item.candidate_name;

        const scoreCell = document.createElement('td');
        const input = document.createElement('input');
        input.type = 'number';
        input.min = '0';
        input.step = '0.01';
        input.value = item.updated_at ? String(item.score) : '';
        input.placeholder = 'Enter score';
        input.setAttribute('aria-label', 'Judge score for ' + item.candidate_name);
        input.className = 'owner-score-input';
        scoreCell.appendChild(input);

        const statusCell = document.createElement('td');
        statusCell.textContent = item.updated_at ? 'Entered' : 'Missing';

        const actionCell = document.createElement('td');
        const saveButton = document.createElement('button');
        saveButton.type = 'button';
        saveButton.className = 'owner-button owner-button-secondary';
        saveButton.textContent = 'Save score';
        saveButton.addEventListener('click', async () => {
            if (input.value === '' || !Number.isFinite(Number(input.value)) || Number(input.value) < 0) {
                setMessage('owner-judge-score-message', 'Enter a valid score of zero or greater.', 'error');
                return;
            }
            saveButton.disabled = true;
            saveButton.textContent = 'Saving...';
            try {
                const { error } = await supabase.rpc('enter_judge_score', {
                    p_election_id: selectedOwnerElection.id,
                    p_position_id: item.position_id,
                    p_candidate_id: item.candidate_id,
                    p_score: Number(input.value)
                });
                if (error) throw error;
                setMessage('owner-judge-score-message', 'Score saved for ' + item.candidate_name + '.', 'success');
                await loadOwnerJudgeScores();
            } catch (error) {
                setMessage('owner-judge-score-message', error.message || 'Could not save judge score.', 'error');
            } finally {
                saveButton.disabled = false;
                saveButton.textContent = 'Save score';
            }
        });
        actionCell.appendChild(saveButton);
        row.append(positionCell, candidateCell, scoreCell, statusCell, actionCell);
        body.appendChild(row);
    });
    table.appendChild(body);
    tableWrap.appendChild(table);
    container.appendChild(tableWrap);
}

function setupOwnerResultConfiguration() {
    $('owner-calculation-method')?.addEventListener('change', updateOwnerWeightFields);
    $('owner-scoring-mode')?.addEventListener('change', updateOwnerScoringLimitLabel);
    $('owner-judging-position')?.addEventListener('change', loadOwnerPositionRuleIntoForm);
    $('save-owner-result-settings')?.addEventListener('click', saveOwnerResultSettings);
    $('save-owner-position-rule')?.addEventListener('click', saveOwnerPositionRule);
    $('refresh-owner-judge-scores')?.addEventListener('click', loadOwnerJudgeScores);
}

/* =========================================
   RESULTS PUBLICATION
========================================= */

let ownerElectionRows = [];
let ownerPreviewRows = [];
let ownerPublishedRows = [];
let selectedOwnerElection = null;

function setOwnerResultsMessage(message, type = '') {
    const element = $('owner-results-status');
    if (!element) return;
    element.textContent = message;
    element.dataset.state = type;
}

async function getOwnerRegisteredVoterCount(electionId) {
    const { count, error } = await supabase
        .from('election_voters')
        .select('id', { count: 'exact', head: true })
        .eq('election_id', electionId);
    if (error) throw error;
    return count || 0;
}

function ownerPrintDate(value) {
    return value ? new Date(value).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded';
}

function ownerWinnerSummary(rows) {
    const groups = new Map();
    (rows || []).forEach((row) => {
        if (!groups.has(row.position_id)) groups.set(row.position_id, { title: row.position_title || 'Position', rows: [] });
        groups.get(row.position_id).rows.push(row);
    });
    return [...groups.values()].map((group) => {
        const ranked = group.rows.map((row) => ({
            name: row.candidate_name || 'Candidate',
            score: row.final_score == null ? Number(row.student_votes || 0) : Number(row.final_score)
        }));
        const highest = Math.max(...ranked.map((item) => item.score));
        const winners = ranked.filter((item) => item.score === highest);
        return { position: group.title, winner: winners.map((item) => item.name).join(', '), tied: winners.length > 1 };
    });
}

async function printOwnerResultsReport(title, contentElement) {
    if (!contentElement || !contentElement.children.length || !selectedOwnerElection) return;
    const printWindow = window.open('', '_blank', 'width=1000,height=800');
    if (!printWindow) {
        setOwnerResultsMessage('Allow pop-ups to print the official results report.', 'error');
        return;
    }
    try {
        const registeredCount = await getOwnerRegisteredVoterCount(selectedOwnerElection.id);
        const report = contentElement.cloneNode(true);
        report.querySelectorAll('button').forEach((button) => button.remove());
        const rows = selectedOwnerElection.status === 'published' ? ownerPublishedRows : ownerPreviewRows;
        const winners = ownerWinnerSummary(rows);
        const winnerHtml = winners.map((item) => '<p><strong>' +
            (item.tied ? 'Tie for ' : 'Winner for ') + escapeOwnerPrintText(item.position) +
            ':</strong> ' + escapeOwnerPrintText(item.winner) + '</p>').join('');
        const summary = '<section class="print-summary"><p><strong>Election:</strong> ' +
            escapeOwnerPrintText(selectedOwnerElection.title || title) +
            '</p><p><strong>Voting started:</strong> ' + escapeOwnerPrintText(ownerPrintDate(selectedOwnerElection.voting_starts_at)) +
            '</p><p><strong>Voting ended:</strong> ' + escapeOwnerPrintText(ownerPrintDate(selectedOwnerElection.voting_ends_at)) +
            '</p><p><strong>Total registered voters:</strong> ' + registeredCount.toLocaleString() +
            '</p><h3>Final winners</h3>' + winnerHtml + '</section>';
        printWindow.document.open();
        printWindow.document.write(`<!DOCTYPE html><html><head><title>${escapeOwnerPrintText(title)} | VOTARA Results</title>
          <meta charset="utf-8"><style>
          body{font-family:Arial,sans-serif;color:#172333;margin:32px;}h1{font-size:24px;margin:0 0 6px;}.votara-letterhead{display:flex;align-items:center;gap:22px;padding:0 0 18px;margin:0 0 24px;border-bottom:3px solid #c7a35b}
      .votara-wordmark{font-family:Manrope,Arial,sans-serif;font-size:30px;font-weight:800;letter-spacing:.07em;color:#142238;white-space:nowrap}
      .votara-wordmark span,.votara-wordmark i{color:#c7a35b;font-style:normal}
      .votara-letterhead-rule{height:34px;width:1px;background:#d7dce3}
      .votara-letterhead-caption{font-size:10px;font-weight:700;letter-spacing:.18em;color:#596579}
      
          .print-meta{color:#555;margin:0 0 24px;font-size:12px;}h3{margin:18px 0 10px;}
          table{width:100%;border-collapse:collapse;margin:8px 0 22px;}th,td{text-align:left;padding:10px;border:1px solid #d9dee7;}
          th{background:#f1f3f6;}.print-summary{margin-bottom:22px;}@media print{body{margin:15mm;}tr{break-inside:avoid;}}
          </style></head><body><h1>${escapeOwnerPrintText(title)}</h1>
          <header class="votara-letterhead">
      <div class="votara-wordmark">VOTA<span>RA</span><i>.</i></div>
      <div class="votara-letterhead-rule"></div>
      <div class="votara-letterhead-caption">OFFICIAL ELECTION RESULTS</div>
    </header><p class="print-meta">Official election results · Printed ${new Date().toLocaleString()}</p>
          ${summary}${report.innerHTML}</body></html>`);
        printWindow.document.close();
        printWindow.focus();
        printWindow.onload = () => printWindow.print();
    } catch (error) {
        printWindow.close();
        setOwnerResultsMessage(error.message || 'Could not load the registered voter total for printing.', 'error');
    }
}

function escapeOwnerPrintText(value) {
    return String(value || '').replace(/[&<>"']/g, (character) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

function renderPublishedOwnerResults(rows) {
    const container = $('owner-results-preview');
    if (!container) return;
    container.replaceChildren();
    if (!rows.length) {
        container.textContent = 'No published result rows are available for this election.';
        return;
    }
    const methodLabels = {
        student_only: 'Student votes only',
        direct_addition: 'Student votes + judge points',
        weighted: 'Weighted student and judge scores',
        separate: 'Student and judge results reported separately'
    };
    const summary = document.createElement('p');
    summary.textContent = 'Calculation method: ' + (methodLabels[rows[0].calculation_method] || rows[0].calculation_method || 'Not specified');
    container.appendChild(summary);
    const groups = new Map();
    rows.forEach((result) => {
        if (!groups.has(result.position_id)) groups.set(result.position_id, { title: result.position_title || 'Position', rows: [] });
        groups.get(result.position_id).rows.push(result);
    });
    groups.forEach((group) => {
        const wrapper = document.createElement('section');
        wrapper.className = 'owner-panel';
        wrapper.style.marginTop = '18px';
        const heading = document.createElement('h3');
        heading.textContent = group.title;
        wrapper.appendChild(heading);
        const tableWrap = document.createElement('div');
        tableWrap.style.overflowX = 'auto';
        const table = document.createElement('table');
        table.className = 'owner-data-table';
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        ['Candidate', 'Student votes', 'Final score'].forEach((label) => {
            const th = document.createElement('th'); th.textContent = label; headRow.appendChild(th);
        });
        thead.appendChild(headRow); table.appendChild(thead);
        const tbody = document.createElement('tbody');
        group.rows.forEach((result) => {
            const row = document.createElement('tr');
            [result.candidate_name || 'Candidate', Number(result.student_votes || 0).toLocaleString(),
             result.final_score == null ? 'Reported separately' : Number(result.final_score).toLocaleString(undefined, { maximumFractionDigits: 4 })]
                .forEach((value) => { const td = document.createElement('td'); td.textContent = value; row.appendChild(td); });
            tbody.appendChild(row);
        });
        table.appendChild(tbody); tableWrap.appendChild(table); wrapper.appendChild(tableWrap);
        const ranked = group.rows.map((result) => ({
            name: result.candidate_name || 'Candidate',
            score: result.final_score == null ? Number(result.student_votes || 0) : Number(result.final_score)
        }));
        const highest = Math.max(...ranked.map((item) => item.score));
        const winners = ranked.filter((item) => item.score === highest);
        const winnerLine = document.createElement('p');
        winnerLine.style.fontWeight = '700';
        winnerLine.textContent = winners.length > 1
            ? 'Final result: Tie between ' + winners.map((item) => item.name).join(', ')
            : 'Final winner: ' + winners[0].name;
        wrapper.appendChild(winnerLine);
        container.appendChild(wrapper);
    });
}

async function loadPublishedOwnerResults(election) {
    const button = $('print-owner-results');
    const container = $('owner-results-preview');
    if (button) button.hidden = true;
    if (!election || election.status !== 'published') return;
    container.textContent = 'Loading official published results...';
    try {
        const { data, error } = await supabase.rpc('get_published_election_results', { p_election_id: election.id });
        if (error) throw error;
        ownerPublishedRows = data || [];
        renderPublishedOwnerResults(ownerPublishedRows);
        if (button) button.hidden = !ownerPublishedRows.length;
    } catch (error) {
        console.error('Published owner results loading failed:', error);
        container.textContent = error.message || 'Unable to load official published results.';
    }
}

function renderOwnerResultsPreview(rows) {
    const container = $('owner-results-preview');
    if (!container) return;

    container.replaceChildren();

    if (!rows.length) {
        const empty = document.createElement('p');
        empty.textContent = 'No candidate result rows were returned for this election.';
        container.appendChild(empty);
        return;
    }

    const groups = new Map();
    rows.forEach((row) => {
        if (!groups.has(row.position_id)) {
            groups.set(row.position_id, {
                title: row.position_title || 'Position',
                rows: []
            });
        }
        groups.get(row.position_id).rows.push(row);
    });

    groups.forEach((group) => {
        const wrapper = document.createElement('section');
        wrapper.className = 'owner-panel';
        wrapper.style.marginTop = '18px';

        const heading = document.createElement('h3');
        heading.textContent = group.title;
        wrapper.appendChild(heading);

        const tableWrap = document.createElement('div');
        tableWrap.style.overflowX = 'auto';

        const table = document.createElement('table');
        table.className = 'owner-data-table';

        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        ['Candidate', 'Student votes', 'Judge score', 'Final score'].forEach((label) => {
            const th = document.createElement('th');
            th.textContent = label;
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        group.rows.forEach((result) => {
            const row = document.createElement('tr');
            const values = [
                result.candidate_name || 'Candidate',
                Number(result.student_votes || 0).toLocaleString(),
                result.judge_score == null ? 'Not applicable' : Number(result.judge_score).toLocaleString(),
                result.final_score == null ? 'Reported separately' : Number(result.final_score).toLocaleString(undefined, { maximumFractionDigits: 4 })
            ];
            values.forEach((value) => {
                const td = document.createElement('td');
                td.textContent = value;
                row.appendChild(td);
            });
            tbody.appendChild(row);
        });
        table.appendChild(tbody);
        tableWrap.appendChild(table);
        wrapper.appendChild(tableWrap);
        const ranked = group.rows.map((result) => ({
            name: result.candidate_name || 'Candidate',
            score: result.final_score == null ? Number(result.student_votes || 0) : Number(result.final_score)
        }));
        const highest = Math.max(...ranked.map((item) => item.score));
        const winners = ranked.filter((item) => item.score === highest);
        const winnerLine = document.createElement('p');
        winnerLine.style.fontWeight = '700';
        winnerLine.textContent = winners.length > 1
            ? 'Final result: Tie between ' + winners.map((item) => item.name).join(', ')
            : 'Final winner: ' + winners[0].name;
        wrapper.appendChild(winnerLine);
        container.appendChild(wrapper);
    });
}

function updateOwnerResultsControls() {
    const select = $('owner-results-election');
    const collateButton = $('collate-results-button');
    const publishButton = $('publish-results-button');
    const election = ownerElectionRows.find((item) => item.id === select?.value);
    selectedOwnerElection = election || null;

    if (collateButton) collateButton.disabled = !election || election.status !== 'collating';
    if (publishButton) publishButton.disabled =
        !election || election.status !== 'collating' || ownerPreviewRows.length === 0;

    if (!election) {
        setOwnerResultsMessage('Select an election to begin.');
    } else if (election.status === 'published') {
        setOwnerResultsMessage('Results have already been published. This release cannot be overwritten.');
    } else if (election.status === 'collating') {
        setOwnerResultsMessage('Election is ready for collation and review.');
    } else {
        setOwnerResultsMessage('Current election status: ' + (election.status || 'unknown') + '. Move it to collating before releasing results.');
    }
}

async function loadOwnerResultsElections() {
    const select = $('owner-results-election');
    const preview = $('owner-results-preview');
    if (!select || !preview) return;

    select.disabled = true;
    select.innerHTML = '<option value="">Loading elections...</option>';
    preview.textContent = 'Loading election records...';
    ownerPreviewRows = [];

    try {
        const { data, error } = await supabase
            .from('elections')
            .select('id, title, status, voting_starts_at, voting_ends_at, organisation_id, is_archived, archived_at')
            .order('created_at', { ascending: false });

        if (error) throw error;

        ownerElectionRows = data || [];
        renderOwnerElectionManagement();
        select.replaceChildren();

        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = 'Choose an election';
        select.appendChild(placeholder);

        ownerElectionRows.forEach((election) => {
            const option = document.createElement('option');
            option.value = election.id;
            option.textContent = (election.title || 'Untitled election') +
                ' · ' + (election.status || 'unknown').replaceAll('_', ' ');
            select.appendChild(option);
        });

        if (!ownerElectionRows.length) {
            preview.textContent = 'No elections were found.';
        } else {
            preview.textContent = 'Choose an election to review its results.';
        }

        select.disabled = false;
        updateOwnerResultsControls();
    } catch (error) {
        console.error('Owner election results loading failed:', error);
        preview.textContent = error.message || 'Could not load elections.';
        setOwnerResultsMessage('Unable to load elections. Check owner access and election read permissions.', 'error');
    }
}

function renderOwnerElectionManagement() {
    const container = $('owner-election-management-list');
    if (!container) return;
    container.replaceChildren();
    if (!ownerElectionRows.length) {
        container.textContent = 'No elections have been created yet.';
        return;
    }
    const tableWrap = document.createElement('div');
    tableWrap.style.overflowX = 'auto';
    const table = document.createElement('table');
    table.className = 'owner-data-table';
    const head = document.createElement('thead');
    const headRow = document.createElement('tr');
    ['Election', 'Organisation ID', 'Status', 'Voting starts', 'Record state', 'Actions'].forEach((label) => {
        const th = document.createElement('th');
        th.textContent = label;
        headRow.appendChild(th);
    });
    head.appendChild(headRow);
    table.appendChild(head);
    const body = document.createElement('tbody');
    ownerElectionRows.forEach((election) => {
        const row = document.createElement('tr');
        const titleCell = document.createElement('td');
        titleCell.textContent = election.title || 'Untitled election';
        const organisationCell = document.createElement('td');
        organisationCell.textContent = election.organisation_id || 'Unknown';
        const statusCell = document.createElement('td');
        statusCell.textContent = (election.status || 'unknown').replaceAll('_', ' ');
        const stateCell = document.createElement('td');
        stateCell.textContent = election.is_archived ? 'Archived' : 'Active';
        const actionCell = document.createElement('td');
        const addAction = (label, action, danger = false) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = danger ? 'owner-button owner-button-danger' : 'owner-button owner-button-secondary';
            button.textContent = label;
            button.style.margin = '0 6px 6px 0';
            button.addEventListener('click', async () => {
                const exactTitle = election.title || 'Untitled election';
                const promptText = action === 'delete'
                    ? 'Permanently delete "' + exactTitle + '" and ALL associated election records? Type the exact election title to confirm.'
                    : 'Type YES to ' + action + ' "' + exactTitle + '".';
                const confirmation = window.prompt(promptText);
                if (confirmation === null) return;
                if (action === 'delete' ? confirmation.trim() !== exactTitle : confirmation.trim().toLowerCase() !== 'yes') {
                    window.alert('Confirmation did not match. Nothing was changed.');
                    return;
                }
                button.disabled = true;
                button.textContent = 'Working...';
                try {
                    const { error } = await supabase.rpc('owner_manage_election', {
                        p_election_id: election.id,
                        p_action: action
                    });
                    if (error) throw error;
                    await loadOwnerResultsElections();
                    setOwnerResultsMessage(
                        action === 'delete' ? 'Election and associated records permanently deleted.'
                            : action === 'archive' ? 'Election archived. Its records and published results were retained.'
                            : 'Election restored to active management.',
                        'success'
                    );
                } catch (error) {
                    console.error('Owner election management action failed:', error);
                    window.alert(error.message || 'Unable to complete this election action.');
                    button.disabled = false;
                    button.textContent = label;
                }
            });
            actionCell.appendChild(button);
        };
        if (!election.is_archived) {
            const lifecycleActions = {
                ready_to_start: ['Start voting', 'start_election_manually'],
                voting_open: ['Pause voting', 'pause_election_manually'],
                paused: ['Resume voting', 'resume_election_manually']
            };
            const lifecycle = lifecycleActions[election.status];
            if (lifecycle) {
                const [label, rpcName] = lifecycle;
                const control = document.createElement('button');
                control.type = 'button';
                control.className = 'owner-button owner-button-primary';
                control.textContent = label;
                control.style.margin = '0 6px 6px 0';
                control.addEventListener('click', async () => {
                    if (!window.confirm(label + ' for "' + (election.title || 'Untitled election') + '"?')) return;
                    control.disabled = true;
                    control.textContent = 'Updating...';
                    try {
                        const { error } = await supabase.rpc(rpcName, { p_election_id: election.id });
                        if (error) throw error;
                        await loadOwnerResultsElections();
                        setOwnerResultsMessage('Election status updated successfully.', 'success');
                    } catch (error) {
                        window.alert(error.message || 'Could not update election status.');
                        control.disabled = false;
                        control.textContent = label;
                    }
                });
                actionCell.appendChild(control);
            }
            if (['voting_open', 'paused'].includes(election.status)) {
                const endButton = document.createElement('button');
                endButton.type = 'button';
                endButton.className = 'owner-button owner-button-danger';
                endButton.textContent = 'End voting';
                endButton.style.margin = '0 6px 6px 0';
                endButton.addEventListener('click', async () => {
                    if (!window.confirm('End voting now and move "' + (election.title || 'Untitled election') + '" to collation? This cannot be undone.')) return;
                    endButton.disabled = true;
                    endButton.textContent = 'Ending...';
                    try {
                        const { error } = await supabase.rpc('end_election_manually', { p_election_id: election.id });
                        if (error) throw error;
                        await loadOwnerResultsElections();
                        setOwnerResultsMessage('Voting ended. The election is ready for collation.', 'success');
                    } catch (error) {
                        window.alert(error.message || 'Could not end voting.');
                        endButton.disabled = false;
                        endButton.textContent = 'End voting';
                    }
                });
                actionCell.appendChild(endButton);
            }
        }
        if (election.is_archived) {
            addAction('Restore', 'restore');
            addAction('Permanently delete', 'delete', true);
        } else {
            addAction('Archive', 'archive');
            addAction('Permanently delete', 'delete', true);
        }
        const scheduleCell = document.createElement('td');
        scheduleCell.textContent = election.voting_starts_at
            ? new Date(election.voting_starts_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })
            : 'Not scheduled';
        row.append(titleCell, organisationCell, statusCell, scheduleCell, stateCell, actionCell);
        body.appendChild(row);
    });
    table.appendChild(body);
    tableWrap.appendChild(table);
    container.appendChild(tableWrap);
}

async function collateOwnerResults() {
    const election = selectedOwnerElection;
    if (!election || election.status !== 'collating') return;

    const button = $('collate-results-button');
    const publishButton = $('publish-results-button');
    button.disabled = true;
    publishButton.disabled = true;
    button.textContent = 'Collating...';
    setOwnerResultsMessage('Calculating results for review. Nothing has been published.');

    try {
        const { data, error } = await supabase.rpc('collate_election_results', {
            p_election_id: election.id
        });
        if (error) throw error;

        ownerPreviewRows = data || [];
        renderOwnerResultsPreview(ownerPreviewRows);

        if (ownerPreviewRows.length) {
            setOwnerResultsMessage('Review the candidate totals and calculation method below. Publishing requires a separate confirmation.', 'success');
        } else {
            setOwnerResultsMessage('Collation returned no result rows. Check candidates, ballots and judge-score entries before publishing.', 'error');
        }
    } catch (error) {
        console.error('Result collation failed:', error);
        ownerPreviewRows = [];
        $('owner-results-preview').textContent = error.message || 'Unable to collate results.';
        setOwnerResultsMessage(error.message || 'Unable to collate results.', 'error');
    } finally {
        button.textContent = 'Collate and preview';
        updateOwnerResultsControls();
        button.disabled = !selectedOwnerElection || selectedOwnerElection.status !== 'collating';
        publishButton.disabled = !selectedOwnerElection || selectedOwnerElection.status !== 'collating' || ownerPreviewRows.length === 0;
    }
}

async function publishOwnerResults() {
    const election = selectedOwnerElection;
    if (!election || election.status !== 'collating' || !ownerPreviewRows.length) return;

    const confirmed = window.confirm(
        'Publish the official results for "' + election.title + '"? This is a one-time release and cannot be overwritten.'
    );
    if (!confirmed) return;

    const button = $('publish-results-button');
    button.disabled = true;
    button.textContent = 'Publishing...';

    try {
        const { data, error } = await supabase.rpc('publish_election_results', {
            p_election_id: election.id
        });
        if (error) throw error;

        setOwnerResultsMessage(
            'Results published successfully. ' + (data?.result_count ?? ownerPreviewRows.length) + ' result rows were frozen in the publication snapshot.',
            'success'
        );

        await loadOwnerResultsElections();
        const select = $('owner-results-election');
        if (select) select.value = election.id;
        updateOwnerResultsControls();

        $('owner-results-preview').textContent =
            'This election has been published. The immutable voter-facing snapshot is now available to eligible voters.';
    } catch (error) {
        console.error('Result publication failed:', error);
        setOwnerResultsMessage(error.message || 'Publication failed. No success was confirmed.', 'error');
    } finally {
        button.textContent = 'Publish official results';
        updateOwnerResultsControls();
    }
}

async function printOwnerDashboard() {
    const election = selectedOwnerElection;
    if (!election) {
        window.alert('Select an election in Results publication before printing its report.');
        return;
    }

    let rows = election.status === 'published' ? ownerPublishedRows : ownerPreviewRows;
    let isPreElectionPreview = false;

    // Allow the platform owner to test the report layout before voting begins.
    // This is a read-only preview: it does not collate, publish, or alter election data.
    if (!rows.length && election.status !== 'published') {
        try {
            const [positionsResult, candidatesResult] = await Promise.all([
                supabase
                    .from('positions')
                    .select('id, title, display_order')
                    .eq('election_id', election.id)
                    .order('display_order', { ascending: true }),
                supabase
                    .from('candidates')
                    .select('id, position_id, full_name, display_order')
                    .eq('election_id', election.id)
                    .eq('status', 'approved')
                    .order('display_order', { ascending: true })
            ]);

            if (positionsResult.error) throw positionsResult.error;
            if (candidatesResult.error) throw candidatesResult.error;

            const candidatesByPosition = new Map();
            (candidatesResult.data || []).forEach((candidate) => {
                if (!candidatesByPosition.has(candidate.position_id)) {
                    candidatesByPosition.set(candidate.position_id, []);
                }
                candidatesByPosition.get(candidate.position_id).push(candidate);
            });

            rows = (positionsResult.data || []).flatMap((position) => {
                const positionCandidates = candidatesByPosition.get(position.id) || [];
                if (!positionCandidates.length) {
                    return [{
                        position_id: position.id,
                        position_title: position.title,
                        candidate_name: 'No approved candidates',
                        student_votes: 0,
                        judge_score: null,
                        final_score: 0,
                        is_preview_placeholder: true
                    }];
                }
                return positionCandidates.map((candidate) => ({
                    position_id: position.id,
                    position_title: position.title,
                    candidate_name: candidate.full_name || 'Candidate',
                    student_votes: 0,
                    judge_score: null,
                    final_score: 0
                }));
            });
            isPreElectionPreview = true;
        } catch (error) {
            console.error('Pre-election print preview data could not be loaded:', error);
            window.alert(error.message || 'Could not prepare the pre-election print preview.');
            return;
        }
    }

    if (!rows.length) {
        window.alert('There are no positions to include in this election report yet.');
        return;
    }

    const includeCalculation = !isPreElectionPreview && window.confirm(
        'Include the student-vote and judge-score calculation method in this printout?\\n\\nOK = Include calculation method\\nCancel = Omit calculation method'
    );

    const printWindow = window.open('', '_blank', 'width=1100,height=850');
    if (!printWindow) {
        window.alert('Allow pop-ups to print the election report.');
        return;
    }

    try {
        const registeredCount = await getOwnerRegisteredVoterCount(election.id);
        const methodLabels = {
            student_only: 'Student votes only',
            direct_addition: 'Student votes + judge points',
            weighted: 'Weighted student and judge scores',
            separate: 'Student and judge results reported separately'
        };
        const method = rows[0]?.calculation_method;
        const methodHtml = includeCalculation && method
            ? '<p><strong>Calculation method:</strong> ' + escapeOwnerPrintText(methodLabels[method] || method) + '</p>'
            : '';

        const groups = new Map();
        rows.forEach((row) => {
            if (!groups.has(row.position_id)) {
                groups.set(row.position_id, { title: row.position_title || 'Position', rows: [] });
            }
            groups.get(row.position_id).rows.push(row);
        });

        const positionsHtml = [...groups.values()].map((group) => {
            const candidateRows = group.rows.map((row) => {
                const finalScore = row.final_score == null
                    ? 'Reported separately'
                    : Number(row.final_score).toLocaleString(undefined, { maximumFractionDigits: 4 });
                const judgeScore = row.judge_score == null
                    ? 'Not applicable'
                    : Number(row.judge_score).toLocaleString(undefined, { maximumFractionDigits: 4 });
                return '<tr><td>' + escapeOwnerPrintText(row.candidate_name || 'Candidate') +
                    '</td><td>' + Number(row.student_votes || 0).toLocaleString() +
                    '</td><td>' + judgeScore + '</td><td>' + finalScore + '</td></tr>';
            }).join('');

            const ranked = group.rows.map((row) => ({
                name: row.candidate_name || 'Candidate',
                score: row.final_score == null ? Number(row.student_votes || 0) : Number(row.final_score)
            }));
            const highest = Math.max(...ranked.map((item) => item.score));
            const winners = ranked.filter((item) => item.score === highest);
            const winnerNames = winners.map((item) => item.name).join(', ');
            const winnerLabel = winners.length > 1 ? 'Final result: Tie between ' : 'Final winner: ';

            const outcomeHtml = isPreElectionPreview
                ? '<p class="winner"><strong>No winner declared. This is a pre-election layout preview.</strong></p>'
                : '<p class="winner"><strong>' + winnerLabel + escapeOwnerPrintText(winnerNames) + '</strong></p>';

            return '<section class="position"><h2>' + escapeOwnerPrintText(group.title) +
                '</h2><table><thead><tr><th>Candidate</th><th>Student votes</th><th>Judge score</th><th>Final score</th></tr></thead>' +
                '<tbody>' + candidateRows + '</tbody></table>' + outcomeHtml + '</section>';
        }).join('');

        printWindow.document.open();
        printWindow.document.write(`<!DOCTYPE html><html><head>
            <title>${escapeOwnerPrintText(election.title || 'Election')} | VOTARA Results</title>
            <meta charset="utf-8">
            <style>
                body{font-family:Arial,sans-serif;color:#172333;margin:32px;line-height:1.45}.votara-letterhead{display:flex;align-items:center;gap:22px;padding:0 0 18px;margin:0 0 24px;border-bottom:3px solid #c7a35b}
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
            <h1>${escapeOwnerPrintText(election.title || 'Election')}</h1>
            <header class="votara-letterhead">
      <div class="votara-wordmark">VOTA<span>RA</span><i>.</i></div>
      <div class="votara-letterhead-rule"></div>
      <div class="votara-letterhead-caption">${isPreElectionPreview ? 'PRE-ELECTION PRINT PREVIEW' : 'OFFICIAL ELECTION RESULTS'}</div>
    </header><p class="meta">${isPreElectionPreview ? 'Layout preview only · Not official results · Printed ' : 'Official election results · Printed '}${new Date().toLocaleString()}</p>
            <section class="summary">
                <p><strong>Voting started:</strong> ${escapeOwnerPrintText(ownerPrintDate(election.voting_starts_at))}</p>
                <p><strong>Voting ended:</strong> ${escapeOwnerPrintText(ownerPrintDate(election.voting_ends_at))}</p>
                <p><strong>Total registered voters:</strong> ${registeredCount.toLocaleString()}</p>
                ${methodHtml}
            </section>
            ${positionsHtml}
            </body></html>`);
        printWindow.document.close();
        printWindow.focus();
        printWindow.onload = () => printWindow.print();
    } catch (error) {
        printWindow.close();
        setOwnerResultsMessage(error.message || 'Could not prepare the election printout.', 'error');
    }
}

function setupOwnerResultsPublication() {
    $('print-owner-dashboard')?.addEventListener('click', printOwnerDashboard);
    const select = $('owner-results-election');
    select?.addEventListener('change', async () => {
        ownerPreviewRows = [];
        ownerPublishedRows = [];
        ownerJudgeScoreRows = [];
        $('owner-results-preview').textContent = 'Select “Collate and preview” to calculate results. Published elections cannot be republished.';
        updateOwnerResultsControls();
        if (selectedOwnerElection) {
            if (selectedOwnerElection.status === 'published') {
                await loadPublishedOwnerResults(selectedOwnerElection);
            } else {
                const printButton = $('print-owner-results');
                if (printButton) printButton.hidden = true;
            }
            try {
                await loadOwnerResultConfiguration(selectedOwnerElection);
                setMessage('owner-result-settings-message', '');
                setMessage('owner-position-rule-message', '');
                setMessage('owner-judge-score-message', '');
            } catch (error) {
                setOwnerResultsMessage(error.message || 'Could not load result configuration.', 'error');
            }
        } else {
            $('owner-result-settings').hidden = true;
            $('owner-judge-score-entry').hidden = true;
        }
    });

    $('collate-results-button')?.addEventListener('click', collateOwnerResults);
    $('publish-results-button')?.addEventListener('click', publishOwnerResults);
    $('print-owner-results')?.addEventListener('click', () => {
        printOwnerResultsReport(selectedOwnerElection?.title || 'Election', $('owner-results-preview'));
    });
    $('refresh-results-elections')?.addEventListener('click', loadOwnerResultsElections);
    $('refresh-owner-elections')?.addEventListener('click', loadOwnerResultsElections);

    loadOwnerResultsElections();
}

/* =========================================
   PLATFORM SETTINGS
========================================= */

function setupPlatformSettings() {
    const saveButton = $('save-platform-settings');

    if (!saveButton) return;

    saveButton.addEventListener('click', async () => {
        const platformName = $('platform-name')?.value.trim() || '';
        const supportEmail = $('platform-support-email')?.value.trim() || '';

        if (!platformName) {
            setMessage(
                'platform-settings-message',
                'Enter a platform name before saving.',
                'error'
            );
            return;
        }

        if (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
            setMessage(
                'platform-settings-message',
                'Enter a valid support email address.',
                'error'
            );
            return;
        }

        saveButton.disabled = true;
        saveButton.textContent = 'Saving...';

        setMessage('platform-settings-message', 'Saving platform settings...');

        try {
            const { data: authData, error: authError } =
                await supabase.auth.getUser();

            if (authError || !authData?.user) {
                throw new Error('Your session has expired. Please sign in again.');
            }

            const updates = [
                {
                    setting_key: 'platform_name',
                    setting_value: platformName,
                    updated_by: authData.user.id,
                    updated_at: new Date().toISOString()
                },
                {
                    setting_key: 'support_email',
                    setting_value: supportEmail,
                    updated_by: authData.user.id,
                    updated_at: new Date().toISOString()
                }
            ];

            const { error } = await supabase
                .from('platform_settings')
                .upsert(updates, {
                    onConflict: 'setting_key'
                });

            if (error) throw error;

            setMessage(
                'platform-settings-message',
                'Platform settings saved successfully.',
                'success'
            );

        } catch (error) {
            console.error('Platform settings save error:', error);

            setMessage(
                'platform-settings-message',
                error.message || 'Could not save platform settings.',
                'error'
            );

        } finally {
            saveButton.disabled = false;
            saveButton.textContent = 'Save platform settings';
        }
    });
}

async function loadPlatformSettings() {
    const { data, error } = await supabase
        .from('platform_settings')
        .select('setting_key, setting_value');

    if (error) {
        console.error('Platform settings loading error:', error);

        setMessage(
            'platform-settings-message',
            'Could not load saved platform settings.',
            'error'
        );

        return;
    }

    const settings = {
        platform_name: 'VOTARA',
        support_email: ''
    };

    (data || []).forEach((item) => {
        settings[item.setting_key] = item.setting_value;
    });

    const platformName = $('platform-name');
    const supportEmail = $('platform-support-email');

    if (platformName) {
        platformName.value = settings.platform_name || 'VOTARA';
    }

    if (supportEmail) {
        supportEmail.value = settings.support_email || '';
    }
}

/* =========================================
   DASHBOARD INITIALISATION
========================================= */

async function initialiseOwnerDashboard() {
    const authorised = await protectOwnerDashboard();

    if (!authorised) return;

    setupNavigation();
    setupSignOut();
    setupOrganisationModal();
    setupAdminInvitation();
    setupPlatformSettings();
    setupOwnerResultsPublication();
    $('refresh-owner-unverified-voters')?.addEventListener('click', loadOwnerUnverifiedVoters);
    setupOwnerResultConfiguration();

    await Promise.all([
        loadOrganisations(),
        loadAdministrators(),
        loadPlatformSettings(),
        loadOwnerUnverifiedVoters()
    ]);

    $('refresh-administrators')?.addEventListener(
        'click',
        async () => {
            const button = $('refresh-administrators');

            if (button) {
                button.disabled = true;
                button.textContent = 'Refreshing...';
            }

            await loadAdministrators();

            if (button) {
                button.disabled = false;
                button.innerHTML = '<span>↻</span> Refresh';
            }
        }
    );
}

initialiseOwnerDashboard().catch((error) => {
    console.error('Owner dashboard initialisation failed:', error);
});
