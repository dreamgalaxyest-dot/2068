import 'server-only'

import Stripe from 'stripe'
import { readStripeEnv } from '@/lib/stripe-env'

export const stripe = new Stripe(readStripeEnv('STRIPE_SECRET_KEY').value)
