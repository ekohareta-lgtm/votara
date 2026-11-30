
import { supabase } from './supabase.js'

const form = document.getElementById('registration-form')
const message = document.getElementById('registration-message')
const submitButton = form.querySelector('button[type="submit"]')

const emailInput = form.querySelector('[name="email"]')
const passwordInput = form.querySelector('[name="password"]')
const confirmPasswordInput = form.querySelector('[name="confirm_password"]')

const params = new URLSearchParams(window.location.search)
const electionId = params.get('election')

const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let currentUser = null

function showMessage(text, type = 'info') {
    message.textContent = text
    message.dataset.type = type
}


function setLoading(loading, text = 'Please wait...') {
    submitButton.disabled = loading

    const label = submitButton.querySelector('span')

    if (label) {
        label.textContent = loading
            ? text
            : (currentUser ? 'Register for election' : 'Create account')
    }
}

function configureForExistingUser(user) {
    currentUser = user

    emailInput.value = user.email || ''
    emailInput.readOnly = true

    const passwordField = passwordInput.closest('.form-field')
    const confirmField = confirmPasswordInput.closest('.form-field')

    passwordField.hidden = true
    confirmField.hidden = true

    passwordInput.required = false
    confirmPasswordInput.required = false

    passwordInput.disabled = true
    confirmPasswordInput.disabled = true

    submitButton.querySelector('span').textContent = 'Register for election'

    showMessage(
        `Signed in as ${user.email}. Complete your election registration details.`
    )
}

async function initialiseRegistration() {
    if (!electionId || !uuidPattern.test(electionId)) {
        showMessage(
            'Invalid election registration link. Please contact the election administrator.',
            'error'
        )

        submitButton.disabled = true
        return
    }

    // Preserve the election when the student chooses to sign in.
    const loginLink = document.querySelector(
        '.registration-topbar a[href*="login.html"]'
    )

    if (loginLink) {
        loginLink.href =
            `./login.html?election=${encodeURIComponent(electionId)}`
    }

    const { data, error } = await supabase.auth.getUser()

    if (error) {
        console.error('Session check error:', error)
    }

    if (data?.user) {
        configureForExistingUser(data.user)
    }
}


function showResendConfirmation(email) {
    const existing = document.getElementById('resend-confirmation-button');
    if (existing) existing.remove();

    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'resend-confirmation-button';
    button.textContent = 'Resend confirmation email';
    button.style.marginTop = '12px';
    button.style.padding = '12px 16px';
    button.style.borderRadius = '8px';
    button.style.cursor = 'pointer';
    button.addEventListener('click', async () => {
        button.disabled = true;
        button.textContent = 'Sending...';
        try {
            const confirmationUrl = new URL('https://votarang.netlify.app/register.html');
            confirmationUrl.searchParams.set('election', electionId);
            const { error } = await supabase.auth.resend({
                type: 'signup',
                email,
                options: { emailRedirectTo: confirmationUrl.href }
            });
            if (error) throw error;
            showMessage('If the account is awaiting verification, a new confirmation email has been requested. Check your inbox and spam folder.', 'success');
        } catch (error) {
            showMessage(error.message || 'Unable to resend the confirmation email. Please wait a little and try again.', 'error');
        } finally {
            button.disabled = false;
            button.textContent = 'Resend confirmation email';
        }
    });
    form.insertAdjacentElement('afterend', button);
}

form.addEventListener('submit', async (event) => {
    event.preventDefault()

    showMessage('')

    if (!electionId || !uuidPattern.test(electionId)) {
        showMessage('Invalid election registration link.', 'error')
        return
    }

    const formData = new FormData(form)

    const fullName = formData.get('full_name')?.trim()
    const email = formData.get('email')?.trim().toLowerCase()
    const phone = formData.get('phone_number')?.trim()
    const department = formData.get('department')?.trim()
    const matric = formData.get('matric_number')?.trim()

    if (!fullName || !email || !phone || !department || !matric) {
        showMessage('Please complete all required details.', 'error')
        return
    }

    setLoading(true, currentUser
        ? 'Registering for election...'
        : 'Creating account...'
    )

    try {
        if (currentUser) {
            // Returning student: create a separate election registration.
            const { data, error } = await supabase.rpc(
                'register_for_election',
                {
                    p_election_id: electionId,
                    p_full_name: fullName,
                    p_phone_number: phone,
                    p_department: department,
                    p_matric_number: matric
                }
            )

            if (error) throw error

            if (!data) {
                throw new Error(
                    'The server did not confirm your election registration.'
                )
            }

            showMessage(
                'You have successfully registered for this election! Redirecting to your dashboard...',
                'success'
            )

            setTimeout(() => {
                window.location.replace('./dashboard.html')
            }, 1500)

            return
        }

        // New student: create their permanent VOTARA account.
        const password = passwordInput.value
        const confirmPassword = confirmPasswordInput.value

        if (password !== confirmPassword) {
            throw new Error('Your passwords do not match.')
        }

        if (password.length < 10) {
            throw new Error(
                'Your password must contain at least 10 characters.'
            )
        }

        // Always send confirmation links back to the deployed application.
        // Do not derive this from the current browser URL: stale/local builds
        // can otherwise generate localhost confirmation links for real voters.
        const confirmationUrl = new URL(
            'https://votarang.netlify.app/register.html'
        )

        confirmationUrl.searchParams.set('election', electionId)

        const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: {
                emailRedirectTo: confirmationUrl.href,
                data: {
                    election_id: electionId,
                    full_name: fullName,
                    phone_number: phone,
                    department,
                    matric_number: matric
                }
            }
        })

        if (error) throw error

        if (data.session) {
            showMessage(
                'Your account has been created. Your registration is being completed...',
                'success'
            )

            setTimeout(() => {
                window.location.replace('./dashboard.html')
            }, 1500)

            return
        }

        showMessage(
            'Account creation submitted! Please check your email and click the confirmation link to activate your account.',
            'success'
        )
        showResendConfirmation(email)

        form.reset()

    } catch (error) {
        console.error('Registration error:', error)

        showMessage(
            error.message || 'We could not complete your registration. Please try again.',
            'error'
        )

    } finally {
        setLoading(false)
    }
})

initialiseRegistration().catch(error => {
    console.error('Registration initialisation error:', error)
    showMessage('Unable to initialise registration. Please refresh the page.', 'error')
})
