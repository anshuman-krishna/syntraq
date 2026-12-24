// starting points for a new checklist. they're copied into the form and edited from there.
export const STARTERS: { name: string, description: string, steps: [string, string][] }[] = [
  {
    name: 'Pre-trip inspection',
    description: 'before a vehicle leaves the yard',
    steps: [
      ['Tires', 'pressure, tread, wheel nuts'], ['Fluids', 'oil, coolant, washer'], ['Lights and signals', 'headlights, brakes, indicators, beacon'],
      ['Brakes', 'air builds up and holds'], ['Safety gear', 'extinguisher, first aid kit, triangles'],
    ],
  },
  {
    name: 'End of day',
    description: 'when a vehicle comes back',
    steps: [['Damage', 'walk round it once'], ['Fuel', 'above half'], ['Cab', 'cleared out, paperwork handed in'], ['Keys', 'back on the board']],
  },
  {
    name: 'New driver',
    description: 'first week on the crew',
    steps: [['Licence and medical', 'copies on file'], ['Site safety talk', ''], ['Walk round their unit', 'with whoever drives it now'], ['Ride along', 'one full shift with a supervisor']],
  },
]
