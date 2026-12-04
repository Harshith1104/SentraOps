# Accessibility verification

The workspace uses native modal focus handling, explicit focus restoration, a keyboard command palette, labeled controls, reduced-motion preferences, text labels on status colors and configurable chart views with a values table. Mobile navigation moves focus into the drawer and makes the uncovered workspace inert while it is open.

Chromium checks the main workspace routes at 1920×1080, 1440×900, 1280×800, 768×1024 and 390×844. Browser journeys exercise password visibility, mobile navigation, command search, keyboard activation, inspector Escape and focus return, and theme persistence.

Lighthouse 13.6.0 scored the public landing page 100/100 for accessibility in its desktop and mobile simulated presets. [Performance results](PERFORMANCE_OPTIMIZATION_REPORT.md)

The first authenticated axe pass identified the chart region and three toolbar button names. The redesign now uses a named chart group and the toolbar's visible button text for its accessible names. The repeat check found zero violations in the sampled WCAG 2.0 and 2.1 A/AA rules for desktop signup, dark and light Overview, light Service Topology, light log inspector and 320-pixel mobile navigation. The 320-pixel overview fit without page overflow. Reproduce with `AXE_SCRIPT` pointing to the installed `axe-core/axe.min.js` file and `node tests/performance/accessibility.mjs`.

Independent WCAG assessment and assistive-technology testing remain open. [Browser results](REGRESSION_TEST_REPORT.md)
