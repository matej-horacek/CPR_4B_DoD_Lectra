import { Directory, File, Paths } from 'expo-file-system';


export const saveRecording = async (URI: string)  => {

    const recordingsDir = new Directory(Paths.document, 'recordings');
    recordingsDir.create({ intermediates: true, idempotent: true });

    const sourceFile = new File(URI);

    const fileName = `recording-${Date.now()}.m4a`;
    const destinationFile = new File(recordingsDir, fileName);


    sourceFile.move(destinationFile);


    return `recordings/${fileName}`;
}

export const getRecordingFile = (directory: string) => {
    
    const cleanName = directory.replace(/^recordings\//, '');
    return new File(Paths.document, 'recordings', cleanName);
}

export const createRecordingName = () => {
    return `recording-${Date.now()}`
}