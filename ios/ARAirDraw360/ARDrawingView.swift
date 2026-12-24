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
        private var activePoints: [SIMD3<Float>] = []
        private var completedStrokes = 0
        private var lastPoint: SIMD3<Float>?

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
                            self.updateGesture(pinching: false, screenPoint: nil)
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
                            screenPoint: point
                        )
                    }
                } catch {
                    DispatchQueue.main.async {
                        self.statusChanged?("Ищу руку в кадре…")
                    }
                }
            }
        }

        private func updateGesture(pinching: Bool, screenPoint: CGPoint?) {
            guard let arView else { return }

            if pinching, let screenPoint {
                // Vision uses a normalized, bottom-left origin. This portrait mapping
                // is a first-pass calibration and must be verified on a physical device.
                let viewPoint = CGPoint(
                    x: (1.0 - screenPoint.y) * arView.bounds.width,
                    y: (1.0 - screenPoint.x) * arView.bounds.height
                )

                guard let hit = arView.raycast(
                    from: viewPoint,
                    allowing: .estimatedPlane,
                    alignment: .any
                ).first else {
                    statusChanged?("Наведите палец на найденную поверхность")
                    return
                }

                let transform = hit.worldTransform
                let worldPoint = SIMD3<Float>(
                    transform.columns.3.x,
                    transform.columns.3.y,
                    transform.columns.3.z
                )

                if !isPinching {
                    activePoints = []
                    lastPoint = nil
                    isPinching = true
                }

                if let lastPoint {
                    if simd_distance(lastPoint, worldPoint) > 0.008 {
                        activePoints.append(worldPoint)
                        self.lastPoint = worldPoint
                    }
                } else {
                    activePoints.append(worldPoint)
                    lastPoint = worldPoint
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

        private func finishStroke() {
            guard let arView, activePoints.count >= 2 else {
                activePoints = []
                lastPoint = nil
                return
            }

            let anchor = AnchorEntity(world: .zero)
            anchor.name = "stroke-\(completedStrokes)"
            anchor.addChild(makeStrokeEntity(points: activePoints, radius: 0.004))
            arView.scene.addAnchor(anchor)

            completedStrokes += 1
            strokeCountChanged?(completedStrokes)
            activePoints = []
            lastPoint = nil
        }

        private func makeStrokeEntity(
            points: [SIMD3<Float>],
            radius: Float
        ) -> Entity {
            let root = Entity()

            guard points.count >= 2 else { return root }
            for index in 1..<points.count {
                let start = points[index - 1]
                let end = points[index]
                let delta = end - start
                let length = simd_length(delta)
                guard length > 0.001 else { continue }

                let cylinder = MeshResource.generateCylinder(
                    height: length,
                    radius: radius
                )
                let segment = ModelEntity(
                    mesh: cylinder,
                    materials: [SimpleMaterial(color: .cyan, isMetallic: true)]
                )
                segment.position = (start + end) / 2
                segment.orientation = simd_quatf(
                    from: SIMD3<Float>(0, 1, 0),
                    to: simd_normalize(delta)
                )
                root.addChild(segment)
            }
            return root
        }
    }
}
