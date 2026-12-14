package expo.modules.receiptocr

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class ReceiptOcrModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ReceiptOcr")

    AsyncFunction("recognize") { uri: String, promise: Promise ->
      val context = appContext.reactContext ?: run {
        promise.reject("E_CONTEXT", "No context", null)
        return@AsyncFunction
      }
      val parsed = if (uri.startsWith("/")) Uri.fromFile(File(uri)) else Uri.parse(uri)
      val image = try {
        InputImage.fromFilePath(context, parsed)
      } catch (e: Exception) {
        promise.reject("E_IMAGE", "Could not read the image: ${e.message}", e)
        return@AsyncFunction
      }
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      recognizer.process(image)
        .addOnSuccessListener { result ->
          val lines = ArrayList<Map<String, Any>>()
          for (block in result.textBlocks) {
            for (line in block.lines) {
              val b = line.boundingBox ?: continue
              lines.add(
                mapOf(
                  "text" to line.text,
                  "x" to b.left.toDouble(),
                  "y" to b.top.toDouble(),
                  "w" to b.width().toDouble(),
                  "h" to b.height().toDouble()
                )
              )
            }
          }
          // InputImage applies EXIF rotation, so width/height are the rotated size
          val rotated = image.rotationDegrees == 90 || image.rotationDegrees == 270
          promise.resolve(
            mapOf(
              "width" to (if (rotated) image.height else image.width).toDouble(),
              "height" to (if (rotated) image.width else image.height).toDouble(),
              "lines" to lines
            )
          )
          recognizer.close()
        }
        .addOnFailureListener { e ->
          promise.reject("E_OCR", e.message ?: "Text recognition failed", e)
          recognizer.close()
        }
    }
  }
}
