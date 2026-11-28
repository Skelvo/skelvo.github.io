import Foundation
import VideoToolbox
import CoreMedia
import CoreVideo
import UIKit

/// Qualité d'image. C'est en fait surtout un réglage audio : le Wi-Fi de la moto et le Bluetooth du
/// casque partagent la bande 2,4 GHz ; trop de débit vidéo fait hacher la musique.
enum VideoQuality: String, CaseIterable, Identifiable {
    case low, medium, high
    var id: String { rawValue }

    var bitrate: Int {
        switch self {
        case .low: return 600_000
        case .medium: return 1_200_000
        case .high: return 2_500_000
        }
    }

    var label: String {
        switch self {
        case .low: return "Basse (son prioritaire)"
        case .medium: return "Moyenne"
        case .high: return "Haute"
        }
    }
}

/// v0.2 : dessine une mire de test (barres de couleur + texte + heure qui défile) et l'encode en H.264.
///
/// Réglages imposés par le TFT :
///  - H.264 Baseline (les décodeurs embarqués ne gèrent souvent que ça), pas de B-frames ;
///  - flux Annex B (00 00 00 01 + NAL), SPS/PPS recollés devant chaque image clé ;
///  - ~24 images/s, image clé toutes les 5 s (plus souvent = plus de pics radio = son qui hache) ;
///  - une image doit partir en continu, même si rien ne bouge : sans image pendant ~9 s, la moto coupe.
final class TestPatternEncoder {
    let width: Int
    let height: Int
    let fps: Int
    let quality: VideoQuality
    var message: String

    /// Appelé sur la file de l'encodeur avec une unité d'accès Annex B complète.
    var onFrame: ((Data, Bool) -> Void)?

    private let queue = DispatchQueue(label: "motodash.encoder")
    private var session: VTCompressionSession?
    private var timer: DispatchSourceTimer?
    private var frameIndex: Int64 = 0
    private var forceKeyframe = true
    private var pixelBuffer: CVPixelBuffer?

    init(width: Int, height: Int, fps: Int = 24, quality: VideoQuality, message: String) {
        self.width = width
        self.height = height
        self.fps = fps
        self.quality = quality
        self.message = message
    }

    func start() {
        queue.async { self.startOnQueue() }
    }

    func stop() {
        queue.async {
            self.timer?.cancel()
            self.timer = nil
            if let s = self.session {
                VTCompressionSessionCompleteFrames(s, untilPresentationTimeStamp: .invalid)
                VTCompressionSessionInvalidate(s)
            }
            self.session = nil
        }
    }

    /// Demande une image clé (IDR) dès la prochaine image.
    func requestKeyframe() {
        queue.async { self.forceKeyframe = true }
    }

    private func startOnQueue() {
        guard session == nil else { return }
        var s: VTCompressionSession?
        let status = VTCompressionSessionCreate(
            allocator: kCFAllocatorDefault,
            width: Int32(width), height: Int32(height),
            codecType: kCMVideoCodecType_H264,
            encoderSpecification: nil,
            imageBufferAttributes: nil,
            compressedDataAllocator: nil,
            outputCallback: nil, refcon: nil,
            compressionSessionOut: &s)
        guard status == noErr, let s else {
            log("[vidéo] VTCompressionSessionCreate a échoué (\(status))")
            return
        }
        func set(_ key: CFString, _ value: CFTypeRef) {
            let st = VTSessionSetProperty(s, key: key, value: value)
            if st != noErr { log("[vidéo] réglage \(key) refusé (\(st))") }
        }
        set(kVTCompressionPropertyKey_RealTime, kCFBooleanTrue)
        set(kVTCompressionPropertyKey_ProfileLevel, kVTProfileLevel_H264_Baseline_AutoLevel)
        set(kVTCompressionPropertyKey_AllowFrameReordering, kCFBooleanFalse)
        set(kVTCompressionPropertyKey_AverageBitRate, quality.bitrate as CFNumber)
        set(kVTCompressionPropertyKey_ExpectedFrameRate, fps as CFNumber)
        set(kVTCompressionPropertyKey_MaxKeyFrameIntervalDuration, 5 as CFNumber)
        set(kVTCompressionPropertyKey_MaxKeyFrameInterval, (fps * 5) as CFNumber)
        VTCompressionSessionPrepareToEncodeFrames(s)
        session = s

        let attrs: [String: Any] = [
            kCVPixelBufferIOSurfacePropertiesKey as String: [:] as [String: Any],
            kCVPixelBufferCGBitmapContextCompatibilityKey as String: true,
        ]
        var pb: CVPixelBuffer?
        CVPixelBufferCreate(kCFAllocatorDefault, width, height, kCVPixelFormatType_32BGRA, attrs as CFDictionary, &pb)
        pixelBuffer = pb

        log("[vidéo] encodeur prêt \(width)×\(height) @\(fps) i/s, \(quality.bitrate / 1000) kbit/s, Baseline, image clé /5 s")

        let t = DispatchSource.makeTimerSource(queue: queue)
        t.schedule(deadline: .now(), repeating: .milliseconds(1000 / fps))
        t.setEventHandler { [weak self] in self?.encodeNextFrame() }
        t.resume()
        timer = t
    }

    private func encodeNextFrame() {
        guard let session, let pb = pixelBuffer else { return }
        draw(into: pb, frame: frameIndex)

        var props: CFDictionary?
        if forceKeyframe {
            props = [kVTEncodeFrameOptionKey_ForceKeyFrame as String: true] as CFDictionary
            forceKeyframe = false
        }
        let pts = CMTime(value: frameIndex, timescale: CMTimeScale(fps))
        frameIndex += 1
        VTCompressionSessionEncodeFrame(session, imageBuffer: pb, presentationTimeStamp: pts,
                                        duration: CMTime(value: 1, timescale: CMTimeScale(fps)),
                                        frameProperties: props, infoFlagsOut: nil) { [weak self] status, _, sample in
            guard status == noErr, let sample, let self else { return }
            if let (data, isKey) = TestPatternEncoder.annexB(from: sample) {
                self.onFrame?(data, isKey)
            }
        }
    }

    // MARK: - Dessin de la mire

    private static let barColors: [UIColor] = [.white, .yellow, .cyan, .green, .magenta, .red, .blue]
    private static let timeFormatter: DateFormatter = {
        let f = DateFormatter()
        f.dateFormat = "HH:mm:ss"
        return f
    }()

    private func draw(into pb: CVPixelBuffer, frame: Int64) {
        CVPixelBufferLockBaseAddress(pb, [])
        defer { CVPixelBufferUnlockBaseAddress(pb, []) }
        guard let base = CVPixelBufferGetBaseAddress(pb),
              let ctx = CGContext(data: base, width: width, height: height, bitsPerComponent: 8,
                                  bytesPerRow: CVPixelBufferGetBytesPerRow(pb),
                                  space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
        else { return }

        // Repère UIKit (origine en haut à gauche).
        ctx.translateBy(x: 0, y: CGFloat(height))
        ctx.scaleBy(x: 1, y: -1)
        UIGraphicsPushContext(ctx)
        defer { UIGraphicsPopContext() }

        let w = CGFloat(width), h = CGFloat(height)
        UIColor.black.setFill()
        ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))

        // Barres de couleur sur la moitié haute.
        let barW = w / CGFloat(Self.barColors.count)
        for (i, c) in Self.barColors.enumerated() {
            c.setFill()
            ctx.fill(CGRect(x: CGFloat(i) * barW, y: 0, width: ceil(barW), height: h * 0.45))
        }

        // Carré qui se déplace : prouve que l'image est vivante.
        let travel = w - 60
        let pos = CGFloat(frame % Int64(fps * 4)) / CGFloat(fps * 4) * travel
        UIColor.orange.setFill()
        ctx.fill(CGRect(x: pos, y: h * 0.47, width: 60, height: 24))

        let center = NSMutableParagraphStyle()
        center.alignment = .center
        let title: [NSAttributedString.Key: Any] = [
            .font: UIFont.systemFont(ofSize: 64, weight: .heavy),
            .foregroundColor: UIColor.white,
            .paragraphStyle: center,
        ]
        let small: [NSAttributedString.Key: Any] = [
            .font: UIFont.monospacedDigitSystemFont(ofSize: 36, weight: .semibold),
            .foregroundColor: UIColor(white: 0.85, alpha: 1),
            .paragraphStyle: center,
        ]
        (message as NSString).draw(in: CGRect(x: 0, y: h * 0.55, width: w, height: 80), withAttributes: title)
        let line2 = "\(Self.timeFormatter.string(from: Date()))  ·  image \(frame)"
        (line2 as NSString).draw(in: CGRect(x: 0, y: h * 0.55 + 90, width: w, height: 44), withAttributes: small)
        let line3 = "\(width)×\(height)  ·  \(quality.bitrate / 1000) kbit/s"
        (line3 as NSString).draw(in: CGRect(x: 0, y: h * 0.55 + 140, width: w, height: 44), withAttributes: small)
    }

    // MARK: - AVCC → Annex B

    private static let startCode: [UInt8] = [0, 0, 0, 1]

    static func annexB(from sample: CMSampleBuffer) -> (Data, Bool)? {
        guard let block = CMSampleBufferGetDataBuffer(sample) else { return nil }

        var isKey = true
        if let attachments = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[CFString: Any]],
           let first = attachments.first,
           let notSync = first[kCMSampleAttachmentKey_NotSync] as? Bool, notSync {
            isKey = false
        }

        var out = Data()
        if isKey, let fmt = CMSampleBufferGetFormatDescription(sample) {
            var count = 0
            CMVideoFormatDescriptionGetH264ParameterSetAtIndex(fmt, parameterSetIndex: 0, parameterSetPointerOut: nil,
                                                               parameterSetSizeOut: nil, parameterSetCountOut: &count,
                                                               nalUnitHeaderLengthOut: nil)
            for i in 0..<count {
                var ptr: UnsafePointer<UInt8>?
                var size = 0
                if CMVideoFormatDescriptionGetH264ParameterSetAtIndex(fmt, parameterSetIndex: i, parameterSetPointerOut: &ptr,
                                                                      parameterSetSizeOut: &size, parameterSetCountOut: nil,
                                                                      nalUnitHeaderLengthOut: nil) == noErr, let ptr {
                    out.append(contentsOf: startCode)
                    out.append(ptr, count: size)
                }
            }
        }

        let total = CMBlockBufferGetDataLength(block)
        var avcc = [UInt8](repeating: 0, count: total)
        guard CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: total, destination: &avcc) == noErr else { return nil }

        var offset = 0
        while offset + 4 <= total {
            let len = Int(avcc[offset]) << 24 | Int(avcc[offset + 1]) << 16 | Int(avcc[offset + 2]) << 8 | Int(avcc[offset + 3])
            offset += 4
            guard len > 0, offset + len <= total else { break }
            out.append(contentsOf: startCode)
            out.append(contentsOf: avcc[offset..<(offset + len)])
            offset += len
        }
        return (out, isKey)
    }
}
