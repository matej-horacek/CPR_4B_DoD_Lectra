import { StyleSheet, Text, View } from 'react-native';

interface HeaderProps {
  title?: string;
  avatarInitial?: string;
}

/** Visual header preview; search, filters, and avatar have no actions yet. */
export function Header({ title = 'VoiceFlow', avatarInitial = 'A' }: HeaderProps) {
  return (
    <View style={styles.header}>
      <View style={styles.topBar}>
        <View style={styles.brand}>
          <View style={styles.logo} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {[6, 12, 17, 10, 5].map((height, index) => (
              <View key={index} style={[styles.waveBar, { height }]} />
            ))}
          </View>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        </View>
        <View accessibilityLabel={`Profile ${avatarInitial}`} style={styles.avatar}>
          <Text style={styles.avatarText}>{avatarInitial}</Text>
        </View>
      </View>

      <View style={styles.searchArea}>
        <View style={styles.searchBar}>
          <View style={styles.searchIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={styles.searchCircle} />
            <View style={styles.searchHandle} />
          </View>
          <Text numberOfLines={1} style={styles.placeholder}>Search transcripts, speakers, tags...</Text>
          <View style={styles.filters} accessibilityLabel="Filters">
            {[3, 8, 5].map((left, index) => (
              <View key={index} style={styles.filterLine}>
                <View style={[styles.filterKnob, { left }]} />
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    backgroundColor: '#111215',
    marginBottom: 12,
  },
  topBar: {
    height: 66,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#222329',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 11, flexShrink: 1 },
  logo: {
    width: 31,
    height: 31,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#333052',
    backgroundColor: '#202031',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1.5,
  },
  waveBar: { width: 1.5, borderRadius: 1, backgroundColor: '#b8b3ff' },
  title: { color: '#f5f5f7', fontSize: 15, fontWeight: '600', flexShrink: 1 },
  avatar: {
    width: 31,
    height: 31,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#393a40',
    backgroundColor: '#25262c',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  avatarText: { color: '#f2f2f5', fontSize: 13, fontWeight: '500' },
  searchArea: { paddingHorizontal: 11, paddingTop: 16, paddingBottom: 8 },
  searchBar: {
    height: 44,
    borderWidth: 1,
    borderColor: '#292a32',
    borderRadius: 9,
    backgroundColor: '#1a1b21',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    gap: 11,
  },
  searchIcon: { width: 15, height: 16 },
  searchCircle: { width: 11, height: 11, borderWidth: 1.7, borderRadius: 6, borderColor: '#9393a6' },
  searchHandle: {
    position: 'absolute',
    width: 7,
    height: 1.7,
    borderRadius: 1,
    backgroundColor: '#9393a6',
    transform: [{ rotate: '45deg' }],
    left: 8,
    top: 11,
  },
  placeholder: { flex: 1, color: '#6f707e', fontSize: 13 },
  filters: { width: 15, height: 16, justifyContent: 'center', gap: 4 },
  filterLine: { height: 1.3, width: 14, backgroundColor: '#9393a6' },
  filterKnob: {
    position: 'absolute',
    top: -2,
    height: 5,
    width: 2,
    backgroundColor: '#9393a6',
    borderRadius: 1,
  },
});
