import { Alert, Button, Platform, StyleSheet, Text, View } from 'react-native';
import { Fragment, useEffect, useState } from 'react';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { AudioPlayer } from './components/shared/AudioPlayer';
import { RecordingService } from './services/RecordingService';
import { Database } from './models/DB/Database';
import { Recording } from './models/Recording';
import { stringifySearchParams } from 'expo-router/build/utils/queryParams.js';



interface LectraProps {
    database : Database
}

const Lectra = ({database} : LectraProps) => {
    
    const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
    const [audioTrack, setAudioTrack] = useState<{fileName: string, name: string} | null>(null);
    const [recordingStatus, setRecordingStatus] = useState<boolean>(false);
    
    const [recordings, setRecordings] = useState<Recording[] | undefined>(undefined);
    const [recordingService] = useState(() => new RecordingService(database, recorder));


    const record = async () => {  
        await recordingService.startRecording();
        setRecordingStatus(true);
    };

    const stopRecording = async () => {
        await recordingService.stopRecording();
        setRecordingStatus(false);
    };

    useEffect(() => {
        let mounted = true;
        (async () => {
            
            const status = await AudioModule.requestRecordingPermissionsAsync();
            
            if (mounted && !status.granted) {
                Alert.alert('Permission to access microphone was denied');
            }
            await setAudioModeAsync({
                playsInSilentMode: true,
                allowsRecording: true,
                allowsBackgroundRecording: true,
            });
        })();

        return () => {
            mounted = false;
        };
    }, []);


    // useEffect(() => {
    //     if(recordingStatus)
    //     stopRecording()

    //     database.lifeCheck()
    // }, []);



    useEffect(() => {
        // console.log(JSON.stringify(recordings))

        let isActive = true;

        async function loadRecordings() {
            try {
                const rows = await database.getUncategorized();
                if (isActive) {
                    setRecordings(rows);
                }
            } catch (err) {
                if (isActive) {
                    console.error('Failed to load recordings:', err);
                }
            }
        }

        loadRecordings();

        return () => {
            isActive = false;
        };
    }, [recordingStatus, database]);
    
    

    // useEffect(() => {
    //     let isActive = true;

    //     async function loadRecordings() {
    //         const rows = await database.getUncategorized();
    //         if (isActive) {
    //             setRecordings(rows);
    //         }
    //     }

    //     loadRecordings();

    //     return () => {
    //         isActive = false;
    //     };
    // }, [recordingStatus]);


    const updatePlayer = (name: string, fileName: string) => {
        
    }

    return (
        <View style={styles.container}>
            <Text 
            style={styles.status}>Status: {recordingStatus ? "Recording":"ready for recording"}</Text>
            <Button
                 title={recordingStatus ? 'Stop Recording' : 'Start Recording'}
                 onPress={async () => {if(recordingStatus) {await stopRecording()} else {await record()}}}
            />
            {audioTrack && (
                <Text style={styles.uriText}>
                    {audioTrack.name}
                </Text>
            )}

            

    
            {audioTrack == null ? 
                <View>
                    <Text>
                        No recording has been taken yet
                    </Text>
                </View>
                :
                <AudioPlayer audioTrack={audioTrack} />
            }
            {recordings?.map((r, ix)=>{
                return(
                    <>
                        {r.filePath != null?
                        <View key={ix}>
                            <Text>
                                {r.recordingName}
                            </Text>
                            <Button key={`button${ix}`} title="Play" onPress={() => setAudioTrack({name: r.recordingName, fileName: r.filePath??""})}>
                            </Button>
                        </View>
                        :
                        <Fragment key={ix}>
                            <Text>Unable to play this recording</Text>
                        </Fragment>
                        }
                    </>
                )
            })}
        </View>
    );
}



export default Lectra;


const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  status: {
    fontSize: 18,
    marginBottom: 20,
  },
  uriText: {
    marginTop: 20,
    fontSize: 18,
    color: 'gray',
    textAlign: 'center',
    userSelect: 'all'
  },
});