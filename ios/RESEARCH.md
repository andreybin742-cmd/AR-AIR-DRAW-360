# AR AIR DRAW 360 — technical research

## Target experience

Use the rear iPhone camera. A pinch between the thumb and index finger starts a stroke; opening the fingers ends it. The stroke must be rendered in the camera view and remain anchored in the room while the user walks around it.

## Open-source research

- [ARPaint](https://github.com/oabdelkarim/ARPaint) — an older ARKit + Vision + SceneKit sample that demonstrates finger-driven drawing. Its approach is useful to study for gesture tracking and world-position estimation. The repository README does not identify an explicit open-source license and the repository tree does not expose a LICENSE file, so its source code is not copied into this project.
- [RealityKit-Sampler](https://github.com/john-rocky/RealityKit-Sampler) — a broader RealityKit sample collection with ARView, anchors, entities, raycasts, and a Vision hand-interaction example. It is MIT-licensed. It is a reference for framework patterns, not a source-code dependency.
- [AR-ML-Drawing](https://github.com/jpaik7/AR-ML-Drawing) — an interesting real-time 3D hand-drawing project, but its README says the Core ML model and auxiliary files were redacted, so it is not a complete drop-in base.
- [ARBrush](https://github.com/laanlabs/ARBrush) — an experimental SceneKit/Metal 3D drawing demo, useful as a rendering reference.

## Current implementation status

- Rear camera and ARWorldTrackingConfiguration.
- Vision hand-pose detection with thumb/index pinch recognition.
- Live preview: each accepted world-space point adds a visible RealityKit segment immediately.
- On pinch release, the same world-space anchor remains in the AR scene; geometry is not rebuilt.
- Large point jumps are not connected, reducing accidental long lines when tracking drops.

## Known limitations / next engineering tasks

1. The current point placement uses ARKit estimated-plane raycasts. This is a surface-constrained first mode, not unrestricted volumetric air drawing.
2. The normalized Vision-to-screen coordinate mapping is still a first-pass portrait mapping and needs physical-device calibration.
3. The next research task is a carefully constrained feature-point depth estimator (inspired by the published ARPaint approach) to test whether the iPhone 12 camera feature cloud can support more free-space drawing. It must be evaluated for jitter and depth stability before becoming the default.
4. A simulator build only verifies compilation. Camera tracking, pinch thresholds, coordinate mapping, and world persistence must be tested on a physical iPhone.

## Device expectations

iPhone 12 supports ARKit world tracking but has no LiDAR scanner. A camera/feature-point approach can estimate some scene geometry, but it is not equivalent to LiDAR depth sensing and must not be presented as precise arbitrary 3D hand tracking.
