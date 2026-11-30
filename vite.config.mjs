
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  input: {
    main: resolve(import.meta.dirname, 'index.html'),
    elections: resolve(import.meta.dirname, 'elections.html'),
    register: resolve(import.meta.dirname, 'register.html'),
    login: resolve(import.meta.dirname, 'login.html'),
    dashboard: resolve(import.meta.dirname, 'dashboard.html'),
    admin: resolve(import.meta.dirname, 'admin.html'),
    adminLogin: resolve(import.meta.dirname, 'admin-login.html'),
    owner: resolve(import.meta.dirname, 'owner.html'),
    adminAcceptInvite: resolve(import.meta.dirname, 'admin-accept-invite.html'),
    adminResetPassword: resolve(import.meta.dirname, 'admin-reset-password.html'),
    voterResetPassword: resolve(import.meta.dirname, 'voter-reset-password.html')
  }
})
