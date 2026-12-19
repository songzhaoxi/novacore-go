// Decoded pet sheets, shared by every sprite on screen. Deepy's 5× sheets are
// ~139 MB decoded in all (docs/design/pets.md §3.3), so nothing is decoded
// ahead: a sheet is decoded when it first plays, the current pet's idle main
// sheet stays, and the rest live in a small LRU.

import 'dart:async';
import 'dart:collection';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'pet_pack.dart';

/// Process-wide cache of decoded sheets. Callers get their own handle
/// ([ui.Image.clone]) and dispose it when done, so evicting a sheet never
/// pulls it from under a sprite that still draws it.
class PetSheets {
  PetSheets._();

  static final instance = PetSheets._();

  /// Sheets kept besides the pinned ones.
  static const capacity = 3;

  final LinkedHashMap<String, ui.Image> _images = LinkedHashMap();
  final Map<String, _Decode> _loading = {};
  final Set<String> _pinned = {};

  static String keyOf(PetPack pack, PetAnimation anim) => '${pack.id}/${anim.sheet}';

  /// Off: nothing decodes, so no pet is drawn (widget tests other than the
  /// pet's own switch it off in `flutter_test_config.dart`).
  @visibleForTesting
  static bool enabled = true;

  /// A handle to [anim]'s sheet when it is already decoded; null otherwise.
  ui.Image? peek(PetPack pack, PetAnimation anim) {
    if (!enabled) return null;
    final key = keyOf(pack, anim);
    final image = _images.remove(key);
    if (image == null) return null;
    _images[key] = image;
    return image.clone();
  }

  /// A handle to [anim]'s sheet, decoding it first if needed.
  Future<ui.Image> load(PetPack pack, PetAnimation anim, AssetBundle bundle) async {
    if (!enabled) throw StateError('pet sheets are off');
    final ready = peek(pack, anim);
    if (ready != null) return ready;
    final key = keyOf(pack, anim);
    final job =
        _loading[key] ??
        _start(key, () async {
          // NovaCore 星核小星: original pet drawn in code, no bundled art.
          if (pack.id == 'novacore-star') return novacoreStarSheet(anim);
          // A brought pet's sheets are files; the built-in ones are assets.
          if (pack.dir case final dir?) {
            final bytes = await File('$dir/${anim.sheet}').readAsBytes();
            return decodeSheetBytes(bytes);
          }
          final data = await bundle.load('${PetPack.folder(pack.id)}/${anim.sheet}');
          return decodeSheetBytes(data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes));
        });
    try {
      await job.done;
    } on Object {
      // The old files' read, forgotten meanwhile, failed (they were being
      // swapped out): no reason the new ones won't read. A current job's
      // failure is the caller's to know.
      if (job.stale) return load(pack, anim, bundle);
      rethrow;
    }
    // Forgotten meanwhile (the pet brought again or removed): its files
    // changed, so read them again. Evicted by another decode: decode it again.
    final kept = job.stale ? null : _images[key];
    if (kept == null) return load(pack, anim, bundle);
    return kept.clone();
  }

  /// Keeps [anim]'s sheet decoded for good (idle's main animation) while
  /// [pack] is the pet. The pet before it goes back to the LRU, so trying
  /// pet after pet doesn't keep every one of them decoded.
  void pin(PetPack pack, PetAnimation anim) {
    _pinned
      ..clear()
      ..add(keyOf(pack, anim));
    _evict();
  }

  /// No pet shown: the last one's idle sheet goes back to the LRU too.
  void unpin() {
    _pinned.clear();
    _evict();
  }

  _Decode _start(String key, Future<ui.Image> Function() read) {
    final job = _Decode();
    _loading[key] = job;
    job.done = _decode(key, job, read);
    return job;
  }

  Future<void> _decode(String key, _Decode job, Future<ui.Image> Function() read) async {
    try {
      final image = await read();
      if (job.stale) {
        image.dispose();
        return;
      }
      _images.remove(key)?.dispose();
      _images[key] = image;
      _evict();
    } finally {
      // Only its own slot: after a forget, a newer decode may hold the key.
      unawaited(
        Future<void>.microtask(() {
          if (identical(_loading[key], job)) _loading.remove(key);
        }),
      );
    }
  }

  void _evict() {
    var unpinned = _images.keys.where((k) => !_pinned.contains(k)).length;
    for (final key in [..._images.keys]) {
      if (unpinned <= capacity) break;
      if (_pinned.contains(key)) continue;
      _images.remove(key)?.dispose();
      unpinned--;
    }
  }

  /// The system is short of memory: only the pinned sheets stay decoded. A
  /// sprite still drawing one keeps its own handle; the next load decodes it
  /// again.
  void trim() {
    for (final key in [..._images.keys]) {
      if (!_pinned.contains(key)) _images.remove(key)?.dispose();
    }
  }

  /// Drops [packId]'s sheets: a brought pet replaced or removed. Its decodes
  /// still running never land, and no new load waits on them.
  void forget(String packId) {
    final prefix = '$packId/';
    for (final key in [..._images.keys]) {
      if (key.startsWith(prefix)) _images.remove(key)?.dispose();
    }
    _pinned.removeWhere((key) => key.startsWith(prefix));
    _loading.removeWhere((key, job) {
      if (!key.startsWith(prefix)) return false;
      job.stale = true;
      return true;
    });
  }

  /// Drops everything (tests).
  void clear() {
    for (final image in _images.values) {
      image.dispose();
    }
    _images.clear();
    _pinned.clear();
    for (final job in _loading.values) {
      job.stale = true;
    }
    _loading.clear();
  }
}

/// One sheet decoding. [PetSheets.forget] marks it [stale]: its picture is
/// dropped when it comes, and whoever waited on it loads again.
class _Decode {
  bool stale = false;
  late final Future<void> done;
}


Future<ui.Image> decodeSheetBytes(Uint8List bytes) async {
  final codec = await ui.instantiateImageCodec(bytes);
  final frame = await codec.getNextFrame();
  codec.dispose();
  return frame.image;
}

/// 星核小星 (NovaCore original pet): a round cyan core with a gold orbit ring,
/// a sparkle antenna, eyes and little feet, drawn per frame in code.
/// Animation name changes the face/accessory; frame index bounces/blinks.
Future<ui.Image> novacoreStarSheet(PetAnimation anim) async {
  final cols = anim.cols;
  final rows = (anim.frames.length / cols).ceil().clamp(1, 99);
  final w = cols * anim.frameWidth, h = rows * anim.frameHeight;
  final rec = ui.PictureRecorder();
  final canvas = ui.Canvas(rec);
  for (var i = 0; i < anim.frames.length; i++) {
    final cell = anim.frames[i].i;
    final ox = (cell % cols) * anim.frameWidth.toDouble();
    final oy = (cell ~/ cols) * anim.frameHeight.toDouble();
    _drawStarPet(canvas, anim.name, i, ox, oy, anim.frameWidth.toDouble(), anim.frameHeight.toDouble());
  }
  final pic = rec.endRecording();
  final img = await pic.toImage(w, h);
  pic.dispose();
  return img;
}

void _drawStarPet(ui.Canvas c, String name, int frame, double ox, double oy, double fw, double fh) {
  final t = frame / 8.0;
  final bounce = name == 'happy' || name == 'roam-hop' || name == 'waking'
      ? -math.sin(t * math.pi * 2).abs() * fh * 0.10
      : math.sin(t * math.pi * 2) * fh * 0.02;
  final cx = ox + fw / 2, cy = oy + fh * 0.54 + bounce;
  final r = fh * 0.30;
  final gold = ui.Paint()..color = const ui.Color(0xFFF5C542);
  final cyan = ui.Paint()..color = const ui.Color(0xFF40C8FF);
  final deep = ui.Paint()..color = const ui.Color(0xFF123A6B);
  final white = ui.Paint()..color = const ui.Color(0xFFFFFFFF);
  final dark = ui.Paint()..color = const ui.Color(0xFF0A1226);
  // feet
  c.drawOval(ui.Rect.fromCenter(center: ui.Offset(cx - r * 0.45, cy + r * 1.12), width: r * 0.7, height: r * 0.32), gold);
  c.drawOval(ui.Rect.fromCenter(center: ui.Offset(cx + r * 0.45, cy + r * 1.12), width: r * 0.7, height: r * 0.32), gold);
  // orbit ring behind body
  final ring = ui.Paint()
    ..color = const ui.Color(0xFFF5C542)
    ..style = ui.PaintingStyle.stroke
    ..strokeWidth = r * 0.16;
  c.save();
  c.translate(cx, cy);
  c.rotate(-0.32 + math.sin(t * math.pi * 2) * 0.05);
  c.drawOval(ui.Rect.fromCenter(center: ui.Offset.zero, width: r * 2.9, height: r * 1.15), ring);
  c.restore();
  // body core
  c.drawCircle(ui.Offset(cx, cy), r, cyan);
  c.drawCircle(ui.Offset(cx - r * 0.32, cy - r * 0.36), r * 0.34, white..color = const ui.Color(0xFFDCF5FF));
  // belly core light
  c.drawCircle(ui.Offset(cx, cy + r * 0.34), r * 0.30, gold);
  // sparkle antenna
  final sx = cx + r * 0.55, sy = cy - r * 1.28 + math.sin(t * math.pi * 4) * r * 0.06;
  final star = ui.Path()
    ..moveTo(sx, sy - r * 0.42)..lineTo(sx + r * 0.13, sy - r * 0.13)..lineTo(sx + r * 0.42, sy)
    ..lineTo(sx + r * 0.13, sy + r * 0.13)..lineTo(sx, sy + r * 0.42)..lineTo(sx - r * 0.13, sy + r * 0.13)
    ..lineTo(sx - r * 0.42, sy)..lineTo(sx - r * 0.13, sy - r * 0.13)..close();
  c.drawPath(star, gold);
  c.drawLine(ui.Offset(cx + r * 0.3, cy - r * 0.82), ui.Offset(sx, sy + r * 0.3), ring..strokeWidth = r * 0.09);
  // eyes
  final sleeping = name == 'sleeping';
  final blink = frame % 8 == 7;
  final look = name == 'idle-look' ? math.sin(t * math.pi * 2) * r * 0.12 : 0.0;
  for (final s in [-1.0, 1.0]) {
    final ex = cx + s * r * 0.36 + look, ey = cy - r * 0.12;
    if (sleeping || blink) {
      c.drawLine(ui.Offset(ex - r * 0.14, ey), ui.Offset(ex + r * 0.14, ey), dark..strokeWidth = r * 0.09);
    } else {
      c.drawCircle(ui.Offset(ex, ey), r * 0.15, dark);
      c.drawCircle(ui.Offset(ex + r * 0.05, ey - r * 0.05), r * 0.05, white..color = const ui.Color(0xFFFFFFFF));
    }
  }
  // mouth
  final mouth = ui.Paint()
    ..color = const ui.Color(0xFF0A1226)
    ..style = ui.PaintingStyle.stroke
    ..strokeWidth = r * 0.08
    ..strokeCap = ui.StrokeCap.round;
  if (name == 'error') {
    c.drawLine(ui.Offset(cx - r * 0.16, cy + r * 0.28), ui.Offset(cx + r * 0.16, cy + r * 0.18), mouth);
  } else if (!sleeping) {
    c.drawArc(ui.Rect.fromCenter(center: ui.Offset(cx, cy + r * 0.10), width: r * 0.55, height: r * 0.45), 0.25, 2.6, false, mouth);
  }
  // cheeks
  final cheek = ui.Paint()..color = const ui.Color(0x66FF9DB0);
  c.drawCircle(ui.Offset(cx - r * 0.62, cy + r * 0.16), r * 0.16, cheek);
  c.drawCircle(ui.Offset(cx + r * 0.62, cy + r * 0.16), r * 0.16, cheek);
  // accessories by animation
  if (name == 'music' || name == 'conducting') {
    c.drawCircle(ui.Offset(cx + r * 1.15, cy - r * 0.7 + math.sin(t * 6) * r * 0.1), r * 0.16, gold);
    c.drawLine(ui.Offset(cx + r * 1.29, cy - r * 0.7), ui.Offset(cx + r * 1.29, cy - r * 1.25), ring..strokeWidth = r * 0.08);
  } else if (name == 'thinking' || name == 'building' || name == 'typing' || name == 'compacting') {
    for (var i = 0; i < 3; i++) {
      final on = (frame + i) % 3 == 0;
      c.drawCircle(ui.Offset(cx - r * 0.4 + i * r * 0.4, cy - r * 1.45), r * (on ? 0.14 : 0.09), on ? gold : deep);
    }
  } else if (name == 'notification' || name == 'carrying') {
    c.drawCircle(ui.Offset(cx + r * 1.05, cy - r * 0.95), r * 0.30, ui.Paint()..color = const ui.Color(0xFFFF5A5A));
    c.drawCircle(ui.Offset(cx + r * 1.05, cy - r * 0.95), r * 0.12, white..color = const ui.Color(0xFFFFFFFF));
  } else if (sleeping) {
    final zp = ui.Paint()..color = const ui.Color(0xFF8ECFFF);
    c.drawCircle(ui.Offset(cx + r * 0.95, cy - r * 1.05 - t * r * 0.2), r * 0.13, zp);
    c.drawCircle(ui.Offset(cx + r * 1.2, cy - r * 1.35 - t * r * 0.2), r * 0.18, zp);
  }
}
