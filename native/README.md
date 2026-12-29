# SlotZo native scaffold

SlotZo helps players discover sports venues, compare hourly rates and reserve courts. Venue owners manage availability. The initial native product covers five capabilities at different depths.

| Capability | Included here |
| --- | --- |
| Accounts | Email sign-up, confirmation, sign-in, Apple and Google through Supabase browser OAuth with PKCE, restoration and local sign-out |
| Discovery | Published venues ordered by newest update with a stable ID tie-breaker, area/sport/name search and venue covers |
| Offline access | Last successful page of up to 100 listings per project and user, refresh status, local search, Android price-sort preference |
| Live updates | Single revision marker on visible listing changes, refetch on subscription and manual refresh |
| Reservations | PostgreSQL owner availability controls, reserve/cancel functions and history. Booking UI and payments are outside this slice |

The website and Android WebView continue to use the existing backend. The Android :installed module updates the current direct-download application (in.slotzo.mobile). It shares the Compose venue browser, Room cache and ViewModel with :app and reads the live public directory. On Android, Home → Venue directory opens the native browser. The first successful sync stores public listings locally. Selecting a venue revalidates its ID before opening the authenticated WebView calendar. The offline startup dialog also offers the directory. The partner account view stays separate.

Build the update with ./gradlew :installed:assembleRelease :installed:testReleaseUnitTest :installed:lintRelease from native/android. The unsigned APK must be signed with the same local key as the prior direct-download APK. The legacy android/build.sh produces a WebView-only binary and is unsuitable for this update.

The Supabase pilot (:app and iOS) uses separate application identifiers. It does not import production identities, listings or bookings. The feed is a player-facing slice. The existing owner dashboard, community and other tabs have not been ported. Keep this pilot isolated until account ownership has been reconciled and one booking system has been designated authoritative.

## 1. Shared Supabase project

Use a dedicated development project. Run [the migration](supabase/migrations/202612290001_slotzo.sql) once in its SQL editor. It expects the standard Supabase auth and storage schemas and the supabase_realtime publication. Keep RLS on. Never embed a database password, provider secret, secret key or service-role key in a mobile client.

- Authenticated readers can see published venues. Owners can also see and edit their drafts. Owner IDs are UUIDs. Keep contact details out of public listing fields.
- Each authenticated account can create its own listings. To require partner approval, gate venue creation with a server-managed grant before rollout. A profile is optional and private.
- Upload images with the Storage SDK. The private bucket sz-user-media accepts an account UUID followed by a slash and file name. The public bucket sz-covers accepts venue marketing assets. Use a fresh path such as OWNER_UUID/IMAGE_UUID.jpg when changing an image. Set cover_path to that relative path. Never publish confidential media in this bucket. Unpublishing a listing does not remove cached copies or Storage objects.
- Both clients request the same projection from sz_venues. The sz_feed_revision marker contains no user data. Subscribe to UPDATE and fetch a new page through the authenticated client. Slot updates are separate from this directory feed. Cached prices and availability must never authorize a booking.
- Use UTC instants for starts_at. Each venue is a single court with one-hour slots aligned to India time. Owners insert slots and call sz_set_open(p_slot,p_open). Players call sz_reserve(p_slot,p_expected_inr) and receive the reservation UUID. Only the player can call sz_cancel(p_booking) before the start. The row lock, price comparison and partial unique index protect competing requests. All reservations are unpaid. Introduce a payment ledger and settlement rules before accepting payment.
- RLS is additive. Review existing policies before applying to any non-empty project. Plan account erasure and retention for bookings and listings before rollout. Foreign keys prevent deleting owners or players with linked records.

## 2. Projects

    native/
      supabase/migrations/                 PostgreSQL, RLS, buckets, publication
      ios/
        SlotZo.xcodeproj/                  Open in Xcode
        App/                               SwiftUI app and URL scheme
        Sources/SlotZoKit/
          Auth/                            Keychain, PKCE, session observation
          Feed/                            DTO, SwiftData actor, repository, observable model and view
          SlotZoRoot.swift                 Account boundary
        Tests/SlotZoKitTests/
        project.yml                        Regenerate with XcodeGen when changing targets
      android/
        gradle/libs.versions.toml          Dependency versions
        app/src/main/java/app/slotzo/nativeclient/
          AppModule.kt                     Hilt graph and Supabase singleton
          MainActivity.kt                  Compose root and callback handling
          auth/                            Encrypted session manager and authentication
          feed/                            Supabase network and realtime adapter
        shared/feed/                       Room, StateFlow and Material 3
        installed/                         Live directory adapter and native activity
        app/schemas/                       Versioned Room schema
        app/src/test/

## 3. Configure authentication and build

Enable email and password with confirmation in Supabase Auth. Configure Google and Apple providers using credentials for the development project. Register the HTTPS Supabase callback shown in the provider settings with each provider. Add the two exact mobile redirect URLs to the Supabase redirect allowlist.

- app.slotzo.ios://auth
- app.slotzo.nativeclient://auth

Use the same device for email confirmation to retain the PKCE verifier. These buttons use the providers’ browser flows. Provider credentials stay on the server. Use verified HTTPS links for a hardened public deployment. Before rollout, test cancellation, expired codes, password recovery, account linking and offline session restoration with real provider accounts. Recovery and account deletion screens are not implemented here.

### Swift 6 and iOS 17+

Copy Config.example.xcconfig to Config.xcconfig. Enter the project host without a scheme or path and a public sb_publishable_ key. Open SlotZo.xcodeproj in full Xcode, resolve packages and run the SlotZo target in an iOS simulator. Package.swift pins the Supabase and Kingfisher versions. The app entry creates one SwiftData container and one session model. Config.xcconfig is ignored by Git.

Run swift test in native/ios on a Mac with full Xcode. This exercises SwiftData using an in-memory ModelContainer. On Command Line Tools only, the following limited checks compile SwiftUI with a macOS-only memory cache and run the contract test. They cannot validate the SwiftData macros or an iOS device build.

    swift build --target SlotZoKit -Xswiftc -DSLOTZO_TEST_CACHE
    swiftc -swift-version 6 -DSLOTZO_TEST_CACHE Sources/SlotZoKit/Feed/Venue.swift Tests/SlotZoKitTests/FeedTests.swift -o /tmp/slotzo-feed-check
    /tmp/slotzo-feed-check

### Kotlin and Android 8+

Open native/android in Android Studio with JDK 21 and SDK 36. Set these entries in the ignored local.properties alongside sdk.dir, or supply environment variables at build time.

    SUPABASE_URL=https://YOUR_PROJECT.supabase.co
    SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_PUBLIC_KEY

Run ./gradlew :app:assembleDebug :app:testDebugUnitTest :app:lintDebug from native/android. Without configuration the app shows an explicit setup screen. Use a fresh app install when switching projects. Refresh tokens and OAuth verifiers use Android Keystore-backed encryption in no-backup storage. DataStore stores only account-specific sort preferences.

## 4. Verify the vertical slice

1. From the repository root, run npm ci and npm test. The native database suite uses PostgreSQL via PGlite with simulated auth and storage schemas. It does not test Supabase’s hosted gateways.
2. Register two staging users. Create a listing from an authenticated owner client or insert one via the SQL editor with an explicit staging auth.users UUID. Fill name, sport, area, address, hourly_inr and published. Verify the draft is hidden and appears after publishing on another device.
3. Search by area, sport and name. Turn on airplane mode after a successful sync. Reopen the feed with a restored session. Verify the last sync label, cached rows and retry path. Only public listing data is cached. Images may be evicted independently.
4. Reconnect and refresh. Change the price, then unpublish the venue. Check that a successful empty result replaces the old snapshot. Sign out and sign in as a different account. Validate the previous account’s cache is never rendered.
5. Run concurrent booking attempts with different accounts against a single slot. Verify one succeeds. Test cancellation, rebooking and a repeated cancellation. Run provider-specific, device and Realtime tests before connecting any real users.

For a future migration, reconcile the legacy Google identity map and username-based accounts with Supabase Auth UUIDs. Migrate only after verifying account ownership. Backfill media, slots, active bookings and payment records with an audited mapping. Freeze writes during reconciliation and cut over to a single authoritative reservation system before enabling native booking.

## Play ID pilot

Apply the existing venue migration first and then [001_slotzo_player_ecosystem.sql](supabase/migrations/001_slotzo_player_ecosystem.sql) to an isolated Supabase project. The new migration creates public tables including users and bookings. Review any same-name tables before applying it to another project. Run `node test/player.mjs` from the repo root for a disposable local test. Open My Play ID in Android :app or Play ID in the SwiftUI toolbar after signing in. The installed WebView build uses separate authentication.

### Attendance operations

Use a trusted database operator after checking the roster and verifying attendance. All roster, present and recognized arrays contain Supabase Auth UUIDs. The booker is automatically included in the roster. Pass only additional participants as guests. Pass an empty recognition array unless sportsmanship was independently verified.

- For a native booking call `sz_internal.verify_native(reservation, guests, present, recognized)`.
- For the live venue calendar, verify ownership of both accounts first and insert the verified pair into `sz_internal.account_links(account,user_id)`. The adapter assumes the calendar and mapping are in the same database. Call `sz_internal.verify_calendar(venue, day, hour, guests, present, recognized)` with IST day and hour.
- The older numeric venue table lacks a dependable sport and completion record. Leave it excluded until the source can supply both. Never infer attendance from payment or time alone.

Both adapters finalize a one-hour game atomically. The first accepted roster is final. For other integrations, insert the completed booking and individual attendance in one transaction and call `complete_booking_rewards` before commit. Use compensating ledger entries for corrections. Do not expose these operations to mobile roles.

### Rules and limits

The rules row sets Monday-based IST weeks, a three-game weekly target, one engagement point per game and a 72-hour rating window. Keep ten increasing thresholds starting at zero. New thresholds apply on the next XP entry. Skill uses a two-vote prior centered at 2.5 with a 90-day exponential decay. Three prior maximum ratings in the opposite direction over 30 days flag another maximum for review. PlayCred summarizes approved conduct after three submissions. PlayRank currently orders public players by lifetime verified games. Squad details and invitations are read-only. Keep snapshots private and recheck profile visibility when adding future rank scopes. Use a canonical sport ID across sources.

Android retries queued ratings through WorkManager. iOS retries while Play ID is open and on refresh. Both store snapshots per account. Realtime is supplemented by a one-minute refresh. Before rollout, exercise two test accounts against staging, verify offline submissions and reconnect, and test the full SwiftData build with Xcode. No production account mapping, approval workflow or historical awards are installed by these files.
