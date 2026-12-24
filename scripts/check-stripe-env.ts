import assert from 'node:assert/strict'
import { checkoutErrorMessage, eventMatchesKeyMode, liveCheckoutProblem } from '../lib/stripe-runtime'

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

setEnv('  sk_live_test\n')
assert.equal(liveCheckoutProblem(), null)
assert.equal(eventMatchesKeyMode(true), true)
assert.equal(eventMatchesKeyMode(false), false)

setEnv('"sk_live_test"')
assert.equal(liveCheckoutProblem(), null)

setEnv("'rk_live_test'")
assert.equal(liveCheckoutProblem(), null)

setEnv('not-a-key')
assert.match(liveCheckoutProblem() ?? '', /not a live secret key/)
assert.equal(eventMatchesKeyMode(false), false)
assert.equal(eventMatchesKeyMode(true), false)

setEnv('sk_live_test', 'pk_test_test')
assert.match(liveCheckoutProblem() ?? '', /test key/)

setEnv('sk_live_test', ' "pk_live_test"\n')
assert.equal(liveCheckoutProblem(), null)

setEnv('sk_live_test', 'pk_live_test', '')
assert.match(liveCheckoutProblem() ?? '', /STRIPE_WEBHOOK_SECRET is missing/)

setEnv('sk_live_test', 'pk_live_test', '  "whsec_test"\n')
assert.equal(liveCheckoutProblem(), null)

setEnv('sk_live_test', 'pk_live_test', ' ')
assert.match(liveCheckoutProblem() ?? '', /STRIPE_WEBHOOK_SECRET is missing/)

setEnv('sk_live_test', 'pk_live_test', 'not-a-webhook-secret')
assert.match(liveCheckoutProblem() ?? '', /not a Stripe webhook signing secret/)

assert.match(checkoutErrorMessage({ message: 'No such customer: cus_deleted' }), /no longer exists/)
assert.match(checkoutErrorMessage({ message: 'The provided key does not have the required permissions' }), /write permissions/)
assert.match(checkoutErrorMessage({ message: 'This key is in test mode' }), /different Stripe modes/)

console.log('stripe guard checks passed')
