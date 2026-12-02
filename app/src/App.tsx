import { Alert, Button, Platform, StyleSheet, Text, View } from 'react-native';
import { Suspense, useEffect, useState } from 'react';
import {
  useAudioRecorder,
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorderState,
  useAudioPlayer
} from 'expo-audio';
import { AudioPlayer } from './components/shared/AudioPlayer';
import { SQLiteProvider } from 'expo-sqlite';
import Lectra from './Lectra';
import { Database} from './models/DB/Database';
import "@/assets/css/main.css"



export default function App() {

  const [database, setDatabase] = useState<Database>()
  return (
  <Suspense fallback={<Text>Loading database...</Text>}>
    <SQLiteProvider databaseName="lectra.db" onInit={async (db) => {
        const tmp = new Database(db);
        await tmp.initialize()
        setDatabase(tmp);
      }}>
        {database == null ? <>
          <Text>Database initialization failed. Try restarting your app</Text>
        </>:<Lectra database={database} />
        }
      
    </SQLiteProvider>
  </Suspense>
  )
  
}
