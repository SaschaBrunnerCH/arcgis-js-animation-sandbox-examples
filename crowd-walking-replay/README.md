# Walking Crowd Replay

Replay the same park visitors at Park Lepelenburg in Utrecht as
**Smooth Crowd Replay**, now with a character rig. Walk and idle are
procedural pose clips on rigid body parts, not embedded glTF animations.
The SDK renders the city; the app renders the figures using the public,
experimental `RenderNode` interface.

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm build
```

ArcGIS Maps SDK for JavaScript 5.2.9, map components, WebGL2, Vite, and
TypeScript. No API key or account is required. The example starts paused
and the timeline can always be scrubbed, including in reduced-motion mode.
**People** selects 1–100 visitors (default 18) without changing the replay time.

`src/rig.ts` uses distance to sample each walk cycle: during straight,
steady movement a supporting foot stays planted as the body advances.
Knees bend to meet the ankle targets. Idle shifts the upper body while
the soles stay in place. The body faces the current segment and pivots
at corners. The simple start/stop blend and turning model do not
guarantee foot contact on tight turns or uneven terrain.
`src/crowd-node.ts` draws only the selected roster's rig parts as depth-tested
instances. Native contact shadows indicate where the characters meet the ground and keep
manual seeks visible when SceneView suppresses animation redraws.
The rig uses fitted grades from the mesh over the lawn and path, not a general
terrain-following solver. These authored tracks are not a crowd simulation.

The [Utrecht integrated mesh](https://www.arcgis.com/home/item.html?id=8659b0469b684ff7bdef26ab7740b7d1)
is hosted by Esri (mesh credits: Kavel10, Esri Nederland). The mesh, surrounding
imagery, and terrain require internet access. The light polygon follows the mesh
and marks the shared replay area across the path and lawn.
The fictional tracks and original rig are covered by the repository's MIT
license. To regenerate the static figures used by the companion demos, run
`node src/export-standing-model.ts <destination-directory>` from here.
