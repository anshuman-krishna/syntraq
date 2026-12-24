<script setup lang="ts">
defineOptions({ inheritAttrs: false })
const { label, hint = '', error = '' } = defineProps<{ label: string, hint?: string, error?: string }>()
const model = defineModel<string | number | null>()
</script>

<template>
  <FormField v-slot="{ id, invalid, described }" :label="label" :hint="hint" :error="error">
    <input :id="id" v-model="model" v-bind="$attrs" class="input" :aria-invalid="invalid || undefined" :aria-describedby="described">
  </FormField>
</template>
