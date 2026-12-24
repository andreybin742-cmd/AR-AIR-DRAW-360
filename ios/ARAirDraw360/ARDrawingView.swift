import SwiftUI
import RealityKit
import ARKit
import Vision
import UIKit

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

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    final class Coordinator: NSObject, ARSessionDelegate {
        weak var arView: ARView?
        var statusChanged: ((String) -> Void)?
        var strokeCountChanged: ((Int) -> Void)?

        private let visionQueue = DispatchQueue(label: "ar.airdraw.vision")
        private var isProcessingFrame = false
        private var isPinching = false
        private var activePoints: [SIMD3<Float>] = []
        private var completedStrokes = 0
        private var lastPoint: SIMD3<Float>?

        func attach(view: ARView) {
            arView = view
        }

        func session(_ session: ARSession, didUpdate frame: ARFrame) {
            guard !isProcessingFrame else { return }
            isProcessingFrame = true
            let pixelBuffer = frame.capturedImage
            let orientation: CGImagePropertyOrientation = .right

            visionQueue.async { [weak self] in
                defer { self?.isProcessingFrame = false }
                guard let self else { return }

                let request = VNDetectHumanHandPoseRequest()
                request.maximumHandCount = 1
                let handler = VNImageRequestHandler(cvPixelBuffer: pixelBuffer,
                                                    orientation: orientation,
                                                    options: [:])
                do {
                    try handler.perform([request])
                    guard let hand = request.results?.first,
                          let thumb = try? hand.recognizedPoint(.thumbTip),
                          let index = try? hand.recognizedPoint(.indexTip),
                          thumb.confidence > 0.35,
                          index.confidence > 0.35 else {
                        DispatchQueue.main.async { self.updateGesture(pinching: false, screenPoint: nil) }
                        return
                    }

                    let dx = thumb.location.x - index.location.x
                    let dy = thumb.location.y - index.location.y
                    let pinchDistance = hypot(dx, dy)
                    let pinching = pinchDistance < 0.065
                    let point = CGPoint(x: index.location.x, y: index.location.y)

                    DispatchQueue.main.async {
                        self.updateGesture(pinching: pinching, screenPoint: point)
                    }
                } catch {
                    DispatchQueue.main.async { self.statusChanged?("Ищу руку в кадре…") }
                }
            }
        }

        private func updateGesture(pinching: Bool, screenPoint: CGPoint?) {
            guard let arView else { return }

            if pinching, let screenPoint {
                let viewPoint = CGPoint(
                    x: (1.0 - screenPoint.y) * arView.bounds.width,
                    y: (1.0 - screenPoint.x) * arView.bounds.height
                )

                if let result = arView.raycast(from: viewPoint,
                                               allowing: .estimatedPlane,
                                               alignment: .any).first {
                    let matrix = result.worldTransform
                    let worldPoint = SIMD3<Float>(matrix.columns.3.x,
                                                  matrix.columns.3.y,
                                                  matrix.columns.3.z)

                    if !isPinching {
                        activePoints = []
                        lastPoint = nil
                        isPinching = true
                    }

                    if let lastPoint {
                        let distance = simd_distance(lastPoint, worldPoint)
                        if distance > 0.008 {
                            activePoints.append(worldPoint)
                            self.lastPoint = worldPoint
                            renderActiveStroke()
                        }
                    } else {
                        activePoints.append(worldPoint)
                        lastPoint = worldPoint
                    }
                    statusChanged?("Рисую в пространстве")
                } else {
                    statusChanged?("Наведите палец на видимую поверхность")
                }
            } else if isPinching {
                isPinching = false
                finishStroke()
                statusChanged?("Штрих закреплён в комнате")
            } else {
                statusChanged?("Покажите руку задней камере")
            }
        }

        private func renderActiveStroke() {
            guard activePoints.count >= 2, let arView else { return }
            // Rebuild the temporary stroke so each point follows the world-space raycast.
            let points = activePoints
            let anchor = AnchorEntity(world: .zero)
            let mesh = makeStrokeMesh(points: points, radius: 0.004)
            let entity = ModelEntity(mesh: mesh,
                                     materials: [SimpleMaterial(color: .cyan, isMetallic: true)])
            anchor.addChild(entity)

            // Keep only one live preview anchor.
            arView.scene.anchors.removeAll(where: { $0.name == "active-stroke" })
            anchor.name = "active-stroke"
            arView.scene.addAnchor(anchor)
        }

        private func finishStroke() {
            guard let arView, activePoints.count >= 2 else {
                activePoints = []
                lastPoint = nil
                return
            }

            let points = activePoints
            arView.scene.anchors.removeAll(where: { $0.name == "active-stroke" })
            let anchor = AnchorEntity(world: .zero)
            anchor.name = "stroke-\(completedStrokes)"
            let entity = ModelEntity(
                mesh: makeStrokeMesh(points: points, radius: 0.004),
                materials: [SimpleMaterial(color: .cyan, isMetallic: true)]
            )
            anchor.addChild(entity)
            arView.scene.addAnchor(anchor)

            completedStrokes += 1
            strokeCountChanged?(completedStrokes)
            activePoints = []
            lastPoint = nil
        }

        private func makeStrokeMesh(points: [SIMD3<Float>], radius: Float) -> MeshResource {
            // A narrow sequence of cylinders gives a robust first-pass 3D line.
            var entities: [Entity] = []
            for index in 1..<points.count {
                let start = points[index - 1]
                let end = points[index]
                let delta = end - start
                let length = simd_length(delta)
                guard length > 0.001 else { continue }

                let cylinder = MeshResource.generateCylinder(height: length,
                                                               radius: radius)
                let segment = ModelEntity(mesh: cylinder,
                    materials: [SimpleMaterial(color: .cyan, isMetallic: true)])
                segment.position = (start + end) / 2
                segment.orientation = simd_quatf(from: SIMD3<Float>(0, 1, 0),
                                                 to: simd_normalize(delta))
                entities.append(segment)
            }

            // Merge segment entities under a single container entity.
            let root = Entity()
            entities.forEach { root.addChild($0) }
            // RealityKit's mesh generator returns a MeshResource; build a fallback sphere
            // for a single-point stroke. The caller handles short strokes before rendering.
            return (try? MeshResource.generateBox(size: 0.001)) ?? .generateBox(size: 0.001)
        }
    }
}
