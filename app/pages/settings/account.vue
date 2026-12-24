<script setup lang="ts">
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

const password = reactive({ current: '', next: '' })
const changing = useSave()
async function changePassword() {
  const body = { next: password.next, ...(password.current ? { current: password.current } : {}) }
  if (!await changing.save(() => $fetch('/api/auth/password', { method: 'PUT', body }))) return
  Object.assign(password, { current: '', next: '' })
  show('password changed. other devices have been signed out')
  await refreshSessions()
}

const { data: mfa, refresh: refreshMfa } = useFetch('/api/auth/mfa', { server: false, lazy: true })
const setup = ref<{ secret: string, url: string } | null>(null)
const code = ref('')
const recoveryCodes = ref<string[]>([])
const twoStep = useSave()
async function beginMfa() {
  setup.value = await twoStep.save(() => $fetch('/api/auth/mfa', { method: 'POST' })) ?? null
}
async function confirmMfa() {
  const reply = await twoStep.save(() => $fetch('/api/auth/mfa/confirm', { method: 'POST', body: { code: code.value } }))
  if (!reply) return
  recoveryCodes.value = reply.recoveryCodes
  setup.value = null
  code.value = ''
  await Promise.all([refreshMfa(), refreshSessions()])
}
const removing = ref(false)
const proof = ref('')
async function removeMfa() {
  // someone who only signs in through google has no password, and proves it with a code
  const body = /^[\d\s]{6,7}$/.test(proof.value) ? { password: proof.value, code: proof.value } : { password: proof.value }
  if (!await twoStep.save(() => $fetch('/api/auth/mfa', { method: 'DELETE', body }))) return
  removing.value = false
  proof.value = ''
  recoveryCodes.value = []
  await refreshMfa()
}

const { data: oauth, refresh: refreshLinks } = useFetch('/api/auth/oauth', { server: false, lazy: true })
async function unlink(id: string) {
  await $fetch(`/api/auth/oauth/links/${id}`, { method: 'DELETE' }).catch(fail)
  await refreshLinks()
}

const { data: sessions, refresh: refreshSessions } = useFetch('/api/auth/sessions', { server: false, lazy: true })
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

    <p v-if="demo" class="py-6 text-ink-2">
      this is a sample account, so it has no password and can't have two-step sign-in.
    </p>
    <template v-else>
      <SettingsBlock title="password" about="changing it signs out every other device">
        <form class="flex max-w-md flex-col gap-3" @submit.prevent="changePassword">
          <TextField v-model="password.current" label="current password" type="password" autocomplete="current-password" hint="leave empty if you only sign in through google or microsoft" />
          <TextField v-model="password.next" label="new password" type="password" autocomplete="new-password" minlength="10" required :error="changing.error.value" hint="at least 10 characters" />
          <button class="btn self-start" :disabled="changing.busy.value">
            change password
          </button>
        </form>
      </SettingsBlock>

      <SettingsBlock title="two-step sign-in" about="a code from your phone as well as the password">
        <div class="flex max-w-md flex-col gap-3">
          <template v-if="recoveryCodes.length">
            <SecretOnce :value="recoveryCodes.join(' ')" label="it's on. keep these somewhere safe: each one gets you in once if you lose your phone. they won't be shown again." />
          </template>
          <p v-if="mfa?.enabled">
            on. {{ plural(mfa.recoveryCodesLeft, 'recovery code') }} left.
          </p>
          <form v-if="setup" class="flex flex-col gap-3" @submit.prevent="confirmMfa">
            <p>scan this with an authenticator app, or type in the key.</p>
            <QrCode :text="setup.url" />
            <code class="break-all">{{ setup.secret.match(/.{1,4}/g)?.join(' ') }}</code>
            <TextField v-model="code" label="the six digits it shows" inputmode="numeric" autocomplete="one-time-code" required :error="twoStep.error.value" />
            <button class="btn btn-main self-start" :disabled="twoStep.busy.value">
              turn it on
            </button>
          </form>
          <form v-else-if="removing" class="flex flex-col gap-3" @submit.prevent="removeMfa">
            <TextField v-model="proof" label="your password, or a code if you don't have one" type="password" autocomplete="current-password" required :error="twoStep.error.value" />
            <button class="btn btn-bad self-start" :disabled="twoStep.busy.value">
              turn it off
            </button>
          </form>
          <button v-else-if="mfa" class="btn self-start" @click="mfa.enabled ? removing = true : beginMfa()">
            {{ mfa.enabled ? 'turn it off' : 'set it up' }}
          </button>
        </div>
      </SettingsBlock>

      <SettingsBlock v-if="oauth?.available.length" title="other ways in">
        <ul>
          <li v-for="provider in oauth.available" :key="provider" class="flex items-center gap-3 py-1">
            <template v-if="oauth.linked.find(link => link.provider === provider)">
              <span class="mr-auto">{{ provider }}, {{ oauth.linked.find(link => link.provider === provider)!.email }}</span>
              <button class="btn" @click="unlink(oauth.linked.find(link => link.provider === provider)!.id)">
                disconnect
              </button>
            </template>
            <template v-else>
              <span class="mr-auto">{{ provider }}</span>
              <a class="btn text-ink" :href="`/api/auth/oauth/${provider}?link=1`">connect</a>
            </template>
          </li>
        </ul>
      </SettingsBlock>
    </template>

    <SettingsBlock title="signed in on">
      <ul v-if="sessions" class="panel">
        <li v-for="session in sessions" :key="session.id" class="flex items-center gap-3 border-b border-line px-3 py-2 last:border-0">
          <span class="mr-auto">{{ device(session.userAgent) }} <span class="note">since {{ ago(session.createdAt) }}</span></span>
          <span v-if="session.current" class="tag tag-on">this one</span>
          <button v-else class="btn" @click="endSession(session.id)">
            sign out
          </button>
        </li>
      </ul>
      <button v-if="(sessions?.length ?? 0) > 1" class="btn mt-3" @click="endSession()">
        sign out everywhere else
      </button>
    </SettingsBlock>
  </div>
</template>
