<script setup lang="ts">
defineOptions({ inheritAttrs: false })
const { label, hint = '', error = '' } = defineProps<{ label: string, hint?: string, error?: string }>()
const model = defineModel<string | number | null>()
// on a slow connection people type before the scripts arrive, and vue would clear that
const vKeepTyped = {
  created(el: HTMLInputElement) {
    if (el.value && !model.value) model.value = el.value
  },
}
</script>

<template>
  <FormField v-slot="{ id, invalid, described }" :label="label" :hint="hint" :error="error">
    <input :id="id" v-model="model" v-keep-typed v-bind="$attrs" class="input" :aria-invalid="invalid || undefined" :aria-describedby="described">
  </FormField>
</template>
