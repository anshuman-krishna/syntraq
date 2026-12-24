<script setup lang="ts">
const { pages } = defineProps<{ pages: { to: string, label: string }[] }>()
const emit = defineEmits<{ close: [] }>()
const dialog = useTemplateRef('dialog')
onMounted(() => dialog.value?.showModal())

const query = ref('')
const picked = ref(0)
const found = ref<{ type: 'crew' | 'vehicle' | 'checklist', id: string, label: string, detail: string }[]>([])
let latest = 0
watch(query, async (q) => {
  const mine = ++latest
  picked.value = 0
  if (q.trim().length < 2) {
    found.value = []
    return
  }
  const results = await $fetch('/api/search', { query: { q } }).catch(() => [])
  if (mine === latest) found.value = results
})

const target = { crew: '/crew', vehicle: '/fleet', checklist: '/checklists' }
const results = computed(() => {
  const q = query.value.trim().toLowerCase()
  return [
    ...pages.filter(page => page.label.includes(q)).map(page => ({ key: page.to, label: page.label, detail: 'page', to: page.to })),
    ...found.value.map(item => ({ key: item.id, label: item.label, detail: item.detail, to: `${target[item.type]}?open=${item.id}` })),
  ]
})

function onKey(event: KeyboardEvent) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
  if (!step || results.value.length === 0) return
  event.preventDefault()
  picked.value = (picked.value + step + results.value.length) % results.value.length
}
function go(to: string | undefined) {
  if (!to) return
  emit('close')
  void navigateTo(to)
}
</script>

<template>
  <dialog ref="dialog" class="panel mt-[12vh] w-[calc(100vw-24px)] max-w-lg border-line-strong p-0" aria-label="search" @close="emit('close')" @click.self="dialog?.close()">
    <form @submit.prevent="go(results[picked]?.to)">
      <input
        v-model="query"
        class="w-full border-b border-line bg-transparent px-4 py-3 text-base outline-none"
        placeholder="a person, a truck, a plate, a page"
        role="combobox"
        aria-expanded="true"
        aria-controls="search-results"
        :aria-activedescendant="results[picked] ? `result-${picked}` : undefined"
        autofocus
        @keydown="onKey"
      >
      <ul id="search-results" class="max-h-80 overflow-y-auto py-1" role="listbox">
        <li
          v-for="(result, index) in results"
          :id="`result-${index}`"
          :key="result.key"
          role="option"
          :aria-selected="index === picked"
          class="flex cursor-pointer gap-3 px-4 py-1.5"
          :class="index === picked && 'bg-accent-soft'"
          @pointermove="picked = index"
          @click="go(result.to)"
        >
          <span class="mr-auto">{{ result.label }}</span><span class="note">{{ result.detail }}</span>
        </li>
        <li v-if="results.length === 0" class="px-4 py-3 text-ink-2">
          nothing called that
        </li>
      </ul>
    </form>
  </dialog>
</template>
