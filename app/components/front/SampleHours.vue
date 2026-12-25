<script setup lang="ts">
import { hoursPerPerson } from '#shared/hours'

const day = useSampleDay()
const rows = computed(() => hoursPerPerson(day.crew, day.now.shifts.filter(shift => shift.date === day.date)))
</script>

<template>
  <table class="grid-table mt-4 border-t border-line">
    <thead>
      <tr>
        <th scope="col" class="bg-panel! pl-0!">
          who
        </th>
        <th scope="col" class="bg-panel! text-right!">
          rostered
        </th>
        <th scope="col" class="bg-panel! text-right!">
          worked
        </th>
        <th scope="col" class="bg-panel! pr-0! text-right!">
          nights
        </th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.id">
        <td class="pl-0!">
          {{ row.name }}
        </td>
        <td class="num font-medium">
          {{ row.rostered }}
        </td>
        <td class="num">
          {{ row.worked }}
        </td>
        <td class="num pr-0!">
          {{ row.nights || '' }}
        </td>
      </tr>
    </tbody>
  </table>
  <button class="btn mt-4" @click="saveFile(`hours-${day.date}-to-${day.date}.csv`, hoursCsv(rows))">
    export csv
  </button>
</template>
