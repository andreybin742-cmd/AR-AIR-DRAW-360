import SwiftUI

@main
struct ARAirDraw360App: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
                .preferredColorScheme(.dark)
        }
    }
}

struct ContentView: View {
    @State private var status = "Наведите камеру на комнату"
    @State private var strokeCount = 0

    var body: some View {
        ZStack(alignment: .top) {
            ARDrawingView(
                statusChanged: { status = $0 },
                strokeCountChanged: { strokeCount = $0 }
            )
            .ignoresSafeArea()

            VStack(spacing: 12) {
                HStack {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("AR AIR DRAW")
                            .font(.system(size: 19, weight: .bold, design: .rounded))
                            .tracking(2)
                        Text("360  ·  WORLD SPACE")
                            .font(.system(size: 10, weight: .semibold, design: .rounded))
                            .tracking(2)
                            .foregroundStyle(.cyan)
                    }
                    Spacer()
                    Text("\(strokeCount) штрихов")
                        .font(.system(size: 12, weight: .medium, design: .rounded))
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(.ultraThinMaterial, in: Capsule())
                }

                HStack(spacing: 10) {
                    Circle()
                        .fill(.cyan)
                        .frame(width: 7, height: 7)
                    Text(status)
                        .font(.system(size: 13, weight: .medium, design: .rounded))
                    Spacer()
                }
                .padding(12)
                .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 14))
            }
            .padding(.horizontal, 18)
            .padding(.top, 56)

            VStack {
                Spacer()
                Text("Сведите большой и указательный пальцы — рисуйте. Разведите — завершите штрих.")
                    .font(.system(size: 12, weight: .medium, design: .rounded))
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 18)
                    .padding(.vertical, 12)
                    .background(.ultraThinMaterial, in: Capsule())
                    .padding(.bottom, 30)
            }
        }
        .statusBarHidden()
    }
}
