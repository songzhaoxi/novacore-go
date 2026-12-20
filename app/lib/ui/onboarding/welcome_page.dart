import 'package:flutter/material.dart';

import '../../l10n/l10n.dart';
import '../../state/app_info.dart';
import '../common/fade_in.dart';
import '../fx/metal/metal_text.dart';
import '../fx/starcore_scene.dart';
import '../theme/theme.dart';
import 'onboarding_scaffold.dart';
import 'usage_notice_row.dart';

/// First screen on a fresh install: mostly empty space, the brand mark easing
/// in, one sentence and one button. Over the button, the one thing everyone
/// is told on first run: anonymous usage statistics, with their switch. The
/// slogan sits quietly at the bottom.
class WelcomePage extends StatelessWidget {
  const WelcomePage({super.key, required this.onStart});

  final VoidCallback onStart;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final theme = Theme.of(context);
    final colors = DshColors.of(context);
    return OnboardingScaffold(
      children: [
        const Spacer(flex: 5),
        const Center(child: StarcoreScene(size: 250)),
        const SizedBox(height: 36),
        FadeSlideIn(
          delay: const Duration(milliseconds: 180),
          // Letter spacing also trails the last letter: pad the leading side
          // by the same amount so the word sits on the centre line.
          child: Padding(
            padding: const EdgeInsets.only(left: 3),
            child: Text(
              AppInfo.wordmark,
              textAlign: TextAlign.center,
              style: AppType.wordmark(size: 15, color: colors.textTertiary).copyWith(letterSpacing: 3),
            ),
          ),
        ),
        const SizedBox(height: 10),
        FadeSlideIn(
          delay: const Duration(milliseconds: 220),
          // The one metal word on this page (Libraries.dev Metal).
          child: MetalText(
            l10n.shellWelcomeMessage,
            textAlign: TextAlign.center,
            style: theme.textTheme.displaySmall?.copyWith(height: 1.35),
          ),
        ),
        const Spacer(flex: 6),
        const FadeSlideIn(delay: Duration(milliseconds: 280), child: UsageNoticeRow()),
        const SizedBox(height: 20),
        FadeSlideIn(
          delay: const Duration(milliseconds: 320),
          child: FilledButton(onPressed: onStart, child: Text(l10n.shellGetStarted)),
        ),
        const SizedBox(height: 16),
        Text(
          AppInfo.slogan,
          textAlign: TextAlign.center,
          style: theme.textTheme.labelSmall?.copyWith(color: colors.textTertiary),
        ),
      ],
    );
  }
}
