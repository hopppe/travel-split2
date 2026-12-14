import ExpoModulesCore
import UIKit
import Vision

public class ReceiptOcrModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ReceiptOcr")

    AsyncFunction("recognize") { (uri: String, promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        guard let image = Self.loadImage(uri), let cg = image.cgImage else {
          promise.reject("E_IMAGE", "Could not read the image")
          return
        }
        // Vision reports boxes in the upright image; UIImage.size is already oriented.
        let width = image.size.width * image.scale
        let height = image.size.height * image.scale
        let request = VNRecognizeTextRequest { req, err in
          if let err = err {
            promise.reject("E_OCR", err.localizedDescription)
            return
          }
          let obs = (req.results as? [VNRecognizedTextObservation]) ?? []
          var lines: [[String: Any]] = []
          for o in obs {
            guard let cand = o.topCandidates(1).first else { continue }
            let b = o.boundingBox // normalized, origin bottom-left
            lines.append([
              "text": cand.string,
              "x": b.minX * width,
              "y": (1 - b.maxY) * height,
              "w": b.width * width,
              "h": b.height * height,
            ])
          }
          promise.resolve(["width": width, "height": height, "lines": lines])
        }
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        if #available(iOS 16.0, *) {
          request.automaticallyDetectsLanguage = true
        }
        let handler = VNImageRequestHandler(cgImage: cg, orientation: Self.orientation(image.imageOrientation), options: [:])
        do {
          try handler.perform([request])
        } catch {
          promise.reject("E_OCR", error.localizedDescription)
        }
      }
    }
  }

  private static func loadImage(_ uri: String) -> UIImage? {
    if let url = URL(string: uri), url.isFileURL { return UIImage(contentsOfFile: url.path) }
    if uri.hasPrefix("/") { return UIImage(contentsOfFile: uri) }
    if let url = URL(string: uri), let data = try? Data(contentsOf: url) { return UIImage(data: data) }
    return nil
  }

  // Boxes are reported in the oriented image space; normalize orientation first.
  private static func orientation(_ o: UIImage.Orientation) -> CGImagePropertyOrientation {
    switch o {
    case .up: return .up
    case .down: return .down
    case .left: return .left
    case .right: return .right
    case .upMirrored: return .upMirrored
    case .downMirrored: return .downMirrored
    case .leftMirrored: return .leftMirrored
    case .rightMirrored: return .rightMirrored
    @unknown default: return .up
    }
  }
}
