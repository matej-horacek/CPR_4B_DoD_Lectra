import { RecordingPresets, useAudioPlayer } from "expo-audio";
import { useState } from "react";
import { Button, View, Text } from "react-native";
import { File } from 'expo-file-system';
import { getRecordingFile } from "@/utils/StoreFile";

interface AudioPlayerProps {
    audioTrack : {name: string, fileName: string};
}

export const AudioPlayer = ({audioTrack} : AudioPlayerProps) => {
    
    const [status, setStatus] = useState(false)

    const file = getRecordingFile(audioTrack?.fileName)
    const player = useAudioPlayer(file);


    

    const handlePlay = () => {
        // Enable lock screen controls with metadata
        player.setActiveForLockScreen(true, {
            title: 'My Audio Title',
            artist: 'Artist Name',
            albumTitle: 'Album Name',
            artworkUrl: 'https://example.com/artwork.jpg', // optional
        });

        
        player.play();
    };

    const handleStop = () => {
        player.pause();
        // Optionally disable lock screen controls when done
        player.setActiveForLockScreen(false);
    };


    return <>
        <View>
            {/* <div> */}
                {/* <span>Playing: {audioTrack.name}</span> */}
                <Text>Playing: {audioTrack.name}</Text>
            {/* </div> */}
            <View>
                <Button title={status?"Stop":"Play"} onPress={()=>{status?handleStop():handlePlay(); setStatus(!status)}} />
                {/* <button onClick={status?handleStop:handlePlay}>{status?"Stop":"Play"}</button> */}
            </View>
        </View>
    </>
}