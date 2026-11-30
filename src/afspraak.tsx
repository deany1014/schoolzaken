/**
 * Your own appointments: the + button on the Rooster page and the form to make one, like
 * "Nieuwe afspraak inplannen" in the official Magister app. The appointment is saved in
 * Magister as a personal appointment (type 1), so it also shows up in Magister itself.
 */
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import type { MagisterClient, NieuweAfspraak } from './api';
import { useInsets } from './insets';
import { log } from './log';
import { L, locale } from './taal';
import { styles, Text, TextInput, Theme, tijd } from './ui';

const MIN = 60 * 1000;

/** Round button bottom-right, level with the menu button. */
export function PlusKnop({ t, onPress }: { t: Theme; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={L('Nieuwe afspraak', 'New appointment')}
      style={({ pressed }) => ({
        position: 'absolute', right: 16, bottom: 14, width: 56, height: 56, borderRadius: 28,
        alignItems: 'center', justifyContent: 'center', backgroundColor: t.accent,
        elevation: 8, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 },
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}
    >
      {/* Two bars instead of a "+" character, so it looks the same in every theme font. */}
      <View style={{ position: 'absolute', width: 22, height: 3, borderRadius: 2, backgroundColor: t.accentText }} />
      <View style={{ position: 'absolute', width: 3, height: 22, borderRadius: 2, backgroundColor: t.accentText }} />
    </Pressable>
  );
}

/** Next half hour on the given day, like Magister suggests. */
function voorstelStart(dag: Date) {
  const nu = new Date();
  const d = new Date(dag.getFullYear(), dag.getMonth(), dag.getDate(), nu.getHours(), nu.getMinutes() < 30 ? 30 : 60);
  return d;
}

const datumTekst = (d: Date) => d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** Date and time from the picker on one Date: `deel` says which half to take from `nieuw`. */
function combineer(oud: Date, nieuw: Date, deel: 'date' | 'time') {
  return deel === 'date'
    ? new Date(nieuw.getFullYear(), nieuw.getMonth(), nieuw.getDate(), oud.getHours(), oud.getMinutes())
    : new Date(oud.getFullYear(), oud.getMonth(), oud.getDate(), nieuw.getHours(), nieuw.getMinutes());
}

export function AfspraakFormulier({
  t, client, dag, open, onClose, onGemaakt,
}: {
  t: Theme;
  client: MagisterClient;
  /** Day shown in the Rooster: the new appointment starts on that day. */
  dag: Date;
  open: boolean;
  onClose: () => void;
  onGemaakt: (start: Date) => void;
}) {
  return (
    <Modal visible={open} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {/* Remount on every open, so the form starts fresh. */}
      {open && <Formulier t={t} client={client} dag={dag} onClose={onClose} onGemaakt={onGemaakt} />}
    </Modal>
  );
}

function Formulier({
  t, client, dag, onClose, onGemaakt,
}: { t: Theme; client: MagisterClient; dag: Date; onClose: () => void; onGemaakt: (start: Date) => void }) {
  const ins = useInsets();
  const [titel, setTitel] = useState('');
  const [heleDag, setHeleDag] = useState(false);
  const [start, setStart] = useState(() => voorstelStart(dag));
  const [einde, setEinde] = useState(() => new Date(voorstelStart(dag).getTime() + 30 * MIN));
  const [locatie, setLocatie] = useState('');
  const [beschrijving, setBeschrijving] = useState('');
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');
  // iOS shows the picker inline; Android opens a dialog.
  const [iosKiezer, setIosKiezer] = useState<{ welk: 'start' | 'einde'; deel: 'date' | 'time' } | null>(null);

  const zet = (welk: 'start' | 'einde', waarde: Date) => {
    setFout('');
    if (welk === 'start') {
      // Moving the start moves the end along, keeping the length.
      const duur = Math.max(einde.getTime() - start.getTime(), 30 * MIN);
      setStart(waarde);
      setEinde(new Date(waarde.getTime() + duur));
    } else {
      setEinde(waarde);
    }
  };

  const kies = (welk: 'start' | 'einde', deel: 'date' | 'time') => {
    const huidig = welk === 'start' ? start : einde;
    if (Platform.OS !== 'android') return setIosKiezer({ welk, deel });
    DateTimePickerAndroid.open({
      value: huidig,
      mode: deel,
      is24Hour: true,
      onChange: (e, d) => {
        if (e.type === 'set' && d) zet(welk, combineer(huidig, d, deel));
      },
    });
  };

  const eindeTeVroeg = heleDag
    ? new Date(einde.getFullYear(), einde.getMonth(), einde.getDate()) < new Date(start.getFullYear(), start.getMonth(), start.getDate())
    : einde.getTime() <= start.getTime();
  const kan = titel.trim().length > 0 && !eindeTeVroeg && !bezig;

  const opslaan = async () => {
    if (!kan) return;
    setBezig(true);
    setFout('');
    const nieuw: NieuweAfspraak = { titel, start, einde, heleDag, locatie, beschrijving };
    try {
      await client.maakAfspraak(nieuw);
      onGemaakt(start);
    } catch (e: any) {
      log(`Afspraak maken mislukt: ${e?.message ?? e}`, true);
      setFout(e?.message ?? L('De afspraak is niet gemaakt.', "The appointment wasn't made."));
      setBezig(false);
    }
  };

  const veld = { borderWidth: 1, borderColor: t.line, backgroundColor: t.card, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, color: t.text, fontSize: 16 };
  const kiesKnop = (welk: 'start' | 'einde', deel: 'date' | 'time') => {
    const d = welk === 'start' ? start : einde;
    const rood = welk === 'einde' && eindeTeVroeg;
    return (
      <Pressable
        onPress={() => kies(welk, deel)}
        style={({ pressed }) => [veld, { flex: deel === 'date' ? 1.6 : 1, borderColor: rood ? t.bad : t.line, opacity: pressed ? 0.7 : 1 }]}
      >
        <Text style={{ color: rood ? t.bad : t.text, fontSize: 15 }} numberOfLines={1}>
          {deel === 'date' ? datumTekst(d) : tijd(d)}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: ins.top, paddingBottom: ins.bottom }}>
      <View style={[styles.row, { paddingHorizontal: 16, paddingVertical: 12 }]}>
        <Text style={[styles.h2, { color: t.text, flex: 1 }]}>{L('Nieuwe afspraak', 'New appointment')}</Text>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={L('Sluiten', 'Close')}>
          <Text style={{ color: t.accent, fontSize: 24 }}>✕</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 6 }}>
          <Text style={{ color: t.text, fontWeight: '700' }}>
            {L('Titel', 'Title')} <Text style={{ color: t.sub, fontWeight: '400' }}>{L('(verplicht)', '(required)')}</Text>
          </Text>
          <TextInput value={titel} onChangeText={setTitel} style={veld} maxLength={200} autoFocus />
        </View>

        <View style={{ gap: 10, borderTopWidth: 1, borderColor: t.line, paddingTop: 14 }}>
          <View style={styles.row}>
            <Text style={{ color: t.text, flex: 1, fontSize: 16 }}>{L('Hele dag', 'All day')}</Text>
            <Switch
              value={heleDag}
              onValueChange={setHeleDag}
              trackColor={{ true: t.accent, false: t.line }}
              thumbColor={heleDag ? '#FFFFFF' : t.sub}
            />
          </View>
          <Text style={{ color: t.sub, fontSize: 13 }}>{L('Van', 'From')}</Text>
          <View style={[styles.row, { gap: 8 }]}>
            {kiesKnop('start', 'date')}
            {!heleDag && kiesKnop('start', 'time')}
          </View>
          <Text style={{ color: t.sub, fontSize: 13 }}>{L('Tot', 'Until')}</Text>
          <View style={[styles.row, { gap: 8 }]}>
            {kiesKnop('einde', 'date')}
            {!heleDag && kiesKnop('einde', 'time')}
          </View>
          {eindeTeVroeg && (
            <Text style={{ color: t.bad, fontSize: 13 }}>{L('Het einde ligt voor het begin.', 'The end is before the start.')}</Text>
          )}
          {iosKiezer && (
            <DateTimePicker
              value={iosKiezer.welk === 'start' ? start : einde}
              mode={iosKiezer.deel}
              is24Hour
              display="spinner"
              onChange={(_, d) => d && zet(iosKiezer.welk, combineer(iosKiezer.welk === 'start' ? start : einde, d, iosKiezer.deel))}
            />
          )}
        </View>

        <View style={{ gap: 6, borderTopWidth: 1, borderColor: t.line, paddingTop: 14 }}>
          <Text style={{ color: t.text, fontWeight: '700' }}>{L('Locatie', 'Location')}</Text>
          <TextInput value={locatie} onChangeText={setLocatie} style={veld} maxLength={100} />
        </View>

        <View style={{ gap: 6 }}>
          <Text style={{ color: t.text, fontWeight: '700' }}>{L('Beschrijving', 'Description')}</Text>
          <TextInput
            value={beschrijving}
            onChangeText={setBeschrijving}
            multiline
            textAlignVertical="top"
            style={[veld, { minHeight: 110 }]}
          />
        </View>

        <Text style={{ color: t.sub, fontSize: 12, lineHeight: 17 }}>
          {L(
            'De afspraak komt in je Magister-agenda, dus ook in de officiële app.',
            'The appointment goes into your Magister calendar, so also in the official app.',
          )}
        </Text>

        {!!fout && <Text style={{ color: t.bad }}>{fout}</Text>}

        <Pressable
          onPress={opslaan}
          disabled={!kan}
          style={({ pressed }) => [styles.button, { backgroundColor: t.accent, opacity: !kan ? 0.4 : pressed ? 0.8 : 1 }]}
        >
          {bezig ? (
            <ActivityIndicator color={t.accentText} />
          ) : (
            <Text style={[styles.buttonText, { color: t.accentText }]}>{L('Inplannen', 'Schedule')}</Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}
