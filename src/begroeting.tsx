/**
 * Greeting at the top of the app. On start it says good morning/afternoon/evening in a random
 * language, then flips over vertically (like a departure board) to the app's own language.
 */
import { useEffect, useState } from 'react';
import { Animated, AppState, Easing, Pressable } from 'react-native';
import { appTaal, L } from './taal';
import { styles, Text, Theme } from './ui';

type Dagdeel = 0 | 1 | 2 | 3; // morning, afternoon, evening, night

/** [language, morning, afternoon, evening, night] */
const GROETEN: readonly (readonly [string, string, string, string, string])[] = [
  ['es', 'Buenos días', 'Buenas tardes', 'Buenas noches', 'Buenas noches'],
  ['de', 'Guten Morgen', 'Guten Tag', 'Guten Abend', 'Gute Nacht'],
  ['fr', 'Bonjour', 'Bon après-midi', 'Bonsoir', 'Bonne nuit'],
  ['it', 'Buongiorno', 'Buon pomeriggio', 'Buonasera', 'Buonanotte'],
  ['pt', 'Bom dia', 'Boa tarde', 'Boa noite', 'Boa noite'],
  ['tr', 'Günaydın', 'İyi günler', 'İyi akşamlar', 'İyi geceler'],
  ['pl', 'Dzień dobry', 'Dzień dobry', 'Dobry wieczór', 'Dobranoc'],
  ['sv', 'God morgon', 'God eftermiddag', 'God kväll', 'God natt'],
  ['da', 'God morgen', 'God eftermiddag', 'God aften', 'God nat'],
  ['fy', 'Goeiemoarn', 'Goeiemiddei', 'Goejûn', 'Goeie nacht'],
  ['id', 'Selamat pagi', 'Selamat siang', 'Selamat malam', 'Selamat malam'],
  ['ar', 'صباح الخير', 'مساء الخير', 'مساء الخير', 'تصبح على خير'],
  ['ja', 'おはよう', 'こんにちは', 'こんばんは', 'おやすみ'],
  ['nl', 'Goedemorgen', 'Goedemiddag', 'Goedenavond', 'Goedenacht'],
  ['en', 'Good morning', 'Good afternoon', 'Good evening', 'Good night'],
];

function dagdeel(d: Date): Dagdeel {
  const u = d.getHours();
  return u < 5 ? 3 : u < 12 ? 0 : u < 18 ? 1 : 2;
}

const eigen = (deel: Dagdeel) =>
  [
    L('Goedemorgen', 'Good morning'),
    L('Goedemiddag', 'Good afternoon'),
    L('Goedenavond', 'Good evening'),
    L('Goedenacht', 'Good night'),
  ][deel];

/** How long the foreign greeting stays before it flips. */
const WACHT = 1400;

/** A random greeting in a language other than the app's own (and other than `niet`). */
function willekeurig(niet?: string) {
  const opties = GROETEN.filter(([taal]) => taal !== appTaal() && taal !== niet);
  return opties[Math.floor(Math.random() * opties.length)];
}

export function Begroeting({ t, naam }: { t: Theme; naam: string }) {
  const [deel, setDeel] = useState(() => dagdeel(new Date()));
  const [vreemd, setVreemd] = useState(() => willekeurig());
  const [toonEigen, setToonEigen] = useState(false);
  const [bezig, setBezig] = useState(false);
  const [draai] = useState(() => new Animated.Value(0));

  /** Flip the line over: it turns away, the text changes, and it turns back in. */
  const flip = (wissel: () => void) => {
    setBezig(true);
    Animated.timing(draai, { toValue: 1, duration: 220, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => {
      wissel();
      draai.setValue(-1);
      Animated.timing(draai, { toValue: 0, duration: 260, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }).start(() =>
        setBezig(false),
      );
    });
  };

  // The app stays in memory for hours: back in the foreground, greet for the current time of day.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setDeel(dagdeel(new Date()));
    });
    return () => sub.remove();
  }, []);

  // While the foreign greeting shows: flip to the own language after a moment. Waits for the
  // name, so you see it in both.
  const klaar = !!naam;
  useEffect(() => {
    if (!klaar || toonEigen || bezig) return;
    const timer = setTimeout(() => flip(() => setToonEigen(true)), WACHT);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [klaar, toonEigen, bezig]);

  // Tap: once more, in another random language.
  const nogEens = () => {
    if (!klaar || !toonEigen || bezig) return;
    flip(() => {
      setDeel(dagdeel(new Date()));
      setVreemd(willekeurig(vreemd[0]));
      setToonEigen(false);
    });
  };

  const groet = toonEigen ? eigen(deel) : vreemd[deel + 1];
  const tekst = naam ? `${groet} ${naam}` : ' ';

  return (
    <Pressable onPress={nogEens} accessibilityRole="button" accessibilityLabel={naam ? `${eigen(deel)} ${naam}` : undefined}>
      <Animated.View
        style={{
          transform: [
            { perspective: 600 },
            { rotateX: draai.interpolate({ inputRange: [-1, 0, 1], outputRange: ['-90deg', '0deg', '90deg'] }) },
          ],
        }}
      >
        <Text style={[styles.h2, { color: t.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {tekst}
        </Text>
      </Animated.View>
    </Pressable>
  );
}
