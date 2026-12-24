import { readFileSync } from 'node:fs'

// runs last. an error in the server's log is a failure even when every page looked fine
export default () => {
  const errors = readFileSync(process.env.E2E_SERVER_LOG!, 'utf8').split('\n').filter(line => line.includes('"level":"error"'))
  if (errors.length) throw new Error(`the server logged ${errors.length} errors, starting with\n${errors[0]}`)
}
