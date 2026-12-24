<script setup lang="ts">
const { toasts, dismiss } = useToast()
</script>

<template>
  <div
    class="pointer-events-none fixed inset-x-3 bottom-[calc(64px+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 md:bottom-4"
    role="status"
    data-no-print
  >
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="pointer-events-auto flex max-w-lg items-center gap-3 rounded border bg-ink px-3 py-2 text-panel"
      :class="toast.tone === 'bad' ? 'border-bad' : 'border-ink'"
    >
      <span>{{ toast.text }}</span>
      <button
        v-if="toast.action"
        class="font-semibold underline"
        @click="toast.action.run(); dismiss(toast.id)"
      >
        {{ toast.action.label }}
      </button>
      <button class="px-1" aria-label="dismiss" @click="dismiss(toast.id)">
        ×
      </button>
    </div>
  </div>
</template>
