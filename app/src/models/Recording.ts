export class Recording {
  id?: number;
  filePath?: string;
  remotePath?: string | null;
  recordingName: string;
  length: number;
  created: Date;

  constructor(
    length: number,
    recordingName: string,
    created: Date,
    filePath?: string,
    remotePath?: string | null,
  ) {
    this.filePath = filePath;
    this.remotePath = remotePath;
    this.length = length;
    this.recordingName = recordingName;
    this.created = created;
  }
}
