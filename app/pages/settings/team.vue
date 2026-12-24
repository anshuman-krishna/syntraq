<script setup lang="ts">
import type { UserRole } from '#shared/access'

definePageMeta({ needs: 'team:manage' })
const { user } = useViewer()
const { show, fail } = useToast()
const { data, error, refresh } = useFetch('/api/team', { server: false, lazy: true })

const ROLES: { value: UserRole, label: string }[] = [
  { value: 'operator', label: 'operator' }, { value: 'manager', label: 'manager' }, { value: 'admin', label: 'admin' },
]
const form = reactive({ email: '', role: 'operator' as UserRole })
const link = ref('')
const { busy, error: saveError, save } = useSave()
async function invite() {
  link.value = ''
  const reply = await save(() => $fetch('/api/team/invites', { method: 'POST', body: form }))
  if (!reply) return
  link.value = reply.link
  show(reply.sent ? `invite sent to ${form.email}` : 'invite made. send them the link yourself')
  form.email = ''
  await refresh()
}
async function change(id: string, body: { role?: UserRole, disabled?: boolean }) {
  await $fetch(`/api/team/${id}`, { method: 'PATCH', body }).catch(fail)
  await refresh()
}
async function cancelInvite(id: string) {
  await $fetch(`/api/team/invites/${id}`, { method: 'DELETE' }).catch(fail)
  await refresh()
}
</script>

<template>
  <div>
    <SettingsBlock title="invite someone" about="operators see the roster and fill in checklists. managers plan it. admins do that and everything here.">
      <p v-if="user?.demo" class="text-ink-2">
        invites are off in the sample company
      </p>
      <form v-else class="flex max-w-lg flex-wrap items-end gap-2" @submit.prevent="invite">
        <TextField v-model="form.email" class="min-w-52 flex-1" label="email" type="email" required />
        <SelectField v-model="form.role" label="role" :options="ROLES" />
        <button class="btn btn-main" :disabled="busy">
          invite
        </button>
        <p v-if="saveError" class="basis-full text-bad" role="alert">
          {{ saveError }}
        </p>
        <SecretOnce v-if="link" class="basis-full" :value="link" label="this link signs them up. it works once, for seven days." />
      </form>
    </SettingsBlock>
    <SettingsBlock title="team">
      <LoadState :pending="!data" :error="error" @retry="refresh()">
        <ul class="panel">
          <li v-for="member in data!.members" :key="member.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2 last:border-0">
            <span class="mr-auto min-w-0" :class="member.disabledAt && 'text-ink-3'"><span class="font-medium">{{ member.name }}</span> <span v-if="member.disabledAt" class="tag">switched off</span><span class="block break-all text-ink-2">{{ member.email }}</span></span>
            <span v-if="member.id !== user?.id" class="flex w-full gap-2 md:w-auto">
              <select class="input w-auto" :aria-label="`role of ${member.name}`" :value="member.role" @change="change(member.id, { role: ($event.target as HTMLSelectElement).value as UserRole })">
                <option v-for="role in ROLES" :key="role.value" :value="role.value">
                  {{ role.label }}
                </option>
              </select>
              <button class="btn" @click="change(member.id, { disabled: !member.disabledAt })">
                {{ member.disabledAt ? 'let back in' : 'switch off' }}
              </button>
            </span>
            <span v-else class="text-ink-2">{{ member.role }}, you</span>
          </li>
          <li v-for="open in data!.invites" :key="open.id" class="flex items-center gap-3 border-b border-line px-3 py-2 last:border-0">
            <span class="mr-auto">{{ open.email }} <span class="note block">invited as {{ open.role }}, hasn't joined yet</span></span>
            <button class="btn" @click="cancelInvite(open.id)">
              cancel
            </button>
          </li>
        </ul>
      </LoadState>
    </SettingsBlock>
  </div>
</template>
