# Project contract

## Purpose

Eine deutsch- und englischsprachige Projektseite fuer offene Biosensorik und selbstbestimmtes Biofeedback mit lokaler Datenverarbeitung.

## Primary goal

Deliver the smallest usable result that satisfies the current user request and
can be verified at its real output surface.

## Goal and session continuity

Overall goal: publish a German one-page project website named Pulsraum on GitHub Pages and connect the user-owned domain pulsraum.eu. The user explicitly authorized launch and domain configuration on 25 November 2026.

Resume existing GSD `.planning/` state or the established project checklist.
Until an execution workflow owns the state, use this small active checklist:

- [x] Create the separate public repository GeorgeFejer91/Pulsraum and verify its control plane.
- [x] Publish four sections: project description, application domains, team, participation/contact.
- [x] Verify the stretch accordion in desktop and smartphone browser renderings, including 320 to 1440 CSS px, touch, keyboard, dark mode, enlarged text, text spacing and JavaScript disabled.
- [x] Connect pulsraum.eu and www through Namecheap DNS. GitHub's health check validates both names, and live HTTP serves the page and www redirect.
- [x] Verify the GitHub Actions deployment of the visually checked artifact.
- [x] Verify the rendered site and www redirect over HTTPS with enforcement enabled.

Replace these bootstrap tasks with the agreed product tasks. Before a session
ends, record the next concrete action, blockers, evidence, and last-observed
branch/commit/publication state in the canonical task owner. Keep one active
checklist and do not close the overall goal before its acceptance criteria pass.

Current website update:

- [x] Center the matching theme and language switches below the menu links.
  The sun and moon select light and dark. DE and EN select the page language.
  The rendered suite checks placement, selected states, labels, keyboard and
  touch operation, reflow, and persistence across reloads.
- [x] Combine the overview and foundations into Grundlagen. The heart, lung
  and gamepad topics show Polar Stream Mini’s quick start and signal reference,
  Lyn Phan’s smartphone breathing repository and the SleepAp publication, and
  EC Gaming respectively. Projektverlauf and Team follow as separate sections.
- [x] Combine open-source software and on-device biosignal data into one wheel
  topic. A separate breathing-sensor benchmark topic illustrates the planned
  comparison of smartphone and Polar H10 accelerometers with a Vernier
  spirometer. The rendered suite exercises both topics and the old local-data bookmark.
- [x] The first two of five milestones are complete according to the project
  owner. The remaining milestones describe planned validation, local analysis,
  and home sleep measurement research.
- [x] Add compact, expandable team profiles. Each card shows a portrait,
  project role, profile links and affiliations. Opening a card enlarges its
  portrait and text, widens it in the desktop row, and reveals the full profile.
- [x] Show the responsible team members below each overview topic and the hub.
  The rendered suite checks the visible assignments, bilingual descriptions,
  and portrait-and-text layout, including enlarged text and text spacing.
- [x] Give all wheel topics the same measured space for copy and team profiles.
  On wide screens the copy sits left of the wheel and the profiles use the
  row below it. Check that all topics show their full text without internal
  scrolling.
- [x] Remove the team dropdown control from interactive cards. The rendered
  suite checks the five-second mouse hover delay and cancellation alongside
  the existing click, touch, and keyboard interactions.
- [x] Share the illustrations and resource boxes between matching topics and
  phases. Overview illustrations stand alone. Phase illustrations link back
  to their overview topic.

Use the most recent successful [Pages workflow run](https://github.com/GeorgeFejer91/Pulsraum/actions/workflows/pages.yml) and the live visual review to verify publication.

## Non-goals

- No speculative framework, service, abstraction, compatibility layer, or
  deployment system.
- No second implementation tree or duplicate source of truth.
- No capability claim without matching evidence.

Add project-specific non-goals only after they prevent a plausible wrong turn.

## Product/control-plane boundary

- Product source: root HTML, CSS, JavaScript, and `assets/`.
- Agent orchestration and durable project memory: `for-ai/`.
- Local generated diagnostics and scratch evidence: `.for-ai-local/` (ignored).

## Website layout

Keep supporting text, images, and links with their subject. Use connected
nodes in Grundlagen and separate boxes for milestones and people.
Every external link has a visible border around the entire clickable anchor.
Use the Polar Stream link box (`.inline-link`) for projects, repositories,
studies, products and other resources across the site, including every
Vorarbeiten field and team biography. Place the boxes directly beneath the
relevant explanation, one per destination. Use a local logo or source icon,
a descriptive German/English label and the destination icon. Group adjacent
links in a wrapping `.related-links` row. Profile icons and affiliation logos
use their existing bordered anchors.

- **Grundlagen** connects five illustrated concepts to the planned open
  software suite on both desktop and phone. Open-source data, breathing, the
  breathing-sensor benchmark, ECG and creative biofeedback sit inside one
  dashed circle. The open-source topic covers local recording, storage and
  analysis. Its bilingual copy identifies the suite as in development. Its
  public code repository will follow when development is complete. The benchmark topic uses a phone, chest strap and spirometer SVG
  to show which measurements will be compared. The five nodes
  and central suite use icons with accessible names in German and English.
  Choosing a node turns the cloud toward its inline explanation while the
  icons stay upright. The wheel sits on the right on wide screens and turns
  toward the detail panel on the left. The main title uses the menu's pulse
  logo to the left of the word Pulsraum. On wide screens, primary content uses
  the left column and profiles share a full-width row beneath the wheel.
  Pretext measures the copy and profiles of all six topics at their rendered
  widths and current type size. The tallest result for each region sets a
  shared height for that region. Distribute unused space evenly around the
  groups. Switching topics keeps the wheel and following section in place.
  On narrow screens the copy and profiles stack below the wheel and share one
  measured panel height while a topic is open. Short or narrow screens use
  normal document scrolling when the content extends below the viewport.
  Keep text readable at user-selected sizes and reserve more room when needed.
  The visible overview advances through the five spokes every 15 seconds
  and starts a fresh countdown after a manual selection. It preserves keyboard
  focus and scroll position, and honors reduced motion. On desktop, the title
  moves and scales into place as the explanation appears.
  Each topic ends with two-sentence profiles beside circular portraits.
  Daniel appears for the open-source data topic. George and Alexandros
  cover the science and signal processing, joined by Alex for hardware
  ergonomics on the breathing, benchmark and ECG topics and by Daniel for
  creative biofeedback. The hub shows all four. The site reuses the Team
  portraits.
  Selecting the gamepad opens a miniature Polar Plane flight through rings.
  The preview uses the simulated ECG's beat intervals to drive its excitement
  gauge and the plane's altitude. It links to EC Games and shows a still
  flight when motion is reduced or JavaScript is unavailable.
  The heart and lungs animate inside their nodes. Each reveals its own trace.
  The heart topic and Phase 01 show Polar Stream Mini’s quick start and signal
  reference alongside the Polar Stream and Excite-O-Meter repositories. The lung topic links to Lyn Phan’s smartphone
  accelerometer project before the SleepAp citation, which uses the same
  citation box as the Team publications. Respyra 2.0 links to the method
  through Polar Mini’s waveform documentation.
  The gamepad topic links to the EC Gaming repository beside the Polar Plane
  link. Polar Plane uses the airplane and ring from its game artwork. The EC
  Gaming repository links use the project’s ECG pulse logo throughout the site.
  The Excite-O-Meter project link includes the original logo and credits
  it as the foundation for Polar Stream Mini and EC Gaming that Pulsraum
  continues to build on.
  The hub shows both stacked traces. The old `#bausteine` bookmark
  leads to the merged introduction. The close control or Escape
  returns focus to the selected node. With enlarged text, a labeled picker
  complements the pictograms. Native fragment links reveal the same topics
  when JavaScript is disabled.
  The SVG symbols in `assets/illustrations/overview-icons.svg` were traced from
  `artwork/overview-pictograms.png`. The whole map expands and contracts in
  time with the breathing trace, while all five nodes and the central suite
  float at individual horizontal and vertical speeds. Drift distances scale
  with the icons.
  Every spoke follows the geometric centers of its node and the hub as they
  float. The breathing and ECG spokes each draw the same NeuroKit2 samples as
  their scrolling plot and share its playback clock. The waveforms travel from
  the lung and heart icons toward the suite along their moving spokes.
  Each waveform replaces its static connector during playback.
  The breathing trace sits above the ECG. The lungs expand and contract with it,
  and the heart pulses as each R peak arrives at the right edge. Each row
  shows its source and simulated rate. Reduced-motion and JavaScript-free
  views show the map, organs and traces at rest.
  Beside the breathing topic's trace, a lung pictogram sits inside a Polar H10
  strap. Both expand and contract with the simulated breath.
  The ECG models a resting chest-strap signal at 130 Hz with variable beat
  spacing, breathing-related baseline drift and intermittent contact noise.
  Regenerate the checked-in paths with `python scripts/generate-signals.py`.
- **Projektverlauf** presents the five milestones in an ordered list. Each card
  shows “Phase 01” through “Phase 05” at the top left in both languages. A
  labeled progress checkbox sits at the top right and is at least 44 CSS
  pixels square at the default text size. Completed milestones are checked
  and planned milestones are empty.
  Visitors can read these statuses in either language. Keep the
  distinction between completed prototypes and planned measurement validation.
  Give each phase a concise professional title in both languages that names
  the technical or research objective. Describe the specific instrument or
  implementation in the fields below and put its link with the prior work.
  Each card names the goal, the completed or planned deliverable, and the existing
  work it builds on, in German and English. Keep relevant sources with the
  prior work. One animated scene shows the outcome on the right, or below the
  text when the columns stack. Each scene uses one inline SVG. Entering the viewport
  starts a continuous loop when the visitor allows motion.
  The ECG, breathing, sensor benchmark and open-source data topics reuse the
  illustrations from phases 01, 02, 03 and 04 respectively. The shared resource boxes include the SleepAp
  citation in the breathing topic and phases 02 and 05, and the EC Gaming
  repository in creative biofeedback and phase 04.
  Reduced motion and JavaScript-free views show the complete still diagram.
  In the Bluetooth ECG card the Polar H10 strap stays still and the pod
  lettering pulses with the ECG trace.
  The smartphone breathing diagram uses the same dot-eyed cartoon as the
  home PC scene, standing with both feet visible. The plotted breath samples
  drive the mouth opening, airflow, abdomen, phone and graph cursor together.
  The cursor draws the blue rising trace as particles enter the mouth and the ochre falling
  trace as they leave. The phone waves use the active segment's color.
  The validation card illustrates the planned recording session. Both phone
  screens identify the three traces by device name alone.
  The card places a translucent breathing adult with both sensors
  on the left and an enlarged view of the same phone on the right.
  The editable scene in `assets/models/polar-h10-worn.blend` contains the
  worn underbust band, rigid H10 pod and upright Vernier spirometer. The
  adult has closed eyes and a lip seal on the mouthpiece. The other hand
  holds the phone against the upper abdomen and follows its breathing travel.
  Its 108 frames at 24 fps show a breath through external motion. Chest
  excursion and elbow movement are amplified for the inline figure. Both
  arms articulate at the shoulder and elbow while preserving their grips.
  During the 1.75 s inhalation the breastbone moves forward and up, the
  shoulders lift slightly and the lower ribs widen a little. The Blender
  scene notes cite the motion-capture studies used for this illustration.
  Blue tracers fade with distance beyond the lips into both sides of the chest
  and regain opacity along the same path during expiration. One translucent
  material covers the whole avatar. A blue arrow points away from the abdomen.
  Expiration reverses the motion, with amber tracers and an amber arrow
  pointing back toward the abdomen. The inline figure uses 54 poses from this render,
  arranged in six rows of nine in `breathing-validation.webp`. One clock
  advances the atlas and the phone traces. The traces
  illustrate displacement, filtered chest acceleration and spirometer flow.
  Flow is negative during inspiration and positive during expiration.
  The editable Blender source lives in the repository.
  The local-analysis card shows a measurement moving directly from the user's
  smartphone to their home PC. Both devices and the one-way arrow remain
  visible in the still diagram. The planned sync uses no cloud service. A
  seated person sees two example results on the monitor: heart rate from
  the ECG and breathing rate from the respiratory trace. The cartoon has
  an oval head and two dot eyes facing the monitor. One foot reaches forward
  and the other tucks back, so both legs are visible. After the traces
  arrive, the monitor shows the rates and marks a gap in the recording.
  The person stays neutral until the results appear, then smiles and returns
  to a neutral expression for the next recording.
  The final phase depicts the proposed overnight setup for a comparison
  protocol and phone holder. Access to a clinical reference monitor and
  overnight validation are future steps.
- **Team** shows four compact profile cards with matching circular portraits,
  project roles and summaries, icon link buttons and affiliations. Use localized
  institute wordmarks and keep them legible in both themes. Show affiliations
  without wordmarks as named links. Opening a profile enlarges its portrait and
  text, and reveals its biography, publications or projects where available.
  Pretext measures the text as the card grows and reflows. The biography
  becomes visible as the space beneath the affiliations expands and retracts
  with that space on collapse. A wide white halo pulses around the border
  under a mouse pointer in both themes. Click or tap the card to toggle its disclosure.
  A continuous five-second mouse hover opens a compact card. Leaving the card
  before then cancels the delay. Keyboard focus outlines the whole card, and
  links remain independent. A text-only Profile control stays visible without
  JavaScript. Above 680 CSS px the cards appear
  in two aligned pairs, and the selected card takes more of its row's width.
  On narrower screens the profiles stack and the selected card grows vertically.
  Keep the cards in reading order and allow one open profile at a time.
  A link in the footer opens GitHub for participation.

Apply the [accordion stretch geometry](skills/uncodixfy-pretext/references/accordion-stretch.md)
to content boxes. Center content groups on both axes within their boxes.
In stretched cards, share extra height equally above, between and below peer
groups. Keep the compact team headers at the top of their cards.
For the affiliation row, equalize the visible gaps from the card edges
and between the two full logos. Center each logo on its own row when they wrap.
Use equal 24 px marks at both ends of stand-alone external links, with centered
labels, 8 px gaps and 13 px inline insets. In narrow containers, place the
marks together above the label so larger text has the full width. Keep the
original proportions of full affiliation wordmarks.
Use destination-specific actions and keep DOI and URN text with the citation.
Center milestone copy and art within their cells below the corner markers.
Menu bars use edge anchors. On desktop, start the sidebar at the top and align
the brand and link text to the leading side. Anchor the localized MPI Berlin
affiliation link at the foot of the desktop sidebar. Immediately above it,
show one compact reference box for each distinct external resource in
Grundlagen. Let the reference list scroll on short desktop screens.
On phones, anchor the brand to the
leading edge of the header and pin navigation to the bottom. The narrow grid
centers link labels within their cells. Center the switch pair horizontally
below the links at all viewport sizes.
Let boxes grow with their contents and preserve reading order on narrow screens.
When the main column has room, place the overview map beside the introduction
or selected detail and pair milestone text with its illustration. On short landscape screens, use the
measured bottom menu height to size the map and let open details grow in the
page flow.

## Motion

Use [PowerPoint Morph](https://support.microsoft.com/en-us/powerpoint/morph-transition-tips-and-tricks)
as the reference for every animated transition between interface states.
Match persistent elements across states and interpolate their position, size,
and styling from the rendered starting layout to the destination. Fade content
that enters or exits, and animate affected neighbors as part of the same
transition. Use the shared 620 ms duration and linear timing for CSS and
JavaScript so matching elements cover the same fraction of their paths at each
moment and arrive together. Use the real destination layout for responsive
measurements.
With reduced motion, apply the destination state immediately. Signal playback,
illustration loops, and hover emphasis retain their own timing while displayed.

## Architecture and ownership

The site uses static HTML and CSS with locally served JavaScript. The build script copies the pinned Pretext browser modules and license. The ordered milestone cards use native document flow and Pretext measurement for enlarged text. The Pages workflow stages only public website files and requires rendered verification of that artifact before deployment.

Public copy describes planned measurement software, not an already validated medical device. Polar H10 is part of the core concept. Physiological processing in the planned applications stays on the receiving device. The page covers personal health, medical-reference comparison/validation, and creative/immersive biofeedback. Publish only the selected public project text; private grants, financial declarations, account data, unknown credentials and invented partner commitments do not belong here.

The visual direction uses warm light surfaces, deep green type, compact document flow and three anchor-linked sections. The dark theme uses subdued green-black surfaces. The theme follows the system until a visitor chooses a mode, and the browser retains that choice when storage is available. Use blue for respiration and red for ECG in both themes, with text labels on the two signal traces. Native controls, visible keyboard focus, wrapping text and a usable no-JavaScript fallback are required. German is the default and the JavaScript-free version. The menu switches the whole page between German and English and remembers the selection when browser storage is available. Keep both versions aligned and avoid em dashes in project copy.

The main navigation stays visible as a left sidebar on wide screens with a mouse or trackpad and as a bottom menu on phones and narrow screens. Native anchor links scroll smoothly when the visitor allows motion. The bottom menu leaves room to reach the footer and its links. This layout shipped in `f1a6ab7` and passed the live Brave, Chromium, and WebKit checks. [Pages deployment](https://github.com/GeorgeFejer91/Pulsraum/actions/runs/45833362433)

Links to other pages open in a new tab or window.
Same-page links navigate within the current tab.

## Current verified state

- Public repository and four-section static site created on 25 November 2026. Bootstrap and context checker passed; npm build/syntax and four-section/local-asset checks passed.
- GitHub Pages built and deployed 7b007bd1471018d5ba12422196c01028dce0d131 from the root of main. The public HTTP page served matching HTML, CSS and theme JavaScript. Chromium verified both themes at 320, 390, 844 and 1440 px, including 28 measured text regions, keyboard focus, theme persistence, signal contrast, and text spacing.
- Locally staged accordion content passed 12 rendered cases in Chromium and WebKit. Desktop, narrow and landscape phone, both themes, and enlarged-text screenshots were inspected. Physical phones and screen readers were outside the tested matrix.
- Main and origin/main matched at `f39ef3123c6a07c705637b90845201bc9c48b0f2`. The [Pages workflow](https://github.com/GeorgeFejer91/Pulsraum/actions/runs/45687232807) passed the rendered checks, retained 24 screenshots, and deployed that commit successfully. The live HTTP site passed the same 12 browser cases. Its desktop Chromium and phone WebKit renderings were inspected.
- Both Namecheap authoritative nameservers and public resolvers 1.1.1.1 and 8.8.8.8 returned all four GitHub Pages IPv4 addresses for pulsraum.eu and the www CNAME to GeorgeFejer91.github.io. Requests using those DNS answers returned the German four-section page at the apex (HTTP 200) and a www redirect to it (HTTP 301).
- On 26 November 2026, Brave reproduced a certificate hostname error for both public names. DNS and CAA checks passed. Removing and immediately restoring the same custom-domain binding restarted GitHub Pages certificate provisioning. GitHub approved a certificate for `pulsraum.eu` and `www.pulsraum.eu` and accepted HTTPS enforcement.
- All four HTTP and HTTPS entry URLs ended at `https://pulsraum.eu/` after the edge cache refreshed. The HTML, CSS, and two entry scripts matched deployed commit `f39ef3123c6a07c705637b90845201bc9c48b0f2`. On Windows, Brave, Chrome, Edge, Playwright Firefox, and Playwright WebKit passed entry URL, main navigation, and accordion checks at desktop and phone viewport sizes. The existing live Chromium and WebKit visual suite passed all 12 cases. Physical phones and the Safari application were outside the test matrix.
- Native UI selection requires fresh state after window-size or user-input changes. Scope edits to this domain's website records; preserve mail, SPF, account and security settings.

Git and runnable checks are the authority for branch, revision, and behavior.
Do not turn this section into a second status ledger.
