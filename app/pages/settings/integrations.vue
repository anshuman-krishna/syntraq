<script setup lang="ts">
import { API_SCOPES, EVENTS, EVENT_TYPES, type ApiScope, type EventType } from '#shared/events'

definePageMeta({ needs: 'integrations:manage' })
const { user } = useViewer()
const { show, fail } = useToast()
const { busy, error: saveError, save } = useSave(() => open.value ? { key: 'the key', hook: 'the webhook', rule: 'the rule' }[open.value] : '')
const { data: keys, error: keysError, refresh: refreshKeys } = useLoad('/api/api-keys')
const { data: hooks, error: hooksError, refresh: refreshHooks } = useLoad('/api/webhooks')
const { data: rules, error: rulesError, refresh: refreshRules } = useLoad('/api/automations')
const error = computed(() => keysError.value ?? hooksError.value ?? rulesError.value)
const { data: team } = useLoad('/api/team')
const secret = reactive({ key: '', hook: '' })
const open = ref<'key' | 'hook' | 'rule' | null>(null)
const editing = ref('')
function openForm(what: typeof open.value, id = '') {
  saveError.value = ''
  editing.value = id
  open.value = what
}
// another one may have been opened by the time this one is saved
function closeForm(what: typeof open.value, id = '') {
  if (open.value === what && editing.value === id) open.value = null
}

const key = reactive({ name: '', scopes: ['shifts'] as ApiScope[] })
const showCalls = ref(false)
const callsOf = (id: string) => keys.value?.usage.byKey.find(row => row.keyId === id)?.calls ?? 0
async function addKey() {
  const made = await save(() => $fetch('/api/api-keys', { method: 'POST', body: key }))
  if (!made) return
  secret.key = made.key
  closeForm('key')
  key.name = ''
  await refreshKeys()
}
async function rotate(id: string) {
  const made = await $fetch(`/api/api-keys/${id}/rotate`, { method: 'POST' }).catch(fail)
  if (made) secret.key = made.key
  await refreshKeys()
}
async function revoke(id: string) {
  await $fetch(`/api/api-keys/${id}`, { method: 'DELETE' }).catch(fail)
  await refreshKeys()
}

type Hook = NonNullable<typeof hooks.value>[number]
const hook = reactive({ url: '', eventTypes: ['shift.updated'] as EventType[], active: true })
function editHook(row?: Hook) {
  Object.assign(hook, row ? { url: row.url, eventTypes: row.eventTypes, active: row.active } : { url: '', eventTypes: ['shift.updated'], active: true })
  openForm('hook', row?.id)
}
async function saveHook() {
  const id = editing.value
  const saved = await save<{ secret?: string }>(() => id
    ? $fetch(`/api/webhooks/${id}`, { method: 'PUT', body: hook })
    : $fetch('/api/webhooks', { method: 'POST', body: hook }))
  if (!saved) return
  if (saved.secret) secret.hook = saved.secret
  closeForm('hook', id)
  await refreshHooks()
}
async function testHook(row: Hook) {
  const result = await $fetch(`/api/webhooks/${row.id}/test`, { method: 'POST' }).catch(fail)
  if (result) show(result.ok ? `it answered ${result.status} in ${result.responseTime} ms` : `no luck: ${result.error ?? `it answered ${result.status}`}`, { tone: result.ok ? 'ok' : 'bad' })
  if (log.value === row.id) await loadLog(row.id)
}
async function removeHook(id: string) {
  await $fetch(`/api/webhooks/${id}`, { method: 'DELETE' }).catch(fail)
  await refreshHooks()
}
const log = ref('')
const deliveries = ref<{ id: string, eventType: string, status: number | null, error: string | null, responseTime: number | null, createdAt: string }[]>([])
async function loadLog(id: string) {
  deliveries.value = await $fetch(`/api/webhooks/${id}/deliveries`).catch(() => [])
  log.value = id
}

type Rule = NonNullable<typeof rules.value>[number]
const OPERATORS = { equals: 'is', not_equals: 'isn\'t', contains: 'contains', greater_than: 'is over', less_than: 'is under' } as const
const FIELDS: Partial<Record<string, string[]>> = {
  shift: ['date', 'startTime', 'endTime', 'status'], employee: ['name', 'role', 'status'], vehicle: ['name', 'from', 'to'], approval: ['entityType', 'status'], workflow: ['name', 'vehicle', 'failed'],
}
const rule = reactive({ name: '', trigger: 'workflow.completed' as EventType, conditions: [] as Rule['conditions'], notify: [] as string[], message: '', active: true })
const fields = computed(() => FIELDS[rule.trigger.split('.')[0]!] ?? [])
function editRule(row?: Rule) {
  Object.assign(rule, row
    ? { name: row.name, trigger: row.trigger ?? 'workflow.completed', conditions: row.conditions.map(condition => ({ ...condition })), notify: [...row.notify], message: row.message, active: row.active }
    : { name: '', trigger: 'workflow.completed', conditions: [], notify: [user.value!.id], message: '', active: true })
  openForm('rule', row?.id)
}
async function saveRule() {
  const id = editing.value
  const saved = await save(() => id
    ? $fetch(`/api/automations/${id}`, { method: 'PUT', body: rule })
    : $fetch('/api/automations', { method: 'POST', body: rule }))
  if (!saved) return
  closeForm('rule', id)
  await refreshRules()
}
async function removeRule(id: string) {
  await $fetch(`/api/automations/${id}`, { method: 'DELETE' }).catch(fail)
  await refreshRules()
}
</script>

<template>
  <LoadState :pending="!keys || !hooks || !rules" :error="error" @retry="refreshKeys(); refreshHooks(); refreshRules()">
    <SettingsBlock title="rules" about="when something happens, tell someone">
      <ul v-if="rules!.length" class="panel mb-3">
        <li v-for="row in rules" :key="row.id" class="flex flex-wrap items-center gap-3 border-b border-line px-3 py-2 last:border-0">
          <span class="mr-auto"><span class="font-medium">{{ row.name }}</span> <span v-if="!row.active" class="tag">off</span>
            <span class="note block">{{ row.trigger ? `when ${EVENTS[row.trigger]}` : 'waits for something that no longer happens' }}{{ row.notify.length ? '' : ', but tells nobody' }}. {{ row.lastTriggeredAt ? `ran ${plural(row.triggerCount, 'time')}, last ${ago(row.lastTriggeredAt)}` : 'hasn\'t run yet' }}</span></span>
          <button class="btn" @click="editRule(row)">
            edit
          </button>
          <button class="btn btn-bad" @click="removeRule(row.id)">
            delete
          </button>
        </li>
      </ul>
      <p v-else class="mb-3 text-ink-2">
        none yet. a useful first one: when a checklist is finished and failed is over 0, tell whoever runs the shop.
      </p>
      <button class="btn" @click="editRule()">
        add a rule
      </button>
    </SettingsBlock>

    <p v-if="user?.demo" class="py-6 text-ink-2">
      api keys and webhooks are off in the sample company.
    </p>
    <template v-else>
      <SettingsBlock title="api keys" about="read-only, over /api/public. the readme lists the endpoints.">
        <SecretOnce v-if="secret.key" class="mb-3" :value="secret.key" label="your key. it won't be shown again." />
        <ul v-if="keys!.keys.length" class="panel mb-3">
          <li v-for="row in keys!.keys" :key="row.id" class="flex flex-wrap items-center gap-3 border-b border-line px-3 py-2 last:border-0">
            <span class="mr-auto"><span class="font-medium">{{ row.name }}</span> <code class="text-ink-2">{{ row.prefix }}…</code>
              <span class="note block">reads {{ row.scopes.join(', ') }}. {{ row.lastUsedAt ? `last used ${ago(row.lastUsedAt)}, ${plural(callsOf(row.id), 'call')} this week` : 'never used' }}</span></span>
            <button class="btn" @click="rotate(row.id)">
              replace
            </button>
            <button class="btn btn-bad" @click="revoke(row.id)">
              revoke
            </button>
          </li>
        </ul>
        <template v-if="keys!.usage.total">
          <p class="mb-3 text-ink-2">
            {{ plural(keys!.usage.total, 'call') }} in the last seven days, {{ keys!.usage.failed }} refused or failed.
            <button class="text-accent hover:underline" :aria-expanded="showCalls" @click="showCalls = !showCalls">
              {{ showCalls ? 'hide them' : 'show the latest' }}
            </button>
          </p>
          <ul v-if="showCalls" class="panel mb-3 px-3 py-2 text-[13px]">
            <li v-for="(call, index) in keys!.usage.recent" :key="index" class="flex gap-3 py-0.5">
              <span :class="call.statusCode < 400 ? 'text-accent' : 'text-bad'">{{ call.statusCode }}</span>
              <span class="mr-auto min-w-0 break-all">{{ call.path }} <span class="note">{{ call.keyName }}</span></span>
              <span class="note whitespace-nowrap">{{ call.responseTime }} ms, {{ ago(call.createdAt) }}</span>
            </li>
          </ul>
        </template>
        <button class="btn" @click="openForm('key')">
          make a key
        </button>
      </SettingsBlock>

      <SettingsBlock title="webhooks" about="we post to your address when something changes, signed so you can tell it's us">
        <SecretOnce v-if="secret.hook" class="mb-3" :value="secret.hook" label="the signing secret for that webhook. it won't be shown again." />
        <ul v-if="hooks!.length" class="panel mb-3">
          <li v-for="row in hooks" :key="row.id" class="border-b border-line px-3 py-2 last:border-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="mr-auto min-w-0"><span class="break-all font-medium">{{ row.url }}</span> <span v-if="!row.active" class="tag tag-warn">off</span>
                <span class="note block">{{ row.eventTypes.join(', ') || 'nothing picked to send' }}</span></span>
              <button class="btn" @click="testHook(row)">
                test
              </button>
              <button class="btn" :aria-expanded="log === row.id" @click="log === row.id ? log = '' : loadLog(row.id)">
                log
              </button>
              <button class="btn" @click="editHook(row)">
                edit
              </button>
              <button class="btn btn-bad" @click="removeHook(row.id)">
                delete
              </button>
            </div>
            <ul v-if="log === row.id" class="mt-2 border-t border-line pt-2 text-[13px]">
              <li v-if="!deliveries.length" class="text-ink-2">
                nothing sent yet
              </li>
              <li v-for="entry in deliveries" :key="entry.id" class="flex gap-3 py-0.5">
                <span :class="entry.status && entry.status < 300 ? 'text-accent' : 'text-bad'">{{ entry.status || 'failed' }}</span>
                <span class="mr-auto">{{ entry.eventType }}{{ entry.error ? `, ${entry.error}` : '' }}</span><span class="note">{{ ago(entry.createdAt) }}</span>
              </li>
            </ul>
          </li>
        </ul>
        <button class="btn" @click="editHook()">
          add a webhook
        </button>
      </SettingsBlock>
    </template>

    <ModalForm v-if="open === 'key'" title="make a key" submit="make it" :busy="busy" :error="saveError" @submit="addKey" @close="open = null">
      <TextField v-model="key.name" label="what it's for" required maxlength="60" placeholder="payroll export" autofocus />
      <fieldset class="flex flex-wrap gap-x-4 gap-y-1">
        <legend class="label mb-1">
          can read
        </legend>
        <label v-for="scope in API_SCOPES" :key="scope" class="flex items-center gap-1.5"><input v-model="key.scopes" type="checkbox" :value="scope"> {{ scope }}</label>
      </fieldset>
    </ModalForm>

    <ModalForm v-if="open === 'hook'" :title="editing ? 'edit webhook' : 'add a webhook'" :busy="busy" :error="saveError" @submit="saveHook" @close="open = null">
      <TextField v-model="hook.url" label="address" type="url" required placeholder="https://example.com/syntraq" autofocus />
      <fieldset class="flex flex-col gap-1">
        <legend class="label mb-1">
          send when
        </legend>
        <label v-for="type in EVENT_TYPES" :key="type" class="flex items-center gap-1.5"><input v-model="hook.eventTypes" type="checkbox" :value="type"> {{ EVENTS[type] }} <code class="note">{{ type }}</code></label>
      </fieldset>
      <label v-if="editing" class="flex items-center gap-1.5"><input v-model="hook.active" type="checkbox"> on</label>
    </ModalForm>

    <ModalForm v-if="open === 'rule'" wide :title="editing ? 'edit rule' : 'add a rule'" :busy="busy" :error="saveError" @submit="saveRule" @close="open = null">
      <TextField v-model="rule.name" label="name" required maxlength="100" placeholder="failed pre-trip" autofocus />
      <SelectField v-model="rule.trigger" label="when" :options="EVENT_TYPES.map(value => ({ value, label: EVENTS[value] }))" />
      <fieldset>
        <legend class="label mb-1">
          and only if
        </legend>
        <div v-for="(condition, index) in rule.conditions" :key="index" class="mb-1.5 flex gap-1.5">
          <select v-model="condition.field" class="input" aria-label="field">
            <option v-for="name in [...new Set([...fields, condition.field])]" :key="name" :value="name">
              {{ name }}
            </option>
          </select>
          <select v-model="condition.operator" class="input" aria-label="comparison">
            <option v-for="(text, value) in OPERATORS" :key="value" :value="value">
              {{ text }}
            </option>
          </select>
          <input v-model="condition.value" class="input" aria-label="value" maxlength="200" required>
          <button type="button" class="btn px-2" aria-label="remove condition" @click="rule.conditions.splice(index, 1)">
            ×
          </button>
        </div>
        <button type="button" class="btn" :disabled="rule.conditions.length >= 5" @click="rule.conditions.push({ field: fields[0]!, operator: 'equals', value: '' })">
          add a condition
        </button>
      </fieldset>
      <fieldset class="flex flex-wrap gap-x-4 gap-y-1">
        <legend class="label mb-1">
          tell
        </legend>
        <label v-for="member in team?.members.filter(m => !m.disabledAt)" :key="member.id" class="flex items-center gap-1.5"><input v-model="rule.notify" type="checkbox" :value="member.id"> {{ member.name }}</label>
      </fieldset>
      <TextField v-model="rule.message" label="message" required maxlength="300" placeholder="a truck failed its pre-trip, have a look" />
      <label v-if="editing" class="flex items-center gap-1.5"><input v-model="rule.active" type="checkbox"> on</label>
    </ModalForm>
  </LoadState>
</template>
