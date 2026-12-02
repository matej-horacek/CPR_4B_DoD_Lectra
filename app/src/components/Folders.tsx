import { Pressable, StyleSheet, Text, View } from 'react-native';

export interface Folder {
  id: string;
  name: string;
  fileCount: number;
  duration: string;
  color: string;
  iconBackground: string;
}

interface FoldersProps {
  folders: readonly Folder[];
  onFolderPress?: (folder: Folder) => void;
  onFolderMenuPress?: (folder: Folder) => void;
  onNewFolder?: () => void;
  onViewAllCaptures?: () => void;
}

/** Folder grid with optional callbacks for connecting application actions. */
export function Folders({ folders, onFolderPress, onFolderMenuPress, onNewFolder, onViewAllCaptures }: FoldersProps) {
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>FOLDERS</Text>
        <Pressable accessibilityRole="button" disabled={!onNewFolder} onPress={onNewFolder}
          style={({ pressed }) => [styles.newFolder, pressed && styles.pressed]}>
          <Text style={styles.plus}>+</Text>
          <Text style={styles.newFolderText}>New Folder</Text>
        </Pressable>
      </View>
      <View style={styles.grid}>
        {folders.map((folder) => (
          <View key={folder.id} style={styles.card}>
            <Pressable accessibilityRole="button"
              accessibilityLabel={`${folder.name}, ${folder.fileCount} files, ${folder.duration}`}
              disabled={!onFolderPress} onPress={() => onFolderPress?.(folder)}
              style={({ pressed }) => [styles.cardContent, pressed && styles.pressed]}>
              <View style={[styles.iconBadge, { backgroundColor: folder.iconBackground }]}>
                <View style={[styles.folderIcon, { borderColor: folder.color }]}>
                  <View style={[styles.folderTab, { borderColor: folder.color, backgroundColor: folder.iconBackground }]} />
                </View>
              </View>
              <Text style={styles.name}>{folder.name}</Text>
              <Text style={styles.metadata}>
                {folder.fileCount} {folder.fileCount === 1 ? 'file' : 'files'} · {folder.duration}
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`More options for ${folder.name}`}
              disabled={!onFolderMenuPress} onPress={() => onFolderMenuPress?.(folder)}
              style={({ pressed }) => [styles.menu, pressed && styles.pressed]}>
              <View style={styles.dots}>
                {[0, 1, 2].map((dot) => <View key={dot} style={styles.dot} />)}
              </View>
            </Pressable>
          </View>
        ))}
      </View>
      <Pressable accessibilityRole="button" disabled={!onViewAllCaptures} onPress={onViewAllCaptures}
        style={({ pressed }) => [styles.viewAll, pressed && styles.pressed]}>
        <Text style={styles.viewAllText}>View all captures</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8, backgroundColor: '#111215' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  heading: { color: '#9393a6', fontSize: 12, letterSpacing: 1.5, fontWeight: '500' },
  newFolder: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 28 },
  plus: { color: '#c5c4ff', fontSize: 20, lineHeight: 22, fontWeight: '300' },
  newFolderText: { color: '#c5c4ff', fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { flexBasis: '45%', flexGrow: 1, borderRadius: 10, borderWidth: 1, borderColor: '#26262d', backgroundColor: '#1a1b20', overflow: 'hidden' },
  cardContent: { padding: 13, minHeight: 108 },
  iconBadge: { width: 27, height: 27, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginBottom: 11 },
  folderIcon: { width: 13, height: 10, borderWidth: 1.3, borderRadius: 1.5, marginTop: 2 },
  folderTab: { position: 'absolute', top: -3, left: -1.3, width: 7, height: 4, borderTopWidth: 1.3, borderLeftWidth: 1.3, borderRightWidth: 1.3, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  name: { color: '#f5f5f7', fontSize: 13, lineHeight: 18, fontWeight: '500', marginBottom: 5 },
  metadata: { color: '#9595a6', fontSize: 12, lineHeight: 17 },
  menu: { position: 'absolute', right: 0, top: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: 2 },
  dot: { width: 2.5, height: 2.5, borderRadius: 2, backgroundColor: '#9292a5' },
  viewAll: { alignSelf: 'center', minHeight: 36, justifyContent: 'center', marginTop: 6 },
  viewAllText: { color: '#85858c', fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' },
  pressed: { opacity: 0.65 },
});
