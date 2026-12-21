// Visitor counts and page speed, shown in the Vercel dashboard. Only in the built game, never in
// `npm run dev`. Its own script, so a visit counts even if the player leaves before the city loads.
import { inject } from '@vercel/analytics'
import { injectSpeedInsights } from '@vercel/speed-insights'

if (import.meta.env.PROD) {
  inject()
  injectSpeedInsights()
}
