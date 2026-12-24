<script setup lang="ts">
const { label, hint = '', error = '' } = defineProps<{ label: string, hint?: string, error?: string }>()
const id = useId()
</script>

<template>
  <div>
    <label :for="id" class="label mb-1 block">{{ label }}</label>
    <slot :id="id" :invalid="Boolean(error)" :described="error || hint ? `${id}-help` : undefined" />
    <p v-if="error || hint" :id="`${id}-help`" class="mt-1 text-[13px]" :class="error ? 'text-bad' : 'text-ink-3'">
      {{ error || hint }}
    </p>
  </div>
</template>
