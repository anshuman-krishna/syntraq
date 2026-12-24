<script setup lang="ts">
const { value, label } = defineProps<{ value: string, label: string }>()
const copied = ref(false)
async function copy() {
  await navigator.clipboard.writeText(value)
  copied.value = true
}
</script>

<template>
  <div class="border-l-4 border-accent bg-accent-soft px-3 py-2">
    <p>{{ label }}</p>
    <div class="mt-1 flex items-start gap-2">
      <code class="flex-1 break-all">{{ value }}</code>
      <button type="button" class="btn" @click="copy">
        {{ copied ? 'copied' : 'copy' }}
      </button>
    </div>
  </div>
</template>
