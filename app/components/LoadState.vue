<script setup lang="ts">
// shows what a list needs before there is anything to list
defineProps<{ pending: boolean, error: unknown }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <div v-if="error" class="panel border-bad px-5 py-6" role="alert">
    <p>{{ errorText(error) }}</p>
    <button class="btn mt-3" @click="$emit('retry')">
      try again
    </button>
  </div>
  <p v-else-if="pending" class="py-6 text-ink-3" role="status">
    loading
  </p>
  <slot v-else />
</template>
