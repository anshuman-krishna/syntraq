<script setup lang="ts" generic="T extends string | null">
defineOptions({ inheritAttrs: false })
const { label, options, hint = '' } = defineProps<{ label: string, options: { value: T, label: string }[], hint?: string }>()
const model = defineModel<T>()
</script>

<template>
  <FormField v-slot="{ id, described }" :label="label" :hint="hint">
    <select :id="id" v-model="model" v-bind="$attrs" class="input" :aria-describedby="described">
      <option v-for="option in options" :key="option.value ?? ''" :value="option.value">
        {{ option.label }}
      </option>
    </select>
  </FormField>
</template>
