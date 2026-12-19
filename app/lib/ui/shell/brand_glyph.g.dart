// NovaCore 星核 brand glyph, original: gold orbit ring, cyan core, sparkle.
// dart format off
import 'dart:typed_data';
import 'dart:ui' as ui;
import 'dart:ui' show Color, Offset, Path, PathFillType, Rect, Shader, TileMode;

abstract final class BrandGlyph {
  static const box = Rect.fromLTRB(20, 14, 92, 88);
  static const aspect = 0.973;
  static const centroid = Offset(54, 54);
  static const tileBox = Rect.fromLTWH(18, 18, 72, 72);
  // Orbit ring (even-odd ellipse band), tilted by the painter's grid.
  static final Path body = Path()
    ..fillType = PathFillType.evenOdd
    ..addOval(const Rect.fromLTRB(20, 30, 88, 78))
    ..addOval(const Rect.fromLTRB(27, 36, 81, 72));
  // Sparkle star, top right.
  static final Path fin = Path()
    ..moveTo(80, 14)..lineTo(83.5, 24)..lineTo(93, 27.5)..lineTo(83.5, 31)
    ..lineTo(80, 41)..lineTo(76.5, 31)..lineTo(67, 27.5)..lineTo(76.5, 24)..close();
  // Core.
  static final Path belly = Path()..addOval(const Rect.fromLTRB(38, 38, 70, 70));
  // Small planet dot on the orbit.
  static final Path bubble = Path()..addOval(const Rect.fromLTRB(24, 62, 36, 74));
  static final Path tile = Path()..addRRect(ui.RRect.fromRectAndRadius(tileBox, const ui.Radius.circular(16)));
  static final Shader tileFill = ui.Gradient.linear(const Offset(18, 18), const Offset(90, 90), const [Color(0xFF16264D), Color(0xFF0A1226)], const [0, 1]);
  static final Shader tailLight = ui.Gradient.linear(const Offset(20, 54), const Offset(88, 54), const [Color(0xFFD99A16), Color(0xFFF5C542)], const [0, 1]);
  static final Shader finLight = ui.Gradient.linear(const Offset(67, 27), const Offset(93, 27), const [Color(0xFFF5C542), Color(0xFFFFE178)], const [0, 1]);
  static final Shader bellyLight = ui.Gradient.radial(const Offset(54, 54), 17, const [Color(0xFFDCF5FF), Color(0xFF40C8FF), Color(0xFF1B7FD4)], const [0, 0.55, 1], TileMode.clamp);
  static final Shader bubbleLight = ui.Gradient.radial(const Offset(30, 68), 7, const [Color(0xFFFFE178), Color(0xFFF5C542)], const [0, 1]);
  static final Shader tailDark = tailLight;
  static final Shader finDark = finLight;
  static final Shader bellyDark = bellyLight;
  static final Shader bubbleDark = bubbleLight;
}
