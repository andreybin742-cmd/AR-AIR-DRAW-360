# AR AIR DRAW 360 — native iOS prototype

This folder starts the native iOS implementation. The GitHub Pages web demo remains untouched.

## Target
- iPhone 12 and newer: rear-camera ARKit world tracking, camera passthrough, hand pinch detection, and world-anchored strokes.
- Initial drawing mode: raycast the index fingertip onto ARKit-detected real-world planes. This is the reliable fallback for iPhone 12; it is not unrestricted volumetric hand tracking.
- LiDAR-capable devices: a later depth-aware mode can improve free-space placement. LiDAR is not assumed to exist on every Pro model or every supported device.

## Current status
This is source scaffolding, not yet a signed/installable iOS app. It must be opened/built with Xcode on a Mac, then tested on a physical iPhone. Camera permission and ARKit capability are required.

## First prototype interaction
1. Point the rear camera at a well-lit room with visible surfaces.
2. Move the hand into the camera view.
3. Pinch thumb + index finger to begin a stroke.
4. Move the fingertip over a detected plane; release the pinch to finish.
5. Walk around the anchored stroke to inspect it from other angles.

The first pass intentionally uses detected planes for depth. A single RGB camera cannot infer the exact 3D fingertip position in free space. A true free-air mode needs a depth source or a clearly defined depth-control technique.

## Files
- `ARAirDraw360/ContentView.swift`: SwiftUI entry point and AR view.
- `ARAirDraw360/ARDrawingView.swift`: ARKit session, Vision hand-pose detection, pinch state, raycasting, and anchored stroke rendering.
- `project.yml`: XcodeGen project definition.

## Build
On a Mac with Xcode and XcodeGen installed:
```sh
cd ios
xcodegen generate
open ARAirDraw360.xcodeproj
```
Select a physical iPhone, set your own development Team in Signing & Capabilities, then Run. Simulator is not suitable for validating rear-camera hand tracking.
