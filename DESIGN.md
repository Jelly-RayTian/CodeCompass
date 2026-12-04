# CodeCompass design

## Product and visual direction

CodeCompass is an English-first macOS workspace for repository exploration.
Its graphite and ice-blue direction uses the Atlas reference for the large
dependency canvas and file evidence. The entry screen offers a local folder,
a public GitHub repository, a bundled example, and the recent workspace list.

| Role                                          | Token   |
| --------------------------------------------- | ------- |
| Window                                        | #151619 |
| Canvas                                        | #101318 |
| Surface                                       | #1B1E24 |
| Secondary surface                             | #232831 |
| Border                                        | #343A46 |
| Main text                                     | #F2F6FC |
| Muted text                                    | #AAB5C6 |
| Selected file, navigation and primary actions | #A8D8FF |
| Incoming relationships                        | #89AFC8 |
| Warnings                                      | #F3BC8B |

The built-in theme is dark. Geist is the interface face. Geist Mono identifies
paths, graph labels and metrics. Latin variable subsets ship in the desktop
bundle. The existing compass remains the brand mark and uses the graphite and
ice-blue palette in the app and on the workspace.

## Layout and workflow

- The repository workspace opens first. A native folder picker accepts local
  projects. The GitHub field accepts an HTTPS URL or `owner/repository`.
  A bundled example opens through the same local scan and analysis pipeline.
- The primary views live in a floating navigation bar. A narrow window docks
  that navigation at the bottom and keeps the same destinations accessible.
- The dependency graph gets the main stage at moderate density. Repository and
  file filters stay accessible. Selecting a file docks evidence on the right
  and gives the remaining viewport to the graph. Narrow windows put evidence
  below the graph and preserve the same interaction and controls.
- The file inspector follows real dependency edges. Its rows expose import and
  reference paths, focus the related file, and link into the read-only viewer.
- The opening workflow reports stages and errors using the same controls. The
  deployed browser preview labels its example data.

## Motion

Graph focus is the signature motion. A shallow perspective treatment is applied
to the background grid, while the nodes and edges share one flat, readable
coordinate system. Selection moves the camera to the target with a 560 ms
transition. The inspector enters over 220 ms and the camera responds to
changes in the actual canvas dimensions. Simple state feedback takes
120–180 ms. The system reduced-motion preference makes camera moves immediate,
keeps focus indicators, and suppresses decorative transitions.

## Performance and verification

Keep first-load JS under 170 KB gzip and the main CSS bundle under 50 KB
uncompressed. Load the graph and editor when opened. The browser preview
targets Lighthouse Performance ≥ 90, LCP ≤ 2.5 s and CLS ≤ 0.1. Verify the
entry screen, graph fit, camera focus, evidence, navigation, and source at
desktop and narrow sizes. Compare motion with the system preference off and on,
and verify local and public GitHub import through the native commands.

## Architecture overview

The graph offers Files and Modules views. Modules starts in a rotatable WebGL
overview with five possible architecture roles: Interface, Services, Data,
Tests and Shared. The lanes have distinct colors. A module's stack height and
label reflect the number of files. The side panel gives incoming, outgoing and
internal import counts and shows the matched path rules. Aggregated direction is
always importer to dependency. The modules are heuristic labels derived from
indexed file paths and names.

Selecting a module lights up its relevant edges. Directional pulses follow
only those real cross-module links. An accessible module list provides the
same focus and drill-down controls. Open files switches to the existing 2D file
graph, scoped to the module. Return to Modules restores the focus. A flat
overview is available when WebGL is unavailable and can be selected manually.
On narrow screens the inspector stacks below the stage. Reduced motion keeps
static arrows and suppresses the edge pulses. Three.js and the WebGL scene
load only when requested, and the renderer pauses when out of view.
