namespace api.Services
{
    public static class PathUtil
    {
        static string recordingsDirectory;

        public static void Init()
        {
            recordingsDirectory = Path.Combine("/var/recordings");
            Directory.CreateDirectory(recordingsDirectory);
        }

        public static string GetDirectory(string id) => Path.Combine(recordingsDirectory, id);
        public static string GetSoundPathDir(string dir, string ext) => Path.Combine(dir, $"audio{ext}");
        public static string GetSoundPath(string id, string ext) => Path.Combine(GetDirectory(id), $"audio{ext}");
        public static string GetTranscriptPath(string guid) => Path.Combine(GetDirectory(guid), "transcript.json");
        public static string GetTranscriptTXTPath(string guid) => Path.Combine(GetDirectory(guid), "transcript.txt");


        public static string GetNotePath(string guid) => Path.Combine(GetDirectory(guid), "notes.txt");
        public static string GetScriptPath(string guid) => Path.Combine(GetDirectory(guid), "script.txt");

        public static string GetPodcastPath(string guid) => Path.Combine(GetDirectory(guid), "podcast.wav");
    }
}
