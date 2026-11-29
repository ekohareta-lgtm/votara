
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

    ['User ID', 'Organisation', 'Role', 'Date added'].forEach((label) => {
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

        tbody.appendChild(row);
    });

    table.appendChild(tbody);
    container.appendChild(table);
}

/* =========================================
   RESULTS PUBLICATION
========================================= */

let ownerElectionRows = [];
let ownerPreviewRows = [];
let selectedOwnerElection = null;

function setOwnerResultsMessage(message, type = '') {
    const element = $('owner-results-status');
    if (!element) return;
    element.textContent = message;
    element.dataset.state = type;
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
            .select('id, title, status, voting_ends_at')
            .order('created_at', { ascending: false });

        if (error) throw error;

        ownerElectionRows = data || [];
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

function setupOwnerResultsPublication() {
    const select = $('owner-results-election');
    select?.addEventListener('change', () => {
        ownerPreviewRows = [];
        $('owner-results-preview').textContent = 'Select “Collate and preview” to calculate results. Published elections cannot be republished.';
        updateOwnerResultsControls();
    });

    $('collate-results-button')?.addEventListener('click', collateOwnerResults);
    $('publish-results-button')?.addEventListener('click', publishOwnerResults);
    $('refresh-results-elections')?.addEventListener('click', loadOwnerResultsElections);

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

    await Promise.all([
        loadOrganisations(),
        loadAdministrators(),
        loadPlatformSettings()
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
