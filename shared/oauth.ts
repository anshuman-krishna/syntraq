// why google or microsoft sent someone back without signing them in. only the code goes in
// the address and the page looks the sentence up, so a link can't put its own words there.
const PROBLEMS = {
  'cancelled': 'that sign-in was cancelled',
  'expired': 'that sign-in expired. try again',
  'refused': 'that sign-in wasn\'t accepted. try again',
  'unchecked': 'that sign-in couldn\'t be checked. try again',
  'no-address': 'that account has no confirmed email address, so it can\'t be used here',
  'taken': 'there\'s already an account for that address. sign in with its password, then connect the other one under settings',
  'switched-off': 'this account has been switched off',
  'not-yours': 'that account is already connected to someone else here',
  'signed-out': 'sign in again before connecting an account',
  'unknown': 'that sign-in didn\'t work. try again',
} as const

export type OauthProblem = keyof typeof PROBLEMS

export const oauthProblem = (code: unknown): string =>
  PROBLEMS[typeof code === 'string' && Object.hasOwn(PROBLEMS, code) ? code as OauthProblem : 'unknown']
