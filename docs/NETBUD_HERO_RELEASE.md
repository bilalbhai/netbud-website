# NetBud scroll-driven homepage hero

The existing [NetBud homepage](https://www.netbud.com.au/) serves the original 300-frame visual story. A second 300-frame set is a smaller landscape derivative for phones and short displays. Both use the supplied ordering and composition. The desktop WebP files are byte-for-byte copies of the approved originals. All 300 inputs decoded at 1920 × 1080. The two supplied posters were confirmed to match frames 1 and 300 pixel for pixel, so those two frames double as the posters.

## Assets and loading

| Variant | Dimensions | Set size | Opening poster |
|---|---:|---:|---:|
| Desktop | 1920 × 1080 | 24,572,636 bytes | 120,490 bytes |
| Mobile | 768 × 432 | 6,276,320 bytes | 33,418 bytes |

Eligible desktop and laptop screens prioritise the opening poster. The initial frame queue requests two nearby frames, then selects exact and nearby frames from the measured scroll position. It allows three active requests, closes evicted image bitmaps and preserves the last drawable frame if an image is late or unavailable. The cache holds seven desktop bitmaps (about 55 MiB excluding in-flight decoding, canvas and browser overhead). Canvas output caps pixel density at 2×.

Phones, tablets, coarse-pointer devices and compact viewports use the existing 22,688-byte mobile frame 300 as their sole hero image. The layout and image work without JavaScript. Switching into that layout removes the canvas, cancels pending frame requests and clears decoded bitmaps. The earlier mobile sequence remains in the published asset directory for rollback and established caching, with no mobile page references to its other frames.

The stage uses native sticky positioning. The pacing update triples the original effective scroll distance after accounting for the measured sticky stage and header. The Skip animation link focuses the homepage services section. Reduced motion displays the final artwork statically. Unsupported browsers, JavaScript failures and supported data-saving or 2G signals retain the lightweight static experience. The existing logo intro can still play once per browser session.

## Performance and acceptance

The Chromium suite passed at 360, 390, 430, 768, 1024, 1440 and 1920 px in portrait or desktop layout, as well as at 844 × 390 in landscape. It exercised initial poster and numbered frame rendering, forward and reverse scrubbing, stop behavior, rapid jumps, rotation, natural release into services, keyboard CTA navigation, a blocked frame, reduced motion and disabled JavaScript. It also checked the accessible headline, account and cart links and the separate NFC demonstration.

Representative fresh-context loopback measurements, with external resources blocked and the previous production bundle measured using the same harness:

| Viewport | Transfer before → after | Image requests before → after | LCP before → after | CLS before → after |
|---|---:|---:|---:|---:|
| 390 × 844 | 551 → 611 kB | 8 → 10 | 444 → 152 ms | 0.011 → 0.000 |
| 1440 × 900 | 551 → 827 kB | 8 → 9 | 380 → 152 ms | 0.191 → 0.0001 |

Three animation requests were made during initial load in each responsive scenario. The largest measured scroll jump settled on its exact target within 132 ms across the local runs on the final bundle. This is a lab frame-settling time. Field LCP, CLS and INP remain unmeasured. The existing production page has 8 px of document-level horizontal overflow at 360 px in this browser. The new hero stays within its container. Physical iOS Safari and Android Chrome devices were unavailable.

The same suite passed on the production domain at 390 × 844 and 1440 × 900. One cold hosted run measured 284 kB transferred, 4.17 s LCP and zero CLS at the mobile viewport. The desktop run measured 500 kB transferred, 0.46 s LCP and 0.0001 CLS. The 2.5 s LCP target was exceeded in that mobile sample. The slowest tested frame jump settled within 418 ms across these hosted runs, including retrieval of uncached WebPs. Ten screenshots were captured from the live homepage and include the two endpoints, intermediate frames, the transition to services and the reduced-motion view.

## Deployment and rollback

Marketing commit 1eac799, Pages deployment 0729f68d, separates the compressed frame buffer from the seven-frame decoded bitmap window. Desktop prefetches up to 24 frames ahead during scroll and seeds the first twelve frames after page load. The cold-cache Chrome test used a 16.5 s scroll and emulated 80 ms latency at 3 MB/s. The longest frame hold around the phone and NFC tap fell from 234 ms to 67 ms. The final live pass reached frame 300, stayed at most one frame behind, and showed no backward frames, overshoots or failed HTTP responses. The scroll range stayed at 3,598.8 CSS px. A fresh live mobile visit requested just the original final poster. All artwork and CSS hashes matched the previous build. Restore Pages deployment 0730af7a for the release before desktop buffering.

Marketing commit 5dc7111, Pages deployment 0730af7a, corrected an out-of-order paint during continuous forward scrolling. The first live Chrome pass painted frame 110 and then frame 109 because a prefetched frame could be shown before it was requested. The renderer now selects only a loaded frame between the last paint and the current target. The controlled delayed-frame test passed. Both post-deploy live passes reached frame 300 with no backwards frames or overshoots. Frame downloads still caused brief catch-up delays during the tap in one pass. Only the homepage script version and renderer changed. Restore Pages deployment 50e2865e to roll back.

Marketing commit b5aad16, Pages deployment 50e2865e, retouched the flattened source sequence. Laptop bezel, display and deck masks are applied in frames 64–300. The phone begins entering at 157 and received a mapped glass and display matte. The card enters at 162 and uses a single rebuilt satin surface, a repainted contactless symbol and tracked perspective through the tap and return. The corrected frame 300 supplied the replacement 768 × 432 mobile poster. The storefront lead-in is byte-identical to the previous release. Versioned frame URLs prevent older immutable WebPs from being reused.

All 237 desktop exports decoded at 1920 × 1080. Local Chrome Incognito verified playback at all five desktop sizes and one static request at all three mobile sizes. The live review scrolled to the laptop entrance, finished website, tap, phone reveal and final scene, then checked adjacent frames in reverse. Live production hashes matched the reviewed stylesheet, renderer, opening WebP, tap transition WebP and both final WebPs. The live mobile test fetched just the corrected 27.3 kB poster. Restore Pages deployment 267c1c58 to roll back.

Marketing commit bd39a99, Pages deployment 267c1c58, centered the existing mobile final frame by trimming the empty left area with CSS. The desktop nominal height changed from 550svh to 465svh, with a sticky-stage adjustment that shortened the measured range at 1440 × 900 from 4,257 to 3,599 px. Chrome Incognito measured about 18.3% more frame progression per scroll pixel at all five desktop sizes. Desktop forward and reverse playback, the opening storefront, final frame and CTA positions passed. Phones at 360, 390 and 430 px and the emulated wide tablet requested only frame_0300.webp. Only the homepage and versioned stylesheet changed. Restore deployment f9406bc3 to roll back.

The desktop composition was restored in marketing commit 205fe4f, Pages deployment f9406bc3. On the previous live build, a 1366 × 768 Chrome Incognito desktop reporting coarse touch input received the mobile poster and stacked layout. The new 1024 CSS px breakpoint is independent of pointer and hover capability. A small device classification step keeps recognised phone and tablet browsers on the static final frame. Reduced motion and JavaScript-disabled desktop checks retained the side-by-side composition. With JavaScript disabled, the CSS fallback selects the layout by viewport width.

Live Chrome Incognito passed at 1280 × 720, 1366 × 768, 1440 × 900, 1536 × 864 and 1920 × 1080, plus 1366 × 768 with touch enabled. Each desktop opened on frame 1, advanced through intermediate frames, reached frame 300 and reversed on upward scroll. At 1440 × 900 the effective scroll range remained 4,257 CSS px, three times the original 1,419. Emulated phones at 360, 390 and 430 px and an emulated 1366 px iPad each downloaded only the final frame. Both CTA routes responded and the three public assets matched the release package. Cloudflare uploaded three changed files and reused the existing animation assets. Restore Pages deployment 59595f5c to roll back.

Desktop playback was restored in marketing commit 55bb3ee, Pages deployment 59595f5c. The previous media query excluded 960 px desktop windows and disqualified devices with any coarse pointer. The new query accepts a hover-capable fine primary pointer at 900 × 581 CSS pixels or larger. Live Chromium passed forward, reverse, pause and keyboard skip at 960 × 900 and 1440 × 900, with effective scroll distances of 4,305 and 4,257 CSS px respectively. Phone and tablet touch emulation each requested only the final frame. Cloudflare uploaded three changed files and reused the existing frames. Restore Pages deployment 4a0ec230 to roll back.

The static mobile and tablet hero shipped as marketing commit `4ac6789`, Pages deployment `4a0ec230`. Live Chromium verified one 22,688-byte final-frame request, a normal-flow hero, no canvas or skip control on touch viewports, rotation, and the final image with JavaScript disabled. Resizing from the desktop hero to a compact layout removed the canvas and scrolling then issued no additional sequence requests. Desktop retained the 4,257 px range at 1440 × 900, three times the initial 1,419 px range. A fresh hosted 390 × 844 run measured 0.71 s LCP and 0.013 CLS. These are browser lab measurements. The three uploaded files were the homepage, stylesheet and renderer. Roll back this follow-up to `6377dec3` if required.

The pacing follow-up shipped as marketing commit `11b1015`, Pages deployment `6377dec3`. Live Chromium measured 1,419 → 4,257 CSS px at 1440 × 900 and 924 → 2,772 CSS px at 390 × 844. Both views passed forward and reverse scrubbing, stationary-frame checks, keyboard skip to the focused services section and reduced-motion fallback. The homepage, stylesheet and renderer were the three uploaded files. Roll back this follow-up to `27ca5b80` to restore the original hero speed.

Production marketing commit `b5a9873`, packaging commit `cf8fd6c`, Cloudflare Pages deployment `27ca5b80`. The reviewed 827-file artifact changed the homepage among existing deployed files. The WebP variants, renderer, stylesheet, manifest and scoped cache policy were added. The original archive and PNG masters are outside the public artifact.

Hosted checks matched the homepage, renderer, stylesheet, manifest and both ends of each WebP variant to the reviewed package. Cloudflare returned one-year immutable caching on the manifest and sampled WebPs. Services, the A$50 preview, account and checkout returned HTTP 200. The unauthenticated admin session endpoint returned HTTP 401.

For immediate rollback, restore Pages deployment `cb586b06`. For subsequent rebuilds from the previous marketing tree, revert the four hero commits published after `978089c`. The existing analytics, commerce and owner-dashboard assets in the package retain their prior hashes.
