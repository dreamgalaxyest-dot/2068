import assert from 'node:assert/strict'
import { liveCheckoutProblem } from '../lib/stripe-runtime'

function setEnv(secret: string, publishable = 'pk_live_test', webhook = 'whsec_test') {
  process.env.STRIPE_SECRET_KEY = secret
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = publishable
  process.env.STRIPE_WEBHOOK_SECRET = webhook
}

setEnv('sk_live_test')
assert.equal(liveCheckoutProblem(), null)

setEnv('rk_live_test')
assert.equal(liveCheckoutProblem(), null)

setEnv('sk_test_test')
assert.match(liveCheckoutProblem() ?? '', /test key/)

setEnv('sk_live_test ')
assert.match(liveCheckoutProblem() ?? '', /extra spaces or quotes/)

setEnv('"sk_live_test"')
assert.match(liveCheckoutProblem() ?? '', /extra spaces or quotes/)

setEnv('not-a-key')
assert.match(liveCheckoutProblem() ?? '', /not a live secret key/)

setEnv('sk_live_test', 'pk_test_test')
assert.match(liveCheckoutProblem() ?? '', /test key/)

setEnv('sk_live_test', 'pk_live_test', '')
assert.match(liveCheckoutProblem() ?? '', /STRIPE_WEBHOOK_SECRET is missing/)

console.log('stripe guard checks passed')
