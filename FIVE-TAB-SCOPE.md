# SlotZo five-tab delivery

The website and Android WebView load the same authenticated interface. The Android preview is /mobile.html. The existing Android shell must support the hosted interface. Native changes still require an APK update.

## Included

- Home uses the owner directory with cover photos, search, sport and neighbourhood filters, saved venues, recent views, weekly unique-view trends, next available slot, swipe banners and scheduled venue offers. Only Paintball is a demo. Owner-supplied listings are not independently verified. No synthetic reviews.
- Venue owners use Partner with us. Enter price, photos, location, optional coordinates, capacity, setting, facilities, rules and policy. Publish, then open one-hour calendar slots. The price and availability are checked on reservation. Reservations are unpaid until payment is verified. Calendar includes past and upcoming reservations. A cancelled unpaid reservation releases its slot.
- Plan filters open slots by time, group budget, area, group capacity when supplied and setting. Distance uses optional device permission and partner coordinates. Missing capacity requires direct confirmation. Itineraries contain up to three activities each. Adding or replacing a stop rechecks the displayed budget. Recheck each stop by reserving it separately. Plans do not hold inventory or estimate transport. No restaurant inventory is assumed.
- For You scores interests, saved venues, searches, visits, past reservations, price and availability. Preferences and area sync by account. Saves, hidden venues, appearance, recent history and searches are device-local. Personalisation can be disabled. Light, dark and system themes are available.
- Community supports hosting, editing, cancelling, filtering, joining, leaving, approval, private invitation links, in-app notices, reports and blocking hosts. Capacity updates lock the game row. Hosting never books a venue. Exact listed venue names require an existing matching reservation. Free-text locations are unverified. Costs are settled offline. No platform collection for games.
- Experiences has six searchable categories. Only activities use live venue slots. Movie seats, hotel rooms, events, dining and getaways remain unavailable until provider agreements, pricing, terms and confirmations are in place.
- Admin is gated by server-only SLOTZO_ADMIN_ID set to the trusted operator's account UUID. Never use a client flag. Profile > Admin shows active session accounts (not lifetime registrations), reservation counts, basic metrics, listing editing/deactivation, dated in-person promotions and support/report queues. Without an assigned operator the admin UI is unavailable. Promo codes are presented at the venue and do not modify online prices.

## Deployment and operations

Run npm ci and npm test. Main deploys on Vercel using node stamp-mobile.mjs. Supply existing session and PostgreSQL credentials only as environment variables. The first authenticated request to /api/venues?view=hub creates the private tables defined in lib/hub.js. GET returns account settings, discovery, notices and games. Same-origin POST with X-Slotzo 1 handles planning, preferences, participation, support and moderation. Venue metadata is additive. Keep a database snapshot and test restoration before rollout. Roll back via a previous Vercel deployment without deleting tables. Review operator assignments, credentials, retention, restore capability, repository ownership and support responsibility with the account owner.

## Proposed 30-day acceptance plan, subject to dependencies

1. Days 1–7. Validate verified venue onboarding, multi-device login, search, photos, calendar, profile, recovery and operator permissions. Arrange a verified recovery channel for username accounts. Agree on cancellation terms and credentials.
2. Days 8–14. Validate payment sandbox and production setup, expiring holds, failure handling, refund ledger, receipts, payout reconciliation and cancellation history. Existing pay-at-venue reservations are not temporary payment holds. Automated refunds, holds, settlement statements and password recovery remain outstanding.
3. Days 15–21. Test plans and recommendations with diverse inventory. Validate invitations, moderation, notification delivery and capacity races with multiple accounts. Complete push reminders, richer profiles, verified reviews, banner/category configuration, additional analytics and privacy review.
4. Days 22–30. Validate supplier-specific detail templates, inventory, pricing, provider confirmations and cancellation flows for contracted categories. Test unavailable states, desktop, Android devices, backups and handover. Uncontracted integrations cannot be promised within 30 days.

Later scope requiring separate estimates and approval includes the social feed, recurring groups, AI concierge, complex split payments, loyalty, broad partner integrations and additional cities. No commercial sign-off, legal review, provider onboarding, app-store submission or production payment certification is represented by this release.
