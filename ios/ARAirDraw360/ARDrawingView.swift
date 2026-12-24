import SwiftUI
import RealityKit
import ARKit
import Vision
import UIKit
import simd

struct ARDrawingView: UIViewRepresentable {
    var statusChanged: (String) -> Void
    var strokeCountChanged: (Int) -> Void

    func makeUIView(context: Context) -> ARView {
        let view = ARView(frame: .zero)
        view.automaticallyConfigureSession = false

        let configuration = ARWorldTrackingConfiguration()
        configuration.planeDetection = [.horizontal, .vertical]
        configuration.environmentTexturing = .automatic
        view.session.delegate = context.coordinator
        view.session.run(configuration, options: [.resetTracking, .removeExistingAnchors])

        context.coordinator.attach(view: view)
        context.coordinator.statusChanged = statusChanged
        context.coordinator.strokeCountChanged = strokeCountChanged
        return view
    }

    func updateUIView(_ uiView: ARView, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator() }

    final class Coordinator: NSObject, ARSessionDelegate {
        weak var arView: ARView?
        var statusChanged: ((String) -> Void)?
        var strokeCountChanged: ((Int) -> Void)?

        private let visionQueue = DispatchQueue(label: "ar.airdraw.vision")
        private let frameLock = NSLock()
        private var isProcessingFrame = false
        private var isPinching = false
        private var lastPoint: SIMD3<Float>?
        private var previewAnchor: AnchorEntity?
        private var previewHasSegment = false
        private var completedStrokes = 0
        private var strokePlanePoint: SIMD3<Float>?
        private var strokePlaneNormal: SIMD3<Float>?

        func attach(view: ARView) { arView = view }

        func session(_ session: ARSession, didUpdate frame: ARFrame) {
            frameLock.lock()
            guard !isProcessingFrame else {
                frameLock.unlock()
                return
            }
            isProcessingFrame = true
            frameLock.unlock()

            let pixelBuffer = frame.capturedImage
            visionQueue.async { [weak self] in
                guard let self else { return }
                defer {
                    self.frameLock.lock()
                    self.isProcessingFrame = false
                    self.frameLock.unlock()
                }

                let request = VNDetectHumanHandPoseRequest()
                request.maximumHandCount = 1
                let handler = VNImageRequestHandler(
                    cvPixelBuffer: pixelBuffer,
                    orientation: .right,
                    options: [:]
                )

                do {
                    try handler.perform([request])
                    guard let hand = request.results?.first,
                          let thumb = try? hand.recognizedPoint(.thumbTip),
                          let index = try? hand.recognizedPoint(.indexTip),
                          thumb.confidence > 0.35,
                          index.confidence > 0.35 else {
                        DispatchQueue.main.async {
                            self.updateGesture(pinching: false, screenPoint: nil, frame: frame)
                        }
                        return
                    }

                    let pinchDistance = hypot(
                        thumb.location.x - index.location.x,
                        thumb.location.y - index.location.y
                    )
                    let point = CGPoint(x: index.location.x, y: index.location.y)

                    DispatchQueue.main.async {
                        self.updateGesture(
                            pinching: pinchDistance < 0.065,
                            screenPoint: point,
                            frame: frame
                        )
                    }
                } catch {
                    DispatchQueue.main.async {
                        self.statusChanged?("Не удалось распознать руку")
                    }
                }
            }
        }

        private func updateGesture(
            pinching: Bool,
            screenPoint: CGPoint?,
            frame: ARFrame
        ) {
            guard let arView else { return }

            if pinching, let screenPoint {
                // Vision points use a bottom-left origin and the request uses
                // .right orientation. Convert back to the camera buffer's
                // top-left image coordinates before applying ARKit's transform.
                let visionTopLeft = CGPoint(
                    x: screenPoint.x,
                    y: 1.0 - screenPoint.y
                )
                let cameraImagePoint = CGPoint(
                    x: visionTopLeft.y,
                    y: 1.0 - visionTopLeft.x
                )
                let displayTransform = frame.displayTransform(
                    for: .portrait,
                    viewportSize: arView.bounds.size
                )
                let normalizedViewPoint = cameraImagePoint.applying(displayTransform)
                let viewPoint = CGPoint(
                    x: normalizedViewPoint.x * arView.bounds.width,
                    y: normalizedViewPoint.y * arView.bounds.height
                )

                guard arView.bounds.contains(viewPoint) else {
                    statusChanged?("Держите руку в пределах экрана")
                    return
                }

                // Use a fixed world-space drawing plane for this stroke.
                // iPhone 12 has no LiDAR, so a single RGB camera cannot measure
                // the fingertip's true depth. Intersecting each camera ray with
                // one plane created at pinch start gives stable room coordinates:
                // the completed stroke stays in the same place as the phone moves.
                guard let ray = arView.ray(through: viewPoint) else {
                    statusChanged?("Не удалось построить луч камеры")
                    return
                }

                if !isPinching {
                    let cameraTransform = frame.camera.transform
                    let cameraPosition = SIMD3<Float>(
                        cameraTransform.columns.3.x,
                        cameraTransform.columns.3.y,
                        cameraTransform.columns.3.z
                    )
                    let cameraForward = -simd_normalize(SIMD3<Float>(
                        cameraTransform.columns.2.x,
                        cameraTransform.columns.2.y,
                        cameraTransform.columns.2.z
                    ))
                    strokePlaneNormal = cameraForward
                    strokePlanePoint = cameraPosition + cameraForward * 0.70
                }

                guard let planePoint = strokePlanePoint,
                      let planeNormal = strokePlaneNormal else {
                    statusChanged?("Не удалось создать плоскость рисования")
                    return
                }

                let denominator = simd_dot(ray.direction, planeNormal)
                guard abs(denominator) > 0.0001 else {
                    statusChanged?("Немного поверните телефон к рисунку")
                    return
                }
                let distance = simd_dot(planePoint - ray.origin, planeNormal) / denominator
                guard distance > 0, distance < 5 else {
                    statusChanged?("Наведите камеру на область перед собой")
                    return
                }
                let worldPoint = ray.origin + ray.direction * distance

                if !isPinching {
                    beginStroke()
                    isPinching = true
                }

                if let lastPoint {
                    let distance = simd_distance(lastPoint, worldPoint)
                    if distance > 0.008 && distance < 0.12 {
                        addPreviewSegment(from: lastPoint, to: worldPoint)
                        self.lastPoint = worldPoint
                    } else if distance >= 0.12 {
                        // Do not connect across a tracking jump or a temporarily lost hand.
                        self.lastPoint = worldPoint
                    }
                } else {
                    self.lastPoint = worldPoint
                }

                statusChanged?("Рисую — разомкните пальцы для фиксации")
            } else if isPinching {
                isPinching = false
                finishStroke()
                statusChanged?("Штрих закреплён в комнате")
            } else {
                statusChanged?("Покажите руку задней камере")
            }
        }

        // Estimate a 3D position from ARKit's sparse feature cloud.
        // We find the feature point closest to the camera ray, then use its
        // projection onto that ray as a stable approximate world position.
        private func featureCloudPosition(
            from screenPoint: CGPoint,
            featurePoints: [SIMD3<Float>],
            in arView: ARView
        ) -> SIMD3<Float>? {
            guard !featurePoints.isEmpty,
                  let ray = arView.ray(through: screenPoint) else { return nil }

            let direction = simd_normalize(ray.direction)
            var bestPosition: SIMD3<Float>?
            var bestPerpendicularDistance = Float.greatestFiniteMagnitude

            for feature in featurePoints {
                let offset = feature - ray.origin
                let distanceAlongRay = simd_dot(offset, direction)
                guard distanceAlongRay >= 0.25, distanceAlongRay <= 2.5 else { continue }

                let projectedPoint = ray.origin + direction * distanceAlongRay
                let perpendicularDistance = simd_distance(feature, projectedPoint)

                // Reject points too far from the fingertip ray.
                let allowedDistance = max(0.025, distanceAlongRay * 0.025)
                guard perpendicularDistance < allowedDistance,
                      perpendicularDistance < bestPerpendicularDistance else { continue }

                bestPerpendicularDistance = perpendicularDistance
                bestPosition = projectedPoint
            }

            return bestPosition
        }

        private func beginStroke() {
            guard let arView else { return }
            let anchor = AnchorEntity(world: .zero)
            anchor.name = "stroke-preview-\(completedStrokes)"
            previewAnchor = anchor
            previewHasSegment = false
            arView.scene.addAnchor(anchor)
        }

        // Draw each segment in world coordinates on the stroke plane.
        // The preview and the finished stroke use the same world-space anchor,
        // so releasing the pinch does not rebuild or move the geometry.
        private func addPreviewSegment(from start: SIMD3<Float>, to end: SIMD3<Float>) {
            guard let anchor = previewAnchor else { return }
            let delta = end - start
            let length = simd_length(delta)
            guard length > 0.001 else { return }

            // generateCylinder is iOS 18+, while this app targets iOS 16.
            // A thin box keeps the same world-space segment behavior on iPhone 12.
            let mesh = MeshResource.generateBox(
                size: SIMD3<Float>(0.008, length, 0.008)
            )
            let segment = ModelEntity(
                mesh: mesh,
                materials: [SimpleMaterial(color: .cyan, isMetallic: true)]
            )
            segment.position = (start + end) / 2
            segment.orientation = simd_quatf(
                from: SIMD3<Float>(0, 1, 0),
                to: simd_normalize(delta)
            )
            anchor.addChild(segment)
            previewHasSegment = true
        }

        private func finishStroke() {
            guard let arView, let anchor = previewAnchor else {
                resetActiveStroke()
                return
            }

            if previewHasSegment {
                anchor.name = "stroke-\(completedStrokes)"
                completedStrokes += 1
                strokeCountChanged?(completedStrokes)
            } else {
                arView.scene.removeAnchor(anchor)
            }

            resetActiveStroke()
        }

        private func resetActiveStroke() {
            previewAnchor = nil
            previewHasSegment = false
            lastPoint = nil
            strokePlanePoint = nil
            strokePlaneNormal = nil
        }
    }
}
