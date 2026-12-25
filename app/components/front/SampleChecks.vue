<script setup lang="ts">
import { CASES } from '~/county/sample'

const day = useSampleDay()
const list = useTemplateRef('list')
onMounted(() => {
  // an attempt is over once it is out of sight
  const watcher = new IntersectionObserver(([entry]) => {
    if (!entry!.isIntersecting) day.trying = null
  })
  watcher.observe(list.value!)
  onBeforeUnmount(() => watcher.disconnect())
})
</script>

<template>
  <ul ref="list" class="mt-4 border-t border-line">
    <li v-for="{ kind, what, blocks } in CASES" :key="kind" class="border-b border-line">
      <button class="flex w-full items-center gap-3 py-2 text-left hover:text-accent" :class="day.trying === kind && 'font-medium'" :aria-pressed="day.trying === kind" @click="day.trying = day.trying === kind ? null : kind">
        <span class="mr-auto">{{ what }}</span>
        <span class="tag" :class="blocks ? 'tag-bad' : 'tag-warn'">{{ blocks ? 'stops you' : 'warns you' }}</span>
      </button>
    </li>
  </ul>
  <p class="mt-3 min-h-10" role="status" :class="!day.trying ? 'text-ink-2' : day.message?.level === 'block' ? 'text-bad' : 'text-warn'">
    {{ day.trying ? day.message?.message : 'pick one. it happens to Hydrovac 11, and this is where the board says so.' }}
  </p>
</template>
