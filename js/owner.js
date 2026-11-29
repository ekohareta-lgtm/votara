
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
