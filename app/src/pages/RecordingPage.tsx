// Main page with two main components (Recording and Recent recordings)

import { AudioPlayer } from "@/components/shared/AudioPlayer";
import { RecordingService } from "@/services/RecordingService";
import { RecordingPresets, useAudioRecorder } from "expo-audio";
import { useState } from "react";
import { Button, Text, View } from "react-native";
import { useDatabase } from "../../hooks/useDatabase";

export const RecordingPage = () => {
	const database = useDatabase();

	const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
	const [audioTrack, setAudioTrack] = useState<{
		fileName: string;
		name: string;
	} | null>(null);
	const [recordingStatus, setRecordingStatus] = useState<boolean>(false);

	const [recordingService] = useState(() => new RecordingService(database, recorder));

	const record = async () => {
		await recordingService.startRecording();
		setRecordingStatus(true);
	};

	const stopRecording = async () => {
		await recordingService.stopRecording();
		setRecordingStatus(false);
	};

	return (
		<View className="flex items-center justify-center p-5">
			<Text className="mb-5 text-lg">
				Status: {recordingStatus ? "Recording" : "ready for recording"}
			</Text>
			<Button
				title={recordingStatus ? "Stop Recording" : "Start Recording"}
				onPress={async () => {
					if (recordingStatus) {
						await stopRecording();
					} else {
						await record();
					}
				}}
			/>
			{audioTrack && (
				<Text className="mt-5 text-lg color-slate-500 text-center select-all">
					{audioTrack.name}
				</Text>
			)}

			{audioTrack == null ?
				<View className="bg-amber-400">
					<Text className="bg-amber-400">No recording has been taken yet</Text>
				</View>
			:	<AudioPlayer audioTrack={audioTrack} />}
			{/* {lessons?.map((r, ix) => {
				return (
					<Fragment key={`list-item${ix}`}>
						{r.filePath != null ?
							<View key={ix}>
								<Text>{r.recordingName}</Text>
								<View className="gap-2 flex">
									<StyledButton
										key={`play-button${ix}`}
										className="p-2 rounded-3 bg-amber-400"
										onClick={() =>
											setAudioTrack({
												name: r.recordingName,
												fileName: r.filePath ?? "",
											})
										}
									>
										<Text>Play</Text>
									</StyledButton>
									<StyledButton
										key={`transcribe-button${ix}`}
										className="p-2 rounded-3 bg-amber-400"
										onClick={() =>
											setAudioTrack({
												name: r.recordingName,
												fileName: r.filePath ?? "",
											})
										}
									>
										<Text>Send for transcription</Text>
									</StyledButton>
									<StyledButton
										key={`delete-button${ix}`}
										className="p-2 rounded-3 bg-amber-400"
										onClick={() =>
											setAudioTrack({
												name: r.recordingName,
												fileName: r.filePath ?? "",
											})
										}
									>
										<Text>Delete recording</Text>
									</StyledButton>
									<StyledButton
										key={`view-button${ix}`}
										className="p-2 rounded-3 bg-amber-500"
										onClick={() =>
											setAudioTrack({
												name: r.recordingName,
												fileName: r.filePath ?? "",
											})
										}
									>
										<Text>View transcription</Text>
									</StyledButton>
								</View>
							</View>
						:	<Fragment key={ix}>
								<Text>Unable to play this recording</Text>
							</Fragment>
						}
					</Fragment>
				);
			})} */}
		</View>
	);
};
