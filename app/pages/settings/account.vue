<script setup lang="ts">
import { oauthProblem } from '#shared/oauth'

const route = useRoute()
const { user, reload } = useViewer()
const { theme, setTheme } = useTheme()
const { show, fail } = useToast()
const demo = computed(() => user.value?.demo ?? false)

const name = ref(user.value?.name ?? '')
const naming = useSave()
async function saveName() {
  if (!await naming.save(() => $fetch('/api/auth/profile', { method: 'PATCH', body: { name: name.value } }))) return
  await reload()
  show('saved')
}

const { data: mfa, error: mfaError, refresh: refreshMfa } = useLoad('/api/auth/mfa')
const { data: oauth, error: oauthError, refresh: refreshLinks } = useLoad('/api/auth/oauth')
const { data: sessions, error: sessionsError, refresh: refreshSessions } = useLoad('/api/auth/sessions')
const error = computed(() => mfaError.value ?? oauthError.value ?? sessionsError.value)

// anything that could lock the owner out asks who is at the keyboard first
interface Step {
  title: string
  submit: string
  run: (proof: { password?: string, code?: string }) => Promise<unknown>
}
const step = ref<Step | null>(null)
const proof = ref('')
const proving = useSave()
async function ask(next: Step) {
  proof.value = ''
  proving.error.value = ''
  step.value = next
  // nothing to type in: the server goes by how long ago they signed in
  if (mfa.value?.proof === 'recent') await prove()
}
async function prove() {
  const run = step.value!.run
  const body = mfa.value?.proof === 'password' ? { password: proof.value } : mfa.value?.proof === 'code' ? { code: proof.value } : {}
  await proving.save(async () => {
    await run(body)
    step.value = null
  })
}

const next = ref('')
const setPassword = () => ask({
  title: mfa.value?.proof === 'password' ? 'change password' : 'set a password',
  submit: 'save',
  async run(body) {
    await $fetch('/api/auth/password', { method: 'PUT', body: { ...body, next: next.value } })
    next.value = ''
    show('saved. every other device has been signed out')
    await Promise.all([refreshMfa(), refreshSessions()])
  },
})

const setup = ref<{ secret: string, url: string } | null>(null)
const code = ref('')
const recoveryCodes = ref<string[]>([])
const confirming = useSave()
const startMfa = () => ask({
  title: 'set up two-step sign-in',
  submit: 'continue',
  async run(body) {
    setup.value = await $fetch('/api/auth/mfa', { method: 'POST', body })
  },
})
async function confirmMfa() {
  const reply = await confirming.save(() => $fetch('/api/auth/mfa/confirm', { method: 'POST', body: { code: code.value } }))
  if (!reply) return
  recoveryCodes.value = reply.recoveryCodes
  setup.value = null
  code.value = ''
  await Promise.all([refreshMfa(), refreshSessions()])
}
const stopMfa = () => ask({
  title: 'turn off two-step sign-in',
  submit: 'turn it off',
  async run(body) {
    await $fetch('/api/auth/mfa', { method: 'DELETE', body })
    recoveryCodes.value = []
    await refreshMfa()
  },
})

const linkOf = (provider: string) => oauth.value?.linked.find(link => link.provider === provider)
const connect = (provider: 'google' | 'microsoft') => ask({
  title: `connect ${provider}`,
  submit: 'continue',
  async run(body) {
    const { url } = await $fetch(`/api/auth/oauth/${provider}/link`, { method: 'POST', body })
    location.assign(url)
  },
})
async function disconnect(id: string) {
  await $fetch(`/api/auth/oauth/links/${id}`, { method: 'DELETE' }).catch(fail)
  await refreshLinks()
}

async function endSession(id?: string) {
  await $fetch(id ? `/api/auth/sessions/${id}` : '/api/auth/sessions', { method: 'DELETE' }).catch(fail)
  await refreshSessions()
}
// enough to tell a phone from the office pc
function device(agent: string | null) {
  if (!agent) return 'unknown device'
  const system = /iPhone|iPad|Android|Mac OS X|Windows|Linux|CrOS/.exec(agent)?.[0].replace('Mac OS X', 'Mac').replace('CrOS', 'Chromebook') ?? 'unknown system'
  const browser = /Edg|Firefox|Chrome|Safari/.exec(agent)?.[0].replace('Edg', 'Edge')
  return browser ? `${browser} on ${system}` : system
}
</script>

<template>
  <div>
    <p v-if="route.query.error !== undefined" class="mb-5 border-l-4 border-bad bg-panel px-3 py-2" role="alert">
      nothing was connected. {{ oauthProblem(route.query.error) }}
    </p>
    <SettingsBlock title="you" :about="user?.email ?? ''">
      <form class="flex max-w-md items-end gap-2" @submit.prevent="saveName">
        <TextField v-model="name" class="flex-1" label="name" required maxlength="100" autocomplete="name" :error="naming.error.value" />
        <button class="btn" :disabled="naming.busy.value || name === user?.name">
          save
        </button>
      </form>
    </SettingsBlock>

    <SettingsBlock title="appearance" about="for this browser">
      <div class="flex" role="group" aria-label="appearance">
        <button class="btn rounded-r-none" :aria-pressed="!theme" @click="setTheme(undefined)">
          same as the system
        </button>
        <button class="btn -ml-px rounded-none" :aria-pressed="theme === 'light'" @click="setTheme('light')">
          light
        </button>
        <button class="btn -ml-px rounded-l-none" :aria-pressed="theme === 'dark'" @click="setTheme('dark')">
          dark
        </button>
      </div>
    </SettingsBlock>

    <LoadState :pending="!mfa || !oauth || !sessions" :error="error" @retry="refreshMfa(); refreshLinks(); refreshSessions()">
      <p v-if="demo" class="border-b border-line py-6 text-ink-2">
        this is a sample account, so it has no password and can't have two-step sign-in.
      </p>
      <template v-else>
        <SettingsBlock title="password" about="changing it signs out every other device">
          <form class="flex max-w-md items-end gap-2" @submit.prevent="setPassword">
            <TextField v-model="next" class="flex-1" label="new password, at least 10 characters" type="password" autocomplete="new-password" minlength="10" maxlength="128" required />
            <button class="btn">
              {{ mfa!.proof === 'password' ? 'change' : 'set' }}
            </button>
          </form>
        </SettingsBlock>

        <SettingsBlock title="two-step sign-in" about="a code from your phone as well as the password">
          <div class="flex max-w-md flex-col gap-3">
            <SecretOnce v-if="recoveryCodes.length" :value="recoveryCodes.join(' ')" label="it's on. keep these somewhere safe: each one gets you in once if you lose your phone. they won't be shown again." />
            <p v-if="mfa!.enabled">
              on. {{ plural(mfa!.recoveryCodesLeft, 'recovery code') }} left.
            </p>
            <form v-if="setup" class="flex flex-col gap-3" @submit.prevent="confirmMfa">
              <p>scan this with an authenticator app, or type in the key.</p>
              <QrCode :text="setup.url" />
              <code class="break-all">{{ setup.secret.match(/.{1,4}/g)?.join(' ') }}</code>
              <TextField v-model="code" label="the six digits it shows" inputmode="numeric" autocomplete="one-time-code" required :error="confirming.error.value" />
              <button class="btn btn-main self-start" :disabled="confirming.busy.value">
                turn it on
              </button>
            </form>
            <button v-else class="btn self-start" @click="mfa!.enabled ? stopMfa() : startMfa()">
              {{ mfa!.enabled ? 'turn it off' : 'set it up' }}
            </button>
          </div>
        </SettingsBlock>

        <SettingsBlock v-if="oauth!.available.length" title="other ways in">
          <ul>
            <li v-for="provider in oauth!.available" :key="provider" class="flex items-center gap-3 py-1">
              <span class="mr-auto">{{ [provider, linkOf(provider)?.email].filter(Boolean).join(', ') }}</span>
              <button v-if="linkOf(provider)" class="btn" @click="disconnect(linkOf(provider)!.id)">
                disconnect
              </button>
              <button v-else class="btn" @click="connect(provider)">
                connect
              </button>
            </li>
          </ul>
        </SettingsBlock>
      </template>

      <SettingsBlock title="signed in on">
        <ul class="panel">
          <li v-for="session in sessions" :key="session.id" class="flex items-center gap-3 border-b border-line px-3 py-2 last:border-0">
            <span class="mr-auto">{{ device(session.userAgent) }} <span class="note">since {{ ago(session.createdAt) }}</span></span>
            <span v-if="session.current" class="tag tag-on">this one</span>
            <button v-else class="btn" @click="endSession(session.id)">
              sign out
            </button>
          </li>
        </ul>
        <button v-if="sessions!.length > 1" class="btn mt-3" @click="endSession()">
          sign out everywhere else
        </button>
      </SettingsBlock>
    </LoadState>

    <ModalForm v-if="step" :title="step.title" :submit="step.submit" :busy="proving.busy.value" :error="mfa?.proof === 'recent' ? '' : proving.error.value" @submit="prove" @close="step = null">
      <TextField v-if="mfa?.proof === 'password'" v-model="proof" label="your password as it is now" type="password" autocomplete="current-password" required autofocus />
      <TextField v-else-if="mfa?.proof === 'code'" v-model="proof" label="a code from your authenticator app" autocomplete="one-time-code" required autofocus />
      <p v-else>
        {{ proving.error.value || 'one moment' }}
      </p>
    </ModalForm>
  </div>
</template>
