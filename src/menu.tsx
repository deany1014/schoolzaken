import { useEffect, useState } from 'react';
import { Animated, BackHandler, Easing, Pressable, StyleSheet, View } from 'react-native';
import { L } from './taal';
import { Text, Theme } from './ui';

export type MenuItem<K extends string> = { key: K; icoon: string; label: string; scheiding?: boolean };

/**
 * Round button bottom-left with three lines. Tapping it opens a menu with all screens:
 * the lines turn into a cross and the panel slides up and fades in.
 */
export function Menu<K extends string>({
  t, items, actief, onKies,
}: { t: Theme; items: MenuItem<K>[]; actief: K; onKies: (k: K) => void }) {
  const [anim] = useState(() => new Animated.Value(0));
  const [open, setOpen] = useState(false);
  const [zichtbaar, setZichtbaar] = useState(false);

  const zet = (naarOpen: boolean) => {
    setOpen(naarOpen);
    if (naarOpen) setZichtbaar(true);
    Animated.timing(anim, {
      toValue: naarOpen ? 1 : 0,
      duration: naarOpen ? 260 : 200,
      easing: naarOpen ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !naarOpen) setZichtbaar(false);
    });
  };

  // Android back button closes the menu first.
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      zet(false);
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const lijn = (extra: object) => [
    { position: 'absolute' as const, width: 20, height: 2.5, borderRadius: 2, backgroundColor: open ? t.accentText : t.text },
    extra,
  ];
  const draai = (graden: number) => anim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${graden}deg`] });
  const schuif = (px: number) => anim.interpolate({ inputRange: [0, 1], outputRange: [px, 0] });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {zichtbaar && (
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] }) }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => zet(false)} />
        </Animated.View>
      )}

      {zichtbaar && (
        <Animated.View
          style={{
            position: 'absolute', left: 16, bottom: 84, minWidth: 230,
            backgroundColor: t.card, borderColor: t.line, borderWidth: 1, borderRadius: 22, padding: 6,
            elevation: 12, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 6 },
            opacity: anim,
            transform: [{ translateY: schuif(24) }, { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }],
          }}
        >
          {items.map((item) => {
            const isActief = item.key === actief;
            return (
              <View key={item.key}>
                {item.scheiding && <View style={{ height: 1, backgroundColor: t.line, marginVertical: 4, marginHorizontal: 10 }} />}
                <Pressable
                  onPress={() => {
                    onKies(item.key);
                    zet(false);
                  }}
                  style={({ pressed }) => ({
                    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14,
                    borderRadius: 16, backgroundColor: isActief ? t.accent : pressed ? t.bg : 'transparent',
                  })}
                >
                  <Text style={{ fontSize: 20 }}>{item.icoon}</Text>
                  <Text style={{ color: isActief ? t.accentText : t.text, fontSize: 16, fontWeight: isActief ? '700' : '500' }}>
                    {item.label}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </Animated.View>
      )}

      <Pressable
        onPress={() => zet(!open)}
        accessibilityLabel={open ? L('Menu sluiten', 'Close menu') : L('Menu openen', 'Open menu')}
        style={({ pressed }) => ({
          position: 'absolute', left: 16, bottom: 14, width: 56, height: 56, borderRadius: 28,
          alignItems: 'center', justifyContent: 'center',
          backgroundColor: open ? t.accent : t.card, borderColor: t.line, borderWidth: open ? 0 : 1,
          elevation: 8, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 },
          transform: [{ scale: pressed ? 0.94 : 1 }],
        })}
      >
        <Animated.View style={lijn({ transform: [{ translateY: schuif(-7) }, { rotate: draai(45) }] })} />
        <Animated.View style={lijn({ opacity: anim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0, 0] }) })} />
        <Animated.View style={lijn({ transform: [{ translateY: schuif(7) }, { rotate: draai(-45) }] })} />
      </Pressable>
    </View>
  );
}
