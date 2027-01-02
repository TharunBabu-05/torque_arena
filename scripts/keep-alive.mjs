// Checks that the game is online and sends its backend a request, once a day.
// Amplify's free Basic plan pauses a backend that goes 7 days without use.
//
// The backend URL and publishable key are read from the live site, so a redeploy
// or a new key needs no change here. The publishable key is public by design:
// every player's browser receives it, and row level security protects the data.
const SITE = 'https://torque-arena.amplify.app/'

async function call(target, init) {
  const response = await fetch(target, { ...init, signal: AbortSignal.timeout(60_000) })
  return { status: response.status, body: await response.text() }
}

function find(text, pattern, what) {
  const match = text.match(pattern)
  if (!match) throw new Error(`could not find ${what}`)
  return match[match.length - 1]
}

const page = await call(SITE)
if (page.status !== 200) throw new Error(`the game answered ${page.status}`)
const script = find(page.body, /src="\.?\/?(assets\/index-[^"]+\.js)"/, 'the game script')
const bundle = await call(new URL(script, SITE))
const backend = find(bundle.body, /https:\/\/[a-z0-9-]+\.backend\.amplify\.app/, 'the backend URL')
const key = find(bundle.body, /eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/, 'the publishable key')

// Signed-out visitors may not read any table, so "permission denied" (42501)
// is the healthy answer: it shows that the database replied.
const query = await call(`${backend}/rest/garages?select=driver&limit=1`, { headers: { apikey: key } })
if (!query.body.includes('42501')) throw new Error(`database: ${query.status} ${query.body.slice(0, 200)}`)

// A sign-in for an account that does not exist makes the auth service look it up.
const signIn = await call(`${backend}/auth/sign-in/email`, {
  method: 'POST',
  headers: { apikey: key, 'content-type': 'application/json', origin: new URL(SITE).origin },
  body: JSON.stringify({ email: 'keep-alive@example.com', password: 'no-such-account-0000' }),
})
if (signIn.status !== 401) throw new Error(`sign-in: ${signIn.status} ${signIn.body.slice(0, 200)}`)

console.log('game online, database and sign-in answered')
