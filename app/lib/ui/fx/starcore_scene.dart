import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme/motion.dart';

/// 星核动态场景:旋转金色轨道环 + 呼吸光晕 + 闪烁粒子 + 星核小星
/// (上下浮动、眨眼、挥手、星星触角)。纯代码绘制,无素材依赖;
/// 系统减少动画时静止在好看的一帧。
class StarcoreScene extends StatefulWidget {
  const StarcoreScene({super.key, this.size = 240, this.pet = true});

  final double size;

  /// 是否画星核小星宠物;false 时只画星核与轨道。
  final bool pet;

  @override
  State<StarcoreScene> createState() => _StarcoreSceneState();
}

class _StarcoreSceneState extends State<StarcoreScene> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 12),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (AppMotion.reduced(context)) {
      _c.stop();
      _c.value = 0.18;
    } else if (!_c.isAnimating) {
      _c.repeat();
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return RepaintBoundary(
      child: AnimatedBuilder(
        animation: _c,
        builder: (context, _) => CustomPaint(
          size: Size.square(widget.size),
          painter: _StarcorePainter(t: _c.value, dark: dark, pet: widget.pet),
        ),
      ),
    );
  }
}

class _StarcorePainter extends CustomPainter {
  _StarcorePainter({required this.t, required this.dark, required this.pet});

  /// 0..1 一圈(12 秒)。
  final double t;
  final bool dark;
  final bool pet;

  static const _gold = Color(0xFFF2B93B);
  static const _goldLight = Color(0xFFFFD97A);
  static const _cyan = Color(0xFF35C4E8);
  static const _cyanDeep = Color(0xFF1B7FD4);
  static const _ink = Color(0xFF12304D);

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width;
    final centre = Offset(s / 2, s * 0.46);
    final phase = t * math.pi * 2;
    final breathe = 0.5 + 0.5 * math.sin(phase * 2);

    _particles(canvas, s, phase);
    _glow(canvas, centre, s, breathe);
    _orbit(canvas, centre, s * 0.40, s * 0.15, -0.42, phase, back: true);
    _orbit(canvas, centre, s * 0.34, s * 0.30, 0.9, -phase * 0.7, back: true);
    if (pet) {
      _pet(canvas, centre, s, phase);
    } else {
      _core(canvas, centre, s * 0.16, breathe);
    }
    _orbit(canvas, centre, s * 0.40, s * 0.15, -0.42, phase, back: false);
    _orbit(canvas, centre, s * 0.34, s * 0.30, 0.9, -phase * 0.7, back: false);
    _sparkles(canvas, s, phase);
  }

  void _glow(Canvas canvas, Offset centre, double s, double breathe) {
    final r = s * (0.34 + 0.03 * breathe);
    canvas.drawCircle(
      centre,
      r,
      Paint()
        ..shader = RadialGradient(
          colors: [
            _cyan.withValues(alpha: dark ? 0.34 : 0.26),
            _gold.withValues(alpha: 0.10),
            _gold.withValues(alpha: 0),
          ],
          stops: const [0, 0.55, 1],
        ).createShader(Rect.fromCircle(center: centre, radius: r)),
    );
  }

  /// 倾斜轨道环:后半段先画(被主体挡住),前半段后画;环上有小行星点绕行。
  void _orbit(
    Canvas canvas,
    Offset centre,
    double rx,
    double ry,
    double tilt,
    double phase, {
    required bool back,
  }) {
    canvas.save();
    canvas.translate(centre.dx, centre.dy);
    canvas.rotate(tilt);
    final rect = Rect.fromCenter(center: Offset.zero, width: rx * 2, height: ry * 2);
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = rx * 0.045
      ..strokeCap = StrokeCap.round
      ..shader = SweepGradient(
        colors: [_gold.withValues(alpha: 0.25), _goldLight, _gold, _gold.withValues(alpha: 0.25)],
        stops: const [0, 0.35, 0.7, 1],
        transform: GradientRotation(phase),
      ).createShader(rect);
    // 椭圆参数角:后半 y<0,前半 y>0。
    canvas.drawArc(rect, back ? math.pi : 0, math.pi, false, paint);
    // 绕行小行星:只在所属半圈画。
    final a = phase % (math.pi * 2);
    final isBack = math.sin(a) < 0;
    if (isBack == back) {
      final p = Offset(rx * math.cos(a), ry * math.sin(a));
      canvas.drawCircle(p, rx * 0.055, Paint()..color = _goldLight);
      canvas.drawCircle(p, rx * 0.10, Paint()..color = _gold.withValues(alpha: 0.25));
    }
    canvas.restore();
  }

  void _core(Canvas canvas, Offset centre, double r, double breathe) {
    final rr = r * (1 + 0.05 * breathe);
    canvas.drawCircle(
      centre,
      rr,
      Paint()
        ..shader = RadialGradient(
          center: const Alignment(-0.35, -0.4),
          colors: const [Color(0xFFBFF0FF), _cyan, _cyanDeep],
          stops: const [0, 0.45, 1],
        ).createShader(Rect.fromCircle(center: centre, radius: rr)),
    );
    canvas.drawCircle(
      centre + Offset(-rr * 0.38, -rr * 0.42),
      rr * 0.20,
      Paint()..color = Colors.white.withValues(alpha: 0.85),
    );
  }

  /// 星核小星:青色圆润身体、金色轨道环腰带、星星触角、腮红小脚,
  /// 上下浮动、眨眼、右手挥动。
  void _pet(Canvas canvas, Offset centre, double s, double phase) {
    final bob = math.sin(phase * 2) * s * 0.018;
    final c = centre + Offset(0, bob);
    final r = s * 0.175;

    // 脚(身体下,交替小步)
    final step = math.sin(phase * 4) * s * 0.008;
    final footPaint = Paint()..color = _cyanDeep;
    canvas.drawOval(
      Rect.fromCenter(center: c + Offset(-r * 0.45, r * 1.02 + step), width: r * 0.55, height: r * 0.28),
      footPaint,
    );
    canvas.drawOval(
      Rect.fromCenter(center: c + Offset(r * 0.45, r * 1.02 - step), width: r * 0.55, height: r * 0.28),
      footPaint,
    );

    // 左手垂下,右手挥动
    final armPaint = Paint()
      ..color = _cyan
      ..strokeWidth = r * 0.30
      ..strokeCap = StrokeCap.round;
    canvas.drawLine(c + Offset(-r * 0.92, r * 0.25), c + Offset(-r * 1.22, r * 0.72), armPaint);
    final wave = math.sin(phase * 6) * 0.45;
    final hand = c + Offset(r * (1.05 + 0.35 * math.cos(wave)), r * (-0.55 + 0.35 * math.sin(wave)));
    canvas.drawLine(c + Offset(r * 0.92, r * 0.1), hand, armPaint);
    canvas.drawCircle(hand, r * 0.17, Paint()..color = _cyan);

    // 身体
    _core(canvas, c, r, 0.5 + 0.5 * math.sin(phase * 2));

    // 金色腰带环(身体下半)
    canvas.save();
    canvas.translate(c.dx, c.dy + r * 0.42);
    canvas.rotate(-0.18);
    canvas.drawArc(
      Rect.fromCenter(center: Offset.zero, width: r * 2.5, height: r * 0.85),
      0.15,
      math.pi - 0.3,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = r * 0.13
        ..strokeCap = StrokeCap.round
        ..color = _gold,
    );
    canvas.restore();

    // 触角 + 星星(随浮动摇摆、闪烁)
    final sway = math.sin(phase * 2 + 0.6) * r * 0.12;
    final tip = c + Offset(sway, -r * 1.42);
    canvas.drawLine(
      c + Offset(0, -r * 0.92),
      tip,
      Paint()
        ..color = _gold
        ..strokeWidth = r * 0.09
        ..strokeCap = StrokeCap.round,
    );
    final twinkle = 0.85 + 0.3 * (0.5 + 0.5 * math.sin(phase * 8));
    _star(canvas, tip, r * 0.34 * twinkle, _goldLight);

    // 眼睛(眨眼:每圈两次短闭)
    final blinkPhase = (t * 2) % 1;
    final closed = blinkPhase > 0.965;
    final eyePaint = Paint()..color = _ink;
    for (final dx in [-0.36, 0.36]) {
      final eye = c + Offset(r * dx, -r * 0.08);
      if (closed) {
        canvas.drawLine(
          eye + Offset(-r * 0.13, 0),
          eye + Offset(r * 0.13, 0),
          Paint()
            ..color = _ink
            ..strokeWidth = r * 0.07
            ..strokeCap = StrokeCap.round,
        );
      } else {
        canvas.drawOval(
          Rect.fromCenter(center: eye, width: r * 0.24, height: r * 0.34),
          eyePaint,
        );
        canvas.drawCircle(eye + Offset(r * 0.05, -r * 0.08), r * 0.055, Paint()..color = Colors.white);
      }
    }

    // 腮红 + 微笑
    final blush = Paint()..color = const Color(0xFFFF9DB0).withValues(alpha: 0.75);
    canvas.drawOval(
      Rect.fromCenter(center: c + Offset(-r * 0.62, r * 0.28), width: r * 0.34, height: r * 0.20),
      blush,
    );
    canvas.drawOval(
      Rect.fromCenter(center: c + Offset(r * 0.62, r * 0.28), width: r * 0.34, height: r * 0.20),
      blush,
    );
    canvas.drawArc(
      Rect.fromCenter(center: c + Offset(0, r * 0.16), width: r * 0.52, height: r * 0.42),
      0.25,
      math.pi - 0.5,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = r * 0.075
        ..strokeCap = StrokeCap.round
        ..color = _ink,
    );
  }

  void _star(Canvas canvas, Offset centre, double r, Color color) {
    final path = Path();
    for (var i = 0; i < 10; i++) {
      final rad = i.isEven ? r : r * 0.45;
      final a = -math.pi / 2 + i * math.pi / 5;
      final p = centre + Offset(rad * math.cos(a), rad * math.sin(a));
      i == 0 ? path.moveTo(p.dx, p.dy) : path.lineTo(p.dx, p.dy);
    }
    path.close();
    canvas.drawPath(path, Paint()..color = color);
  }

  /// 背景粒子:固定伪随机位置,各自相位闪烁上飘。
  void _particles(Canvas canvas, double s, double phase) {
    final rng = math.Random(8888);
    for (var i = 0; i < 42; i++) {
      final x = rng.nextDouble();
      final y = rng.nextDouble();
      final seed = rng.nextDouble();
      final tw = 0.5 + 0.5 * math.sin(phase * 3 + seed * math.pi * 2);
      final drift = ((seed + t * 0.05) % 1) * s * 0.04;
      final alpha = (dark ? 0.55 : 0.4) * tw;
      canvas.drawCircle(
        Offset(x * s, y * s - drift),
        s * (0.004 + 0.006 * seed),
        Paint()..color = (i.isEven ? _goldLight : _cyan).withValues(alpha: alpha),
      );
    }
  }

  /// 主体周围四角星芒,轮流闪。
  void _sparkles(Canvas canvas, double s, double phase) {
    const spots = [Offset(0.16, 0.20), Offset(0.85, 0.16), Offset(0.90, 0.62), Offset(0.12, 0.68)];
    for (var i = 0; i < spots.length; i++) {
      final tw = 0.5 + 0.5 * math.sin(phase * 4 + i * 1.7);
      final r = s * 0.028 * (0.4 + tw);
      final c = Offset(spots[i].dx * s, spots[i].dy * s);
      final paint = Paint()..color = _goldLight.withValues(alpha: 0.35 + 0.6 * tw);
      final path = Path()
        ..moveTo(c.dx, c.dy - r)
        ..quadraticBezierTo(c.dx, c.dy, c.dx + r, c.dy)
        ..quadraticBezierTo(c.dx, c.dy, c.dx, c.dy + r)
        ..quadraticBezierTo(c.dx, c.dy, c.dx - r, c.dy)
        ..quadraticBezierTo(c.dx, c.dy, c.dx, c.dy - r)
        ..close();
      canvas.drawPath(path, paint);
    }
  }

  @override
  bool shouldRepaint(_StarcorePainter old) => old.t != t || old.dark != dark || old.pet != pet;
}
